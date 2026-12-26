-- Stage 6 follow-up: notes and quotes are never processed (their text stays
-- private and is never sent to an AI provider), so items saved before
-- enrichment existed don't need to wait for it. Links and uploads keep
-- "pending" and are read the next time their owner opens the library.
update public.items
set enrichment_status = 'skipped'
where type in ('note', 'quote')
  and enrichment_status = 'pending';
