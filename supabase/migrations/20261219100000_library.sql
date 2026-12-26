-- =============================================================================
-- Keepsake · Stage 4 · Personal library
--
-- Privacy model
--   * Every library row belongs to exactly one user and is private to them.
--     There are no public or shared policies on any table in this migration,
--     so nothing here can surface on a public profile or to another user.
--   * `user_id` is filled in from the session (`auth.uid()`) and clients can't
--     set or change it.
--   * Link tables (item ↔ tag, collection ↔ item) and item assets carry the
--     owner's id and use composite foreign keys, so a row can only ever join
--     things that belong to the same person.
--   * Item files live in a private storage bucket, inside the owner's folder.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

create or replace function public.is_item_url(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value ~* '^https?://[^\s/$.?#][^\s]*$' and char_length(value) <= 2048;
$$;

-- Lower-cased text used for library search: the main fields plus every string
-- value in the item's metadata (author, attribution, site name, ...).
create or replace function public.item_search_text(
  title text,
  description text,
  notes text,
  source text,
  url text,
  metadata jsonb
)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(
    coalesce(title, '') || ' ' ||
    coalesce(description, '') || ' ' ||
    coalesce(notes, '') || ' ' ||
    coalesce(source, '') || ' ' ||
    coalesce(url, '') || ' ' ||
    coalesce((
      select string_agg(value #>> '{}', ' ')
      from jsonb_path_query(metadata, 'strict $.** ? (@.type() == "string")') as value
    ), '')
  );
$$;

-- -----------------------------------------------------------------------------
-- items: everything a person saves, one flexible table for every content type.
-- Type-specific details (runtime, ingredients, coordinates, ...) go in
-- `metadata`, so later stages can add them without new tables.
-- -----------------------------------------------------------------------------

create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  description text,
  original_url text,
  canonical_url text,
  -- Where it came from, e.g. "YouTube" or "nytimes.com".
  source text,
  thumbnail_url text,
  -- Extracted, type-specific details. Always a JSON object.
  metadata jsonb not null default '{}'::jsonb,
  -- Private note the owner attaches to the item.
  notes text,
  is_favorite boolean not null default false,
  -- Reading / watching / cooking progress. Labels depend on the type.
  status text not null default 'saved',
  archived_at timestamptz,
  -- Set when the item is moved to Trash; cleared when it is restored.
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  title_sort text generated always as (lower(title)) stored,
  search_text text generated always as (
    public.item_search_text(title, description, notes, source, original_url, metadata)
  ) stored,
  -- Where the item lives, for source filters. Mirrors `itemPlatform` in the app.
  platform text generated always as (
    case
      when coalesce(source, '') || ' ' || coalesce(canonical_url, original_url, '')
        ~* '(youtube|youtu\.be)' then 'youtube'
      when coalesce(source, '') || ' ' || coalesce(canonical_url, original_url, '')
        ~* 'instagram' then 'instagram'
      when type = 'place' then 'place'
      when type = 'book' then 'book'
      when type in ('movie', 'tv_show') then 'film'
      when type = 'product' then 'product'
      when type = 'image' then 'image'
      when type in ('note', 'quote') then 'note'
      else 'web'
    end
  ) stored,

  constraint items_id_user_key unique (id, user_id),
  constraint items_type_valid check (type in (
    'article', 'website', 'social_post', 'video', 'image', 'pdf', 'note', 'quote',
    'recipe', 'place', 'movie', 'tv_show', 'book', 'game', 'product', 'workout',
    'guide', 'event'
  )),
  constraint items_title_length check (char_length(btrim(title)) between 1 and 300),
  constraint items_description_length
    check (description is null or char_length(description) <= 20000),
  constraint items_notes_length check (notes is null or char_length(notes) <= 5000),
  constraint items_source_length check (source is null or char_length(source) <= 120),
  constraint items_original_url_valid
    check (original_url is null or public.is_item_url(original_url)),
  constraint items_canonical_url_valid
    check (canonical_url is null or public.is_item_url(canonical_url)),
  constraint items_thumbnail_url_valid
    check (thumbnail_url is null or public.is_item_url(thumbnail_url)),
  constraint items_metadata_object check (
    jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 32768
  ),
  constraint items_status_valid check (status in ('saved', 'in_progress', 'completed'))
);

comment on table public.items is
  'Saved items. Private to their owner; never exposed publicly.';

-- Listing: newest/oldest first and A–Z, per user.
create index items_user_created_idx on public.items (user_id, created_at desc, id desc);
create index items_user_title_idx on public.items (user_id, title_sort, id);
create index items_user_type_idx on public.items (user_id, type);
-- Substring search over the search text.
create index items_search_idx on public.items using gin (search_text extensions.gin_trgm_ops);

create trigger items_touch_updated_at
  before update on public.items
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Tags (user-defined labels) and item ↔ tag links
-- -----------------------------------------------------------------------------

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),

  constraint tags_id_user_key unique (id, user_id),
  constraint tags_name_length check (char_length(btrim(name)) between 1 and 40)
);

-- One tag per name per person, ignoring case.
create unique index tags_user_name_key on public.tags (user_id, lower(name));

create table public.item_tags (
  item_id uuid not null,
  tag_id uuid not null,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),

  primary key (item_id, tag_id),
  -- Both sides must belong to the same user as the link.
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  foreign key (tag_id, user_id) references public.tags (id, user_id) on delete cascade
);

create index item_tags_tag_idx on public.item_tags (tag_id);
create index item_tags_user_idx on public.item_tags (user_id);

-- -----------------------------------------------------------------------------
-- Collections and collection ↔ item links
-- -----------------------------------------------------------------------------

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint collections_id_user_key unique (id, user_id),
  constraint collections_name_length check (char_length(btrim(name)) between 1 and 80),
  constraint collections_description_length
    check (description is null or char_length(description) <= 500)
);

create index collections_user_idx on public.collections (user_id, created_at desc);

create trigger collections_touch_updated_at
  before update on public.collections
  for each row execute function public.touch_updated_at();

create table public.collection_items (
  collection_id uuid not null,
  item_id uuid not null,
  user_id uuid not null default auth.uid(),
  added_at timestamptz not null default now(),

  primary key (collection_id, item_id),
  foreign key (collection_id, user_id)
    references public.collections (id, user_id) on delete cascade,
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade
);

create index collection_items_item_idx on public.collection_items (item_id);
create index collection_items_user_idx on public.collection_items (user_id);

-- -----------------------------------------------------------------------------
-- Item assets: files stored for an item (thumbnails, images, PDFs).
-- -----------------------------------------------------------------------------

create table public.item_assets (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  user_id uuid not null default auth.uid(),
  kind text not null,
  storage_path text not null unique,
  mime_type text not null,
  byte_size bigint,
  width integer,
  height integer,
  created_at timestamptz not null default now(),

  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  constraint item_assets_kind_valid check (kind in ('thumbnail', 'image', 'document', 'file')),
  -- Files must live in the owner's own folder of the item-assets bucket.
  constraint item_assets_path_owned check (storage_path like user_id::text || '/%'),
  constraint item_assets_mime_length check (char_length(mime_type) <= 100),
  constraint item_assets_size_valid check (byte_size is null or byte_size > 0),
  constraint item_assets_dimensions_valid check (
    (width is null or width > 0) and (height is null or height > 0)
  )
);

create index item_assets_item_idx on public.item_assets (item_id);
create index item_assets_user_idx on public.item_assets (user_id);

-- -----------------------------------------------------------------------------
-- Row Level Security and privileges: owner-only on every table.
-- -----------------------------------------------------------------------------

alter table public.items enable row level security;
alter table public.tags enable row level security;
alter table public.item_tags enable row level security;
alter table public.collections enable row level security;
alter table public.collection_items enable row level security;
alter table public.item_assets enable row level security;

-- Signed-out visitors get nothing. Signed-in users get only what they need;
-- `id`, `user_id` and timestamps are never writable by clients.
revoke all on public.items, public.tags, public.item_tags, public.collections,
  public.collection_items, public.item_assets from anon, authenticated;

grant select, delete on public.items to authenticated;
grant insert (
  type, title, description, original_url, canonical_url, source, thumbnail_url,
  metadata, notes, is_favorite, status, archived_at, deleted_at
) on public.items to authenticated;
grant update (
  type, title, description, original_url, canonical_url, source, thumbnail_url,
  metadata, notes, is_favorite, status, archived_at, deleted_at
) on public.items to authenticated;

grant select, delete on public.tags to authenticated;
grant insert (name), update (name) on public.tags to authenticated;

grant select, delete on public.item_tags to authenticated;
grant insert (item_id, tag_id) on public.item_tags to authenticated;

grant select, delete on public.collections to authenticated;
grant insert (name, description), update (name, description)
  on public.collections to authenticated;

grant select, delete on public.collection_items to authenticated;
grant insert (collection_id, item_id) on public.collection_items to authenticated;

grant select, delete on public.item_assets to authenticated;
grant insert (item_id, kind, storage_path, mime_type, byte_size, width, height)
  on public.item_assets to authenticated;

-- One "owner only" policy per table and operation.
create policy "Owners can read their items" on public.items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add items" on public.items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their items" on public.items
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners can delete their items" on public.items
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their tags" on public.tags
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add tags" on public.tags
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can rename their tags" on public.tags
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners can delete their tags" on public.tags
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their item tags" on public.item_tags
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can tag their items" on public.item_tags
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can untag their items" on public.item_tags
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their collections" on public.collections
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add collections" on public.collections
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their collections" on public.collections
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners can delete their collections" on public.collections
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their collection items" on public.collection_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add to their collections" on public.collection_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can remove from their collections" on public.collection_items
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their item assets" on public.item_assets
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add item assets" on public.item_assets
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can delete their item assets" on public.item_assets
  for delete to authenticated using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- Per-type counts for the signed-in user (library filters). The view runs with
-- the caller's permissions, so Row Level Security limits it to their own items.
-- -----------------------------------------------------------------------------

create view public.library_type_counts
with (security_invoker = on)
as
select
  type,
  count(*) filter (where deleted_at is null and archived_at is null) as active,
  count(*) filter (
    where deleted_at is null and archived_at is null
      and created_at > now() - interval '30 days'
  ) as recent,
  count(*) filter (
    where deleted_at is null and archived_at is null and is_favorite
  ) as favorites,
  count(*) filter (where deleted_at is null and archived_at is not null) as archived,
  count(*) filter (where deleted_at is not null) as trashed
from public.items
group by type;

revoke all on public.library_type_counts from anon, authenticated;
grant select on public.library_type_counts to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: item assets (private)
--
-- Unlike profile images, these files are never public: they can only be read,
-- written or deleted by their owner, inside a folder named after their user id.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-assets',
  'item-assets',
  false,
  26214400,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can read their own item assets"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'item-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can upload their own item assets"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'item-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can replace their own item assets"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'item-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'item-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete their own item assets"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'item-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
