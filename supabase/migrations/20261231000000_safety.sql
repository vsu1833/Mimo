-- Stage 16 (1 of 3): blocking, content and account restrictions, and safety
-- preferences.
--
-- Two ideas do most of the work:
--
-- 1. `private.hidden_people()` lists everyone whose content the current viewer
--    must not see: people they blocked, people who blocked them, and suspended
--    accounts. Every public view and discovery function already checked for a
--    finished profile; that same check now also leaves these people out, so a
--    new route can't forget it. Signed-out visitors only lose suspended people.
-- 2. Restricted content is always also unpublished, so everything that asks for
--    `status = 'published'` leaves it out. A trigger stops the owner publishing
--    it again until the restriction is lifted. Comments have no status, so the
--    two places that read them check for a restriction directly.
--
-- The `private` schema isn't exposed by the API. Its functions can be used by
-- views and policies but not called by clients, so nobody can ask who blocked
-- them. Nothing here deletes content or touches private library items.
--
-- To undo locally, undo 20261231020000 and 20261231010000 first, then:
--   drop trigger moderation_guard on public.publications, public.guides, public.community_maps
--     (one statement each; same for forget_restriction, also on recommendation_comments);
--   drop trigger follows_before_insert on public.follows;
--   drop trigger recommendation_comments_rate_limit on public.recommendation_comments;
--   drop policy "Restricted accounts can't add publication media" on public.publication_media;
--   re-create the policy "Completed profiles are public" (20261219000000_profiles.sql),
--   and the functions and views changed under "Leave hidden people out" from the
--   migrations that define them;
--   drop view public.own_blocks, public.own_restrictions;
--   drop function public.set_user_blocked;
--   drop table public.user_blocks, public.moderation_restrictions, public.user_preferences;
--   drop schema private cascade;

create schema private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint user_blocks_pkey primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

comment on table public.user_blocks is
  'Who blocked whom. Never readable directly: people see their own list through own_blocks.';

-- What moderators have limited. One row per piece of content or account; the
-- row existing is the restriction, and deleting it lifts it.
create table public.moderation_restrictions (
  target_type text not null,
  target_id uuid not null,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  level text not null,
  reason text not null,
  -- Shown to the owner.
  message text,
  -- What the owner knows it as, kept in case they rename it.
  label text not null,
  -- Whether lifting the restriction should publish it again.
  was_published boolean not null default false,
  created_at timestamptz not null default now(),
  appeal_message text,
  appealed_at timestamptz,
  appeal_status text,
  constraint moderation_restrictions_pkey primary key (target_type, target_id),
  constraint moderation_restrictions_type
    check (target_type in ('recommendation', 'comment', 'collection', 'map', 'profile')),
  constraint moderation_restrictions_level check (
    case when target_type = 'profile'
      then level in ('restricted', 'suspended')
      else level in ('under_review', 'removed')
    end
  ),
  constraint moderation_restrictions_message check (char_length(message) between 1 and 500),
  constraint moderation_restrictions_appeal check (
    (appeal_message is null) = (appealed_at is null)
    and (appeal_message is null) = (appeal_status is null)
    and char_length(appeal_message) between 1 and 1000
    and appeal_status in ('pending', 'declined')
  )
);
create index moderation_restrictions_owner_idx on public.moderation_restrictions (owner_id);
create index moderation_restrictions_suspended_idx on public.moderation_restrictions (target_id)
  where target_type = 'profile' and level = 'suspended';
create index moderation_restrictions_appeals_idx on public.moderation_restrictions (appealed_at)
  where appeal_status = 'pending';

-- Everything is on unless someone turns it off, and a missing row means just that.
create table public.user_preferences (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  notify_followers boolean not null default true,
  notify_likes boolean not null default true,
  notify_comments boolean not null default true,
  suggest_profile boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger user_preferences_touch before update on public.user_preferences
  for each row execute function public.touch_updated_at();

alter table public.user_blocks enable row level security;
alter table public.moderation_restrictions enable row level security;
alter table public.user_preferences enable row level security;

revoke all on public.user_blocks, public.moderation_restrictions, public.user_preferences
  from anon, authenticated;
grant select on public.user_preferences to authenticated;
grant insert (notify_followers, notify_likes, notify_comments, suggest_profile)
  on public.user_preferences to authenticated;
grant update (notify_followers, notify_likes, notify_comments, suggest_profile)
  on public.user_preferences to authenticated;

create policy "People see their own preferences" on public.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People set their own preferences" on public.user_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "People change their own preferences" on public.user_preferences
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Rules
-- -----------------------------------------------------------------------------

create function private.hidden_people()
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(h.id), '{}'::uuid[])
  from (
    select b.blocked_id as id from public.user_blocks b where b.blocker_id = (select auth.uid())
    union
    select b.blocker_id from public.user_blocks b where b.blocked_id = (select auth.uid())
    union
    select r.target_id from public.moderation_restrictions r
    where r.target_type = 'profile' and r.level = 'suspended'
  ) h;
$$;

-- Whether either person blocked the other.
create function private.blocked_between(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks x
    where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a)
  );
$$;

-- Whether the signed-in person may follow, like, comment and publish.
create function private.may_participate()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.moderation_restrictions r
    where r.target_type = 'profile' and r.target_id = (select auth.uid())
  );
$$;

revoke all on function private.hidden_people(), private.blocked_between(uuid, uuid),
  private.may_participate() from public;
grant execute on function private.hidden_people() to anon, authenticated;
grant execute on function private.may_participate() to authenticated;

create or replace function public.can_follow(target uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and target is not null
    and target <> (select auth.uid())
    and private.may_participate()
    and target <> all ((select private.hidden_people())::uuid[])
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and onboarded_at is not null
    )
    and exists (
      select 1 from public.profiles
      where id = target and onboarded_at is not null
    );
$$;

create or replace function public.can_interact(p_publication uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.may_participate()
    and exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid()) and me.onboarded_at is not null
    )
    and exists (
      select 1
      from public.publications p
      join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
        and author.id <> all ((select private.hidden_people())::uuid[])
      where p.id = p_publication and p.status = 'published'
    );
$$;

-- -----------------------------------------------------------------------------
-- Blocking
-- -----------------------------------------------------------------------------

-- Blocks or unblocks someone by username. Idempotent. Blocking ends follows in
-- both directions; unblocking doesn't bring them back. Naming someone who
-- already blocked you works like any other name, so it reveals nothing.
create function public.set_user_blocked(p_username text, p_blocked boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  other uuid;
begin
  if uid is null then
    raise exception 'Sign in to block people.' using errcode = '42501';
  end if;
  select id into other from public.profiles where username = lower(btrim(p_username));
  if other is null then
    raise exception 'That profile isn''t available.' using errcode = 'P0002';
  end if;
  if other = uid then
    raise exception 'You can''t block yourself.' using errcode = '22023';
  end if;
  if not coalesce(p_blocked, false) then
    delete from public.user_blocks where blocker_id = uid and blocked_id = other;
    return false;
  end if;
  if (select count(*) from public.user_blocks where blocker_id = uid) >= 2000 then
    raise exception 'You''ve reached the limit of blocked people.' using errcode = '22023';
  end if;

  -- The same lock as a new follow, so one can't slip in at the same moment.
  perform pg_advisory_xact_lock(hashtextextended(
    'pair:' || least(uid, other)::text || greatest(uid, other)::text, 0));
  insert into public.user_blocks (blocker_id, blocked_id) values (uid, other)
  on conflict do nothing;
  delete from public.follows
  where (follower_id = uid and followed_id = other) or (follower_id = other and followed_id = uid);
  return true;
end;
$$;

revoke all on function public.set_user_blocked(text, boolean) from public, anon;
grant execute on function public.set_user_blocked(text, boolean) to authenticated;

create view public.own_blocks with (security_barrier = true) as
select p.username, p.display_name, p.avatar_path, b.created_at
from public.user_blocks b
join public.profiles p on p.id = b.blocked_id
where b.blocker_id = (select auth.uid());

create view public.own_restrictions with (security_barrier = true) as
select
  r.target_type, r.target_id, r.level, r.reason, r.message, r.label, r.created_at,
  r.appeal_message, r.appealed_at, r.appeal_status
from public.moderation_restrictions r
where r.owner_id = (select auth.uid());

revoke all on public.own_blocks, public.own_restrictions from anon, authenticated;
grant select on public.own_blocks, public.own_restrictions to authenticated;

-- Refuses follows between blocked people even when the block and the follow
-- arrive together, and stops mass following.
create function private.follows_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(
    'pair:' || least(new.follower_id, new.followed_id)::text
      || greatest(new.follower_id, new.followed_id)::text, 0));
  if private.blocked_between(new.follower_id, new.followed_id) then
    -- Worded exactly like any other refusal, so it doesn't reveal a block.
    raise exception 'new row violates row-level security policy for table "follows"'
      using errcode = '42501';
  end if;
  if (
    select count(*) from public.follows
    where follower_id = new.follower_id and created_at > now() - interval '1 hour'
  ) >= 200 then
    raise exception 'You''re following people too quickly.' using errcode = 'PT429';
  end if;
  return new;
end;
$$;
create trigger follows_before_insert before insert on public.follows
  for each row execute function private.follows_before_insert();

create function private.recommendation_comments_rate_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (
    select count(*) filter (where created_at > now() - interval '1 minute') >= 20
      or count(*) >= 200
    from public.recommendation_comments
    where user_id = new.user_id and created_at > now() - interval '1 hour'
  ) then
    raise exception 'You''re commenting too quickly.' using errcode = 'PT429';
  end if;
  return new;
end;
$$;
create trigger recommendation_comments_rate_limit before insert on public.recommendation_comments
  for each row execute function private.recommendation_comments_rate_limit();

-- -----------------------------------------------------------------------------
-- Restricted content stays down, and restricted accounts can't publish
-- -----------------------------------------------------------------------------

-- TG_ARGV[0] is the kind of content. Moderators' own changes set
-- `keepsake.moderating` for their transaction; clients can't set it.
create function private.moderation_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  -- Not a change to what people see: links to private rows, positions, and
  -- generated columns (which aren't computed yet here).
  ignored text[] := array['item_id', 'collection_id', 'featured_position', 'updated_at',
    'published_at', 'search_text', 'topics', 'interests', 'destination_keys', 'slug'];
begin
  if new.status <> 'published' or current_setting('keepsake.moderating', true) = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'published'
    and to_jsonb(new) - ignored = to_jsonb(old) - ignored then
    return new;
  end if;
  if exists (
    select 1 from public.moderation_restrictions r
    where r.target_type = tg_argv[0] and r.target_id = new.id
  ) then
    raise exception 'Moderators have taken this down.'
      using errcode = 'check_violation', hint = 'moderated';
  end if;
  if exists (
    select 1 from public.moderation_restrictions r
    where r.target_type = 'profile' and r.target_id = new.user_id
  ) then
    raise exception 'Your account can''t publish right now.'
      using errcode = 'check_violation', hint = 'restricted';
  end if;
  return new;
end;
$$;
create trigger moderation_guard before insert or update on public.publications
  for each row execute function private.moderation_guard('recommendation');
create trigger moderation_guard before insert or update on public.guides
  for each row execute function private.moderation_guard('collection');
create trigger moderation_guard before insert or update on public.community_maps
  for each row execute function private.moderation_guard('map');

create policy "Restricted accounts can't add publication media" on public.publication_media
  as restrictive for insert to authenticated with check (private.may_participate());

-- When the owner deletes restricted content, there's nothing left to restrict.
create function private.forget_restriction()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.moderation_restrictions
  where target_type = tg_argv[0] and target_id = old.id;
  return null;
end;
$$;
create trigger forget_restriction after delete on public.publications
  for each row execute function private.forget_restriction('recommendation');
create trigger forget_restriction after delete on public.guides
  for each row execute function private.forget_restriction('collection');
create trigger forget_restriction after delete on public.community_maps
  for each row execute function private.forget_restriction('map');
create trigger forget_restriction after delete on public.recommendation_comments
  for each row execute function private.forget_restriction('comment');

revoke all on function private.follows_before_insert(), private.moderation_guard(),
  private.recommendation_comments_rate_limit(), private.forget_restriction() from public;

-- -----------------------------------------------------------------------------
-- Leave hidden people out
-- -----------------------------------------------------------------------------

-- Every public read already joins a profile and checks that it's finished:
--   <alias>.onboarded_at is not null
-- This adds the hidden-people check next to each one, in place, keeping the
-- rest of each definition, its options and its grants as they are. Any
-- definition that doesn't contain what's expected stops the migration.
do $$
declare
  finished constant text := '(\w+)\.onboarded_at is not null';
  finished_and_shown constant text :=
    '\1.onboarded_at is not null and \1.id <> all ((select private.hidden_people())::uuid[])';
  not_moderated constant text :=
    'not exists (select 1 from public.moderation_restrictions x'
    || ' where x.target_type = ''comment'' and x.target_id = c.id)';
  -- Comments from someone the recommendation's owner blocked are hidden for
  -- everyone while the block lasts, since the owner can no longer see them.
  not_blocked_by_owner constant text :=
    'not exists (select 1 from public.user_blocks x'
    || ' where x.blocker_id = p.user_id and x.blocked_id = c.user_id)';
  name text;
  before text;
  after text;
  options text;
begin
  -- Fully qualified names in the definitions read below.
  set local search_path = '';

  foreach name in array array[
    'discover_facets', 'discover_guides', 'discover_map_facets', 'discover_maps',
    'discoverable_publications', 'guide_cover_file', 'guide_cover_is_public', 'map_cover_file',
    'map_cover_is_public', 'profile_connections', 'publication_media_file',
    'publication_media_is_public', 'related_to_recommendation', 'search_places'
  ] loop
    select pg_get_functiondef(p.oid) into strict before
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = name;
    after := regexp_replace(before, finished, finished_and_shown, 'g');
    if after = before then
      raise exception 'Nothing to change in function %', name;
    end if;
    execute after;
  end loop;

  -- People can opt out of being suggested; a search for them still works.
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'discover_profiles';
  after := replace(before, 'where pp.id is distinct from v.id',
    'where pp.id is distinct from v.id
      and (
        s.term is not null
        or not exists (
          select 1 from public.user_preferences u
          where u.user_id = pp.id and not u.suggest_profile
        )
      )');
  if after = before then
    raise exception 'Nothing to change in discover_profiles';
  end if;
  execute after;

  -- Comments taken down by moderators don't count towards what's popular.
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'rank_recommendations';
  after := regexp_replace(before, '(where )(c\.created_at)', '\1' || not_moderated || ' and \2', 'g');
  if (select count(*) from regexp_matches(after, 'moderation_restrictions', 'g')) <> 2 then
    raise exception 'rank_recommendations isn''t as expected';
  end if;
  execute after;

  foreach name in array array[
    'public_recommendations', 'public_comments', 'public_profiles',
    'public_guides', 'public_guide_sections', 'public_guide_entries',
    'public_maps', 'public_map_groups', 'public_map_entries'
  ] loop
    select rtrim(pg_get_viewdef(c.oid), '; '), array_to_string(c.reloptions, ', ')
    into strict before, options
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = name;
    after := regexp_replace(before, finished, finished_and_shown, 'gi');
    if name = 'public_profiles' then
      after := regexp_replace(after, 'where \(onboarded_at is not null\)',
        'where onboarded_at is not null and id <> all ((select private.hidden_people())::uuid[])',
        'i');
      if position('hidden_people' in split_part(after, 'recommendations_count', 2)) = 0 then
        raise exception 'public_profiles isn''t as expected';
      end if;
    elsif name = 'public_recommendations' then
      after := regexp_replace(after, 'where \(c\.publication_id = p\.id\)',
        'where c.publication_id = p.id and ' || not_moderated || ' and ' || not_blocked_by_owner,
        'i');
      if position('user_blocks' in after) = 0 then
        raise exception 'public_recommendations isn''t as expected';
      end if;
    elsif name = 'public_comments' then
      after := after || ' where ' || not_moderated || ' and ' || not_blocked_by_owner;
    end if;
    if after = before or options is null then
      raise exception 'Nothing to change in view %', name;
    end if;
    execute format('create or replace view public.%I with (%s) as %s', name, options, after);
  end loop;
end;
$$;

-- Profiles are also read directly.
drop policy "Completed profiles are public" on public.profiles;
create policy "Completed profiles are public" on public.profiles
  for select to anon, authenticated
  using (
    onboarded_at is not null and id <> all ((select private.hidden_people())::uuid[])
  );

-- Publishing dates survive a moderator lifting a restriction.
create or replace function public.publications_before_write()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'published'
    and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not exists (
      select 1 from public.profiles
      where id = new.user_id and onboarded_at is not null
    ) then
      raise exception 'Finish setting up your profile before publishing.'
        using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and current_setting('keepsake.moderating', true) = 'on' then
      new.published_at = coalesce(old.published_at, now());
    else
      new.published_at = now();
    end if;
  elsif tg_op = 'UPDATE' then
    new.published_at = old.published_at;
  else
    new.published_at = null;
  end if;
  return new;
end;
$$;
