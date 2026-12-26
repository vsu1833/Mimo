-- =============================================================================
-- Keepsake · Stage 14 · Explore and discovery
--
-- Ranking, filtering and search over what people have already published. No new
-- user data is stored: this adds derived columns, indexes and read functions.
--
-- Privacy model
--   * Everything returned comes from `public_recommendations`, `public_guides`
--     and `public_profiles`, whose column lists stay the allow-list.
--   * The derived columns are computed from the publication itself (approved,
--     public fields), never from the saved item. Private notes, tags, saves
--     and collection names aren't read anywhere in this file.
--   * "For you" reads the viewer's own interests, follows and likes to order
--     results. They change the order only; nothing about them is returned.
--   * Topics come from approved details (genre, cuisine, kind of place, city,
--     platform) and are only listed once two different people share them.
--
-- To undo locally:
--   drop function public.explore_sections, public.discover_recommendations,
--     public.discover_facets, public.discover_guides,
--     public.related_to_recommendation, public.rank_recommendations,
--     public.discoverable_publications;
--   re-run `discover_profiles` and its grants from 20261226000000_social.sql;
--   drop index public.profiles_search_idx, public.recommendation_likes_created_idx,
--     public.recommendation_comments_created_idx, public.publications_recent_idx,
--     public.publications_type_recent_idx;
--   alter table public.publications drop column topics, drop column interests,
--     drop column search_text;
--   alter table public.guides drop column search_text;
--   drop function public.recommendation_interests, public.recommendation_topics,
--     public.recommendation_topic_list, public.recommendation_search_text,
--     public.search_patterns, public.topic_key, public.search_fold;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Text helpers. Pure functions of their arguments.
-- -----------------------------------------------------------------------------

-- Lower case without accents, so "cafe" finds "Café".
create function public.search_fold(p_value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select normalize(
    lower(regexp_replace(normalize(p_value, NFKD), '[\u0300-\u036f]', '', 'g')),
    NFC
  );
$$;

-- "Sci-Fi" and "sci fi" are the same topic: "sci-fi".
create function public.topic_key(p_value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(
    regexp_replace(public.search_fold(p_value), '[[:space:][:punct:]]+', '-', 'g'),
    '-'
  );
$$;

-- The words of a search as LIKE patterns, longest first (the most selective
-- one leads, so the index can use it). Null when there's nothing to look for.
create function public.search_patterns(p_query text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array_agg('%' || public.escape_like(w.word) || '%' order by char_length(w.word) desc, w.word)
  from (
    select distinct ltrim(part, '@') as word
    from regexp_split_to_table(public.search_fold(left(coalesce(p_query, ''), 80)), '\s+') as part
    where ltrim(part, '@') <> ''
    limit 8
  ) w;
$$;

-- -----------------------------------------------------------------------------
-- What a recommendation is about, from its approved details
-- -----------------------------------------------------------------------------

create function public.recommendation_topic_list(p_details jsonb)
returns table (key text, label text, kind text)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select distinct on (t.key) t.key, t.label, t.kind
  from (
    select public.topic_key(part.value) as key, btrim(part.value) as label, f.kind, f.place
    from (values
      ('genre', 'genre', 1, true),
      ('cuisine', 'cuisine', 2, true),
      ('place_category', 'place', 3, true),
      ('platform', 'platform', 4, true),
      -- Kept whole: "Washington, D.C." is one place.
      ('city', 'area', 5, false),
      ('region', 'area', 6, false)
    ) as f(field, kind, place, splits)
    cross join lateral jsonb_array_elements_text(
      case jsonb_typeof(p_details -> f.field)
        when 'array' then p_details -> f.field
        when 'string' then jsonb_build_array(p_details -> f.field)
        else '[]'::jsonb
      end
    ) as v(value)
    cross join lateral regexp_split_to_table(
      v.value,
      case when f.splits then '\s*[,;/|]\s*' else '\s*[;|]\s*' end
    ) as part(value)
  ) t
  where char_length(t.key) between 2 and 60
    and char_length(t.label) <= 60
    and t.key <> 'other'
  order by t.key, t.place, t.label;
$$;

create function public.recommendation_topics(p_details jsonb)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(t.key order by t.key), '{}')
  from public.recommendation_topic_list(p_details) t;
$$;

-- Profile interests (`profiles_interests_valid`) a recommendation speaks to:
-- by what it is, and by what its topics say.
create function public.recommendation_interests(p_type text, p_details jsonb)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  with topics as (
    select array_to_string(public.recommendation_topics(p_details), ' ') as words
  ),
  found as (
    select unnest(
      case p_type
        when 'recipe' then array['recipes', 'food']
        when 'place' then array['travel']
        when 'movie' then array['movies', 'entertainment']
        when 'tv_show' then array['tv', 'entertainment']
        when 'book' then array['books']
        when 'game' then array['gaming', 'entertainment']
        when 'workout' then array['fitness']
        else '{}'::text[]
      end
    ) as interest
    union
    select m.interest
    from topics
    join (values
      ('food', '\m(cafe|coffee|restaurant|bistro|bar|bakery|food|brunch|dessert|deli|tea)'),
      ('photography', '\mphotograph'),
      ('music', '\m(music|musical|concert|jazz|vinyl)'),
      ('art', '\m(art|arts|gallery|museum|painting|sculpture)\M'),
      ('design', '\m(design|interiors?)\M'),
      ('architecture', '\marchitectur'),
      ('fashion', '\mfashion'),
      ('fitness', '\m(fitness|yoga|gym)\M'),
      ('technology', '\m(technology|tech|software|programming)\M'),
      ('nature', '\m(nature|park|garden|gardens|beach|hiking|mountains?|lake)\M'),
      ('podcasts', '\mpodcast')
    ) as m(interest, pattern) on topics.words ~ m.pattern
  )
  select coalesce(array_agg(found.interest order by found.interest), '{}') from found;
$$;

-- Everything public a search should look through. Not the link, phone number
-- or street address.
create function public.recommendation_search_text(
  p_title text,
  p_caption text,
  p_description text,
  p_details jsonb
)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select public.search_fold(left(concat_ws(
    E'\n',
    p_title,
    p_caption,
    (
      select string_agg(v.value, E'\n' order by f.place)
      from unnest(array[
        'author', 'director', 'creator', 'cast', 'developer', 'publisher', 'brand', 'genre',
        'cuisine', 'place_category', 'platform', 'city', 'region', 'venue', 'attribution',
        'source_title', 'ingredients'
      ]) with ordinality as f(field, place)
      cross join lateral jsonb_array_elements_text(
        case jsonb_typeof(p_details -> f.field)
          when 'array' then p_details -> f.field
          when 'string' then jsonb_build_array(p_details -> f.field)
          else '[]'::jsonb
        end
      ) as v(value)
    ),
    p_description
  ), 8000));
$$;

-- These run for whoever writes a row (generated columns and indexes below), and
-- only ever see what they're given.
revoke all on function
  public.search_fold(text),
  public.topic_key(text),
  public.search_patterns(text),
  public.recommendation_topic_list(jsonb),
  public.recommendation_topics(jsonb),
  public.recommendation_interests(text, jsonb),
  public.recommendation_search_text(text, text, text, jsonb)
from public, anon;
grant execute on function
  public.search_fold(text),
  public.topic_key(text),
  public.recommendation_topic_list(jsonb),
  public.recommendation_topics(jsonb),
  public.recommendation_interests(text, jsonb),
  public.recommendation_search_text(text, text, text, jsonb)
to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Derived columns and indexes
-- -----------------------------------------------------------------------------

alter table public.publications
  add column topics text[] not null
    generated always as (public.recommendation_topics(details)) stored,
  add column interests text[] not null
    generated always as (public.recommendation_interests(type, details)) stored,
  add column search_text text not null
    generated always as (
      public.recommendation_search_text(title, caption, description, details)
    ) stored;

alter table public.guides
  add column search_text text not null
    generated always as (public.search_fold(title || E'\n' || coalesce(description, ''))) stored;

create index publications_recent_idx
  on public.publications (published_at desc, id) where status = 'published';
create index publications_type_recent_idx
  on public.publications (type, published_at desc, id) where status = 'published';
create index publications_topics_idx
  on public.publications using gin (topics) where status = 'published';
create index publications_interests_idx
  on public.publications using gin (interests) where status = 'published';
create index publications_search_idx
  on public.publications using gin (search_text extensions.gin_trgm_ops)
  where status = 'published';
create index guides_search_idx
  on public.guides using gin (search_text extensions.gin_trgm_ops)
  where status = 'published';
create index profiles_search_idx
  on public.profiles
  using gin (
    (public.search_fold(coalesce(display_name, '') || ' ' || coalesce(username, '')))
    extensions.gin_trgm_ops
  )
  where onboarded_at is not null;
-- Trending looks at the last few weeks of activity.
create index recommendation_likes_created_idx on public.recommendation_likes (created_at desc);
create index recommendation_comments_created_idx
  on public.recommendation_comments (created_at desc);

-- -----------------------------------------------------------------------------
-- Building blocks (not callable from outside)
-- -----------------------------------------------------------------------------

-- Published recommendations by people with finished profiles that match every
-- filter given. Several types or topics mean any of them. The one place that
-- decides what is discoverable. Inlined into its callers, so it has no
-- settings of its own.
create function public.discoverable_publications(
  p_patterns text[],
  p_types text[],
  p_topics text[],
  p_interest text,
  p_as_of timestamptz
)
returns setof public.publications
language sql
stable
as $$
  select p.*
  from public.publications p
  join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
  where p.status = 'published'
    and p.published_at <= p_as_of
    and (p_types is null or p.type = any (p_types))
    and (p_topics is null or p.topics && p_topics)
    and (p_interest is null or p.interests @> array[p_interest])
    and (
      p_patterns is null
      or (p.search_text like p_patterns[1] and p.search_text like all (p_patterns))
      or p.user_id in (
        select pr.id
        from public.profiles pr
        where pr.onboarded_at is not null
          and public.search_fold(coalesce(pr.display_name, '') || ' ' || coalesce(pr.username, ''))
            like all (p_patterns)
      )
    );
$$;

-- Orders matching recommendations:
--   recent     newest first
--   popular    most liked, then most discussed, then newest
--   trending   recent likes and comments by other people, each counting less as
--              it ages (a week-old like is worth about a third). Only
--              recommendations that have any; nothing is made up to fill space
--   for_you    see below
--   relevance  how well the title matches the search, then most liked
-- Everything is measured as of `p_as_of`, so later pages line up with the first.
create function public.rank_recommendations(
  p_sort text,
  p_query text,
  p_types text[],
  p_topics text[],
  p_interest text,
  p_as_of timestamptz,
  p_limit integer,
  p_offset integer
)
returns table (ranked_id uuid, ranked_place bigint)
language plpgsql
stable
set search_path = ''
as $$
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
      from public.recommendation_likes l
      where l.created_at <= p_as_of
      group by l.publication_id
    ),
    discussed as (
      select c.publication_id, count(*) as total
      from public.recommendation_comments c
      where c.created_at <= p_as_of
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
      from public.recommendation_likes l
      where l.created_at > p_as_of - interval '30 days' and l.created_at <= p_as_of
      union all
      -- One voice per person, however many comments they leave.
      select c.publication_id, c.user_id, max(c.created_at), 0.5
      from public.recommendation_comments c
      where c.created_at > p_as_of - interval '30 days' and c.created_at <= p_as_of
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
    circle as (
      select i.interest, count(*)::double precision / (select count(*) from followed) as share
      from followed
      join public.profiles pr on pr.id = followed.followed_id
      cross join lateral unnest(pr.interests) as i(interest)
      group by i.interest
    ),
    taste as (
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
    scored as (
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
        + ln(1 + (
            select count(*) from public.recommendation_likes l
            where l.publication_id = c.id and l.created_at <= p_as_of
          )::double precision) * 0.6
        + 2 * exp(-extract(epoch from p_as_of - c.published_at)::double precision / 1209600)
          as score
      from pool c
      join public.profiles author on author.id = c.user_id
      cross join me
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
          select count(*) from public.recommendation_likes l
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

revoke all on function
  public.discoverable_publications(text[], text[], text[], text, timestamptz),
  public.rank_recommendations(text, text, text[], text[], text, timestamptz, integer, integer)
from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Public reads
-- -----------------------------------------------------------------------------

-- A page of recommendations in one of the orders above. Rows come from the
-- public view one id at a time, so counts are only computed for the page.
create function public.discover_recommendations(
  p_sort text default 'recent',
  p_query text default null,
  p_types text[] default null,
  p_topics text[] default null,
  p_interest text default null,
  p_as_of timestamptz default null,
  p_limit integer default 24,
  p_offset integer default 0
)
returns setof public.public_recommendations
language sql
stable
security definer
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
    select v.* from public.public_recommendations v where v.id = k.ranked_id
  ) r
  order by k.ranked_place;
$$;

-- Candidates for every recommendation section of Explore in one call. Ids and
-- the few public facts needed to spread them out; the page picks from these so
-- nothing repeats, then reads the chosen rows from the public view.
create function public.explore_sections(p_limit integer default 36)
returns table (
  section text,
  place bigint,
  id uuid,
  type text,
  author_username text,
  title_key text,
  followed boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.sort as section,
    k.ranked_place as place,
    p.id,
    p.type,
    author.username as author_username,
    public.topic_key(p.title) as title_key,
    exists (
      select 1 from public.follows f
      where f.follower_id = (select auth.uid()) and f.followed_id = p.user_id
    ) as followed
  from (values ('for_you'), ('trending'), ('popular'), ('recent')) as s(sort)
  cross join lateral public.rank_recommendations(
    s.sort, null, null, null, null, now(), least(greatest(coalesce(p_limit, 36), 1), 60), 0
  ) k
  join public.publications p on p.id = k.ranked_id
  join public.profiles author on author.id = p.user_id
  -- Discovery is for other people's; and nothing is popular without a like.
  where p.user_id is distinct from (select auth.uid())
    and (
      s.sort <> 'popular'
      or exists (select 1 from public.recommendation_likes l where l.publication_id = p.id)
    )
  order by s.sort, k.ranked_place;
$$;

-- What there is to filter by, with real counts:
--   type      recommendations per type, given every filter except type
--   topic     per topic, given every filter except topic. Listed once two
--             different people share it (or when it's selected)
--   interest  per profile interest, given every filter except interest
-- With `p_covers`, types also carry the image of their latest recommendation.
create function public.discover_facets(
  p_query text default null,
  p_types text[] default null,
  p_topics text[] default null,
  p_interest text default null,
  p_topic_limit integer default 24,
  p_covers boolean default false
)
returns table (facet text, key text, label text, kind text, total bigint, cover_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with search as (
    select public.search_patterns(p_query) as patterns
  ),
  types as (
    select p.type, count(*) as total
    from search
    cross join lateral public.discoverable_publications(
      search.patterns, null, p_topics, p_interest, now()
    ) p
    group by p.type
  ),
  topics as (
    select t.key, count(*) as total, count(distinct p.user_id) as people
    from search
    cross join lateral public.discoverable_publications(
      search.patterns, p_types, null, p_interest, now()
    ) p
    cross join lateral unnest(p.topics) as t(key)
    group by t.key
  ),
  listed as (
    select t.*
    from topics t
    where t.people > 1 or t.key = any (coalesce(p_topics, '{}'))
    order by (t.key = any (coalesce(p_topics, '{}'))) desc, t.total desc, t.key
    limit least(greatest(coalesce(p_topic_limit, 24), 1), 60)
  ),
  interests as (
    select i.interest, count(*) as total
    from search
    cross join lateral public.discoverable_publications(
      search.patterns, p_types, p_topics, null, now()
    ) p
    cross join lateral unnest(p.interests) as i(interest)
    group by i.interest
  )
  select
    'type', y.type, null::text, null::text, y.total,
    case when p_covers then (
      select m.id
      from public.publications p
      join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
      join public.publication_media m on m.publication_id = p.id
      where p.type = y.type and p.status = 'published'
      order by p.published_at desc, p.id, m.created_at desc
      limit 1
    ) end
  from types y
  union all
  -- Named the way its latest recommendations usually write it.
  select 'topic', l.key, named.label, named.kind, l.total, null
  from listed l
  cross join lateral (
    select
      mode() within group (order by t.label) as label,
      mode() within group (order by t.kind) as kind
    from (
      select p.details
      from public.discoverable_publications(null, null, array[l.key], null, now()) p
      order by p.published_at desc, p.id
      limit 20
    ) latest
    cross join lateral public.recommendation_topic_list(latest.details) t
    where t.key = l.key
  ) named
  union all
  select 'interest', i.interest, null, null, i.total, null from interests i
  order by 1, 5 desc, 2;
$$;

-- Published collections that still have something in them. A type, topic or
-- interest matches when at least a quarter of what's inside does, so one café
-- doesn't make a travel guide a café guide. Searches the title, description
-- and creator. Sorts: recent (default), popular (real likes on what's inside),
-- relevance (title matches first).
create function public.discover_guides(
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
stable
security definer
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
    join public.profiles author on author.id = g.user_id and author.onboarded_at is not null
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
            select count(*) from public.recommendation_likes l
            where l.publication_id = p.id and l.created_at <= search.as_of
          ) end
        ), 0) as likes
      from public.guide_entries e
      join public.publications p on p.id = e.publication_id and p.status = 'published'
      join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null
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
  cross join lateral (select x.* from public.public_guides x where x.id = ranked.id) v
  order by ranked.place;
$$;

-- More to see from a published recommendation's page:
--   similar  by other people: sharing topics, or of the same type. Not the same
--            thing again, and each thing once
--   author   the same person's latest
--   guide    published collections it's in, then ones mostly about its topics
-- Nothing for a recommendation that isn't public.
create function public.related_to_recommendation(p_id uuid)
returns table (relation text, place bigint, id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with subject as (
    select p.*
    from public.publications p
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
    where p.id = p_id and p.status = 'published'
  ),
  pool as (
    (
      select p.*
      from subject s
      cross join lateral public.discoverable_publications(null, null, s.topics, null, now()) p
      where cardinality(s.topics) > 0
      order by p.published_at desc, p.id
      limit 300
    )
    union
    (
      select p.*
      from subject s
      cross join lateral public.discoverable_publications(null, array[s.type], null, null, now()) p
      order by p.published_at desc, p.id
      limit 300
    )
  ),
  scored as (
    select
      p.id,
      p.published_at,
      row_number() over (
        partition by p.type, public.search_fold(p.title) order by p.published_at desc, p.id
      ) as copy,
      3 * cardinality(array(select unnest(p.topics) intersect select unnest(s.topics)))
      + case when p.type = s.type then 2 else 0 end
      + case when p.interests && s.interests then 1 else 0 end
      + ln(1 + (
          select count(*) from public.recommendation_likes l where l.publication_id = p.id
        )::double precision) * 0.5
      + exp(-extract(epoch from now() - p.published_at)::double precision / 2592000) as score
    from pool p
    cross join subject s
    where p.id <> s.id
      and p.user_id <> s.user_id
      and p.user_id is distinct from (select auth.uid())
      and not (p.type = s.type and public.search_fold(p.title) = public.search_fold(s.title))
  ),
  nearby as (
    select
      g.id,
      g.published_at,
      bool_or(e.publication_id = s.id) as contains_it,
      count(*) filter (where p.topics && s.topics) as matching,
      count(*) as available
    from subject s
    cross join public.guides g
    join public.profiles owner on owner.id = g.user_id and owner.onboarded_at is not null
    join public.guide_entries e on e.guide_id = g.id
    join public.publications p on p.id = e.publication_id and p.status = 'published'
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
    where g.status = 'published'
    group by g.id, g.published_at
  )
  (
    select 'similar', row_number() over (order by x.score desc, x.published_at desc, x.id), x.id
    from scored x
    where x.copy = 1
    order by 2
    limit 8
  )
  union all
  (
    select 'author', row_number() over (order by p.published_at desc, p.id), p.id
    from subject s
    join public.publications p
      on p.user_id = s.user_id and p.status = 'published' and p.id <> s.id
    order by 2
    limit 4
  )
  union all
  (
    select
      'guide',
      row_number() over (order by n.contains_it desc, n.published_at desc, n.id),
      n.id
    from nearby n
    where n.contains_it or n.matching * 2 >= n.available
    order by 2
    limit 4
  );
$$;

-- People to discover (Stage 11), now also for signed-out visitors, who could
-- already read every profile it lists. Also new: accents don't matter in a
-- search, a search finds people by interest, and suggestions favour people who
-- published something in the last month. Same columns and sorts as before.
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
    select
      nullif(
        public.search_fold(
          left(btrim(regexp_replace(coalesce(p_query, ''), '^\s*@', '')), 60)
        ),
        ''
      ) as term,
      public.search_patterns(left(p_query, 60)) as patterns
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
      public.search_fold(coalesce(pp.display_name, '') || ' ' || pp.username)
        like all (s.patterns) as named,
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
    where pp.id is distinct from v.id
      and (p_interest is null or p_interest = any (pp.interests))
      and (
        s.term is null
        or public.search_fold(coalesce(pp.display_name, '') || ' ' || pp.username)
          like all (s.patterns)
        or (
          char_length(s.term) >= 3
          and exists (
            select 1 from unnest(pp.interests) as i(interest)
            where starts_with(i.interest, s.term)
          )
        )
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
      when c.username = s.term then 0
      when starts_with(c.username, s.term) then 1
      when starts_with(public.search_fold(c.display_name), s.term) then 2
      when c.named then 3
      else 4
    end nulls last,
    case
      when p_sort = 'suggested' then
        cardinality(c.shared) * 3
        + least(c.mutuals, 5) * 2
        + ln(1 + c.followers_count::double precision)
        + least(c.recommendations_count, 10) * 0.3
        + case when c.last_published_at > now() - interval '30 days' then 1 else 0 end
    end desc nulls last,
    case when p_sort = 'popular' then c.followers_count end desc nulls last,
    case when p_sort = 'popular' then c.recommendations_count end desc nulls last,
    case when p_sort = 'active' then c.last_published_at end desc nulls last,
    c.onboarded_at desc,
    c.id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

revoke all on function
  public.discover_recommendations(text, text, text[], text[], text, timestamptz, integer, integer),
  public.explore_sections(integer),
  public.discover_facets(text, text[], text[], text, integer, boolean),
  public.discover_guides(text, text[], text[], text, text, timestamptz, integer, integer),
  public.related_to_recommendation(uuid)
from public;
grant execute on function
  public.discover_recommendations(text, text, text[], text[], text, timestamptz, integer, integer),
  public.explore_sections(integer),
  public.discover_facets(text, text[], text[], text, integer, boolean),
  public.discover_guides(text, text[], text[], text, text, timestamptz, integer, integer),
  public.related_to_recommendation(uuid),
  public.discover_profiles(text, text, text, integer, integer)
to anon, authenticated;
