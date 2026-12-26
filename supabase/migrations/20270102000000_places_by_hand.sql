-- Places can now be added without a link too. Like films and books added by
-- hand, they have nothing to read, so they start as "skipped" rather than
-- looking as if they were still loading.
create or replace function public.items_set_enrichment_skip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.enrichment_status = 'pending' and (
    new.type in ('note', 'quote')
    or (
      new.type in ('movie', 'tv_show', 'book', 'game', 'place')
      and new.original_url is null
    )
  ) then
    new.enrichment_status := 'skipped';
  end if;
  return new;
end;
$$;
