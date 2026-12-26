-- Community and people's own libraries, joined up.
--
-- What someone reviews is often what others watch, read or visit too. Two
-- questions follow from that, and both are answered here:
--   * `own_copies`: which of these posts are about something the viewer has
--     already? Then a post says so, instead of offering to add it again.
--   * `posts_about`: what do others say about this film, book or place?
-- Both only ever hand out published, allow-listed columns, or the viewer's
-- own items.

-- -----------------------------------------------------------------------------
-- The same thing
-- -----------------------------------------------------------------------------

-- Two names for one person or town: "J. K. Rowling" and "J.K. Rowling",
-- "Neil Gaiman" and "Terry Pratchett, Neil Gaiman". Not knowing isn't a no.
create or replace function private.alike(p_a text, p_b text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when x.a = '' or x.b = '' then true
    else strpos(x.a, x.b) > 0 or strpos(x.b, x.a) > 0
  end
  from (
    select
      regexp_replace(public.search_fold(coalesce(p_a, '')), '[^[:alnum:]]', '', 'g') as a,
      regexp_replace(public.search_fold(coalesce(p_b, '')), '[^[:alnum:]]', '', 'g') as b
  ) x;
$$;

-- Whether two things with the same title are the same thing: a film and its
-- remake aren't, nor are two cafés in different towns. Where a title isn't
-- enough to tell (an article, a video), only its address is.
create or replace function private.same_thing(
  p_type text,
  p_details_a jsonb,
  p_url_a text,
  p_details_b jsonb,
  p_url_b text
)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_url_a = p_url_b then true
    when p_type in ('movie', 'tv_show', 'game') then
      coalesce(left(p_details_a ->> 'year', 4) = left(p_details_b ->> 'year', 4), true)
    when p_type = 'book' then private.alike(p_details_a ->> 'author', p_details_b ->> 'author')
    when p_type = 'place' then private.alike(p_details_a ->> 'city', p_details_b ->> 'city')
    when p_type = 'recipe' then p_url_a is null or p_url_b is null
    else false
  end;
$$;

revoke all on function private.alike(text, text) from public;
revoke all on function private.same_thing(text, jsonb, text, jsonb, text) from public;
-- Asked by `own_copies`, which runs as the viewer.
grant execute on function private.alike(text, text) to authenticated;
grant execute on function private.same_thing(text, jsonb, text, jsonb, text) to authenticated;

create index publications_same_title_idx
  on public.publications (type, public.search_fold(title))
  where status = 'published';

-- -----------------------------------------------------------------------------
-- What the viewer has already
-- -----------------------------------------------------------------------------

-- Runs as the viewer: Row Level Security leaves only their own items.
create or replace function public.own_copies(p_ids uuid[])
returns table (
  publication_id uuid,
  item_id uuid,
  item_type text,
  item_status text,
  item_rating smallint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with posts as materialized (
    select r.id, r.type, public.search_fold(r.title) as name, r.details, r.source_url as url
    from public.public_recommendations r
    where r.id = any (p_ids[1:100])
  ),
  mine as materialized (
    select
      i.id,
      i.type,
      public.search_fold(i.title) as name,
      i.metadata -> 'details' as details,
      coalesce(i.canonical_url, i.original_url) as url,
      i.status,
      i.rating,
      i.updated_at
    from public.items i
    where i.user_id = (select auth.uid())
      and i.deleted_at is null
      and (
        i.type in (select posts.type from posts)
        or i.canonical_url in (select posts.url from posts)
      )
  ),
  found as (
    select posts.id as post, mine.*
    from posts
    join mine on mine.type = posts.type and mine.name = posts.name
    where private.same_thing(posts.type, posts.details, posts.url, mine.details, mine.url)
    union all
    select posts.id as post, mine.*
    from posts
    join mine on mine.url = posts.url
  )
  select distinct on (found.post)
    found.post, found.id, found.type, found.status, found.rating
  from found
  order by found.post, found.updated_at desc, found.id;
$$;

revoke all on function public.own_copies(uuid[]) from public, anon;
grant execute on function public.own_copies(uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- What others say about it
-- -----------------------------------------------------------------------------

-- Posts by other people about one thing: those with something to say first,
-- then the best liked, then the newest. Like every list of Community it leaves
-- out people the viewer blocked, or was blocked by, and the viewer's own.
create or replace function public.posts_about(
  p_type text,
  p_title text,
  p_details jsonb default '{}'::jsonb,
  p_url text default null,
  p_except uuid default null,
  p_limit integer default 6
)
returns setof public.public_recommendations
language sql
stable
security definer
set search_path = ''
as $$
  with found as (
    select p.id, p.caption is not null as says, p.published_at
    from public.discoverable_publications(null, array[p_type], null, null, now()) p
    where p.id is distinct from p_except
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
    select v.* from public.public_recommendations v where v.id = k.id
  ) r
  where k.place <= least(greatest(coalesce(p_limit, 6), 1), 24)
  order by k.place;
$$;

revoke all on function public.posts_about(text, text, jsonb, text, uuid, integer) from public;
grant execute on function public.posts_about(text, text, jsonb, text, uuid, integer)
  to anon, authenticated;

comment on function public.own_copies(uuid[]) is
  'For posts (by id): the viewer''s own item about the same thing, if they have one.';
comment on function public.posts_about(text, text, jsonb, text, uuid, integer) is
  'Published posts by others about one film, show, book, game, place or recipe.';
