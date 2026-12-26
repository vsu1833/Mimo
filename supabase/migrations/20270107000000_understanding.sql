-- =============================================================================
-- Understanding what was saved
--
--   * `item_notes`: what a save's own page is about, in parts: its chapters or
--     headings (`page`, taken from it as it is) and what a model made of it
--     (`ai`). Kept out of `items.metadata`, so that lists stay small; the short
--     version (summary, takeaways, topics) stays there, where search finds it.
--   * `item_extracts.by_hand`: text someone added themselves (a transcript, a
--     caption only they can see). Reading the page again doesn't replace it.
--   * GitHub is a source of its own, next to YouTube, Reddit and the others.
--
-- Everything stays owner-only, like the save it belongs to.
-- =============================================================================

create table public.item_notes (
  item_id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page jsonb,
  ai jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_notes_item_fk foreign key (item_id, user_id)
    references public.items (id, user_id) on delete cascade,
  constraint item_notes_page_valid check (
    page is null or (jsonb_typeof(page) = 'object' and octet_length(page::text) <= 65536)
  ),
  constraint item_notes_ai_valid check (
    ai is null or (jsonb_typeof(ai) = 'object' and octet_length(ai::text) <= 131072)
  )
);

comment on table public.item_notes is
  'What a saved item is about, in parts. Private to its owner.';

create index item_notes_user_idx on public.item_notes (user_id);

create trigger item_notes_touch_updated_at
  before update on public.item_notes
  for each row execute function public.touch_updated_at();

alter table public.item_notes enable row level security;
revoke all on public.item_notes from anon, authenticated;
grant select, delete on public.item_notes to authenticated;
grant insert (item_id, page, ai) on public.item_notes to authenticated;
grant update (page, ai) on public.item_notes to authenticated;

create policy "Owners can read their notes" on public.item_notes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add notes" on public.item_notes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their notes" on public.item_notes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Owners can delete their notes" on public.item_notes
  for delete to authenticated using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- Text added by hand, and what a project says about itself.
-- -----------------------------------------------------------------------------
alter table public.item_extracts
  add column by_hand boolean not null default false,
  drop constraint item_extracts_kind_valid,
  add constraint item_extracts_kind_valid check (
    kind in ('article', 'post', 'transcript', 'pdf_text', 'image_text', 'description', 'readme')
  );
grant insert (by_hand) on public.item_extracts to authenticated;
grant update (by_hand) on public.item_extracts to authenticated;

comment on column public.item_extracts.by_hand is
  'Added by the person themselves; reading the page again leaves it alone.';

-- -----------------------------------------------------------------------------
-- GitHub as a source (mirrored in src/features/library/platforms.ts).
-- -----------------------------------------------------------------------------
alter table public.items
  alter column source_platform set expression as (
    case
      when type in ('note', 'quote') then 'note'
      when coalesce(canonical_url, original_url) is null then 'upload'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(youtube\.com|youtu\.be)$' then 'youtube'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)tiktok\.com$' then 'tiktok'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)instagram\.com$' then 'instagram'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(x\.com|twitter\.com)$' then 'x'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(reddit\.com|redd\.it)$' then 'reddit'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(pinterest\.[a-z.]+|pin\.it)$' then 'pinterest'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)(facebook\.com|fb\.watch)$' then 'facebook'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)threads\.(net|com)$' then 'threads'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)vimeo\.com$' then 'vimeo'
      when public.url_host(coalesce(canonical_url, original_url)) ~ '(^|\.)github\.com$' then 'github'
      else 'web'
    end
  );

-- -----------------------------------------------------------------------------
-- Smart collections can ask for it too. Only the list of sources is new.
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
            'threads', 'vimeo', 'github', 'web', 'upload', 'note'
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
          or not public.is_calendar_date(value #>> '{}') then
          return false;
        end if;
      else
        return false;
    end case;
  end loop;
  return true;
end;
$$;
