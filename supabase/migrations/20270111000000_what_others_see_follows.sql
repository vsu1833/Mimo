-- What others see follows what its owner does with it.
--
-- 1. Something taken out of a collection leaves the collection's public page
--    with it. Nobody expects others to go on seeing what they removed.
-- 2. When something turns out to be another kind of thing (a show rather than a
--    film), its post says so too, with those of its details that still fit.
--    Nothing is shown that wasn't before.
-- 3. A post's type can't be changed in any other way: 20270109000000 allowed it
--    for things in collections, without asking what they are.
--
-- To undo locally: drop the triggers `leave_public_page` and `follow_type` with
-- their functions, and take `publications_before_write` from
-- 20261231000000_safety.sql.

-- -----------------------------------------------------------------------------
-- Leaving a collection
-- -----------------------------------------------------------------------------

create or replace function private.leave_public_page()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  page uuid;
begin
  -- With the whole collection, its page becomes a draft that keeps what's on it.
  -- What's deleted forever has rules of its own (`forget_picks`).
  if not exists (select 1 from public.collections c where c.id = old.collection_id)
    or not exists (select 1 from public.items i where i.id = old.item_id) then
    return null;
  end if;

  delete from public.guide_entries e
  using public.guides g, public.publications p
  where g.collection_id = old.collection_id
    and g.user_id = old.user_id
    and e.guide_id = g.id
    and p.id = e.publication_id
    and p.user_id = old.user_id
    and p.item_id = old.item_id
  returning e.guide_id into page;

  -- An editor that's open somewhere would put it back otherwise. Someone whose
  -- page or account is limited can't save there anyway.
  if page is not null then
    update public.guides g
    set revision = g.revision + 1
    where g.id = page
      and (
        g.status <> 'published'
        or not exists (
          select 1 from public.moderation_restrictions r
          where (r.target_type = 'profile' and r.target_id = g.user_id)
            or (r.target_type = 'collection' and r.target_id = g.id)
        )
      );
  end if;
  return null;
end;
$$;

revoke all on function private.leave_public_page() from public, anon, authenticated;

create trigger leave_public_page
  after delete on public.collection_items
  for each row execute function private.leave_public_page();

-- -----------------------------------------------------------------------------
-- What kind of thing it is
-- -----------------------------------------------------------------------------

create or replace function public.publications_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and new.type is distinct from old.type
    and not exists (
      select 1 from public.items i
      where i.id = new.item_id and i.user_id = new.user_id and i.type = new.type
    ) then
    raise exception 'It has the type of what it''s about.' using errcode = '42501';
  end if;

  if new.status = 'published'
    and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not exists (
      select 1 from public.profiles
      where id = new.user_id and onboarded_at is not null
    ) then
      raise exception 'Finish setting up your profile before publishing.'
        using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and current_setting('keepsake.moderating', true) = 'on' then
      new.published_at = coalesce(old.published_at, now());
    else
      new.published_at = now();
    end if;
  elsif tg_op = 'UPDATE' then
    new.published_at = old.published_at;
  else
    new.published_at = null;
  end if;
  return new;
end;
$$;

create or replace function private.follow_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.publications p
  set type = new.type,
      details = coalesce(
        (
          select jsonb_object_agg(d.key, d.value)
          from jsonb_each(p.details) as d(key, value)
          where d.key = any (public.publication_detail_keys(new.type))
        ),
        '{}'::jsonb
      ),
      -- Named so that `follow_item` works out anew how far its owner is with it.
      shows_experience = p.shows_experience
  where p.item_id = new.id
    and p.user_id = new.user_id
    and p.type <> new.type
    -- As with reviews: what's public of someone whose account is limited stays
    -- as it was, and they can still change their own library.
    and (
      p.status = 'unpublished'
      or not exists (
        select 1 from public.moderation_restrictions r
        where (r.target_type = 'profile' and r.target_id = new.user_id)
          or (r.target_type = 'recommendation' and r.target_id = p.id)
      )
    );
  return null;
end;
$$;

revoke all on function private.follow_type() from public, anon, authenticated;

create trigger follow_type
  after update of type on public.items
  for each row
  when (old.type is distinct from new.type)
  execute function private.follow_type();
