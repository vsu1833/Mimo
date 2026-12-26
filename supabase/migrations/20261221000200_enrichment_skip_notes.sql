-- Stage 6 follow-up: new notes and quotes start as "skipped" (they're never
-- processed), whichever code path saves them.
create or replace function public.items_set_enrichment_skip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type in ('note', 'quote') and new.enrichment_status = 'pending' then
    new.enrichment_status := 'skipped';
  end if;
  return new;
end;
$$;

create trigger items_set_enrichment_skip
  before insert on public.items
  for each row execute function public.items_set_enrichment_skip();
