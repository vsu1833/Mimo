-- Quicker pages: what took several questions, in one each.
--
-- whats_current(): how many notifications are unread, and a mark that's a
-- different one whenever something of the person's own is. Pages are kept in
-- their browser for a few minutes, and this is how it notices that something
-- was saved or changed elsewhere (by the browser extension, in another tab, on
-- another device, or by notes that were finished in the background) and reads
-- them again. The mark says nothing about what changed.
--
-- newest_of_each(): the newest saves of each type, for the covers on the
-- shelves of My Library. That was one question for each shelf.
--
-- Both run with the caller's own permissions and only ever see their own rows.
--
-- To undo locally:
--   drop function public.whats_current();
--   drop function public.newest_of_each(text[], integer);

create function public.whats_current()
returns table (unread bigint, library text)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    public.unread_notifications(),
    md5(concat_ws(
      '|',
      (select concat(count(*), '@', max(i.updated_at)) from public.items i where i.user_id = me.id),
      (select concat(count(*), '@', max(c.updated_at)) from public.collections c where c.user_id = me.id),
      (select concat(count(*), '@', max(it.created_at)) from public.item_tags it where it.user_id = me.id),
      (select string_agg(t.name, ',' order by t.id) from public.tags t where t.user_id = me.id),
      (select concat(count(*), '@', max(p.updated_at)) from public.publications p where p.user_id = me.id),
      (select p.updated_at::text from public.profiles p where p.id = me.id)
    ))
  from (select (select auth.uid()) as id) me;
$$;

create function public.newest_of_each(p_types text[], p_each integer default 12)
returns setof public.items
language sql
stable
security invoker
set search_path = ''
rows 72
as $$
  select newest.*
  from unnest(p_types) as wanted (type)
  cross join lateral (
    select i.*
    from public.items i
    where i.user_id = (select auth.uid())
      and i.type = wanted.type
      and i.deleted_at is null
      and i.archived_at is null
    order by i.created_at desc, i.id desc
    limit least(greatest(coalesce(p_each, 12), 1), 50)
  ) newest;
$$;

revoke all on function public.whats_current() from public, anon;
revoke all on function public.newest_of_each(text[], integer) from public, anon;
grant execute on function public.whats_current() to authenticated;
grant execute on function public.newest_of_each(text[], integer) to authenticated;
