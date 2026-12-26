-- Stage 16 (3 of 3): reports, administrators, moderation and its audit trail.
--
-- Administrators are rows in `administrators`, which the API can't read or
-- write at all: they're added with SQL by whoever runs the database (see the
-- README). Every moderation function checks that list itself, so a forged
-- request gets the same refusal as the page.
--
-- Reporters stay anonymous: no function returns who sent a report, not even to
-- administrators, who also never see reports about themselves. What moderators
-- see of someone's content is what was public when it was reported, or what is
-- public (or taken down by them) now. Nothing here can read or change saved
-- items, notes, tags or private collections.
--
-- Actions are reversible restrictions, never deletions, and each writes to
-- `moderation_actions`, which nobody can change through the API.
--
-- To undo locally:
--   drop function public.is_administrator, public.submit_report, public.request_review,
--     public.moderation_queue, public.moderation_report, public.moderation_reviews,
--     public.moderation_history, public.moderation_counts, public.moderate_report,
--     public.moderate_target, public.decline_review;
--   drop view public.own_reports;
--   drop table public.reports, public.moderation_actions, public.administrators;
--   drop function private.require_administrator, private.report_priority, private.target,
--     private.log_action, private.notify_moderation;

create table public.administrators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  note text
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type text not null,
  target_id uuid not null,
  target_owner_id uuid references public.profiles (id) on delete set null,
  reason text not null,
  details text,
  -- The public content as it was when reported.
  snapshot jsonb not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_type
    check (target_type in ('recommendation', 'comment', 'collection', 'map', 'profile')),
  constraint reports_reason check (reason in ('spam', 'harassment', 'hate', 'sexual', 'dangerous',
    'impersonation', 'privacy', 'copyright', 'other')),
  constraint reports_details check (char_length(details) between 1 and 1000),
  -- "Other" says nothing by itself.
  constraint reports_other_explained check (reason <> 'other' or details is not null),
  constraint reports_status check (status in ('pending', 'under_review', 'resolved', 'dismissed'))
);
-- One open report per person per thing.
create unique index reports_open_key on public.reports (reporter_id, target_type, target_id)
  where status in ('pending', 'under_review');
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index reports_status_idx on public.reports (status, created_at);
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_owner_idx on public.reports (target_owner_id);
create trigger reports_touch before update on public.reports
  for each row execute function public.touch_updated_at();

-- No foreign keys: the record outlives the people and content it's about.
create table public.moderation_actions (
  id bigint generated always as identity primary key,
  administrator_id uuid not null,
  administrator_username text not null,
  action text not null,
  target_type text not null,
  target_id uuid not null,
  target_owner_id uuid,
  target_label text,
  report_id uuid,
  reason text,
  note text,
  previous_state text,
  new_state text,
  created_at timestamptz not null default now(),
  constraint moderation_actions_note check (char_length(note) between 1 and 2000)
);
create index moderation_actions_target_idx
  on public.moderation_actions (target_type, target_id, id desc);

alter table public.administrators enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
revoke all on public.administrators, public.reports, public.moderation_actions
  from anon, authenticated;
-- The audit trail is append-only for the service role as well.
revoke all on public.moderation_actions from service_role;
grant select on public.moderation_actions to service_role;

-- What someone sees of their own reports: that they were received and looked
-- at, not what was decided.
create view public.own_reports with (security_barrier = true) as
select
  r.id,
  r.target_type,
  r.snapshot ->> 'label' as label,
  r.reason,
  r.details,
  case when r.status in ('resolved', 'dismissed') then 'reviewed' else r.status end as status,
  r.created_at
from public.reports r
where r.reporter_id = (select auth.uid());
revoke all on public.own_reports from anon, authenticated;
grant select on public.own_reports to authenticated;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

create function public.is_administrator()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.administrators a where a.user_id = (select auth.uid()));
$$;

create function private.require_administrator()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_administrator() then
    raise exception 'Only administrators can do that.' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

create function private.report_priority(p_reason text)
returns integer
language sql immutable set search_path = ''
as $$
  select case
    when p_reason in ('harassment', 'hate', 'sexual', 'dangerous', 'privacy') then 3
    when p_reason in ('impersonation', 'copyright') then 2
    else 1
  end;
$$;

-- The one place that reads reported things, and only the parts people publish.
-- `is_public` ignores who's asking; `state` is what the audit trail records.
create function private.target(p_type text, p_id uuid)
returns table (owner_id uuid, is_public boolean, state text, content jsonb)
language sql stable security definer set search_path = ''
as $$
  with found as (
    select p.user_id as owner_id, p.status, jsonb_build_object(
      'label', p.title, 'kind', p.type, 'caption', p.caption, 'description', p.description,
      'url', p.source_url, 'publication_id', p.id,
      'cover_id', (
        select m.id from public.publication_media m
        where m.publication_id = p.id order by m.created_at desc limit 1
      )
    ) as content
    from public.publications p where p_type = 'recommendation' and p.id = p_id
    union all
    select c.user_id, p.status, jsonb_build_object(
      'label', left(c.body, 80), 'body', c.body,
      'publication_id', p.id, 'publication_title', p.title
    )
    from public.recommendation_comments c
    join public.publications p on p.id = c.publication_id
    where p_type = 'comment' and c.id = p_id
    union all
    select g.user_id, g.status, jsonb_build_object(
      'label', g.title, 'description', g.description, 'slug', g.slug)
    from public.guides g where p_type = 'collection' and g.id = p_id
    union all
    select m.user_id, m.status, jsonb_build_object(
      'label', m.title, 'description', m.description, 'slug', m.slug,
      'destination', m.destination)
    from public.community_maps m where p_type = 'map' and m.id = p_id
    union all
    select pr.id, 'published', jsonb_build_object(
      'label', pr.display_name, 'description', pr.bio, 'url', pr.website,
      'avatar_path', pr.avatar_path)
    from public.profiles pr where p_type = 'profile' and pr.id = p_id
  )
  select
    f.owner_id,
    f.status = 'published' and owner.onboarded_at is not null and r.level is null
      and not exists (
        select 1 from public.moderation_restrictions s
        where s.target_type = 'profile' and s.target_id = f.owner_id and s.level = 'suspended'
      ),
    coalesce(r.level, case
      when p_type = 'profile' then 'active'
      when p_type = 'comment' then 'visible'
      else f.status
    end),
    f.content || jsonb_build_object(
      'author_username', owner.username, 'author_name', owner.display_name)
  from found f
  join public.profiles owner on owner.id = f.owner_id
  left join public.moderation_restrictions r on r.target_type = p_type and r.target_id = p_id;
$$;

create function private.log_action(
  p_action text, p_type text, p_id uuid, p_owner uuid, p_label text, p_report uuid,
  p_reason text, p_note text, p_from text, p_to text
)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.moderation_actions
    (administrator_id, administrator_username, action, target_type, target_id, target_owner_id,
     target_label, report_id, reason, note, previous_state, new_state)
  select me.id, me.username, p_action, p_type, p_id, p_owner, p_label, p_report, p_reason,
    nullif(btrim(p_note), ''), p_from, p_to
  from public.profiles me where me.id = (select auth.uid());
$$;

-- Owners always hear about decisions that affect them.
create function private.notify_moderation(
  p_owner uuid, p_event text, p_type text, p_label text
)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, kind, detail)
  values (p_owner, 'moderation',
    jsonb_build_object('event', p_event, 'target_type', p_type, 'label', p_label));
$$;

-- -----------------------------------------------------------------------------
-- Reporting
-- -----------------------------------------------------------------------------

-- Reports something public. Returns 'created', or 'duplicate' while an earlier
-- report by the same person about the same thing is still open.
create function public.submit_report(
  p_type text, p_id uuid, p_reason text, p_details text default null
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  target record;
begin
  if uid is null then
    raise exception 'Sign in to report something.' using errcode = '42501';
  end if;
  select * into target from private.target(p_type, p_id);
  if not found or not target.is_public then
    raise exception 'That isn''t available any more.' using errcode = 'P0002';
  end if;
  if target.owner_id = uid then
    raise exception 'You can''t report yourself.' using errcode = '22023';
  end if;

  -- One at a time per person, so the limits hold for simultaneous requests.
  perform pg_advisory_xact_lock(hashtextextended('report:' || uid::text, 0));
  if exists (
    select 1 from public.reports
    where reporter_id = uid and target_type = p_type and target_id = p_id
      and status in ('pending', 'under_review')
  ) then
    return 'duplicate';
  end if;
  if (
    select count(*) filter (where created_at > now() - interval '1 hour') >= 10 or count(*) >= 30
    from public.reports
    where reporter_id = uid and created_at > now() - interval '1 day'
  ) then
    raise exception 'You''ve sent a lot of reports. Please try again later.'
      using errcode = 'PT429';
  end if;

  insert into public.reports
    (reporter_id, target_type, target_id, target_owner_id, reason, details, snapshot)
  values (uid, p_type, p_id, target.owner_id, p_reason, nullif(btrim(p_details), ''),
    target.content);
  return 'created';
end;
$$;

-- Asks for another look at a restriction on something of yours. Once per restriction.
create function public.request_review(p_type text, p_id uuid, p_message text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.moderation_restrictions
  set appeal_message = btrim(p_message), appealed_at = now(), appeal_status = 'pending'
  where target_type = p_type and target_id = p_id and owner_id = (select auth.uid())
    and appeal_status is null;
  if not found then
    raise exception 'That can''t be reviewed again.' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Moderation: reading
-- -----------------------------------------------------------------------------

create function public.moderation_queue(
  p_status text default 'open',
  p_reason text default null,
  p_type text default null,
  p_sort text default 'priority',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid, target_type text, target_id uuid, reason text, details text, status text,
  priority integer, created_at timestamptz, label text, author_username text,
  open_reports bigint, restriction text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := private.require_administrator();
begin
  return query
  select
    r.id, r.target_type, r.target_id, r.reason, r.details, r.status,
    private.report_priority(r.reason), r.created_at,
    r.snapshot ->> 'label', r.snapshot ->> 'author_username',
    (
      select count(*) from public.reports o
      where o.target_type = r.target_type and o.target_id = r.target_id
        and o.status in ('pending', 'under_review')
    ),
    (
      select x.level from public.moderation_restrictions x
      where x.target_type = r.target_type and x.target_id = r.target_id
    )
  from public.reports r
  where r.target_owner_id is distinct from me
    and case p_status
      when 'open' then r.status in ('pending', 'under_review')
      when 'all' then true
      else r.status = p_status
    end
    and (p_reason is null or r.reason = p_reason)
    and (p_type is null or r.target_type = p_type)
  order by
    case when p_sort = 'priority' then private.report_priority(r.reason) end desc nulls last,
    case when p_sort = 'priority' then (
      select count(*) from public.reports o
      where o.target_type = r.target_type and o.target_id = r.target_id
        and o.status in ('pending', 'under_review')
    ) end desc nulls last,
    case when p_sort = 'newest' then r.created_at end desc nulls last,
    r.created_at, r.id
  limit least(greatest(coalesce(p_limit, 25), 1), 101)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
end;
$$;

-- Everything needed to decide on one report. `content` is the thing as it is
-- now, only while it's public or held by moderators: once its owner has taken
-- it down themselves it's private again, and the snapshot has to do.
create function public.moderation_report(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
  r public.reports;
  t record;
begin
  select * into r from public.reports where id = p_id and target_owner_id is distinct from me;
  if not found then
    raise exception 'That report isn''t available.' using errcode = 'P0002';
  end if;
  select * into t from private.target(r.target_type, r.target_id);
  return jsonb_build_object(
    'id', r.id, 'target_type', r.target_type, 'target_id', r.target_id, 'reason', r.reason,
    'details', r.details, 'status', r.status, 'created_at', r.created_at,
    'priority', private.report_priority(r.reason), 'snapshot', r.snapshot,
    'exists', t.owner_id is not null,
    'is_public', coalesce(t.is_public, false),
    'state', t.state,
    'content', case
      when t.is_public or t.state in ('under_review', 'removed', 'restricted', 'suspended')
        then t.content
    end,
    'owner_id', r.target_owner_id,
    'owner_username', (select username from public.profiles where id = r.target_owner_id),
    'owner_state', (
      select level from public.moderation_restrictions
      where target_type = 'profile' and target_id = r.target_owner_id
    ),
    'owner_is_administrator', exists (
      select 1 from public.administrators where user_id = r.target_owner_id
    ),
    'restriction', (
      select jsonb_build_object('level', x.level, 'reason', x.reason, 'message', x.message,
        'created_at', x.created_at, 'appeal_message', x.appeal_message,
        'appealed_at', x.appealed_at, 'appeal_status', x.appeal_status)
      from public.moderation_restrictions x
      where x.target_type = r.target_type and x.target_id = r.target_id
    ),
    'other_reports', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'reason', o.reason, 'details', o.details,
        'status', o.status, 'created_at', o.created_at) order by o.created_at desc)
      from (
        select * from public.reports o
        where o.target_type = r.target_type and o.target_id = r.target_id and o.id <> r.id
        order by o.created_at desc limit 50
      ) o
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'action', a.action,
        'target_type', a.target_type, 'administrator', a.administrator_username,
        'reason', a.reason, 'note', a.note, 'previous_state', a.previous_state,
        'new_state', a.new_state, 'created_at', a.created_at) order by a.id desc)
      from (
        select * from public.moderation_actions a
        where (a.target_type = r.target_type and a.target_id = r.target_id)
          or (a.target_type = 'profile' and a.target_id = r.target_owner_id)
        order by a.id desc limit 50
      ) a
    ), '[]'::jsonb)
  );
end;
$$;

-- Restrictions whose owner asked for another look, oldest first.
create function public.moderation_reviews(p_limit integer default 25, p_offset integer default 0)
returns table (
  target_type text, target_id uuid, level text, reason text, message text, label text,
  owner_username text, created_at timestamptz, appeal_message text, appealed_at timestamptz,
  content jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := private.require_administrator();
begin
  return query
  select x.target_type, x.target_id, x.level, x.reason, x.message, x.label, p.username,
    x.created_at, x.appeal_message, x.appealed_at, t.content
  from public.moderation_restrictions x
  join public.profiles p on p.id = x.owner_id
  left join lateral private.target(x.target_type, x.target_id) t on true
  where x.appeal_status = 'pending' and x.owner_id <> me
  order by x.appealed_at, x.target_id
  limit least(greatest(coalesce(p_limit, 25), 1), 101)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
end;
$$;

create function public.moderation_history(p_before bigint default null, p_limit integer default 50)
returns setof public.moderation_actions
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
begin
  return query
  select a.* from public.moderation_actions a
  where a.target_owner_id is distinct from me and (p_before is null or a.id < p_before)
  order by a.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 101);
end;
$$;

create function public.moderation_counts()
returns table (open_reports bigint, reviews bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
begin
  return query select
    (select count(*) from public.reports r
      where r.status in ('pending', 'under_review') and r.target_owner_id is distinct from me),
    (select count(*) from public.moderation_restrictions x
      where x.appeal_status = 'pending' and x.owner_id <> me);
end;
$$;

-- -----------------------------------------------------------------------------
-- Moderation: deciding
-- -----------------------------------------------------------------------------

-- Moves a report along and/or records an internal note on it.
create function public.moderate_report(
  p_id uuid, p_status text default null, p_note text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
  r public.reports;
begin
  select * into r from public.reports
  where id = p_id and target_owner_id is distinct from me for update;
  if not found then
    raise exception 'That report isn''t available.' using errcode = 'P0002';
  end if;
  if p_status is null and nullif(btrim(p_note), '') is null then
    raise exception 'Write a note first.' using errcode = '22023';
  end if;
  if p_status = r.status then
    raise exception 'Someone already did that.' using errcode = 'PT409';
  end if;
  if p_status in ('pending', 'under_review') and r.status in ('resolved', 'dismissed')
    and exists (
      select 1 from public.reports o
      where o.reporter_id = r.reporter_id and o.target_type = r.target_type
        and o.target_id = r.target_id and o.id <> r.id
        and o.status in ('pending', 'under_review')
    ) then
    raise exception 'There''s a newer open report about this.' using errcode = 'PT409';
  end if;
  if p_status is not null then
    update public.reports set status = p_status where id = p_id;
  end if;
  perform private.log_action(
    case when p_status is null then 'note' else 'report_' || p_status end,
    r.target_type, r.target_id, r.target_owner_id, r.snapshot ->> 'label', r.id, null, p_note,
    case when p_status is not null then r.status end, p_status);
end;
$$;

-- Restricts something public, changes an existing restriction, or lifts it.
-- Levels: 'under_review' or 'removed' for content, 'restricted' or 'suspended'
-- for accounts, 'none' to lift. `p_from` is the state the moderator was looking
-- at, so two people can't unknowingly overrule each other. With a report, a
-- final decision closes every open report about the same thing.
create function public.moderate_target(
  p_type text, p_id uuid, p_level text, p_from text, p_reason text,
  p_message text default null, p_note text default null, p_report uuid default null
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
  t record;
  held public.moderation_restrictions;
  is_live boolean;
  result text;
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'dangerous',
    'impersonation', 'privacy', 'copyright', 'other') then
    raise exception 'Choose a reason.' using errcode = '22023';
  end if;
  if p_level is distinct from 'none' and not coalesce(
    case when p_type = 'profile' then p_level in ('restricted', 'suspended')
      else p_level in ('under_review', 'removed') end, false) then
    raise exception 'That action doesn''t apply here.' using errcode = '22023';
  end if;

  -- One decision at a time about the same thing, and no edits in between.
  perform pg_advisory_xact_lock(hashtextextended('moderate:' || p_type || p_id::text, 0));
  if p_type = 'recommendation' then
    perform 1 from public.publications where id = p_id for update;
  elsif p_type = 'collection' then
    perform 1 from public.guides where id = p_id for update;
  elsif p_type = 'map' then
    perform 1 from public.community_maps where id = p_id for update;
  end if;

  select * into t from private.target(p_type, p_id);
  if not found then
    raise exception 'That no longer exists.' using errcode = 'P0002';
  end if;
  if t.owner_id = me then
    raise exception 'You can''t moderate your own content.' using errcode = '42501';
  end if;
  if p_type = 'profile' and p_level <> 'none'
    and exists (select 1 from public.administrators where user_id = p_id) then
    raise exception 'Administrators can''t restrict each other.' using errcode = '42501';
  end if;
  if t.state is distinct from p_from or t.state = p_level then
    raise exception 'This has changed since you opened it.' using errcode = 'PT409';
  end if;
  if p_report is not null and not exists (
    select 1 from public.reports r
    where r.id = p_report
      and ((r.target_type = p_type and r.target_id = p_id)
        or (p_type = 'profile' and r.target_owner_id = p_id))
  ) then
    raise exception 'That report is about something else.' using errcode = '22023';
  end if;

  select * into held from public.moderation_restrictions
  where target_type = p_type and target_id = p_id;

  perform set_config('keepsake.moderating', 'on', true);
  if p_level = 'none' then
    if held.target_id is null then
      raise exception 'There''s nothing to lift.' using errcode = 'PT409';
    end if;
    delete from public.moderation_restrictions where target_type = p_type and target_id = p_id;
    if held.was_published then
      -- A collection or map whose entries are all gone can't be published;
      -- it stays with its owner, unpublished.
      begin
        if p_type = 'recommendation' then
          update public.publications set status = 'published' where id = p_id;
        elsif p_type = 'collection' then
          update public.guides set status = 'published' where id = p_id;
        elsif p_type = 'map' then
          update public.community_maps set status = 'published' where id = p_id;
        end if;
      exception when check_violation then
        null;
      end;
    end if;
  else
    is_live := t.is_public or (t.state = 'published' and p_type <> 'profile');
    -- What an owner has already taken down is private, so it can only be
    -- restricted because someone reported it while it was public.
    if held.target_id is null and not is_live and p_type <> 'profile'
      and not exists (
        select 1 from public.reports r where r.target_type = p_type and r.target_id = p_id
      ) then
      raise exception 'That isn''t public.' using errcode = 'P0002';
    end if;
    insert into public.moderation_restrictions
      (target_type, target_id, owner_id, level, reason, message, label, was_published)
    values (p_type, p_id, t.owner_id, p_level, p_reason, nullif(btrim(p_message), ''),
      coalesce(nullif(t.content ->> 'label', ''), 'Untitled'), is_live)
    on conflict (target_type, target_id) do update set
      level = excluded.level, reason = excluded.reason, message = excluded.message,
      created_at = now(), appeal_message = null, appealed_at = null, appeal_status = null;
    if p_type = 'recommendation' then
      update public.publications set status = 'unpublished' where id = p_id and status = 'published';
    elsif p_type = 'collection' then
      update public.guides set status = 'unpublished' where id = p_id and status = 'published';
    elsif p_type = 'map' then
      update public.community_maps set status = 'unpublished'
      where id = p_id and status = 'published';
    end if;
  end if;
  perform set_config('keepsake.moderating', '', true);

  select state into result from private.target(p_type, p_id);
  perform private.log_action(case when p_level = 'none' then 'lifted' else p_level end,
    p_type, p_id, t.owner_id, t.content ->> 'label', p_report, p_reason, p_note, t.state, result);
  perform private.notify_moderation(t.owner_id, case when p_level = 'none' then 'lifted' else p_level end,
    p_type, t.content ->> 'label');

  if p_report is not null then
    update public.reports r
    set status = case when p_level = 'under_review' then 'under_review' else 'resolved' end
    from public.reports chosen
    where chosen.id = p_report and r.target_type = chosen.target_type
      and r.target_id = chosen.target_id
      and r.status in ('pending', 'under_review')
      and p_level <> 'none';
  end if;
  return result;
end;
$$;

-- Answers a review request with "no change". Lifting the restriction is the "yes".
create function public.decline_review(p_type text, p_id uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
  held public.moderation_restrictions;
begin
  update public.moderation_restrictions set appeal_status = 'declined'
  where target_type = p_type and target_id = p_id and appeal_status = 'pending' and owner_id <> me
  returning * into held;
  if not found then
    raise exception 'That request was already answered.' using errcode = 'PT409';
  end if;
  perform private.log_action('review_declined', p_type, p_id, held.owner_id, held.label, null,
    held.reason, p_note, held.level, held.level);
  perform private.notify_moderation(held.owner_id, 'review_declined', p_type, held.label);
end;
$$;

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------

revoke all on function private.require_administrator(), private.report_priority(text),
  private.target(text, uuid), private.notify_moderation(uuid, text, text, text),
  private.log_action(text, text, uuid, uuid, text, uuid, text, text, text, text) from public;

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'is_administrator', 'submit_report', 'request_review', 'moderation_queue',
      'moderation_report', 'moderation_reviews', 'moderation_history', 'moderation_counts',
      'moderate_report', 'moderate_target', 'decline_review')
  loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;
