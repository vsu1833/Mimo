-- =============================================================================
-- Keepsake · Stage 5 · Universal saving
--
-- Saving reuses the Stage 4 tables (`items`, `item_assets`) and the private
-- `item-assets` bucket. This migration only adds what saving needs:
--   * a fast lookup for "have I already saved this link?",
--   * the original file name of an upload, for display and downloads,
--   * stricter checks on asset records, matching what the app accepts.
-- =============================================================================

-- Duplicate check on save: one user's live items by normalized link.
create index items_user_canonical_url_idx
  on public.items (user_id, canonical_url)
  where canonical_url is not null and deleted_at is null;

-- Original file name of an upload (never used as a storage path).
alter table public.item_assets add column file_name text;

alter table public.item_assets
  add constraint item_assets_file_name_valid check (
    file_name is null
    or (char_length(file_name) between 1 and 200 and file_name !~ '[/\\[:cntrl:]]')
  ),
  -- Only the formats the app accepts and serves.
  add constraint item_assets_mime_allowed check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'application/pdf'
  )),
  -- Mirrors the item-assets bucket's 25 MB limit.
  add constraint item_assets_size_limit check (byte_size is null or byte_size <= 26214400);

grant insert (file_name) on public.item_assets to authenticated;
