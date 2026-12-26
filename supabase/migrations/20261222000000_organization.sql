-- =============================================================================
-- Keepsake · Stage 7 · Tags, collections, smart collections and search
--
-- Builds on the Stage 4 tables (tags, item_tags, collections, collection_items).
-- Privacy model is unchanged: everything is owner-only under Row Level Security,
-- `user_id` always comes from the session, and composite foreign keys mean a
-- link can only join rows of the same person.
--
--   * collections: `kind` (manual | smart), validated `rules` for smart
--     collections, and a cover (one of the owner's items, or an uploaded image
--     in the owner's private folder).
--   * collection_items: `position` for manual ordering. Smart collections can't
--     hold items; their contents are computed from the rules.
--   * items: `source_platform` (YouTube, TikTok, Reddit, …) and `search_fts`
--     (full-text search) as generated columns.
--   * search_library(): one database-side search for every list, with filters,
--     sorting and pagination. Runs with the caller's permissions (RLS applies).
--   * tag_counts: tags with how many saves use them (caller's rows only).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Smart collection rules
--
-- A flat object; every condition present must match (AND). Within a list
-- condition, any listed value matches (OR), except tags: an item needs every
-- listed tag.
--   { "types": ["recipe"], "tags": ["<tag id>"], "platforms": ["youtube"],
--     "favorite": true, "savedWithinDays": 30, "savedAfter": "2026-01-01",
--     "savedBefore": "2026-12-31", "statuses": ["saved"] }
-- -----------------------------------------------------------------------------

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
            'saved', 'in_progress', 'completed'
          ]) then
            return false;
          end if;
        end loop;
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

-- -----------------------------------------------------------------------------
-- collections: kind, rules and cover
-- -----------------------------------------------------------------------------

alter table public.collections
  add column kind text not null default 'manual',
  add column rules jsonb,
  add column cover_item_id uuid,
  add column cover_path text,
  add constraint collections_kind_valid check (kind in ('manual', 'smart')),
  add constraint collections_rules_kind check ((kind = 'smart') = (rules is not null)),
  add constraint collections_rules_valid
    check (rules is null or public.collection_rules_valid(rules)),
  -- Uploaded covers live in the owner's folder of the private item-assets bucket.
  add constraint collections_cover_path_owned check (
    cover_path is null
    or (cover_path like user_id::text || '/collections/%' and char_length(cover_path) <= 300)
  ),
  -- A chosen cover must be one of the owner's own items; deleting the item
  -- just clears the cover.
  add constraint collections_cover_item_fk foreign key (cover_item_id, user_id)
    references public.items (id, user_id) on delete set null (cover_item_id);

create index collections_user_updated_idx on public.collections (user_id, updated_at desc);
create index collections_cover_item_idx on public.collections (cover_item_id)
  where cover_item_id is not null;

-- `kind` is chosen once, when the collection is created.
grant insert (kind, rules, cover_item_id, cover_path) on public.collections to authenticated;
grant update (rules, cover_item_id, cover_path) on public.collections to authenticated;

-- -----------------------------------------------------------------------------
-- collection_items: manual order
-- -----------------------------------------------------------------------------

-- Lower comes first. New additions get a smaller number than everything
-- before them, so they appear at the top until the owner reorders.
alter table public.collection_items
  add column position bigint not null
    default (-(extract(epoch from clock_timestamp()) * 1000))::bigint;

create index collection_items_order_idx on public.collection_items (collection_id, position);

grant update (position) on public.collection_items to authenticated;

create policy "Owners can reorder their collection items" on public.collection_items
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Smart collections are computed from their rules and never hold items.
create or replace function public.collection_items_manual_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.collections c
    where c.id = new.collection_id and c.kind <> 'manual'
  ) then
    raise exception 'Smart collections are filled by their rules'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger collection_items_manual_only
  before insert on public.collection_items
  for each row execute function public.collection_items_manual_only();

-- Adding or removing items counts as updating the collection ("recently used").
-- Security definer because clients can't write `updated_at`; it only touches the
-- collection the changed row belongs to, which the caller already owns (RLS on
-- collection_items checked that).
create or replace function public.collection_items_touch_collection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.collections
  set updated_at = now()
  where id = coalesce(new.collection_id, old.collection_id);
  return null;
end;
$$;

create trigger collection_items_touch_collection
  after insert or delete on public.collection_items
  for each row execute function public.collection_items_touch_collection();

-- Trigger functions aren't for calling directly.
revoke all on function public.collection_items_manual_only() from public, anon, authenticated;
revoke all on function public.collection_items_touch_collection()
  from public, anon, authenticated;

-- Saves a new manual order in one statement. Runs as the caller, so Row Level
-- Security limits it to their own rows; ids that aren't in the collection are ignored.
create or replace function public.reorder_collection(p_collection_id uuid, p_item_ids uuid[])
returns integer
language sql
security invoker
set search_path = ''
as $$
  -- Renumbers the whole collection: the given saves first, in the given order,
  -- then every other save in its current order (same tie-break as
  -- search_library). So reordering the first page never reshuffles the rest.
  with requested as (
    select o.item_id, o.ord
    from unnest(p_item_ids) with ordinality as o (item_id, ord)
  ),
  ranked as (
    select
      ci.item_id,
      row_number() over (
        order by r.ord asc nulls last, ci.position asc, i.created_at desc, i.id desc
      ) as rn
    from public.collection_items ci
    join public.items i on i.id = ci.item_id
    left join requested r on r.item_id = ci.item_id
    where ci.collection_id = p_collection_id
      and ci.user_id = (select auth.uid())
  ),
  updated as (
    update public.collection_items ci
    set position = ranked.rn
    from ranked
    where ci.collection_id = p_collection_id
      and ci.item_id = ranked.item_id
      and ci.user_id = (select auth.uid())
      and ci.position is distinct from ranked.rn
    returning 1
  )
  select count(*)::integer from updated;
$$;

revoke all on function public.reorder_collection(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_collection(uuid, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- items: source platform and full-text search
-- -----------------------------------------------------------------------------

-- Host of a link, lower-cased and without "www.".
create or replace function public.url_host(url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(substring(url from '^https?://([^/:?#]+)')), '^www\.', '');
$$;

alter table public.items
  add column source_platform text generated always as (
    case
      when type in ('note', 'quote') then 'note'
      when coalesce(canonical_url, original_url) is null then 'upload'
      when public.url_host(coalesce(canonical_url, original_url))
        ~ '(^|\.)(youtube\.com|youtu\.be)$' then 'youtube'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)tiktok\.com$'
        then 'tiktok'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)instagram\.com$'
        then 'instagram'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(x\.com|twitter\.com)$'
        then 'x'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(reddit\.com|redd\.it)$'
        then 'reddit'
      when public.url_host(coalesce(canonical_url, original_url))
        ~ '(^|\.)(pinterest\.[a-z.]+|pin\.it)$' then 'pinterest'
      when public.url_host(coalesce(canonical_url, original_url))
        ~ '(^|\.)(facebook\.com|fb\.watch)$' then 'facebook'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)threads\.(net|com)$'
        then 'threads'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)vimeo\.com$'
        then 'vimeo'
      else 'web'
    end
  ) stored,
  -- Words (with English stemming) from the title, text, note, source, link and
  -- every string in the metadata (site, author, summary, ingredients, …).
  add column search_fts tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
    setweight(
      to_tsvector(
        'english'::regconfig,
        public.item_search_text(null, description, notes, source, original_url, metadata)
      ),
      'B'
    )
  ) stored;

create index items_user_platform_idx on public.items (user_id, source_platform);
create index items_user_updated_idx on public.items (user_id, updated_at desc, id desc);
create index items_search_fts_idx on public.items using gin (search_fts);

-- -----------------------------------------------------------------------------
-- Search: one function for every list (library sections, Home, collections,
-- smart collections). Returns matching ids in order plus the total count.
--
--   p_state   active | archived | kept (active + archived) | trashed
--   p_terms   lower-cased words; each must appear in the item's text, its
--             metadata, its tags, or match its words (stemmed full-text)
--   p_sort    recent | oldest | title | updated | position (collection order)
-- -----------------------------------------------------------------------------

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
    select i.id, i.created_at, i.updated_at, i.title_sort, ci.position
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

-- -----------------------------------------------------------------------------
-- Tags with how many saves (not in Trash) use them. Runs with the caller's
-- permissions, so Row Level Security limits it to their own tags and items.
-- -----------------------------------------------------------------------------

create view public.tag_counts
with (security_invoker = on)
as
select
  t.id,
  t.name,
  t.created_at,
  count(i.id) filter (where i.deleted_at is null) as item_count
from public.tags t
left join public.item_tags it on it.tag_id = t.id
left join public.items i on i.id = it.item_id
group by t.id, t.name, t.created_at;

revoke all on public.tag_counts from anon, authenticated;
grant select on public.tag_counts to authenticated;

-- -----------------------------------------------------------------------------
-- Collections with how many saves they hold (not counting Trash). Caller's
-- rows only (security invoker + RLS).
-- -----------------------------------------------------------------------------

create view public.collection_stats
with (security_invoker = on)
as
select
  ci.collection_id,
  count(*) filter (where i.deleted_at is null) as item_count
from public.collection_items ci
join public.items i on i.id = ci.item_id
group by ci.collection_id;

revoke all on public.collection_stats from anon, authenticated;
grant select on public.collection_stats to authenticated;
