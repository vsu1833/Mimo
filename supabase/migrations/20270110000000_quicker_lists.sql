-- =============================================================================
-- Mimi · Lists stay quick as Community grows
--
-- Most lists pick the few posts they show first and fill in the rest after
-- (`cross join lateral (select … from public_recommendations where id = …)`).
-- The planner doesn't always leave it at that: it may put the whole view on
-- one side of a join, which counts the likes and comments of every post there
-- is to show a dozen. `offset 0` keeps each lookup by itself. Measured with
-- 5,000 posts: collections took 68 ms and take 6 ms.
--
--   * The same is done for what others say about a film or book (which now also
--     names the type, so it can use `publications_same_title_idx`), Discover,
--     collections, and the map lists with the four views on maps.
--   * Following gets `following_posts`: the view it read has to count
--     everything the people someone follows ever posted before it can be cut to
--     a page. `following_recommendations` stays, for counting what's new.
--   * Finding posts to put in a collection picks first now, too.
--
-- What any of them returns is the same as before.
--
-- To undo locally: drop `following_posts` and put back the functions and views
-- below as the migrations before this one have them.
-- =============================================================================

create function public.following_posts(
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_since timestamptz default null,
  p_limit integer default 13
)
returns setof public.public_recommendations
language sql
stable security definer
set search_path = ''
as $$
  with page as materialized (
    select p.id, p.published_at
    from public.follows f
    join public.profiles author on author.id = f.followed_id and author.onboarded_at is not null
      and author.id <> all ((select private.hidden_people())::uuid[])
    join public.publications p on p.user_id = author.id and p.status = 'published'
    where f.follower_id = (select auth.uid())
      and (p_since is null or p.published_at > p_since)
      and (p_before_at is null or (p.published_at, p.id) < (p_before_at, p_before_id))
    order by p.published_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 13), 1), 60)
  )
  select r.*
  from page
  cross join lateral (
    select v.* from public.public_recommendations v where v.id = page.id offset 0
  ) r
  order by page.published_at desc, page.id desc;
$$;

revoke all on function public.following_posts(timestamptz, uuid, timestamptz, integer)
  from public, anon;
grant execute on function public.following_posts(timestamptz, uuid, timestamptz, integer)
  to authenticated;

create or replace function public.discover_recommendations(p_sort text DEFAULT 'recent'::text, p_query text DEFAULT NULL::text, p_types text[] DEFAULT NULL::text[], p_topics text[] DEFAULT NULL::text[], p_interest text DEFAULT NULL::text, p_as_of timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
returns SETOF public_recommendations
language sql
stable security definer
set search_path = ''
as $$
  select r.*
  from public.rank_recommendations(
    p_sort,
    p_query,
    p_types,
    p_topics,
    p_interest,
    least(coalesce(p_as_of, now()), now()),
    least(greatest(coalesce(p_limit, 24), 1), 60),
    least(greatest(coalesce(p_offset, 0), 0), 10000)
  ) k
  cross join lateral (
    select v.* from public.public_recommendations v where v.id = k.ranked_id offset 0
  ) r
  order by k.ranked_place;
$$;

create or replace function public.posts_about(p_type text, p_title text, p_details jsonb DEFAULT '{}'::jsonb, p_url text DEFAULT NULL::text, p_except uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 6)
returns SETOF public_recommendations
language sql
stable security definer
set search_path = ''
as $$
  with found as (
    select p.id, p.caption is not null as says, p.published_at
    from public.discoverable_publications(null, array[p_type], null, null, now()) p
    where p.type = p_type
      and p.id is distinct from p_except
      and p.user_id is distinct from (select auth.uid())
      and public.search_fold(p.title) = public.search_fold(p_title)
      and private.same_thing(p_type, p_details, p_url, p.details, p.source_url)
  ),
  ranked as (
    select
      f.id,
      row_number() over (
        order by
          f.says desc,
          (select count(*) from private.counted_likes l where l.publication_id = f.id) desc,
          f.published_at desc,
          f.id
      ) as place
    from found f
  )
  select r.*
  from ranked k
  cross join lateral (
    select v.* from public.public_recommendations v where v.id = k.id offset 0
  ) r
  where k.place <= least(greatest(coalesce(p_limit, 6), 1), 24)
  order by k.place;
$$;

create or replace function public.discover_guides(p_query text DEFAULT NULL::text, p_types text[] DEFAULT NULL::text[], p_topics text[] DEFAULT NULL::text[], p_interest text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_as_of timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
returns SETOF public_guides
language sql
stable security definer
set search_path = ''
as $$
  with search as (
    select
      public.search_patterns(p_query) as patterns,
      least(coalesce(p_as_of, now()), now()) as as_of
  ),
  ranked as (
    select
      g.id,
      row_number() over (
        order by
          case
            when p_sort = 'relevance' and search.patterns is not null
              then not public.search_fold(g.title) like all (search.patterns)
          end,
          case when p_sort = 'popular' then contents.likes end desc nulls last,
          g.published_at desc,
          g.id
      ) as place
    from search
    join public.guides g on g.status = 'published' and g.published_at <= search.as_of
    join public.profiles author on author.id = g.user_id and author.onboarded_at is not null and author.id <> all ((select private.hidden_people())::uuid[])
    cross join lateral (
      select
        count(*) as available,
        count(*) filter (
          where (p_types is null or p.type = any (p_types))
            and (p_topics is null or p.topics && p_topics)
            and (p_interest is null or p.interests @> array[p_interest])
        ) as matching,
        coalesce(sum(
          case when p_sort = 'popular' then (
            select count(*) from private.counted_likes l
            where l.publication_id = p.id and l.created_at <= search.as_of
          ) end
        ), 0) as likes
      from public.guide_entries e
      join public.publications p on p.id = e.publication_id
        and (p.status = 'published' or (p.status = 'in_collection' and p.user_id = g.user_id))
      join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null and pr.id <> all ((select private.hidden_people())::uuid[])
      where e.guide_id = g.id
    ) contents
    where contents.available > 0
      and contents.matching * 4 >= contents.available
      and (
        search.patterns is null
        or g.search_text like all (search.patterns)
        or public.search_fold(coalesce(author.display_name, '') || ' ' || coalesce(author.username, ''))
          like all (search.patterns)
      )
    order by place
    limit least(greatest(coalesce(p_limit, 12), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from ranked
  cross join lateral (
    select x.* from public.public_guides x where x.id = ranked.id offset 0
  ) v
  order by ranked.place;
$$;

create or replace function public.search_places(p_query text DEFAULT NULL::text, p_mine boolean DEFAULT false, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
returns SETOF public_places
language sql
stable security definer
set search_path = ''
as $$
  with search as (
    select public.search_patterns(p_query) as patterns
  ),
  found as (
    select p.id, p.published_at
    from search
    join public.publications p on p.status = 'published' and p.type = 'place'
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null and author.id <> all ((select private.hidden_people())::uuid[])
    where (select auth.uid()) is not null
      and (not coalesce(p_mine, false) or p.user_id = (select auth.uid()))
      and (
        search.patterns is null
        or (
          p.search_text || ' ' || public.search_fold(
            coalesce(author.display_name, '') || ' ' || coalesce(author.username, '')
          )
        ) like all (search.patterns)
      )
    order by p.published_at desc, p.id
    limit least(greatest(coalesce(p_limit, 24), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from found
  cross join lateral (
    select x.* from public.public_places x where x.id = found.id offset 0
  ) v
  order by found.published_at desc, found.id;
$$;

create or replace function public.search_recommendations(
  p_query text default null,
  p_mine boolean default false,
  p_limit integer default 24,
  p_offset integer default 0
)
returns setof public.public_recommendations
language sql
stable security definer
set search_path = ''
as $$
  with search as (
    select nullif(left(btrim(regexp_replace(coalesce(p_query, ''), '^\s*@', '')), 80), '') as term
  ),
  found as materialized (
    select p.id, p.published_at
    from search s
    join public.publications p on p.status = 'published'
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
      and author.id <> all ((select private.hidden_people())::uuid[])
    where (select auth.uid()) is not null
      and (not coalesce(p_mine, false) or p.user_id = (select auth.uid()))
      and (
        s.term is null
        or p.title ilike '%' || public.escape_like(s.term) || '%'
        or author.username ilike '%' || public.escape_like(s.term) || '%'
        or author.display_name ilike '%' || public.escape_like(s.term) || '%'
      )
    order by p.published_at desc, p.id
    limit least(greatest(coalesce(p_limit, 24), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select r.*
  from found
  cross join lateral (
    select v.* from public.public_recommendations v where v.id = found.id offset 0
  ) r
  order by found.published_at desc, found.id;
$$;

-- -----------------------------------------------------------------------------
-- Maps
-- -----------------------------------------------------------------------------

create or replace function public.discover_maps(p_sort text DEFAULT 'recent'::text, p_category text DEFAULT NULL::text, p_destination text DEFAULT NULL::text, p_following boolean DEFAULT false, p_as_of timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
returns SETOF public_maps
language sql
stable security definer
set search_path = ''
as $$
  with request as (
    select least(coalesce(p_as_of, now()), now()) as as_of
  ),
  ranked as (
    select
      m.id,
      row_number() over (order by saves.total desc, m.published_at desc, m.id) as place
    from request
    join public.community_maps m on m.status = 'published' and m.published_at <= request.as_of
    join public.profiles author on author.id = m.user_id and author.onboarded_at is not null and author.id <> all ((select private.hidden_people())::uuid[])
    cross join lateral (
      select case when p_sort in ('popular', 'featured') then (
        select count(*)
        from public.saved_maps s
        join public.profiles saver on saver.id = s.user_id and saver.onboarded_at is not null and saver.id <> all ((select private.hidden_people())::uuid[])
        where s.map_id = m.id and s.user_id <> m.user_id and s.created_at <= request.as_of
      ) else 0 end as total
    ) saves
    where (p_category is null or m.category = p_category)
      and (p_destination is null or m.destination_keys @> array[p_destination])
      and (
        not coalesce(p_following, false)
        or exists (
          select 1 from public.follows f
          where f.follower_id = (select auth.uid()) and f.followed_id = m.user_id
        )
      )
      and exists (
        select 1
        from public.map_entries e
        join public.public_places r on r.id = e.publication_id
        where e.map_id = m.id
      )
      and (
        p_sort <> 'featured'
        or (
          select count(r.latitude) >= 3
            and (m.cover_path is not null or count(r.cover_id) > 0)
          from public.map_entries e
          join public.public_places r on r.id = e.publication_id
          where e.map_id = m.id
        )
      )
    order by place
    limit least(greatest(coalesce(p_limit, 12), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from ranked
  cross join lateral (
    select x.* from public.public_maps x where x.id = ranked.id offset 0
  ) v
  order by ranked.place;
$$;

create or replace view public.public_maps
with (security_barrier = true) as
select
  m.id,
  m.slug,
  m.title,
  m.description,
  m.category,
  m.destination,
  m.published_at,
  m.updated_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  case when m.cover_path is not null then left(md5(m.cover_path), 12) end as cover_version,
  case when m.cover_path is not null then m.cover_width end as cover_width,
  case when m.cover_path is not null then m.cover_height end as cover_height,
  chosen.cover_id as cover_media_id,
  contents.place_count,
  contents.pinned_count,
  contents.preview_ids,
  (
    select count(*)
    from public.saved_maps s
    join public.profiles saver on saver.id = s.user_id and saver.onboarded_at is not null
      and saver.id <> all ((select private.hidden_people())::uuid[])
    where s.map_id = m.id and s.user_id <> m.user_id
  ) as save_count
from public.community_maps m
join public.profiles pr on pr.id = m.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
left join lateral (
  select r.cover_id
  from public.map_entries e
  cross join lateral (
    select v.cover_id from public.public_places v where v.id = e.publication_id offset 0
  ) r
  where e.map_id = m.id and e.publication_id = m.cover_publication_id
) chosen on true
cross join lateral (
  select
    count(*) as place_count,
    count(r.latitude) as pinned_count,
    (array_agg(r.cover_id order by g.position nulls first, e.position)
      filter (where r.cover_id is not null))[1:4] as preview_ids
  from public.map_entries e
  cross join lateral (
    select v.cover_id, v.latitude from public.public_places v where v.id = e.publication_id
    offset 0
  ) r
  left join public.map_groups g on g.id = e.group_id
  where e.map_id = m.id
) contents
where m.status = 'published';

create or replace view public.public_map_entries
with (security_barrier = true) as
select
  e.id as entry_id,
  e.map_id,
  e.group_id,
  e.position,
  e.note,
  r.id,
  r.type,
  r.title,
  r.caption,
  r.description,
  r.rating,
  r.source_url,
  r.source,
  r.details,
  r.published_at,
  r.author_username,
  r.author_display_name,
  r.author_avatar_path,
  r.cover_id,
  r.cover_width,
  r.cover_height,
  r.featured_position,
  r.like_count,
  r.comment_count,
  r.latitude,
  r.longitude,
  r.experience,
  r.cover_credit,
  r.cover_credit_url
from public.map_entries e
join public.community_maps m on m.id = e.map_id and m.status = 'published'
join public.profiles pr on pr.id = m.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
cross join lateral (
  select v.* from public.public_places v where v.id = e.publication_id offset 0
) r;

create or replace view public.own_maps
with (security_invoker = true) as
select
  m.id,
  m.slug,
  m.title,
  m.description,
  m.category,
  m.destination,
  m.status,
  m.published_at,
  m.created_at,
  m.updated_at,
  m.revision,
  case when m.cover_path is not null then left(md5(m.cover_path), 12) end as cover_version,
  m.cover_width,
  m.cover_height,
  m.cover_publication_id,
  (
    select v.cover_id
    from public.public_places v
    where v.id = m.cover_publication_id
      and exists (
        select 1 from public.map_entries e
        where e.map_id = m.id and e.publication_id = m.cover_publication_id
      )
  ) as cover_media_id,
  contents.total_count,
  contents.place_count,
  contents.pinned_count,
  contents.preview_ids
from public.community_maps m
cross join lateral (
  select
    count(*) as total_count,
    count(r.id) as place_count,
    count(r.latitude) as pinned_count,
    (array_agg(r.cover_id order by g.position nulls first, e.position)
      filter (where r.cover_id is not null))[1:4] as preview_ids
  from public.map_entries e
  left join lateral (
    select v.id, v.cover_id, v.latitude from public.public_places v where v.id = e.publication_id
    offset 0
  ) r on true
  left join public.map_groups g on g.id = e.group_id
  where e.map_id = m.id
) contents;

create or replace view public.own_map_entries
with (security_invoker = true) as
select
  e.id as entry_id,
  e.map_id,
  e.group_id,
  e.position,
  e.note,
  e.publication_id,
  own.title as own_title,
  r.id,
  r.type,
  r.title,
  r.caption,
  r.description,
  r.rating,
  r.source_url,
  r.source,
  r.details,
  r.published_at,
  r.author_username,
  r.author_display_name,
  r.author_avatar_path,
  r.cover_id,
  r.cover_width,
  r.cover_height,
  r.featured_position,
  r.like_count,
  r.comment_count,
  r.latitude,
  r.longitude,
  r.experience,
  r.cover_credit,
  r.cover_credit_url
from public.map_entries e
left join lateral (
  select v.* from public.public_places v where v.id = e.publication_id offset 0
) r on true
left join public.publications own on own.id = e.publication_id;
