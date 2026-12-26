-- A quote is its words.
--
-- Whether a reader has what a post is about already was answered by its title
-- and by what tells two titles apart: a film's year, a book's author, a page's
-- address. A quote has none of those, so a quote kept from a post was never
-- found again: after a reload its button said "Save", and pressing it stored
-- the quote a second time. Quotes now go by the words quoted, whatever they
-- are called and however they were typed.

-- -----------------------------------------------------------------------------
-- The words, without what typing them adds
-- -----------------------------------------------------------------------------

-- Spaces, quotation marks and punctuation don't count, nor do capitals and
-- accents. Letters of every script do.
create or replace function private.quoted_words(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      public.search_fold(p_text),
      -- The last three are the Arabic and Urdu question mark, comma and full stop.
      '[[:space:]"''`“”„‘’‚«»‹›「」.,;:!?…¿¡।॥。、，！？—–\u061f\u060c\u06d4-]+',
      ' ',
      'g'
    )
  );
$$;

revoke all on function private.quoted_words(text) from public;
-- Asked by `own_copies`, which runs as the viewer.
grant execute on function private.quoted_words(text) to authenticated;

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
    select
      r.id,
      r.type,
      case
        when r.type = 'quote' then private.quoted_words(coalesce(r.description, r.title))
        else public.search_fold(r.title)
      end as name,
      r.details,
      r.source_url as url
    from public.guide_recommendations r
    where r.id = any (p_ids[1:100])
  ),
  mine as materialized (
    select
      i.id,
      i.type,
      case
        when i.type = 'quote' then private.quoted_words(coalesce(i.description, i.title))
        else public.search_fold(i.title)
      end as name,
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
    where (posts.type = 'quote' and posts.name <> '')
      or private.same_thing(posts.type, posts.details, posts.url, mine.details, mine.url)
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
