-- =============================================================================
-- What's publicly known about a film, show, book or game
--
--   * `item_notes.about`: who's in it, its trailers, where it can be watched or
--     bought, what it's given elsewhere. Read once from free, public sources
--     and kept with the save, so that its page shows it at once from then on.
--
-- Owner-only, like the rest of the table: nobody learns what someone saved.
-- =============================================================================

alter table public.item_notes
  add column about jsonb,
  add constraint item_notes_about_valid check (
    about is null or (jsonb_typeof(about) = 'object' and octet_length(about::text) <= 65536)
  );

grant insert (about) on public.item_notes to authenticated;
grant update (about) on public.item_notes to authenticated;

comment on column public.item_notes.about is
  'What public sources say about the film, show, book or game, and when they were asked.';
