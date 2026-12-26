-- Quicker discovery: the same posts, collections and maps in the same order,
-- found with much less work. Measured with 5,000 posts by 500 people:
--
-- 1. rank_recommendations() is planned for each question. After five questions
--    on one connection PostgreSQL would settle for one plan for all of them,
--    which took Community four times as long here, and "trending" more than 20
--    seconds instead of 0.06. And "for you" worked out the reader's taste and
--    circle again for every post, and counted likes post by post: 2.2 seconds,
--    now 0.06.
-- 2. Whose likes and comments count is asked in a way the database can answer
--    for many at once. Who counts stays exactly the same.
-- 3. The most liked collections: likes are counted once, not for every entry.
-- 4. Featured maps look up the places on them, not every place there is.
--
-- Nothing here changes what anyone can see, or any stored row. The rights on
-- these functions and views stay as they are.
--
-- To undo locally: put back `rank_recommendations` as 20270105000000 has it,
-- `discover_guides` as 20270113000000, `discover_maps` as 20270110000000, and
-- the two views as 20270101000000.

-- The same for every viewer, so a total never hints at who blocked whom: the
-- account is finished and not suspended, and there's no block between it and
-- the recommendation's owner.
create or replace view private.counted_likes as
select l.publication_id, l.user_id, l.created_at
from public.recommendation_likes l
join public.publications p on p.id = l.publication_id
join public.profiles liker on liker.id = l.user_id and liker.onboarded_at is not null
where
  not exists (
    select 1 from public.moderation_restrictions x
    where x.target_type = 'profile' and x.target_id = l.user_id and x.level = 'suspended'
  )
  and not exists (
    select 1 from public.user_blocks b where b.blocker_id = p.user_id and b.blocked_id = l.user_id
  )
  and not exists (
    select 1 from public.user_blocks b where b.blocker_id = l.user_id and b.blocked_id = p.user_id
  );

create or replace view private.counted_comments as
select c.id, c.publication_id, c.user_id, c.created_at
from public.recommendation_comments c
join public.publications p on p.id = c.publication_id
join public.profiles commenter on commenter.id = c.user_id and commenter.onboarded_at is not null
where
  not exists (
    select 1 from public.moderation_restrictions x
    where x.target_type = 'comment' and x.target_id = c.id
  )
  and not exists (
    select 1 from public.moderation_restrictions x
    where x.target_type = 'profile' and x.target_id = c.user_id and x.level = 'suspended'
  )
  and not exists (
    select 1 from public.user_blocks b where b.blocker_id = p.user_id and b.blocked_id = c.user_id
  )
  and not exists (
    select 1 from public.user_blocks b where b.blocker_id = c.user_id and b.blocked_id = p.user_id
  );

create or replace function public.rank_recommendations(p_sort text, p_query text, p_types text[], p_topics text[], p_interest text, p_as_of timestamp with time zone, p_limit integer, p_offset integer)
 RETURNS TABLE(ranked_id uuid, ranked_place bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_custom_plan'
AS $$
#variable_conflict use_column
declare
  viewer uuid := (select auth.uid());
  patterns text[] := public.search_patterns(p_query);
  term text := public.search_fold(btrim(coalesce(p_query, '')));
begin
  if p_sort = 'popular' then
    return query
    with liked as (
      select l.publication_id, count(*) as total
      from private.counted_likes l
      where l.created_at <= p_as_of
      group by l.publication_id
    ),
    discussed as (
      select c.publication_id, count(*) as total
      from private.counted_comments c where c.created_at <= p_as_of
      group by c.publication_id
    )
    select
      p.id,
      row_number() over (
        order by coalesce(liked.total, 0) desc, coalesce(discussed.total, 0) desc,
          p.published_at desc, p.id
      ) as place
    from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
    left join liked on liked.publication_id = p.id
    left join discussed on discussed.publication_id = p.id
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'trending' then
    return query
    with activity as (
      select l.publication_id, l.user_id, l.created_at, 1.0::double precision as weight
      from private.counted_likes l
      where l.created_at > p_as_of - interval '30 days' and l.created_at <= p_as_of
      union all
      -- One voice per person, however many comments they leave.
      select c.publication_id, c.user_id, max(c.created_at), 0.5
      from private.counted_comments c where c.created_at > p_as_of - interval '30 days' and c.created_at <= p_as_of
      group by c.publication_id, c.user_id
    ),
    scored as (
      select
        p.id,
        p.published_at,
        sum(a.weight * exp(-extract(epoch from p_as_of - a.created_at)::double precision / 604800))
          as score
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
      -- Liking your own doesn't make it trend.
      join activity a on a.publication_id = p.id and a.user_id <> p.user_id
      group by p.id, p.published_at
    )
    select s.id, row_number() over (order by s.score desc, s.published_at desc, s.id) as place
    from scored s
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'for_you' then
    -- A plain, explainable score, not a learned model:
    --   +3    it matches one of the viewer's interests
    --   +1.5  they follow its author
    --   +0.3  per interest they share with its author (up to 3)
    --   up to +1    how common its interests are among people they follow
    --   up to +1.5  how much of what they've liked is this type
    --   plus a little for likes and for being new
    -- Then each further pick of the same type, by the same person or of the
    -- same thing is moved down, so one kind or one voice can't fill the page.
    -- Never the viewer's own, or what they already like. Without interests,
    -- follows or likes this is simply a varied mix of new and liked.
    return query
    with me as (
      select coalesce(
        (select pr.interests from public.profiles pr where pr.id = viewer), '{}'
      ) as interests
    ),
    followed as (
      select f.followed_id
      from public.follows f
      where f.follower_id = viewer and f.created_at <= p_as_of
    ),
    circle as materialized (
      select i.interest, count(*)::double precision / (select count(*) from followed) as share
      from followed
      join public.profiles pr on pr.id = followed.followed_id
      cross join lateral unnest(pr.interests) as i(interest)
      group by i.interest
    ),
    taste as materialized (
      select p.type, count(*)::double precision / sum(count(*)) over () as share
      from public.recommendation_likes l
      join public.publications p on p.id = l.publication_id and p.status = 'published'
      where l.user_id = viewer and l.created_at <= p_as_of
      group by p.type
    ),
    pool as (
      select p.id, p.user_id, p.type, p.title, p.interests, p.published_at
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
      where p.user_id is distinct from viewer
        and not exists (
          select 1 from public.recommendation_likes mine
          where mine.publication_id = p.id and mine.user_id = viewer and mine.created_at <= p_as_of
        )
      order by p.published_at desc, p.id
      limit 2000
    ),
    likes as (
      select l.publication_id, count(*) as total
      from pool
      join private.counted_likes l on l.publication_id = pool.id
      where l.created_at <= p_as_of
      group by l.publication_id
    ),
    scored as materialized (
      select
        c.*,
        case when c.interests && me.interests then 3 else 0 end
        + case when exists (select 1 from followed f where f.followed_id = c.user_id)
            then 1.5 else 0 end
        + least(cardinality(array(
            select unnest(author.interests) intersect select unnest(me.interests)
          )), 3) * 0.3
        + coalesce(
            (select max(circle.share) from circle where circle.interest = any (c.interests)), 0
          )
        + coalesce((select taste.share from taste where taste.type = c.type), 0) * 1.5
        + ln(1 + coalesce(likes.total, 0)::double precision) * 0.6
        + 2 * exp(-extract(epoch from p_as_of - c.published_at)::double precision / 1209600)
          as score
      from pool c
      join public.profiles author on author.id = c.user_id
      cross join me
      left join likes on likes.publication_id = c.id
    ),
    spread as (
      select
        s.id,
        s.published_at,
        s.score
        - 0.35 * (row_number() over (
            partition by s.type order by s.score desc, s.published_at desc, s.id) - 1)
        - 0.8 * (row_number() over (
            partition by s.user_id order by s.score desc, s.published_at desc, s.id) - 1)
        - 1.5 * (row_number() over (
            partition by s.type, public.search_fold(s.title)
            order by s.score desc, s.published_at desc, s.id) - 1) as score
      from scored s
    )
    select s.id, row_number() over (order by s.score desc, s.published_at desc, s.id) as place
    from spread s
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'community' then
    -- What Community shows under Discover. A plain, explainable score again,
    -- so that someone who follows nobody yet has something to read too:
    --   up to +3    for being new (half of it is gone after a week)
    --   +2.5  it matches one of the viewer's interests
    --   +1.5  it's about something in their own library
    --   up to +1.5  how much of what they've liked is this type
    --   +1    they follow its author (who has a page of their own: Following)
    --   +0.3  per interest they share with its author (up to 3)
    --   up to +1    for having something to say
    --   plus a little for likes, and for people talking about it
    -- What they like already moves down, but doesn't disappear on them. And as
    -- in "for you", one kind, one voice or one film can't fill the page.
    -- Never the viewer's own.
    return query
    with me as (
      select coalesce(
        (select pr.interests from public.profiles pr where pr.id = viewer), '{}'
      ) as interests
    ),
    followed as (
      select f.followed_id from public.follows f where f.follower_id = viewer
    ),
    library as materialized (
      select distinct i.type, public.search_fold(i.title) as title
      from public.items i
      where i.user_id = viewer and i.deleted_at is null
        and i.type in ('movie', 'tv_show', 'book', 'game', 'place', 'recipe')
    ),
    liked as (
      select l.publication_id
      from public.recommendation_likes l
      where l.user_id = viewer and l.created_at <= p_as_of
    ),
    taste as materialized (
      select p.type, count(*)::double precision / sum(count(*)) over () as share
      from liked
      join public.publications p on p.id = liked.publication_id and p.status = 'published'
      group by p.type
    ),
    pool as (
      select p.id, p.user_id, p.type, p.title, p.caption, p.interests, p.published_at
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
      where p.user_id is distinct from viewer
      order by p.published_at desc, p.id
      limit 2000
    ),
    likes as (
      select l.publication_id, count(*) as total
      from pool
      join private.counted_likes l on l.publication_id = pool.id
      where l.created_at <= p_as_of
      group by l.publication_id
    ),
    talk as (
      select c.publication_id, count(distinct c.user_id) as people
      from pool
      join private.counted_comments c on c.publication_id = pool.id
      where c.created_at <= p_as_of
      group by c.publication_id
    ),
    scored as materialized (
      select
        c.*,
        3 * exp(-extract(epoch from p_as_of - c.published_at)::double precision / 864000)
        + case when c.interests && me.interests then 2.5 else 0 end
        + case when exists (
            select 1 from library
            where library.type = c.type and library.title = public.search_fold(c.title)
          ) then 1.5 else 0 end
        + coalesce((select taste.share from taste where taste.type = c.type), 0) * 1.5
        + case when c.user_id in (select f.followed_id from followed f) then 1 else 0 end
        + least(cardinality(array(
            select unnest(author.interests) intersect select unnest(me.interests)
          )), 3) * 0.3
        + case
            when char_length(coalesce(c.caption, '')) >= 40 then 1
            when c.caption is not null then 0.5
            else 0
          end
        + ln(1 + coalesce(likes.total, 0)::double precision) * 0.6
        + ln(1 + coalesce(talk.people, 0)::double precision) * 0.4
        - case when c.id in (select liked.publication_id from liked) then 2 else 0 end
          as score
      from pool c
      join public.profiles author on author.id = c.user_id
      cross join me
      left join likes on likes.publication_id = c.id
      left join talk on talk.publication_id = c.id
    ),
    spread as (
      select
        s.id,
        s.published_at,
        s.score
        - 0.35 * (row_number() over (
            partition by s.type order by s.score desc, s.published_at desc, s.id) - 1)
        - 0.8 * (row_number() over (
            partition by s.user_id order by s.score desc, s.published_at desc, s.id) - 1)
        - 1.5 * (row_number() over (
            partition by s.type, public.search_fold(s.title)
            order by s.score desc, s.published_at desc, s.id) - 1) as score
      from scored s
    )
    select s.id, row_number() over (order by s.score desc, s.published_at desc, s.id) as place
    from spread s
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'relevance' and patterns is not null then
    return query
    select
      m.id,
      row_number() over (order by m.tier, m.likes desc, m.published_at desc, m.id) as place
    from (
      select
        p.id,
        p.published_at,
        case
          when public.search_fold(p.title) = term then 0
          when starts_with(public.search_fold(p.title), term) then 1
          when public.search_fold(p.title) like all (patterns) then 2
          else 3
        end as tier,
        (
          select count(*) from private.counted_likes l
          where l.publication_id = p.id and l.created_at <= p_as_of
        ) as likes
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
    ) m
    order by place
    limit p_limit offset p_offset;

  else
    return query
    select p.id, row_number() over (order by p.published_at desc, p.id) as place
    from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
    order by place
    limit p_limit offset p_offset;
  end if;
end;
$$;

create or replace function public.discover_guides(
  p_query text default null,
  p_types text[] default null,
  p_topics text[] default null,
  p_interest text default null,
  p_sort text default 'recent',
  p_as_of timestamptz default null,
  p_limit integer default 12,
  p_offset integer default 0
)
returns setof public.public_guides
language sql
stable security definer
set search_path = ''
as $$
  with search as (
    select
      public.search_patterns(p_query) as patterns,
      least(coalesce(p_as_of, now()), now()) as as_of
  ),
  -- Only counted when they decide the order.
  likes as (
    select l.publication_id, count(*) as total
    from search
    join private.counted_likes l on l.created_at <= search.as_of
    where p_sort = 'popular'
    group by l.publication_id
  ),
  -- What there is to see in each.
  contents as (
    select
      e.guide_id,
      count(*) as available,
      count(*) filter (
        where (p_types is null or p.type = any (p_types))
          and (p_topics is null or p.topics && p_topics)
          and (p_interest is null or p.interests @> array[p_interest])
      ) as matching,
      coalesce(sum(likes.total), 0) as likes
    from search
    join public.collections c on c.visibility = 'public' and c.published_at <= search.as_of
    join public.guide_entries e on e.guide_id = c.id
    join public.publications p on p.id = e.publication_id
      and (p.status = 'published' or (p.status = 'in_collection' and p.user_id = c.user_id))
    join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null
      and pr.id <> all ((select private.hidden_people())::uuid[])
    left join public.items i on i.id = p.item_id and p.user_id = c.user_id
    left join likes on likes.publication_id = p.id
    where i.deleted_at is null
    group by e.guide_id
  ),
  ranked as (
    select
      c.id,
      row_number() over (
        order by
          case
            when p_sort = 'relevance' and search.patterns is not null
              then not public.search_fold(c.name) like all (search.patterns)
          end,
          case when p_sort = 'popular' then contents.likes end desc nulls last,
          c.published_at desc,
          c.id
      ) as place
    from search
    join public.collections c on c.visibility = 'public' and c.published_at <= search.as_of
    join public.profiles author on author.id = c.user_id and author.onboarded_at is not null
      and author.id <> all ((select private.hidden_people())::uuid[])
    join contents on contents.guide_id = c.id
    where contents.matching * 4 >= contents.available
      and (
        search.patterns is null
        or c.search_text like all (search.patterns)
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
        cross join lateral (
          select x.id from public.public_places x where x.id = e.publication_id offset 0
        ) r
        where e.map_id = m.id
      )
      and (
        p_sort <> 'featured'
        or (
          select count(r.latitude) >= 3
            and (m.cover_path is not null or count(r.cover_id) > 0)
          from public.map_entries e
          cross join lateral (
            select x.latitude, x.cover_id
            from public.public_places x where x.id = e.publication_id offset 0
          ) r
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
