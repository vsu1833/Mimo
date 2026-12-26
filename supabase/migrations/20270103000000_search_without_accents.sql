-- Searching the library ignores accents, the way searching Explore already
-- does: "belem" finds "Pastéis de Belém" and "tiramisu" finds "Tiramisù".
-- Only the comparison of the typed words changes; everything else about
-- `search_library` is as it was.
create or replace function public.search_library(
  p_state text default 'active',
  p_types text[] default null,
  p_platforms text[] default null,
  p_tag_ids uuid[] default null,
  p_collection_id uuid default null,
  p_favorite boolean default null,
  p_saved_after timestamptz default null,
  p_saved_before timestamptz default null,
  p_statuses text[] default null,
  p_terms text[] default null,
  p_sort text default 'recent',
  p_limit integer default 30,
  p_offset integer default 0,
  p_home_platforms text[] default null,
  p_facets jsonb default null,
  p_min_rating smallint default null
)
returns table (id uuid, total bigint)
language sql
stable
set search_path = ''
as $$
  with matches as (
    select
      i.id, i.created_at, i.updated_at, i.title_sort, i.rating, ci.position,
      substring(i.metadata #>> '{details,year}' from '\y(1[0-9]{3}|20[0-9]{2}|2100)\y')::integer
        as release_year
    from public.items i
    left join public.collection_items ci
      on ci.collection_id = p_collection_id and ci.item_id = i.id
    where i.user_id = (select auth.uid())
      and case p_state
        when 'active' then i.deleted_at is null and i.archived_at is null
        when 'archived' then i.deleted_at is null and i.archived_at is not null
        when 'kept' then i.deleted_at is null
        when 'trashed' then i.deleted_at is not null
        else false
      end
      and (p_types is null or i.type = any (p_types))
      and (p_platforms is null or i.source_platform = any (p_platforms))
      and (p_home_platforms is null or i.platform = any (p_home_platforms))
      and (p_favorite is null or i.is_favorite = p_favorite)
      and (p_saved_after is null or i.created_at >= p_saved_after)
      and (p_saved_before is null or i.created_at < p_saved_before)
      and (p_statuses is null or i.status = any (p_statuses))
      and (p_min_rating is null or i.rating >= p_min_rating)
      and (
        p_facets is null
        or not exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(p_facets) = 'array' then p_facets else '[]'::jsonb end
          ) as f
          where coalesce(f ->> 'key', '') not in ('genre', 'author', 'platform')
            or strpos(
              lower(coalesce(i.metadata -> 'details' ->> (f ->> 'key'), '')),
              lower(btrim(coalesce(f ->> 'value', '')))
            ) = 0
        )
      )
      and (p_collection_id is null or ci.item_id is not null)
      and (
        p_tag_ids is null
        or (
          select count(distinct it.tag_id)
          from public.item_tags it
          where it.item_id = i.id and it.tag_id = any (p_tag_ids)
        ) = (select count(distinct t) from unnest(p_tag_ids) as t)
      )
      and (
        p_terms is null
        or not exists (
          select 1
          from (
            select t as term, public.search_fold(t) as plain from unnest(p_terms) as t
          ) as wanted
          where not (
            strpos(i.search_text, wanted.term) > 0
            or strpos(i.search_text, wanted.plain) > 0
            -- Only text with letters beyond plain ASCII has accents to ignore.
            or (
              octet_length(i.search_text) > length(i.search_text)
              and strpos(public.search_fold(i.search_text), wanted.plain) > 0
            )
            or i.search_fts @@ plainto_tsquery('english'::regconfig, wanted.term)
            or exists (
              select 1
              from public.item_tags it
              join public.tags t on t.id = it.tag_id
              where it.item_id = i.id and strpos(public.search_fold(t.name), wanted.plain) > 0
            )
          )
        )
      )
  )
  select m.id, count(*) over () as total
  from matches m
  order by
    case when p_sort = 'position' then m.position end asc nulls last,
    case when p_sort = 'rating' then m.rating end desc nulls last,
    case when p_sort = 'year' then m.release_year end desc nulls last,
    case when p_sort = 'title' then m.title_sort end asc,
    case when p_sort = 'oldest' then m.created_at end asc,
    case when p_sort = 'updated' then m.updated_at end desc,
    case when p_sort = 'oldest' then m.id end asc,
    m.created_at desc,
    m.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 1500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
