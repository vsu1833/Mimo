-- =============================================================================
-- Keepsake · Stage 11 · Following, profile discovery and the Taste Board
--
-- Privacy model
--   * Following is one-way and needs no approval. A follow belongs to the
--     follower: only they can create or remove it, only for themselves, never
--     for their own profile, and nobody can edit one. Both people must have a
--     completed (public) profile.
--   * The `follows` table itself is readable only by the two people in a row.
--     Everyone else sees relationships through `public_profiles` (counts) and
--     `profile_connections` / `discover_profiles` (lists), which return public
--     profile fields only. Counts are always computed from real rows, so they
--     can't be set or inflated.
--   * Blocking (a later stage) plugs in without restructuring: `can_follow` is
--     the single gate for new follows, and every public read of relationships
--     goes through the functions and views below, where a block filter can be
--     added. A block would also delete follows in both directions.
--   * The Taste Board is an ordered pick of the owner's own *published*
--     recommendations, stored as a position on the recommendation itself. Only
--     published recommendations can hold one, unpublishing clears it and
--     deleting removes it, so saved items and other people's recommendations
--     can never be featured.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Escapes LIKE wildcards so a search term matches literally.
create or replace function public.escape_like(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(value, '\', '\\'), '%', '\%'), '_', '\_');
$$;

revoke all on function public.escape_like(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- follows
-- -----------------------------------------------------------------------------

create table public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null default auth.uid()
    references public.profiles (id) on delete cascade,
  followed_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),

  constraint follows_pair_key unique (follower_id, followed_id),
  constraint follows_not_self check (follower_id <> followed_id)
);

comment on table public.follows is
  'One-way follows between completed profiles. Readable only by the two people in a row; public lists and counts come from public_profiles and profile_connections.';

-- Followers of someone, newest first.
create index follows_followed_created_idx on public.follows (followed_id, created_at desc);
-- People someone follows, newest first (also serves "who do I follow" lookups).
create index follows_follower_created_idx on public.follows (follower_id, created_at desc);

-- The one place that decides whether the signed-in user may follow someone.
-- Blocking will add its condition here.
create or replace function public.can_follow(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and target is not null
    and target <> (select auth.uid())
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and onboarded_at is not null
    )
    and exists (
      select 1 from public.profiles
      where id = target and onboarded_at is not null
    );
$$;

revoke all on function public.can_follow(uuid) from public, anon;
grant execute on function public.can_follow(uuid) to authenticated;

alter table public.follows enable row level security;

revoke all on public.follows from anon, authenticated;
grant select, delete on public.follows to authenticated;
-- The follower is always the caller (column default); clients name only whom.
grant insert (followed_id) on public.follows to authenticated;

create policy "People can see follows they are part of"
  on public.follows for select
  to authenticated
  using ((select auth.uid()) in (follower_id, followed_id));

create policy "People can follow others"
  on public.follows for insert
  to authenticated
  with check (follower_id = (select auth.uid()) and public.can_follow(followed_id));

create policy "People can unfollow"
  on public.follows for delete
  to authenticated
  using (follower_id = (select auth.uid()));

-- No update policy or grant: a follow is created or removed, never edited.

-- -----------------------------------------------------------------------------
-- Taste Board: a position on the owner's own published recommendations
-- -----------------------------------------------------------------------------

alter table public.publications
  add column featured_position smallint,
  add constraint publications_featured_position_range
    check (featured_position is null or featured_position between 1 and 12),
  add constraint publications_featured_requires_published
    check (featured_position is null or status = 'published');

create unique index publications_user_featured_key
  on public.publications (user_id, featured_position)
  where featured_position is not null;

comment on column public.publications.featured_position is
  'Place on the owner''s Taste Board (1 = first). Only published recommendations can hold one.';

-- Unpublishing takes a recommendation off the board (it doesn't come back
-- on its own if published again).
create or replace function public.publications_unfeature_unpublished()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'published' then
    new.featured_position = null;
  end if;
  return new;
end;
$$;

revoke all on function public.publications_unfeature_unpublished()
  from public, anon, authenticated;

create trigger publications_unfeature_unpublished
  before update of status on public.publications
  for each row execute function public.publications_unfeature_unpublished();

grant update (featured_position) on public.publications to authenticated;

-- Replaces the caller's Taste Board with these recommendations, in this order.
-- Runs as the caller, so Row Level Security limits it to their own rows.
create or replace function public.set_taste_board(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  wanted integer := coalesce(cardinality(p_ids), 0);
  matched integer;
begin
  if uid is null then
    raise exception 'Sign in to edit your Taste Board.' using errcode = '42501';
  end if;
  if wanted > 12 then
    raise exception 'A Taste Board holds up to 12 recommendations.' using errcode = '22023';
  end if;
  if wanted > 0 and (
    array_position(p_ids, null) is not null
    or wanted <> (select count(distinct entry) from unnest(p_ids) as entries(entry))
  ) then
    raise exception 'Each recommendation can appear only once.' using errcode = '22023';
  end if;

  -- One board edit at a time per person.
  perform 1 from public.publications where user_id = uid for update;

  select count(*) into matched
  from public.publications
  where user_id = uid and status = 'published' and id = any (coalesce(p_ids, '{}'));
  if matched <> wanted then
    raise exception 'Only your own published recommendations can be featured.'
      using errcode = 'P0002';
  end if;

  update public.publications
  set featured_position = null
  where user_id = uid and featured_position is not null;

  update public.publications p
  set featured_position = entry.ord
  from unnest(p_ids) with ordinality as entry(id, ord)
  where p.id = entry.id and p.user_id = uid;
end;
$$;

revoke all on function public.set_taste_board(uuid[]) from public, anon;
grant execute on function public.set_taste_board(uuid[]) to authenticated;

-- Adds one recommendation to the end of the caller's board, or takes it off.
create or replace function public.feature_recommendation(p_id uuid, p_featured boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  board uuid[];
begin
  if uid is null then
    raise exception 'Sign in to edit your Taste Board.' using errcode = '42501';
  end if;

  perform 1 from public.publications where user_id = uid for update;

  -- Only your own recommendations, in either direction.
  if not exists (select 1 from public.publications where id = p_id and user_id = uid) then
    raise exception 'That recommendation isn''t yours.' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(id order by featured_position), '{}') into board
  from public.publications
  where user_id = uid and featured_position is not null;

  if p_featured then
    if p_id = any (board) then
      return;
    end if;
    board := board || p_id;
  else
    board := array_remove(board, p_id);
  end if;

  perform public.set_taste_board(board);
end;
$$;

revoke all on function public.feature_recommendation(uuid, boolean) from public, anon;
grant execute on function public.feature_recommendation(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Public reads
-- -----------------------------------------------------------------------------

-- Published recommendations, now with their Taste Board position. Same
-- allow-list as before otherwise (still no account ids or private data).
create or replace view public.public_recommendations
with (security_barrier = true)
as
select
  p.id,
  p.type,
  p.title,
  p.caption,
  p.description,
  p.rating,
  p.source_url,
  p.source,
  p.details,
  p.published_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  cover.id as cover_id,
  cover.width as cover_width,
  cover.height as cover_height,
  p.featured_position
from public.publications p
join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null
left join lateral (
  select m.id, m.width, m.height
  from public.publication_media m
  where m.publication_id = p.id
  order by m.created_at desc
  limit 1
) cover on true
where p.status = 'published';

revoke all on public.public_recommendations from anon, authenticated;
grant select on public.public_recommendations to anon, authenticated;

-- How many recommendations of each type someone has published (for filters).
create view public.public_recommendation_types
with (security_barrier = true)
as
select r.author_username, r.type, count(*) as total
from public.public_recommendations r
group by r.author_username, r.type;

revoke all on public.public_recommendation_types from anon, authenticated;
grant select on public.public_recommendation_types to anon, authenticated;

-- Completed profiles with their public counts. Public fields only (the
-- profiles table never holds email or auth data); counts come from real rows.
create view public.public_profiles
with (security_barrier = true)
as
select
  p.id,
  p.username,
  p.display_name,
  p.bio,
  p.location,
  p.website,
  p.social_links,
  p.interests,
  p.avatar_path,
  p.cover_path,
  p.created_at,
  p.onboarded_at,
  (
    select count(*)
    from public.follows f
    join public.profiles other on other.id = f.follower_id and other.onboarded_at is not null
    where f.followed_id = p.id
  ) as followers_count,
  (
    select count(*)
    from public.follows f
    join public.profiles other on other.id = f.followed_id and other.onboarded_at is not null
    where f.follower_id = p.id
  ) as following_count,
  (
    select count(*)
    from public.publications r
    where r.user_id = p.id and r.status = 'published'
  ) as recommendations_count
from public.profiles p
where p.onboarded_at is not null;

revoke all on public.public_profiles from anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

-- Someone's followers or the people they follow, newest first, optionally
-- filtered by name. Public: these lists appear on public profiles.
create or replace function public.profile_connections(
  p_username text,
  p_direction text,
  p_query text default null,
  p_limit integer default 24,
  p_offset integer default 0
)
returns table (
  id uuid,
  username text,
  display_name text,
  bio text,
  interests text[],
  avatar_path text,
  followers_count bigint,
  recommendations_count bigint,
  followed_at timestamptz,
  is_following boolean,
  follows_you boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select p.id
    from public.profiles p
    where p.username = lower(p_username) and p.onboarded_at is not null
  ),
  search as (
    select nullif(left(btrim(regexp_replace(coalesce(p_query, ''), '^\s*@', '')), 60), '') as term
  ),
  links as (
    select f.follower_id as person_id, f.created_at
    from public.follows f
    join target t on f.followed_id = t.id
    where p_direction = 'followers'
    union all
    select f.followed_id as person_id, f.created_at
    from public.follows f
    join target t on f.follower_id = t.id
    where p_direction = 'following'
  )
  select
    pp.id,
    pp.username,
    pp.display_name,
    pp.bio,
    pp.interests,
    pp.avatar_path,
    pp.followers_count,
    pp.recommendations_count,
    l.created_at as followed_at,
    exists (
      select 1 from public.follows mine
      where mine.follower_id = (select auth.uid()) and mine.followed_id = pp.id
    ) as is_following,
    exists (
      select 1 from public.follows theirs
      where theirs.follower_id = pp.id and theirs.followed_id = (select auth.uid())
    ) as follows_you
  from links l
  join public.public_profiles pp on pp.id = l.person_id
  cross join search s
  where s.term is null
    or pp.username ilike '%' || public.escape_like(lower(s.term)) || '%'
    or pp.display_name ilike '%' || public.escape_like(s.term) || '%'
  order by l.created_at desc, pp.id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

revoke all on function public.profile_connections(text, text, text, integer, integer)
  from public;
grant execute on function public.profile_connections(text, text, text, integer, integer)
  to anon, authenticated;

-- People to discover, for the signed-in user. Never includes them or
-- unfinished profiles. Sorts:
--   suggested  people they don't follow yet, by shared interests, people they
--              follow who follow them, and genuine activity
--   popular    by real follower count (only people with followers)
--   active     people who share recommendations, most recent first
--   recent     newest profiles first
-- A search term or interest lists everyone who matches, followed or not.
create or replace function public.discover_profiles(
  p_query text default null,
  p_interest text default null,
  p_sort text default 'suggested',
  p_limit integer default 24,
  p_offset integer default 0
)
returns table (
  id uuid,
  username text,
  display_name text,
  bio text,
  location text,
  interests text[],
  avatar_path text,
  onboarded_at timestamptz,
  followers_count bigint,
  recommendations_count bigint,
  shared_interests text[],
  is_following boolean,
  follows_you boolean,
  preview_ids uuid[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select
      (select auth.uid()) as id,
      coalesce(
        (select p.interests from public.profiles p where p.id = (select auth.uid())),
        '{}'::text[]
      ) as interests
  ),
  search as (
    select nullif(left(btrim(regexp_replace(coalesce(p_query, ''), '^\s*@', '')), 60), '') as term
  ),
  candidates as (
    select
      pp.id,
      pp.username,
      pp.display_name,
      pp.bio,
      pp.location,
      pp.interests,
      pp.avatar_path,
      pp.onboarded_at,
      pp.followers_count,
      pp.recommendations_count,
      array(
        select unnest(pp.interests) intersect select unnest(v.interests)
      ) as shared,
      exists (
        select 1 from public.follows mine
        where mine.follower_id = v.id and mine.followed_id = pp.id
      ) as following_them,
      exists (
        select 1 from public.follows theirs
        where theirs.follower_id = pp.id and theirs.followed_id = v.id
      ) as follows_me,
      (
        select count(*)
        from public.follows mine
        join public.follows theirs on theirs.follower_id = mine.followed_id
        where mine.follower_id = v.id and theirs.followed_id = pp.id
      ) as mutuals,
      (
        select max(r.published_at)
        from public.publications r
        where r.user_id = pp.id and r.status = 'published'
      ) as last_published_at
    from public.public_profiles pp
    cross join viewer v
    cross join search s
    where v.id is not null
      and pp.id <> v.id
      and (p_interest is null or p_interest = any (pp.interests))
      and (
        s.term is null
        or pp.username ilike '%' || public.escape_like(lower(s.term)) || '%'
        or pp.display_name ilike '%' || public.escape_like(s.term) || '%'
      )
  )
  select
    c.id,
    c.username,
    c.display_name,
    c.bio,
    c.location,
    c.interests,
    c.avatar_path,
    c.onboarded_at,
    c.followers_count,
    c.recommendations_count,
    c.shared as shared_interests,
    c.following_them as is_following,
    c.follows_me as follows_you,
    array(
      select r.cover_id
      from public.public_recommendations r
      where r.author_username = c.username and r.cover_id is not null
      order by r.published_at desc, r.id
      limit 3
    ) as preview_ids
  from candidates c
  cross join search s
  where
    case
      when s.term is not null or p_interest is not null then true
      when p_sort = 'suggested' then not c.following_them
      when p_sort = 'popular' then c.followers_count > 0
      when p_sort = 'active' then c.recommendations_count > 0
      else true
    end
  order by
    case
      when s.term is null then null
      when c.username = lower(s.term) then 0
      when c.username like public.escape_like(lower(s.term)) || '%' then 1
      when c.display_name ilike public.escape_like(s.term) || '%' then 2
      else 3
    end nulls last,
    case
      when p_sort = 'suggested' then
        cardinality(c.shared) * 3
        + least(c.mutuals, 5) * 2
        + ln(1 + c.followers_count::double precision)
        + least(c.recommendations_count, 10) * 0.3
    end desc nulls last,
    case when p_sort = 'popular' then c.followers_count end desc nulls last,
    case when p_sort = 'popular' then c.recommendations_count end desc nulls last,
    case when p_sort = 'active' then c.last_published_at end desc nulls last,
    c.onboarded_at desc,
    c.id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

revoke all on function public.discover_profiles(text, text, text, integer, integer)
  from public, anon;
grant execute on function public.discover_profiles(text, text, text, integer, integer)
  to authenticated;

-- Foundation for the following feed (Stage 12): published recommendations by
-- the people the signed-in user follows. Runs as the caller, so it only ever
-- sees their own follows.
create view public.following_recommendations
with (security_invoker = true)
as
select r.*, f.created_at as followed_at
from public.follows f
join public.profiles author on author.id = f.followed_id
join public.public_recommendations r on r.author_username = author.username
where f.follower_id = (select auth.uid());

revoke all on public.following_recommendations from anon, authenticated;
grant select on public.following_recommendations to authenticated;
