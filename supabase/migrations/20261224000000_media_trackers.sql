-- Stage 9: films, TV shows, books and games.
--
-- These trackers reuse `items` (type movie / tv_show / book / game), the
-- Stage 8 `rating` and `completed_on` columns, tags and collections. Their
-- details (year, genre, director, author, pages, platforms...) stay in
-- `metadata.details`, protected by the `details` lock. What's new:
--   * status 'dropped' (stopped watching, reading or playing)
--   * `metadata.progress`: the owner's lightweight progress
--     ({"season": 2, "episode": 5} or {"page": 120, "percent": 40}),
--     checked here so only sensible whole numbers can be stored
--   * smart-collection rules can use 'dropped' and a genre
--   * search_library: genre/author/platform filters, a minimum rating and a
--     release-year sort
--   * entries added by hand (no link) aren't queued for processing

alter table public.items drop constraint items_status_valid;
alter table public.items add constraint items_status_valid check (
  status in ('saved', 'in_progress', 'completed', 'dropped')
);

create or replace function public.item_progress_valid(progress jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  key text;
  value jsonb;
  amount numeric;
begin
  if progress is null then
    return true;
  end if;
  if jsonb_typeof(progress) <> 'object' then
    return false;
  end if;
  for key, value in select * from jsonb_each(progress) loop
    if jsonb_typeof(value) <> 'number' then
      return false;
    end if;
    amount := (value #>> '{}')::numeric;
    if amount <> trunc(amount) then
      return false;
    end if;
    case key
      when 'season' then
        if amount not between 1 and 200 then return false; end if;
      when 'episode' then
        if amount not between 1 and 2000 then return false; end if;
      when 'page' then
        if amount not between 0 and 100000 then return false; end if;
      when 'percent' then
        if amount not between 0 and 100 then return false; end if;
      else
        return false;
    end case;
  end loop;
  return true;
end;
$$;

alter table public.items add constraint items_progress_valid check (
  public.item_progress_valid(metadata -> 'progress')
);

create or replace function public.collection_rules_valid(rules jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  key text;
  value jsonb;
  entry jsonb;
begin
  if rules is null or jsonb_typeof(rules) <> 'object' then
    return false;
  end if;
  if (select count(*) from jsonb_object_keys(rules)) = 0 then
    return false;
  end if;

  for key, value in select * from jsonb_each(rules) loop
    case key
      when 'types', 'tags', 'platforms', 'statuses' then
        if jsonb_typeof(value) <> 'array'
          or jsonb_array_length(value) not between 1 and 20 then
          return false;
        end if;
        for entry in select * from jsonb_array_elements(value) loop
          if jsonb_typeof(entry) <> 'string' then
            return false;
          end if;
          if key = 'types' and not (entry #>> '{}') = any (array[
            'article', 'website', 'social_post', 'video', 'image', 'pdf', 'note', 'quote',
            'recipe', 'place', 'movie', 'tv_show', 'book', 'game', 'product', 'workout',
            'guide', 'event'
          ]) then
            return false;
          end if;
          if key = 'tags' and (entry #>> '{}') !~
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            return false;
          end if;
          if key = 'platforms' and not (entry #>> '{}') = any (array[
            'youtube', 'tiktok', 'instagram', 'x', 'reddit', 'pinterest', 'facebook',
            'threads', 'vimeo', 'web', 'upload', 'note'
          ]) then
            return false;
          end if;
          if key = 'statuses' and not (entry #>> '{}') = any (array[
            'saved', 'in_progress', 'completed', 'dropped'
          ]) then
            return false;
          end if;
        end loop;
      when 'genre' then
        if jsonb_typeof(value) <> 'string'
          or char_length(btrim(value #>> '{}')) not between 1 and 60 then
          return false;
        end if;
      when 'favorite' then
        if jsonb_typeof(value) <> 'boolean' then
          return false;
        end if;
      when 'savedWithinDays' then
        if jsonb_typeof(value) <> 'number'
          or (value #>> '{}')::numeric not between 1 and 3650
          or (value #>> '{}')::numeric <> trunc((value #>> '{}')::numeric) then
          return false;
        end if;
      when 'savedAfter', 'savedBefore' then
        if jsonb_typeof(value) <> 'string'
          or (value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
          return false;
        end if;
      else
        return false;
    end case;
  end loop;
  return true;
end;
$$;

-- search_library gains two parameters, so the old version is replaced.
drop function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[]
);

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
  p_home_platforms text[] default null,
  -- Detail filters, e.g. [{"key": "genre", "value": "drama"}]: the saved
  -- detail must contain each text (case-insensitive). Only genre, author and
  -- platform can be filtered on.
  p_facets jsonb default null,
  -- Only items rated at least this many stars.
  p_min_rating smallint default null
)
returns table (id uuid, total bigint)
language sql
stable
security invoker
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

revoke all on function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[], jsonb, smallint
) from public, anon;
grant execute on function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[], jsonb, smallint
) to authenticated;

-- Films, shows, books and games added by hand (no link) have nothing to read,
-- so they start as "skipped" like notes, instead of waiting for processing.
create or replace function public.items_set_enrichment_skip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.enrichment_status = 'pending' and (
    new.type in ('note', 'quote')
    or (new.type in ('movie', 'tv_show', 'book', 'game') and new.original_url is null)
  ) then
    new.enrichment_status := 'skipped';
  end if;
  return new;
end;
$$;
