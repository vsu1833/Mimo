-- =============================================================================
-- Keepsake · Stage 6 · Automatic details and AI understanding ("enrichment")
--
-- After an item is saved it is processed in the background: details are read
-- from the link or file, optionally analyzed by an AI model, and written back.
-- This migration adds:
--   * processing state on items (pending → processing → ready/partial/failed),
--   * `locked_fields`: fields the person has set or corrected themselves, which
--     automatic processing must never overwrite,
--   * `item_extracts`: readable text taken from an article, PDF, post or image
--     (kept out of `items.metadata` so lists stay small).
-- Everything stays owner-only. Processing runs as the signed-in user, through
-- the same Row Level Security as every other write.
-- =============================================================================

alter table public.items
  add column enrichment_status text not null default 'pending',
  add column enrichment_error text,
  add column enrichment_attempts integer not null default 0,
  add column enrichment_started_at timestamptz,
  add column enriched_at timestamptz,
  add column enrichment_fingerprint text,
  add column locked_fields text[] not null default '{}',
  add constraint items_enrichment_status_valid check (
    enrichment_status in ('pending', 'processing', 'ready', 'partial', 'failed', 'skipped')
  ),
  add constraint items_enrichment_error_length check (char_length(enrichment_error) <= 300),
  add constraint items_enrichment_attempts_range check (enrichment_attempts between 0 and 50),
  add constraint items_enrichment_fingerprint_length check (
    char_length(enrichment_fingerprint) <= 128
  ),
  add constraint items_locked_fields_valid check (
    locked_fields <@ array['title', 'type', 'description', 'details']::text[]
  );

-- Extracted details (summary, structured recipe/place/… fields) live in
-- metadata; give them a little more room than Stage 4 allowed.
alter table public.items drop constraint items_metadata_object;
alter table public.items add constraint items_metadata_object check (
  jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 65536
);

-- Finding work: an owner's items waiting to be processed.
create index items_user_enrichment_idx
  on public.items (user_id, enrichment_status)
  where enrichment_status in ('pending', 'processing');

grant insert (locked_fields) on public.items to authenticated;
grant update (
  enrichment_status, enrichment_error, enrichment_attempts, enrichment_started_at,
  enriched_at, enrichment_fingerprint, locked_fields
) on public.items to authenticated;

-- -----------------------------------------------------------------------------
-- item_extracts: readable text for one item (one row per item).
-- -----------------------------------------------------------------------------
create table public.item_extracts (
  item_id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,
  content text not null,
  source_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_extracts_item_fk foreign key (item_id, user_id)
    references public.items (id, user_id) on delete cascade,
  constraint item_extracts_kind_valid check (
    kind in ('article', 'post', 'transcript', 'pdf_text', 'image_text', 'description')
  ),
  constraint item_extracts_content_length check (char_length(content) between 1 and 100000),
  constraint item_extracts_source_url_valid check (
    source_url is null or public.is_item_url(source_url)
  )
);

comment on table public.item_extracts is
  'Readable text extracted from a saved item. Private to its owner.';

create trigger item_extracts_touch_updated_at
  before update on public.item_extracts
  for each row execute function public.touch_updated_at();

alter table public.item_extracts enable row level security;
revoke all on public.item_extracts from anon, authenticated;
grant select, delete on public.item_extracts to authenticated;
grant insert (item_id, kind, content, source_url) on public.item_extracts to authenticated;
grant update (kind, content, source_url) on public.item_extracts to authenticated;

create policy "Owners can read their extracts" on public.item_extracts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add extracts" on public.item_extracts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their extracts" on public.item_extracts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Owners can delete their extracts" on public.item_extracts
  for delete to authenticated using ((select auth.uid()) = user_id);
