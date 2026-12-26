-- =============================================================================
-- Fixes from the platform audit
-- =============================================================================
-- 1. Likes and comments by suspended or blocked accounts no longer count.
-- 2. A recommendation moderators restore goes back to its Taste Board place.
-- 3. Accounts moderators limited can't change what their profile shows.
-- 4. Profile images are served only while the profile can be seen.
-- 5. Moderators can't handle something they reported themselves.
-- 6. Limited accounts can't share a place's location.
-- 7. Dates in smart collections have to exist.
-- Nothing here deletes or rewrites existing rows.

-- -----------------------------------------------------------------------------
-- 1. Whose likes and comments count
-- -----------------------------------------------------------------------------

-- The same for every viewer, so a total never hints at who blocked whom: the
-- account is finished and not suspended, and there's no block between it and
-- the recommendation's owner. The rows stay, and count again if that ends.
create view private.counted_likes as
select l.publication_id, l.user_id, l.created_at
from public.recommendation_likes l
join public.publications p on p.id = l.publication_id
join public.profiles liker on liker.id = l.user_id and liker.onboarded_at is not null
where not exists (
    select 1 from public.moderation_restrictions x
    where x.target_type = 'profile' and x.target_id = l.user_id and x.level = 'suspended'
  )
  and not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = p.user_id and b.blocked_id = l.user_id)
      or (b.blocker_id = l.user_id and b.blocked_id = p.user_id)
  );

create view private.counted_comments as
select c.id, c.publication_id, c.user_id, c.created_at
from public.recommendation_comments c
join public.publications p on p.id = c.publication_id
join public.profiles commenter on commenter.id = c.user_id and commenter.onboarded_at is not null
where not exists (
    select 1 from public.moderation_restrictions x
    where (x.target_type = 'comment' and x.target_id = c.id)
      or (x.target_type = 'profile' and x.target_id = c.user_id and x.level = 'suspended')
  )
  and not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = p.user_id and b.blocked_id = c.user_id)
      or (b.blocker_id = c.user_id and b.blocked_id = p.user_id)
  );

revoke all on private.counted_likes, private.counted_comments from public, anon, authenticated;

do $$
declare
  name text;
  before text;
  after text;
  options text;
begin
  -- Rankings. What a viewer likes themselves ("taste", "mine") stays as it is.
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'rank_recommendations';
  after := regexp_replace(before,
    'from public\.recommendation_likes l(\s+where l\.(created_at|publication_id))',
    'from private.counted_likes l\1', 'g');
  after := regexp_replace(after,
    'from public\.recommendation_comments c\s+where not exists \(select 1 from public\.moderation_restrictions x where x\.target_type = ''comment'' and x\.target_id = c\.id\) and',
    'from private.counted_comments c where', 'g');
  if (select count(*) from regexp_matches(after, 'private\.counted_likes', 'g')) <> 4
    or (select count(*) from regexp_matches(after, 'private\.counted_comments', 'g')) <> 2 then
    raise exception 'rank_recommendations isn''t as expected';
  end if;
  execute after;

  foreach name in array array['discover_guides', 'related_to_recommendation', 'explore_sections'] loop
    select pg_get_functiondef(p.oid) into strict before
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = name;
    after := replace(before, 'from public.recommendation_likes l', 'from private.counted_likes l');
    if (select count(*) from regexp_matches(after, 'private\.counted_likes', 'g')) <> 1 then
      raise exception '% isn''t as expected', name;
    end if;
    execute after;
  end loop;

  -- The totals people see.
  select rtrim(pg_get_viewdef(c.oid), '; '), array_to_string(c.reloptions, ', ')
  into strict before, options
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relname = 'public_recommendations';
  after := regexp_replace(before, 'from (public\.)?recommendation_likes l',
    'from private.counted_likes l', 'i');
  if after = before or options is null then
    raise exception 'public_recommendations isn''t as expected';
  end if;
  execute format('create or replace view public.public_recommendations with (%s) as %s',
    options, after);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Taste Board places survive a moderator lifting a restriction
-- -----------------------------------------------------------------------------

alter table public.moderation_restrictions
  add column board_position smallint
    constraint moderation_restrictions_board_position
      check (board_position is null or board_position between 1 and 12);
comment on column public.moderation_restrictions.board_position is
  'Where a recommendation was on its owner''s Taste Board when it was taken down.';

-- Puts it back where it was, or as near as today's board allows. A board that
-- filled up in the meantime is the owner's choice and stays as it is.
create function private.return_to_board(p_owner uuid, p_id uuid, p_position integer)
returns void
language plpgsql set search_path = ''
as $$
declare
  board uuid[];
begin
  perform 1 from public.publications where user_id = p_owner for update;
  select coalesce(array_agg(id order by featured_position), '{}') into board
  from public.publications
  where user_id = p_owner and featured_position is not null;
  if p_position is null or cardinality(board) >= 12 or p_id = any (board)
    or not exists (
      select 1 from public.publications
      where id = p_id and user_id = p_owner and status = 'published'
    ) then
    return;
  end if;
  board := board[:p_position - 1] || p_id || board[p_position:];
  update public.publications set featured_position = null
  where user_id = p_owner and featured_position is not null;
  update public.publications p set featured_position = entry.ord
  from unnest(board) with ordinality as entry(id, ord)
  where p.id = entry.id and p.user_id = p_owner;
end;
$$;
revoke all on function private.return_to_board(uuid, uuid, integer)
  from public, anon, authenticated, service_role;

do $$
declare
  before text;
  after text;
begin
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'moderate_target';

  after := replace(before,
    'level, reason, message, label, was_published)',
    'level, reason, message, label, was_published, board_position)');
  after := replace(after,
    'coalesce(nullif(t.content ->> ''label'', ''''), ''Untitled''), is_live)',
    'coalesce(nullif(t.content ->> ''label'', ''''), ''Untitled''), is_live,
      case when p_type = ''recommendation'' then
        (select featured_position from public.publications where id = p_id) end)');
  after := replace(after,
    'update public.publications set status = ''published'' where id = p_id;',
    'update public.publications set status = ''published'' where id = p_id;
          perform private.return_to_board(t.owner_id, p_id, held.board_position);');

  -- 5. The person who reported something isn't the one who decides about it.
  after := replace(after,
    'if p_type = ''profile'' and p_level <> ''none''
    and exists',
    'if exists (
    select 1 from public.reports r
    where r.reporter_id = me and r.target_type = p_type and r.target_id = p_id
      and r.status in (''pending'', ''under_review'')
  ) then
    raise exception ''You reported this, so another administrator has to decide.''
      using errcode = ''42501'';
  end if;
  if p_type = ''profile'' and p_level <> ''none''
    and exists');
  after := replace(after, 'where r.id = p_report
      and ((', 'where r.id = p_report and r.reporter_id is distinct from me
      and ((');
  if (select count(*) from regexp_matches(after, 'board_position', 'g')) <> 2
    or position('return_to_board' in after) = 0
    or position('another administrator has to decide' in after) = 0
    or position('p_report and r.reporter_id is distinct from me' in after) = 0 then
    raise exception 'moderate_target isn''t as expected';
  end if;
  execute after;

  -- Their own reports aren't in a moderator's queue, counts or detail pages.
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'moderate_report';
  after := replace(before, 'target_owner_id is distinct from me for update',
    'target_owner_id is distinct from me
    and reporter_id is distinct from me for update');
  if after = before then raise exception 'moderate_report isn''t as expected'; end if;
  execute after;

  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'moderation_report';
  after := replace(before, 'target_owner_id is distinct from me;',
    'target_owner_id is distinct from me
    and reporter_id is distinct from me;');
  if after = before then raise exception 'moderation_report isn''t as expected'; end if;
  execute after;

  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'moderation_queue';
  after := replace(before, 'where r.target_owner_id is distinct from me',
    'where r.target_owner_id is distinct from me and r.reporter_id is distinct from me');
  if after = before then raise exception 'moderation_queue isn''t as expected'; end if;
  execute after;

  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'moderation_counts';
  after := replace(before, 'r.target_owner_id is distinct from me)',
    'r.target_owner_id is distinct from me
        and r.reporter_id is distinct from me)');
  if after = before then raise exception 'moderation_counts isn''t as expected'; end if;
  execute after;

  -- 6. Sharing a location makes something public, like publishing does.
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'share_place_location';
  after := replace(before, 'if not exists (
    select 1 from public.publications',
    'if not private.may_participate() then
    raise exception ''Your account can''''t publish right now.''
      using errcode = ''check_violation'', hint = ''restricted'';
  end if;
  if not exists (
    select 1 from public.publications');
  if after = before then raise exception 'share_place_location isn''t as expected'; end if;
  execute after;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Profiles of accounts moderators limited
-- -----------------------------------------------------------------------------

-- They can take things off their profile, not put new things on it.
create function private.profile_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Only what the person does themselves, not maintenance by an operator.
  if (select auth.uid()) = new.id and (
      new.username <> old.username
      or new.display_name <> old.display_name
      or (new.bio is not null and new.bio is distinct from old.bio)
      or (new.location is not null and new.location is distinct from old.location)
      or (new.website is not null and new.website is distinct from old.website)
      or (new.avatar_path is not null and new.avatar_path is distinct from old.avatar_path)
      or (new.cover_path is not null and new.cover_path is distinct from old.cover_path)
      or not new.social_links <@ old.social_links
    )
    and exists (
      select 1 from public.moderation_restrictions r
      where r.target_type = 'profile' and r.target_id = new.id
    ) then
    raise exception 'Your account can''t change its public profile right now.'
      using errcode = 'check_violation', hint = 'restricted';
  end if;
  return new;
end;
$$;
revoke all on function private.profile_guard() from public, anon, authenticated, service_role;
create trigger profiles_moderation_guard
  before update on public.profiles
  for each row execute function private.profile_guard();

-- -----------------------------------------------------------------------------
-- 4. Profile images follow the profile
-- -----------------------------------------------------------------------------

-- In use by a profile people can see. (Blocking isn't considered: a profile
-- can always be opened signed out.)
create function private.profile_image_shown(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id::text = split_part(p_name, '/', 1)
      and p_name in (p.avatar_path, p.cover_path)
      and p.onboarded_at is not null
      and not exists (
        select 1 from public.moderation_restrictions r
        where r.target_type = 'profile' and r.target_id = p.id and r.level = 'suspended'
      )
  );
$$;
revoke all on function private.profile_image_shown(text) from public, service_role;
grant execute on function private.profile_image_shown(text) to anon, authenticated;

update storage.buckets set public = false where id = 'profile-images';

create policy "Images of visible profiles can be read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'profile-images' and (select private.profile_image_shown(name)));

-- A limited account can't put new images there either, or change one in use.
drop policy "Users can upload their own profile images" on storage.objects;
create policy "Users can upload their own profile images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.may_participate())
  );
drop policy "Users can replace their own profile images" on storage.objects;
create policy "Users can replace their own profile images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.may_participate())
  )
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.may_participate())
  );

-- -----------------------------------------------------------------------------
-- 7. Dates in smart collections
-- -----------------------------------------------------------------------------

-- The shape was checked, but "2026-13-45" has the right shape and broke every
-- page that lists the collection.
create function public.is_calendar_date(value text)
returns boolean
language sql immutable set search_path = ''
as $$
  -- A case, so the parts are only read once the shape is right.
  select case when value !~ '^\d{4}-\d{2}-\d{2}$' then false else
    substr(value, 1, 4)::integer between 1900 and 9999
    and substr(value, 6, 2)::integer between 1 and 12
    and substr(value, 9, 2)::integer between 1 and
      case
        when substr(value, 6, 2) in ('04', '06', '09', '11') then 30
        when substr(value, 6, 2) <> '02' then 31
        when substr(value, 1, 4)::integer % 4 = 0
          and (substr(value, 1, 4)::integer % 100 <> 0 or substr(value, 1, 4)::integer % 400 = 0)
          then 29
        else 28
      end
  end;
$$;

do $$
declare
  before text;
  after text;
begin
  select pg_get_functiondef(p.oid) into strict before
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'collection_rules_valid';
  after := replace(before, 'or (value #>> ''{}'') !~ ''^\d{4}-\d{2}-\d{2}$'' then',
    'or not public.is_calendar_date(value #>> ''{}'') then');
  if after = before then raise exception 'collection_rules_valid isn''t as expected'; end if;
  execute after;
end;
$$;

-- -----------------------------------------------------------------------------
-- Housekeeping
-- -----------------------------------------------------------------------------

-- Deleting an account looks these up by owner.
create index item_extracts_user_idx on public.item_extracts (user_id);
