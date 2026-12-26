-- Stage 8: recipe and place trackers.
--
-- Recipe and place details (ingredients, steps, times, address, city,
-- coordinates, website, phone...) keep living in `items.metadata.details`,
-- which extraction fills and the `details` lock protects from reprocessing.
-- Two things need real columns because they are validated, sorted and
-- filtered on, and later trackers (films, books...) will use them too:
--   * rating        the owner's 1-5 star rating
--   * completed_on  the day a recipe was tried or a place visited
-- Both are written only by the owner (column grants + Row Level Security);
-- background processing never touches them.

alter table public.items
  add column rating smallint,
  add column completed_on date,
  add constraint items_rating_range check (rating is null or rating between 1 and 5),
  add constraint items_completed_on_range check (
    completed_on is null or completed_on between date '1900-01-01' and date '2200-01-01'
  );

grant insert (rating, completed_on), update (rating, completed_on)
  on public.items to authenticated;

-- Tracker lists: a user's recipes or places by status.
create index items_user_type_status_idx
  on public.items (user_id, type, status)
  where deleted_at is null;
create index items_user_rating_idx
  on public.items (user_id, rating desc)
  where rating is not null;

-- search_library: adds the "rating" sort (highest first, unrated last).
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
  -- Home's broader source groups (the Stage 4 `platform` column).
  p_home_platforms text[] default null
)
returns table (id uuid, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with matches as (
    select i.id, i.created_at, i.updated_at, i.title_sort, i.rating, ci.position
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
          from unnest(p_terms) as term
          where not (
            strpos(i.search_text, term) > 0
            or i.search_fts @@ plainto_tsquery('english'::regconfig, term)
            or exists (
              select 1
              from public.item_tags it
              join public.tags t on t.id = it.tag_id
              where it.item_id = i.id and strpos(lower(t.name), term) > 0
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
    case when p_sort = 'title' then m.title_sort end asc,
    case when p_sort = 'oldest' then m.created_at end asc,
    case when p_sort = 'updated' then m.updated_at end desc,
    case when p_sort = 'oldest' then m.id end asc,
    m.created_at desc,
    m.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 1500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;


revoke all on function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[]
) from public, anon;
grant execute on function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[]
) to authenticated;

-- A cover photo the person chose is theirs too: record it so automatic
-- processing never replaces it.
alter table public.items drop constraint items_locked_fields_valid;
alter table public.items add constraint items_locked_fields_valid check (
  locked_fields <@ array['title', 'type', 'description', 'details', 'cover']::text[]
);
