-- =============================================================================
-- Keepsake · Stage 5 · Saved files are write-once
--
-- The app checks a file's contents before linking it to an item, so a file
-- must not be replaceable afterwards. Uploads always use a new path; deleting
-- your own files stays allowed.
-- =============================================================================

drop policy "Users can replace their own item assets" on storage.objects;
