-- =============================================================================
-- Mimi · One collection, one visibility
--
-- A collection could have a public page beside it (`guides`), with a title,
-- description, cover and order of its own. Two of everything was confusing, so
-- they become one: a collection that is public or private.
--
--   * New collections are public. The ones there are stay as they were: private,
--     unless their page was published. Nothing becomes visible by this change
--     that wasn't visible before it.
--   * `collections.visibility` decides who sees a collection, everywhere: its
--     page, its owner's profile, Explore, search, "related", and its cover. All
--     of those read the views and functions below, which ask for it. The tables
--     themselves stay readable by their owner only.
--   * What others see *in* it is still a list of its own (`guide_entries`, now
--     entries of the collection itself). Being in a public collection shows
--     nobody a private save: that takes its owner's yes, thing by thing.
--     What they've posted in Community is public already, so it's there by
--     itself, unless they took it out.
--   * Smart collections show nothing by themselves, not even posts: what's in
--     them follows from tags, ratings and favorites, which are private.
--   * One order: the owner's own list and what others see follow each other.
--
-- In code, "guide" is a collection as others see it. `guide_id` in
-- `guide_entries` and `guide_sections` is the collection's id.
--
-- What the merge replaced (a second title, description or cover) is kept in
-- `private.merged_collections`, which nobody can read through the API.
--
-- To undo locally: create `guides` again as 20260926000000 and later have it,
-- fill it from `private.merged_collections`, point `guide_entries` and
-- `guide_sections` back at it, and put back the functions and views below as
-- the migrations before this one have them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Collections get what their public pages had
-- -----------------------------------------------------------------------------

alter table public.collections
  -- What's there already was made as something private.
  add column visibility text not null default 'private',
  add column slug text,
  -- When others could first see it. Kept while it's private.
  add column published_at timestamptz,
  -- Goes up with each change to what others see, so an editor that was open
  -- meanwhile can't put the old state back.
  add column revision integer not null default 1,
  -- When that last changed. `updated_at` also moves with private saves, which
  -- is nobody's business.
  add column changed_at timestamptz not null default now(),
  -- Known once an uploaded cover was checked for others to see. Without it,
  -- only the owner sees that cover.
  add column cover_mime text,
  add column cover_width integer,
  add column cover_height integer,
  -- Somebody's post in it as the cover. `cover_item_id` is for the owner's own.
  add column cover_publication_id uuid references public.publications (id) on delete set null;

-- Its owner decided that others don't see it there. They aren't asked again, and
-- posting it later doesn't put it back in others' sight.
alter table public.collection_items add column hidden boolean not null default false;

alter table public.collections drop constraint collections_name_length;
alter table public.collections add constraint collections_name_length
  check (char_length(btrim(name)) between 1 and 120);
alter table public.collections drop constraint collections_description_length;
alter table public.collections add constraint collections_description_length
  check (description is null or char_length(description) <= 2000);
alter table public.collections drop constraint collections_cover_path_owned;
alter table public.collections add constraint collections_cover_path_owned
  check (
    cover_path is null
    or (
      char_length(cover_path) <= 300
      and cover_path !~ '\.\.'
      and (
        cover_path like user_id::text || '/collections/%'
        -- The cover of a public page from before, in a bucket of its own
        -- (`guide-covers`). Files can't be moved from here.
        or cover_path ~ ('^' || user_id::text || '/[0-9a-f-]{36}/[^/]+$')
      )
    )
  );
alter table public.collections add constraint collections_cover_mime_valid
  check (cover_mime is null or cover_mime in ('image/jpeg', 'image/png', 'image/webp'));
alter table public.collections add constraint collections_cover_dimensions_valid
  check (
    (cover_width is null or cover_width between 1 and 20000)
    and (cover_height is null or cover_height between 1 and 20000)
  );

-- -----------------------------------------------------------------------------
-- The merge
-- -----------------------------------------------------------------------------

-- Lists are sorted by when somebody last changed something. This isn't them.
-- (From here on, `collections_before_write` says when it was.)
drop trigger collections_touch_updated_at on public.collections;
alter table public.collection_items disable trigger collection_items_touch_collection;
alter table public.reports disable trigger reports_touch;

-- A public page that was put together without a collection becomes one.
insert into public.collections (id, user_id, name, description, kind, created_at, updated_at)
select g.id, g.user_id, g.title, g.description, 'manual', g.created_at, g.updated_at
from public.guides g
where g.collection_id is null;

-- Which page went where, and what both said before.
create table private.merged_collections (
  guide_id uuid primary key,
  collection_id uuid not null references public.collections (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  page jsonb not null,
  collection jsonb,
  merged_at timestamptz not null default now()
);
create index merged_collections_collection_idx on private.merged_collections (collection_id);
create index merged_collections_user_idx on private.merged_collections (user_id);
alter table private.merged_collections enable row level security;
revoke all on private.merged_collections from public, anon, authenticated;

insert into private.merged_collections (guide_id, collection_id, user_id, page, collection)
select
  g.id,
  c.id,
  g.user_id,
  to_jsonb(g) - 'search_text',
  case when g.collection_id is not null then jsonb_build_object(
    'name', c.name, 'description', c.description,
    'cover_path', c.cover_path, 'cover_item_id', c.cover_item_id
  ) end
from public.guides g
join public.collections c on c.id = coalesce(g.collection_id, g.id);

-- What others could read stays word for word. A page that wasn't published
-- changes nothing about its collection, which stays private.
update public.collections c
set
  visibility = case when g.status = 'published' then 'public' else 'private' end,
  name = case when g.status = 'published' then g.title else c.name end,
  description = case when g.status = 'published' then g.description else c.description end,
  -- An address that was given to people goes on working.
  slug = case when g.published_at is not null then g.slug end,
  published_at = g.published_at,
  revision = g.revision,
  changed_at = g.updated_at
from public.guides g, private.merged_collections m
where m.guide_id = g.id and c.id = m.collection_id;

-- The page's cover, where it had one that others saw or its collection has
-- none. A collection's own uploaded cover was private: its owner still sees
-- it, and others do once it's saved for a public collection (`cover_mime`).
update public.collections c
set
  cover_path = g.cover_path,
  cover_mime = g.cover_mime,
  cover_width = g.cover_width,
  cover_height = g.cover_height,
  cover_publication_id = g.cover_publication_id,
  cover_item_id = null
from public.guides g, private.merged_collections m
where m.guide_id = g.id
  and c.id = m.collection_id
  and (g.cover_path is not null or g.cover_publication_id is not null)
  and (g.status = 'published' or (c.cover_path is null and c.cover_item_id is null));

update public.collections c
set
  slug = public.guide_slug_base(c.name) || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8),
  changed_at = case when c.published_at is null then c.updated_at else c.changed_at end
where c.slug is null;

-- Sections and entries belong to the collection.
alter table public.guide_entries drop constraint guide_entries_section_in_guide;
alter table public.guide_entries drop constraint guide_entries_guide_id_user_id_fkey;
alter table public.guide_sections drop constraint guide_sections_guide_id_user_id_fkey;

update public.guide_sections s
set guide_id = m.collection_id
from private.merged_collections m
where s.guide_id = m.guide_id and m.collection_id <> m.guide_id;
update public.guide_entries e
set guide_id = m.collection_id
from private.merged_collections m
where e.guide_id = m.guide_id and m.collection_id <> m.guide_id;

alter table public.guide_sections add constraint guide_sections_guide_id_user_id_fkey
  foreign key (guide_id, user_id) references public.collections (id, user_id) on delete cascade;
alter table public.guide_entries add constraint guide_entries_guide_id_user_id_fkey
  foreign key (guide_id, user_id) references public.collections (id, user_id) on delete cascade;
alter table public.guide_entries add constraint guide_entries_section_in_guide
  foreign key (section_id, guide_id) references public.guide_sections (id, guide_id)
  on delete set null (section_id);

-- Things of their own that somebody had added to a page only are in the
-- collection now, at its end.
insert into public.collection_items (collection_id, item_id, user_id, position)
select
  e.guide_id,
  p.item_id,
  e.user_id,
  greatest(
    0, (select max(ci.position) from public.collection_items ci where ci.collection_id = e.guide_id)
  ) + row_number() over (partition by e.guide_id order by s.position nulls first, e.position)
from public.guide_entries e
join public.collections c on c.id = e.guide_id and c.kind = 'manual'
join public.publications p
  on p.id = e.publication_id and p.user_id = e.user_id and p.item_id is not null
left join public.guide_sections s on s.id = e.section_id
on conflict (collection_id, item_id) do nothing;

-- Whoever had a page chose what's on it. The rest stays out of it, also when
-- it's posted one day.
update public.collection_items ci
set hidden = true
from private.merged_collections m
where ci.collection_id = m.collection_id
  and not exists (
    select 1
    from public.guide_entries e
    join public.publications p on p.id = e.publication_id
    where e.guide_id = ci.collection_id and p.user_id = ci.user_id and p.item_id = ci.item_id
  );

-- Everywhere else, posts take their place. These collections are private, so
-- this only shows once their owner makes them public.
insert into public.guide_entries (id, guide_id, user_id, publication_id, position)
select gen_random_uuid(), mine.collection_id, mine.user_id, mine.post, mine.place - 1
from (
  select
    ci.collection_id,
    ci.user_id,
    p.id as post,
    row_number() over (
      partition by ci.collection_id order by ci.position, i.created_at desc, i.id desc
    ) as place
  from public.collection_items ci
  join public.collections c on c.id = ci.collection_id and c.kind = 'manual'
  join public.items i on i.id = ci.item_id
  join public.publications p
    on p.item_id = ci.item_id and p.user_id = ci.user_id and p.status = 'published'
  where not exists (
    select 1 from private.merged_collections m where m.collection_id = ci.collection_id
  )
) mine
where mine.place <= 200;

-- Reports and decisions are about the collection.
update public.reports r
set target_id = m.collection_id
from private.merged_collections m
where r.target_type = 'collection' and r.target_id = m.guide_id and m.collection_id <> m.guide_id;
update public.moderation_restrictions r
set target_id = m.collection_id
from private.merged_collections m
where r.target_type = 'collection' and r.target_id = m.guide_id and m.collection_id <> m.guide_id;
update public.moderation_actions a
set target_id = m.collection_id
from private.merged_collections m
where a.target_type = 'collection' and a.target_id = m.guide_id and m.collection_id <> m.guide_id;

alter table public.collection_items enable trigger collection_items_touch_collection;
alter table public.reports enable trigger reports_touch;

-- From here on, a new collection is public.
alter table public.collections
  alter column visibility set default 'public',
  alter column slug set default '',
  alter column slug set not null,
  add constraint collections_visibility_valid check (visibility in ('public', 'private')),
  add constraint collections_slug_key unique (slug),
  add constraint collections_slug_valid
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  add constraint collections_published_at check (visibility <> 'public' or published_at is not null),
  add column search_text text not null
    generated always as (public.search_fold(name || E'\n' || coalesce(description, ''))) stored;

create index collections_public_idx on public.collections (published_at desc, id)
  where visibility = 'public';
create index collections_search_idx on public.collections using gin (search_text gin_trgm_ops)
  where visibility = 'public';
create index collections_cover_path_idx on public.collections (cover_path)
  where cover_path is not null;
create index collections_cover_publication_idx on public.collections (cover_publication_id)
  where cover_publication_id is not null;

-- The address, dates and revision are the database's to write.
grant insert (visibility) on public.collections to authenticated;
grant update (visibility, cover_mime, cover_width, cover_height, cover_publication_id)
  on public.collections to authenticated;

-- -----------------------------------------------------------------------------
-- Writing a collection
-- -----------------------------------------------------------------------------

create function public.collections_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  suffix text;
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    -- An empty name is up to the table's own rule.
    new.name := coalesce(regexp_replace(public.guide_text(new.name), '\s+', ' ', 'g'), '');
  end if;
  if tg_op = 'INSERT' or new.description is distinct from old.description then
    new.description := public.guide_text(new.description);
  end if;
  if new.cover_path is null then
    new.cover_mime := null;
    new.cover_width := null;
    new.cover_height := null;
  end if;

  if tg_op = 'INSERT' then
    new.revision := 1;
    new.changed_at := now();
    new.published_at := case when new.visibility = 'public' then now() end;
    loop
      suffix := left(replace(gen_random_uuid()::text, '-', ''), 8);
      new.slug := public.guide_slug_base(new.name) || '-' || suffix;
      exit when not exists (select 1 from public.collections c where c.slug = new.slug);
    end loop;
    return new;
  end if;

  -- While an account is being deleted, what leaves its collections would still
  -- write to them. They go with it, and can't be written once it's gone.
  if not exists (select 1 from auth.users u where u.id = old.user_id) then
    return null;
  end if;

  -- The address follows the name until others could see it, then never changes.
  if old.published_at is null and new.name is distinct from old.name then
    new.slug := public.guide_slug_base(new.name) || '-' || right(old.slug, 8);
  else
    new.slug := old.slug;
  end if;
  new.published_at := coalesce(
    old.published_at, case when new.visibility = 'public' then now() end
  );

  if new.cover_publication_id is not null
    and new.cover_publication_id is distinct from old.cover_publication_id
    and not exists (
      select 1 from public.guide_entries e
      where e.guide_id = new.id and e.publication_id = new.cover_publication_id
    ) then
    raise exception 'Choose a cover from this collection.' using errcode = '22023';
  end if;

  if new.revision = old.revision
    and (new.name, new.description) is distinct from (old.name, old.description) then
    new.revision := old.revision + 1;
  end if;
  -- Who can see it, and what appears in it as it's posted, is no change that
  -- moves it in its owner's list. (Putting things in it is: see
  -- `collection_items_touch_collection`.)
  if (new.name, new.description, new.rules, new.cover_path, new.cover_item_id, new.cover_publication_id)
    is distinct from
    (old.name, old.description, old.rules, old.cover_path, old.cover_item_id, old.cover_publication_id)
  then
    new.updated_at := now();
  end if;
  new.changed_at := case
    when new.revision <> old.revision
      or old.published_at is distinct from new.published_at
      or (new.cover_path, new.cover_mime, new.cover_item_id, new.cover_publication_id)
        is distinct from
        (old.cover_path, old.cover_mime, old.cover_item_id, old.cover_publication_id)
    then now()
    else old.changed_at
  end;
  return new;
end;
$$;
revoke all on function public.collections_before_write() from public, anon, authenticated;

create trigger collections_before_write
  before insert or update on public.collections
  for each row execute function public.collections_before_write();

-- Posts and maps have a status, collections a visibility.
create or replace function private.moderation_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Not a change to what people see: links to private rows, positions, dates,
  -- the rules of a smart collection, which of the things in it is its cover,
  -- and generated columns (which aren't computed yet here).
  ignored text[] := array['item_id', 'collection_id', 'featured_position', 'updated_at',
    'published_at', 'changed_at', 'search_text', 'topics', 'interests', 'destination_keys',
    'slug', 'rules', 'cover_item_id', 'cover_publication_id'];
  after jsonb := to_jsonb(new);
begin
  if not coalesce(
      after ->> 'status' in ('published', 'in_collection'), after ->> 'visibility' = 'public'
    )
    or current_setting('keepsake.moderating', true) = 'on' then
    return new;
  end if;
  if after ->> 'status' = 'in_collection' then
    ignored := ignored || array['caption', 'rating', 'experience', 'shows_rating', 'shows_experience'];
  end if;
  if tg_op = 'UPDATE' and after - ignored = to_jsonb(old) - ignored then
    return new;
  end if;
  if exists (
    select 1 from public.moderation_restrictions r
    where r.target_type = tg_argv[0] and r.target_id = new.id
  ) then
    raise exception 'Moderators have taken this down.'
      using errcode = 'check_violation', hint = 'moderated';
  end if;
  if exists (
    select 1 from public.moderation_restrictions r
    where r.target_type = 'profile' and r.target_id = new.user_id
  ) then
    raise exception 'Your account can''t publish right now.'
      using errcode = 'check_violation', hint = 'restricted';
  end if;
  return new;
end;
$$;

create trigger moderation_guard
  before insert or update on public.collections
  for each row execute function private.moderation_guard('collection');
create trigger forget_restriction
  after delete on public.collections
  for each row execute function private.forget_restriction('collection');

-- -----------------------------------------------------------------------------
-- What others see in it
-- -----------------------------------------------------------------------------

-- Whether what others see of a collection may change now. Someone whose account
-- or collection moderators have limited goes on using their library; only what
-- others see stays as it is.
create function private.page_may_change(p_collection uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select c.visibility = 'private' or not exists (
    select 1 from public.moderation_restrictions r
    where (r.target_type = 'profile' and r.target_id = c.user_id)
      or (r.target_type = 'collection' and r.target_id = c.id)
  )
  from public.collections c
  where c.id = p_collection;
$$;

-- After something appeared in it, moved or left. An editor that's open
-- somewhere would undo that otherwise.
create function private.page_changed(p_collection uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.collections c
  set revision = c.revision + 1
  where c.id = p_collection and private.page_may_change(p_collection);
$$;

-- Puts a post in what others see of a collection it's in, where it stands in
-- its owner's own list.
create function private.show_in_collection(p_collection uuid, p_publication uuid, p_item uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place integer;
begin
  -- One at a time, also with an editor that's saving.
  perform 1 from public.collections c
  where c.id = p_collection and c.kind = 'manual'
  for update;
  if not found
    or not private.page_may_change(p_collection)
    or exists (
      select 1 from public.guide_entries e
      where e.guide_id = p_collection and e.publication_id = p_publication
    )
    or (select count(*) from public.guide_entries e where e.guide_id = p_collection) >= 200 then
    return;
  end if;

  -- Before the first thing that comes after it, or else at the end.
  select min(e.position) into place
  from public.collection_items mine
  join public.items my_item on my_item.id = mine.item_id
  join public.collection_items other on other.collection_id = mine.collection_id
  join public.items other_item on other_item.id = other.item_id
  join public.publications p on p.item_id = other.item_id and p.user_id = other.user_id
  join public.guide_entries e
    on e.guide_id = mine.collection_id and e.publication_id = p.id and e.section_id is null
  where mine.collection_id = p_collection
    and mine.item_id = p_item
    and (other.position, my_item.created_at, my_item.id)
      > (mine.position, other_item.created_at, other_item.id);
  if place is null then
    select coalesce(max(e.position) + 1, 0) into place
    from public.guide_entries e
    where e.guide_id = p_collection and e.section_id is null;
  else
    update public.guide_entries e
    set position = e.position + 1
    where e.guide_id = p_collection and e.section_id is null and e.position >= place;
  end if;

  insert into public.guide_entries (id, guide_id, user_id, publication_id, position)
  select gen_random_uuid(), c.id, c.user_id, p_publication, place
  from public.collections c
  where c.id = p_collection;
  perform private.page_changed(p_collection);
end;
$$;

-- What's public already shows in a collection as soon as it's put there. A
-- private save doesn't: that's for its owner to say.
create function private.join_public_page()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  post uuid;
begin
  select p.id into post
  from public.publications p
  where p.user_id = new.user_id and p.item_id = new.item_id and p.status = 'published';
  if post is not null then
    perform private.show_in_collection(new.collection_id, post, new.item_id);
  end if;
  return null;
end;
$$;

create trigger join_public_page
  after insert on public.collection_items
  for each row execute function private.join_public_page();

-- The same when something is posted that was in collections before, except
-- where its owner took it out.
create function private.post_joins_collections()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.item_id is null or new.status <> 'published'
    or (tg_op = 'UPDATE' and old.status = new.status and old.item_id is not distinct from new.item_id)
  then
    return null;
  end if;
  perform private.show_in_collection(held.collection_id, new.id, new.item_id)
  from (
    select ci.collection_id
    from public.collection_items ci
    where ci.item_id = new.item_id and ci.user_id = new.user_id and not ci.hidden
    order by ci.collection_id
  ) held;
  return null;
end;
$$;

create trigger post_joins_collections
  after insert or update of status, item_id on public.publications
  for each row execute function private.post_joins_collections();

-- What's taken out of a collection leaves it for others too.
create or replace function private.leave_public_page()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  page uuid;
begin
  -- With the whole collection, everything others saw of it goes as well.
  -- What's deleted forever has rules of its own (`forget_picks`).
  if not exists (select 1 from public.collections c where c.id = old.collection_id)
    or not exists (select 1 from public.items i where i.id = old.item_id) then
    return null;
  end if;

  delete from public.guide_entries e
  using public.publications p
  where e.guide_id = old.collection_id
    and p.id = e.publication_id
    and p.user_id = old.user_id
    and p.item_id = old.item_id
  returning e.guide_id into page;
  if page is not null then
    perform private.page_changed(page);
  end if;
  return null;
end;
$$;

-- When something is deleted forever, it leaves its owner's collections. A post
-- of it stays in Community.
create or replace function private.forget_picks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  page uuid;
begin
  for page in
    delete from public.guide_entries e
    using public.publications p
    where p.user_id = old.user_id
      and p.item_id = old.id
      and e.publication_id = p.id
      and e.user_id = old.user_id
    returning e.guide_id
  loop
    perform private.page_changed(page);
  end loop;
  update public.publications p set status = 'unpublished'
  where p.user_id = old.user_id and p.item_id = old.id and p.status = 'in_collection'
    and p.published_at is not null;
  delete from public.publications p
  where p.user_id = old.user_id and p.item_id = old.id and p.status = 'in_collection';
  return old;
end;
$$;

-- A post that's deleted leaves its owner's collections. What was saved stays in
-- them, as something private. Other people's collections keep an empty place,
-- so they know that something is gone.
create function private.post_leaves_collections()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  page uuid;
begin
  for page in
    delete from public.guide_entries e
    where e.publication_id = old.id and e.user_id = old.user_id
    returning e.guide_id
  loop
    perform private.page_changed(page);
  end loop;
  return old;
end;
$$;

create trigger post_leaves_collections
  before delete on public.publications
  for each row execute function private.post_leaves_collections();

-- The owner's answer about things in a collection that others don't see yet:
-- which of them to show there, and which to keep to themselves. What's shown has
-- been made ready for it (see `publications.status`, 'in_collection').
-- Returns how many of those to show are.
create function public.show_in_collection(
  p_collection_id uuid,
  p_item_ids uuid[],
  p_keep_ids uuid[] default '{}'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  shown integer;
begin
  if uid is null then
    raise exception 'Sign in to change this collection.' using errcode = '42501';
  end if;
  if cardinality(p_item_ids) > 200 or cardinality(p_keep_ids) > 200 then
    raise exception 'Up to 200 things at a time.' using errcode = '22023';
  end if;
  -- Someone else's collection looks exactly like a missing one.
  perform 1 from public.collections c
  where c.id = p_collection_id and c.user_id = uid and c.kind = 'manual'
  for update;
  if not found then
    raise exception 'That collection isn''t yours.' using errcode = 'P0002';
  end if;

  update public.collection_items ci
  set hidden = not (ci.item_id = any (p_item_ids))
  where ci.collection_id = p_collection_id
    and ci.item_id = any (p_item_ids || p_keep_ids)
    and not exists (
      select 1
      from public.guide_entries e
      join public.publications p on p.id = e.publication_id
      where e.guide_id = p_collection_id and p.user_id = uid and p.item_id = ci.item_id
    );

  perform private.show_in_collection(p_collection_id, ready.id, ready.item_id)
  from (
    select p.id, p.item_id
    from public.collection_items ci
    join public.publications p
      on p.item_id = ci.item_id and p.user_id = uid and p.status in ('published', 'in_collection')
    where ci.collection_id = p_collection_id and ci.item_id = any (p_item_ids)
    order by ci.position
  ) ready;

  select count(*) into shown
  from public.guide_entries e
  join public.publications p on p.id = e.publication_id
  where e.guide_id = p_collection_id and p.user_id = uid and p.item_id = any (p_item_ids);
  return shown;
end;
$$;
revoke all on function public.show_in_collection(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.show_in_collection(uuid, uuid[], uuid[]) to authenticated;

-- One order. The owner's own list, as they arranged it for others: things
-- others don't see keep their places in between.
create function private.follow_page_order(p_collection uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with shown as (
    select
      p.item_id,
      row_number() over (order by s.position nulls first, e.position, e.id) as ord
    from public.guide_entries e
    join public.publications p on p.id = e.publication_id and p.user_id = e.user_id
    left join public.guide_sections s on s.id = e.section_id
    where e.guide_id = p_collection and p.item_id is not null
  ),
  mine as (
    select
      ci.item_id,
      row_number() over (order by ci.position, i.created_at desc, i.id desc) as place,
      shown.ord
    from public.collection_items ci
    join public.items i on i.id = ci.item_id
    left join shown on shown.item_id = ci.item_id
    where ci.collection_id = p_collection
  ),
  slots as (
    select m.place, row_number() over (order by m.place) as n from mine m where m.ord is not null
  ),
  ranked as (
    select m.item_id, row_number() over (order by m.ord) as n from mine m where m.ord is not null
  ),
  wanted as (
    select m.item_id, m.place as was, coalesce(slots.place, m.place) as place
    from mine m
    left join ranked on ranked.item_id = m.item_id
    left join slots on slots.n = ranked.n
  )
  update public.collection_items ci
  set position = wanted.place
  from wanted
  where ci.collection_id = p_collection
    and ci.item_id = wanted.item_id
    and ci.position is distinct from wanted.place
    and exists (select 1 from wanted w where w.place <> w.was);
$$;

-- And what others see, after the owner moved things in their own list. Within
-- each section; other people's posts keep their places.
create function private.follow_own_order(p_collection uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  moved integer;
begin
  perform 1 from public.collections c
  where c.id = p_collection and c.user_id = (select auth.uid())
  for update;
  if not found or not private.page_may_change(p_collection) then
    return;
  end if;
  with own as (
    select
      e.id,
      e.section_id,
      e.position,
      row_number() over (partition by e.section_id order by e.position, e.id) as slot,
      row_number() over (
        partition by e.section_id order by ci.position, i.created_at desc, i.id desc
      ) as place
    from public.guide_entries e
    join public.publications p on p.id = e.publication_id and p.user_id = e.user_id
    join public.collection_items ci on ci.collection_id = e.guide_id and ci.item_id = p.item_id
    join public.items i on i.id = ci.item_id
    where e.guide_id = p_collection
  ),
  changed as (
    update public.guide_entries e
    set position = there.position
    from own
    join own there
      on there.slot = own.place and there.section_id is not distinct from own.section_id
    where e.id = own.id and e.position <> there.position
    returning 1
  )
  select count(*) into moved from changed;
  if moved > 0 then
    perform private.page_changed(p_collection);
  end if;
end;
$$;

revoke all on function private.page_may_change(uuid) from public;
revoke all on function private.page_changed(uuid) from public;
revoke all on function private.show_in_collection(uuid, uuid, uuid) from public;
revoke all on function private.join_public_page() from public;
revoke all on function private.post_joins_collections() from public;
revoke all on function private.post_leaves_collections() from public;
revoke all on function private.follow_page_order(uuid) from public;
revoke all on function private.follow_own_order(uuid) from public;
-- Called by `reorder_collection`, which runs as the person themselves.
grant execute on function private.follow_own_order(uuid) to authenticated;

create or replace function public.reorder_collection(p_collection_id uuid, p_item_ids uuid[])
returns integer
language plpgsql
set search_path = ''
as $$
declare
  moved integer;
begin
  -- Renumbers the whole collection: the given saves first, in the given order,
  -- then every other save in its current order (same tie-break as
  -- search_library). So reordering the first page never reshuffles the rest.
  with requested as (
    select o.item_id, o.ord
    from unnest(p_item_ids) with ordinality as o (item_id, ord)
  ),
  ranked as (
    select
      ci.item_id,
      row_number() over (
        order by r.ord asc nulls last, ci.position asc, i.created_at desc, i.id desc
      ) as rn
    from public.collection_items ci
    join public.items i on i.id = ci.item_id
    left join requested r on r.item_id = ci.item_id
    where ci.collection_id = p_collection_id
      and ci.user_id = (select auth.uid())
  ),
  updated as (
    update public.collection_items ci
    set position = ranked.rn
    from ranked
    where ci.collection_id = p_collection_id
      and ci.item_id = ranked.item_id
      and ci.user_id = (select auth.uid())
      and ci.position is distinct from ranked.rn
    returning 1
  )
  select count(*)::integer into moved from updated;
  perform private.follow_own_order(p_collection_id);
  return moved;
end;
$$;

-- Saves the title, description, sections, entries, notes and order together,
-- and only over the version the editor started from.
create or replace function public.save_guide(
  p_guide_id uuid,
  p_revision integer,
  p_title text,
  p_description text,
  p_sections jsonb,
  p_entries jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  current_revision integer;
  is_public boolean;
  removed uuid[];
begin
  if uid is null then
    raise exception 'Sign in to edit this collection.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_sections) is distinct from 'array'
    or jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'Sections and entries must be lists.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_sections) > 30 then
    raise exception 'A collection can have up to 30 sections.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_entries) > 200 then
    raise exception 'A collection can show up to 200 things.' using errcode = '22023';
  end if;

  -- Someone else's collection looks exactly like a missing one.
  select c.revision, c.visibility = 'public' into current_revision, is_public
  from public.collections c
  where c.id = p_guide_id and c.user_id = uid
  for update;
  if not found then
    raise exception 'That collection isn''t yours.' using errcode = 'P0002';
  end if;
  if current_revision is distinct from p_revision then
    raise exception 'This collection was changed somewhere else.' using errcode = 'PT409';
  end if;

  -- Sections.
  delete from public.guide_sections s
  where s.guide_id = p_guide_id
    and not exists (
      select 1 from jsonb_array_elements(p_sections) as x where (x ->> 'id')::uuid = s.id
    );

  update public.guide_sections s
  set title = regexp_replace(public.guide_text(x.value ->> 'title'), '\s+', ' ', 'g'),
      description = public.guide_text(x.value ->> 'description'),
      position = (x.ord - 1)::integer
  from jsonb_array_elements(p_sections) with ordinality as x(value, ord)
  where s.guide_id = p_guide_id and s.id = (x.value ->> 'id')::uuid;

  insert into public.guide_sections (id, guide_id, user_id, title, description, position)
  select
    (x.value ->> 'id')::uuid,
    p_guide_id,
    uid,
    regexp_replace(public.guide_text(x.value ->> 'title'), '\s+', ' ', 'g'),
    public.guide_text(x.value ->> 'description'),
    (x.ord - 1)::integer
  from jsonb_array_elements(p_sections) with ordinality as x(value, ord)
  where not exists (
    select 1 from public.guide_sections s
    where s.guide_id = p_guide_id and s.id = (x.value ->> 'id')::uuid
  );

  -- Entries. Removals first, so something can be taken out and added again in
  -- one save. The section keys above keep entries inside this collection.
  with gone as (
    delete from public.guide_entries e
    where e.guide_id = p_guide_id
      and not exists (
        select 1 from jsonb_array_elements(p_entries) as x where (x ->> 'id')::uuid = e.id
      )
    returning e.publication_id
  )
  select array_agg(gone.publication_id) into removed from gone;

  update public.guide_entries e
  set section_id = (x.value ->> 'section_id')::uuid,
      note = public.guide_text(x.value ->> 'note'),
      position = (x.ord - 1)::integer
  from jsonb_array_elements(p_entries) with ordinality as x(value, ord)
  where e.guide_id = p_guide_id and e.id = (x.value ->> 'id')::uuid;

  if exists (
    select 1
    from jsonb_array_elements(p_entries) as x
    where not exists (
        select 1 from public.guide_entries e
        where e.guide_id = p_guide_id and e.id = (x ->> 'id')::uuid
      )
      and not exists (
        select 1 from public.public_recommendations r
        where r.id = (x ->> 'publication_id')::uuid
      )
      and not exists (
        select 1 from public.publications p
        where p.id = (x ->> 'publication_id')::uuid
          and p.user_id = uid
          and p.status = 'in_collection'
      )
  ) then
    raise exception 'One of those recommendations isn''t shared publicly.'
      using errcode = 'P0002', hint = 'unavailable';
  end if;

  insert into public.guide_entries
    (id, guide_id, user_id, publication_id, section_id, note, position)
  select
    (x.value ->> 'id')::uuid,
    p_guide_id,
    uid,
    (x.value ->> 'publication_id')::uuid,
    (x.value ->> 'section_id')::uuid,
    public.guide_text(x.value ->> 'note'),
    (x.ord - 1)::integer
  from jsonb_array_elements(p_entries) with ordinality as x(value, ord)
  where not exists (
    select 1 from public.guide_entries e
    where e.guide_id = p_guide_id and e.id = (x.value ->> 'id')::uuid
  );

  -- The owner's own list. Something of theirs that others see here is in it.
  -- (A smart collection has no list to keep.)
  insert into public.collection_items (collection_id, item_id, user_id, position)
  select
    c.id,
    p.item_id,
    uid,
    greatest(
      0, (select max(ci.position) from public.collection_items ci where ci.collection_id = c.id)
    ) + row_number() over (order by e.position)
  from public.collections c
  join public.guide_entries e on e.guide_id = c.id
  join public.publications p
    on p.id = e.publication_id and p.user_id = uid and p.item_id is not null
  where c.id = p_guide_id and c.kind = 'manual'
  on conflict (collection_id, item_id) do nothing;

  -- And the rest of it stays out until they say so: what they took out, and in a
  -- public collection, whatever they left out.
  update public.collection_items ci
  set hidden = not said.here
  from (
    select
      mine.item_id,
      coalesce(bool_or(e.id is not null), false) as here,
      coalesce(bool_or(p.id = any (removed)), false) as taken_out
    from public.collection_items mine
    join public.items i on i.id = mine.item_id and i.deleted_at is null
    left join public.publications p on p.item_id = mine.item_id and p.user_id = uid
    left join public.guide_entries e on e.guide_id = p_guide_id and e.publication_id = p.id
    where mine.collection_id = p_guide_id
    group by mine.item_id
  ) said
  where ci.collection_id = p_guide_id
    and ci.item_id = said.item_id
    and ci.hidden = said.here
    and (said.here or said.taken_out or is_public);

  perform private.follow_page_order(p_guide_id);

  update public.collections c
  set name = coalesce(p_title, ''), description = p_description, revision = c.revision + 1
  where c.id = p_guide_id;

  return current_revision + 1;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reading what others see
-- -----------------------------------------------------------------------------

-- Whether something of theirs is in a collection of its owner's that's public
-- now, and not in their Trash. Only their own collections count: nobody else
-- can keep it visible.
create or replace function private.in_public_collection(p_publication uuid, p_owner uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.guide_entries e
    join public.collections c
      on c.id = e.guide_id and c.visibility = 'public' and c.user_id = p_owner
    where e.publication_id = p_publication
  )
  and not exists (
    select 1
    from public.publications p
    join public.items i on i.id = p.item_id
    where p.id = p_publication and i.deleted_at is not null
  );
$$;

-- What the owner has in Trash isn't in their collection, not even as a post.
create or replace view public.public_guides
with (security_barrier = true) as
select
  c.id,
  c.slug,
  c.name as title,
  c.description,
  c.published_at,
  c.changed_at as updated_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  case when c.cover_mime is not null then left(md5(c.cover_path), 12) end as cover_version,
  case when c.cover_mime is not null then c.cover_width end as cover_width,
  case when c.cover_mime is not null then c.cover_height end as cover_height,
  contents.chosen_cover as cover_media_id,
  contents.entry_count,
  contents.like_count,
  contents.preview_ids
from public.collections c
join public.profiles pr on pr.id = c.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
cross join lateral (
  select
    count(*) as entry_count,
    coalesce(sum(r.like_count), 0)::bigint as like_count,
    (array_agg(r.cover_id order by s.position nulls first, e.position)
      filter (where r.cover_id is not null))[1:4] as preview_ids,
    (array_agg(r.cover_id) filter (
      where r.cover_id is not null
        and (e.publication_id = c.cover_publication_id or own.item_id = c.cover_item_id)
    ))[1] as chosen_cover
  from public.guide_entries e
  cross join lateral (
    select v.cover_id, v.like_count, v.only_here
    from public.guide_recommendations v
    where v.id = e.publication_id
    offset 0
  ) r
  left join public.publications own on own.id = e.publication_id and own.user_id = c.user_id
  left join public.items i on i.id = own.item_id
  left join public.guide_sections s on s.id = e.section_id
  where e.guide_id = c.id
    and (not r.only_here or own.id is not null)
    and i.deleted_at is null
) contents
where c.visibility = 'public';

create or replace view public.public_guide_sections
with (security_barrier = true) as
select s.id, s.guide_id, s.title, s.description, s.position
from public.guide_sections s
join public.collections c on c.id = s.guide_id and c.visibility = 'public'
join public.profiles pr on pr.id = c.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[]);

create or replace view public.public_guide_entries
with (security_barrier = true) as
select
  e.id as entry_id,
  e.guide_id,
  e.section_id,
  e.position,
  e.note,
  r.id,
  r.type,
  r.title,
  r.caption,
  r.description,
  r.rating,
  r.source_url,
  r.source,
  r.details,
  r.published_at,
  r.author_username,
  r.author_display_name,
  r.author_avatar_path,
  r.cover_id,
  r.cover_width,
  r.cover_height,
  r.featured_position,
  r.like_count,
  r.comment_count,
  r.experience,
  r.cover_credit,
  r.cover_credit_url,
  r.only_here
from public.guide_entries e
join public.collections c on c.id = e.guide_id and c.visibility = 'public'
join public.profiles pr on pr.id = c.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
cross join lateral (
  select v.* from public.guide_recommendations v where v.id = e.publication_id offset 0
) r
left join public.publications own on own.id = e.publication_id and own.user_id = c.user_id
left join public.items i on i.id = own.item_id
where (not r.only_here or own.id is not null)
  and i.deleted_at is null;

-- The owner's: every collection of theirs, public or not, and how much of it
-- others see, or would.
drop view public.own_guides;
create view public.own_guides
with (security_invoker = true) as
select
  c.id,
  c.slug,
  c.name as title,
  c.description,
  c.kind,
  c.visibility,
  c.published_at,
  c.created_at,
  c.updated_at,
  c.revision,
  case when c.cover_mime is not null then left(md5(c.cover_path), 12) end as cover_version,
  c.cover_width,
  c.cover_height,
  c.cover_publication_id,
  contents.chosen_cover as cover_media_id,
  contents.total_count,
  contents.entry_count,
  contents.own_count,
  -- Things in it that others don't see, and whose owner hasn't said whether
  -- they should.
  (
    select count(*)
    from public.collection_items ci
    join public.items i on i.id = ci.item_id and i.deleted_at is null
    where ci.collection_id = c.id
      and not ci.hidden
      and not exists (
        select 1
        from public.guide_entries e
        join public.publications p on p.id = e.publication_id
        where e.guide_id = c.id and p.user_id = c.user_id and p.item_id = ci.item_id
      )
  ) as undecided_count,
  contents.preview_ids
from public.collections c
cross join lateral (
  select
    count(*) as total_count,
    count(r.id) as entry_count,
    -- Of these, the ones from their own library.
    count(r.id) filter (where own.item_id is not null) as own_count,
    (array_agg(r.cover_id order by s.position nulls first, e.position)
      filter (where r.cover_id is not null))[1:4] as preview_ids,
    (array_agg(r.cover_id) filter (
      where r.cover_id is not null
        and (e.publication_id = c.cover_publication_id or own.item_id = c.cover_item_id)
    ))[1] as chosen_cover
  from public.guide_entries e
  left join public.publications own on own.id = e.publication_id
  left join public.items i on i.id = own.item_id
  left join lateral (
    select v.id, v.cover_id
    from public.guide_recommendations v
    where v.id = e.publication_id
      and (not v.only_here or own.id is not null)
      and i.deleted_at is null
    offset 0
  ) r on true
  left join public.guide_sections s on s.id = e.section_id
  where e.guide_id = c.id
) contents;

revoke all on public.own_guides from anon, authenticated;
grant select on public.own_guides to authenticated;

create or replace view public.own_guide_entries
with (security_invoker = true) as
select
  e.id as entry_id,
  e.guide_id,
  e.section_id,
  e.position,
  e.note,
  e.publication_id,
  own.title as own_title,
  own.type as own_type,
  r.id,
  r.type,
  r.title,
  r.caption,
  r.description,
  r.rating,
  r.source_url,
  r.source,
  r.details,
  r.published_at,
  r.author_username,
  r.author_display_name,
  r.author_avatar_path,
  r.cover_id,
  r.cover_width,
  r.cover_height,
  r.featured_position,
  r.like_count,
  r.comment_count,
  r.experience,
  r.cover_credit,
  r.cover_credit_url,
  r.only_here,
  own.status as own_status,
  i.deleted_at is not null as in_trash,
  -- What it's about in its owner's own library, if it's there.
  i.id as own_item_id
from public.guide_entries e
left join public.publications own on own.id = e.publication_id
left join public.items i on i.id = own.item_id
left join lateral (
  select v.*
  from public.guide_recommendations v
  where v.id = e.publication_id
    and (not v.only_here or own.id is not null)
    and i.deleted_at is null
  offset 0
) r on true;

-- How much is in each of someone's collections: their own things, without what's
-- in Trash, and posts by other people that they put in it.
create or replace view public.collection_stats
with (security_invoker = on) as
select
  c.id as collection_id,
  (
    select count(*)
    from public.collection_items ci
    join public.items i on i.id = ci.item_id
    where ci.collection_id = c.id and i.deleted_at is null
  ) as item_count,
  (
    select count(*)
    from public.guide_entries e
    where e.guide_id = c.id
      and e.publication_id is not null
      -- People only see their own rows here, so what's missing is someone else's.
      -- One of their own counts too once what it's about has left their library.
      and not exists (
        select 1 from public.publications own
        where own.id = e.publication_id and own.item_id is not null
      )
      and exists (
        select 1 from public.guide_recommendations r
        where r.id = e.publication_id and not r.only_here
      )
  ) as post_count
from public.collections c;

-- Explore and search: public collections with something to see in them.
create or replace function public.discover_guides(
  p_query text default null,
  p_types text[] default null,
  p_topics text[] default null,
  p_interest text default null,
  p_sort text default 'recent',
  p_as_of timestamptz default null,
  p_limit integer default 12,
  p_offset integer default 0
)
returns setof public.public_guides
language sql
stable security definer
set search_path = ''
as $$
  with search as (
    select
      public.search_patterns(p_query) as patterns,
      least(coalesce(p_as_of, now()), now()) as as_of
  ),
  ranked as (
    select
      c.id,
      row_number() over (
        order by
          case
            when p_sort = 'relevance' and search.patterns is not null
              then not public.search_fold(c.name) like all (search.patterns)
          end,
          case when p_sort = 'popular' then contents.likes end desc nulls last,
          c.published_at desc,
          c.id
      ) as place
    from search
    join public.collections c on c.visibility = 'public' and c.published_at <= search.as_of
    join public.profiles author on author.id = c.user_id and author.onboarded_at is not null
      and author.id <> all ((select private.hidden_people())::uuid[])
    cross join lateral (
      select
        count(*) as available,
        count(*) filter (
          where (p_types is null or p.type = any (p_types))
            and (p_topics is null or p.topics && p_topics)
            and (p_interest is null or p.interests @> array[p_interest])
        ) as matching,
        coalesce(sum(
          case when p_sort = 'popular' then (
            select count(*) from private.counted_likes l
            where l.publication_id = p.id and l.created_at <= search.as_of
          ) end
        ), 0) as likes
      from public.guide_entries e
      join public.publications p on p.id = e.publication_id
        and (p.status = 'published' or (p.status = 'in_collection' and p.user_id = c.user_id))
      join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null
        and pr.id <> all ((select private.hidden_people())::uuid[])
      left join public.items i on i.id = p.item_id and p.user_id = c.user_id
      where e.guide_id = c.id and i.deleted_at is null
    ) contents
    where contents.available > 0
      and contents.matching * 4 >= contents.available
      and (
        search.patterns is null
        or c.search_text like all (search.patterns)
        or public.search_fold(coalesce(author.display_name, '') || ' ' || coalesce(author.username, ''))
          like all (search.patterns)
      )
    order by place
    limit least(greatest(coalesce(p_limit, 12), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from ranked
  cross join lateral (
    select x.* from public.public_guides x where x.id = ranked.id offset 0
  ) v
  order by ranked.place;
$$;

create or replace function public.related_to_recommendation(p_id uuid)
returns table (relation text, place bigint, id uuid)
language sql
stable security definer
set search_path = ''
as $$
  with subject as (
    select p.*
    from public.publications p
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null and author.id <> all ((select private.hidden_people())::uuid[])
    where p.id = p_id and p.status = 'published'
  ),
  pool as (
    (
      select p.*
      from subject s
      cross join lateral public.discoverable_publications(null, null, s.topics, null, now()) p
      where cardinality(s.topics) > 0
      order by p.published_at desc, p.id
      limit 300
    )
    union
    (
      select p.*
      from subject s
      cross join lateral public.discoverable_publications(null, array[s.type], null, null, now()) p
      order by p.published_at desc, p.id
      limit 300
    )
  ),
  scored as (
    select
      p.id,
      p.published_at,
      row_number() over (
        partition by p.type, public.search_fold(p.title) order by p.published_at desc, p.id
      ) as copy,
      3 * cardinality(array(select unnest(p.topics) intersect select unnest(s.topics)))
      + case when p.type = s.type then 2 else 0 end
      + case when p.interests && s.interests then 1 else 0 end
      + ln(1 + (
          select count(*) from private.counted_likes l where l.publication_id = p.id
        )::double precision) * 0.5
      + exp(-extract(epoch from now() - p.published_at)::double precision / 2592000) as score
    from pool p
    cross join subject s
    where p.id <> s.id
      and p.user_id <> s.user_id
      and p.user_id is distinct from (select auth.uid())
      and not (p.type = s.type and public.search_fold(p.title) = public.search_fold(s.title))
  ),
  nearby as (
    select
      c.id,
      c.published_at,
      bool_or(e.publication_id = s.id) as contains_it,
      count(*) filter (where p.topics && s.topics) as matching,
      count(*) as available
    from subject s
    cross join public.collections c
    join public.profiles owner on owner.id = c.user_id and owner.onboarded_at is not null and owner.id <> all ((select private.hidden_people())::uuid[])
    join public.guide_entries e on e.guide_id = c.id
    join public.publications p on p.id = e.publication_id and p.status = 'published'
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null and author.id <> all ((select private.hidden_people())::uuid[])
    left join public.items i on i.id = p.item_id and p.user_id = c.user_id
    where c.visibility = 'public' and i.deleted_at is null
    group by c.id, c.published_at
  )
  (
    select 'similar', row_number() over (order by x.score desc, x.published_at desc, x.id), x.id
    from scored x
    where x.copy = 1
    order by 2
    limit 8
  )
  union all
  (
    select 'author', row_number() over (order by p.published_at desc, p.id), p.id
    from subject s
    join public.publications p
      on p.user_id = s.user_id and p.status = 'published' and p.id <> s.id
    order by 2
    limit 4
  )
  union all
  (
    select
      'guide',
      row_number() over (order by n.contains_it desc, n.published_at desc, n.id),
      n.id
    from nearby n
    where n.contains_it or n.matching * 2 >= n.available
    order by 2
    limit 4
  );
$$;

-- -----------------------------------------------------------------------------
-- Covers
-- -----------------------------------------------------------------------------

create or replace function public.guide_cover_is_public(object_name text)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.collections c
    join public.profiles pr on pr.id = c.user_id
    where c.cover_path = object_name
      and c.cover_mime is not null
      and c.visibility = 'public'
      and pr.onboarded_at is not null and pr.id <> all ((select private.hidden_people())::uuid[])
  );
$$;

create or replace function public.guide_cover_file(p_guide_id uuid)
returns table (storage_path text, mime_type text, is_public boolean)
language sql
stable security definer
set search_path = ''
as $$
  select f.cover_path, f.cover_mime, f.seen
  from (
    select
      c.cover_path,
      c.cover_mime,
      c.user_id,
      c.visibility = 'public' and pr.onboarded_at is not null
        and pr.id <> all ((select private.hidden_people())::uuid[]) as seen
    from public.collections c
    join public.profiles pr on pr.id = c.user_id
    -- Previews of links that were passed on before the merge ask by the page's id.
    where c.id = coalesce(
        (select m.collection_id from private.merged_collections m where m.guide_id = p_guide_id),
        p_guide_id
      )
      and c.cover_mime is not null
  ) f
  where f.seen or f.user_id = (select auth.uid());
$$;

-- Covers are with the owner's other files. Of those, others can read a cover
-- of a collection that's public now, and nothing else.
create policy "Anyone can read covers of public collections"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'item-assets'
    and (storage.foldername(name))[2] = 'collections'
    and public.guide_cover_is_public(name)
  );
-- Nothing new goes into the bucket for covers of public pages.
drop policy "Owners can upload guide covers" on storage.objects;

-- -----------------------------------------------------------------------------
-- Moderation
-- -----------------------------------------------------------------------------

create or replace function private.target(p_type text, p_id uuid)
returns table (owner_id uuid, is_public boolean, state text, content jsonb)
language sql
stable security definer
set search_path = ''
as $$
  with found as (
    select p.user_id as owner_id, p.status, jsonb_build_object(
      'label', p.title, 'kind', p.type, 'caption', p.caption, 'description', p.description,
      'url', p.source_url, 'publication_id', p.id,
      'cover_id', (
        select m.id from public.publication_media m
        where m.publication_id = p.id order by m.created_at desc limit 1
      )
    ) as content
    from public.publications p where p_type = 'recommendation' and p.id = p_id
    union all
    select c.user_id, p.status, jsonb_build_object(
      'label', left(c.body, 80), 'body', c.body,
      'publication_id', p.id, 'publication_title', p.title
    )
    from public.recommendation_comments c
    join public.publications p on p.id = c.publication_id
    where p_type = 'comment' and c.id = p_id
    union all
    select
      c.user_id,
      case c.visibility when 'public' then 'published' else 'unpublished' end,
      jsonb_build_object('label', c.name, 'description', c.description, 'slug', c.slug)
    from public.collections c where p_type = 'collection' and c.id = p_id
    union all
    select m.user_id, m.status, jsonb_build_object(
      'label', m.title, 'description', m.description, 'slug', m.slug,
      'destination', m.destination)
    from public.community_maps m where p_type = 'map' and m.id = p_id
    union all
    select pr.id, 'published', jsonb_build_object(
      'label', pr.display_name, 'description', pr.bio, 'url', pr.website,
      'avatar_path', pr.avatar_path)
    from public.profiles pr where p_type = 'profile' and pr.id = p_id
  )
  select
    f.owner_id,
    f.status = 'published' and owner.onboarded_at is not null and r.level is null
      and not exists (
        select 1 from public.moderation_restrictions s
        where s.target_type = 'profile' and s.target_id = f.owner_id and s.level = 'suspended'
      ),
    coalesce(r.level, case
      when p_type = 'profile' then 'active'
      when p_type = 'comment' then 'visible'
      else f.status
    end),
    f.content || jsonb_build_object(
      'author_username', owner.username, 'author_name', owner.display_name)
  from found f
  join public.profiles owner on owner.id = f.owner_id
  left join public.moderation_restrictions r on r.target_type = p_type and r.target_id = p_id;
$$;

create or replace function public.moderate_target(
  p_type text,
  p_id uuid,
  p_level text,
  p_from text,
  p_reason text,
  p_message text default null,
  p_note text default null,
  p_report uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_administrator();
  t record;
  held public.moderation_restrictions;
  is_live boolean;
  result text;
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'dangerous',
    'impersonation', 'privacy', 'copyright', 'other') then
    raise exception 'Choose a reason.' using errcode = '22023';
  end if;
  if p_level is distinct from 'none' and not coalesce(
    case when p_type = 'profile' then p_level in ('restricted', 'suspended')
      else p_level in ('under_review', 'removed') end, false) then
    raise exception 'That action doesn''t apply here.' using errcode = '22023';
  end if;

  -- One decision at a time about the same thing, and no edits in between.
  perform pg_advisory_xact_lock(hashtextextended('moderate:' || p_type || p_id::text, 0));
  if p_type = 'recommendation' then
    perform 1 from public.publications where id = p_id for update;
  elsif p_type = 'collection' then
    perform 1 from public.collections where id = p_id for update;
  elsif p_type = 'map' then
    perform 1 from public.community_maps where id = p_id for update;
  end if;

  select * into t from private.target(p_type, p_id);
  if not found then
    raise exception 'That no longer exists.' using errcode = 'P0002';
  end if;
  if t.owner_id = me then
    raise exception 'You can''t moderate your own content.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.reports r
    where r.reporter_id = me
      and ((r.target_type = p_type and r.target_id = p_id)
        or (p_type = 'profile' and r.target_owner_id = p_id))
      and r.status in ('pending', 'under_review')
  ) then
    raise exception 'You reported this, so another administrator has to decide.'
      using errcode = '42501';
  end if;
  if p_type = 'profile' and p_level <> 'none'
    and exists (select 1 from public.administrators where user_id = p_id) then
    raise exception 'Administrators can''t restrict each other.' using errcode = '42501';
  end if;
  if t.state is distinct from p_from or t.state = p_level then
    raise exception 'This has changed since you opened it.' using errcode = 'PT409';
  end if;
  if p_report is not null and not exists (
    select 1 from public.reports r
    where r.id = p_report and r.reporter_id is distinct from me
      and ((r.target_type = p_type and r.target_id = p_id)
        or (p_type = 'profile' and r.target_owner_id = p_id))
  ) then
    raise exception 'That report is about something else.' using errcode = '22023';
  end if;

  select * into held from public.moderation_restrictions
  where target_type = p_type and target_id = p_id;

  perform set_config('keepsake.moderating', 'on', true);
  if p_level = 'none' then
    if held.target_id is null then
      raise exception 'There''s nothing to lift.' using errcode = 'PT409';
    end if;
    delete from public.moderation_restrictions where target_type = p_type and target_id = p_id;
    if held.was_published then
      -- A map whose entries are all gone can't be published; it stays with its
      -- owner, unpublished.
      begin
        if p_type = 'recommendation' then
          update public.publications set status = 'published' where id = p_id;
          perform private.return_to_board(t.owner_id, p_id, held.board_position);
        elsif p_type = 'collection' then
          update public.collections set visibility = 'public' where id = p_id;
        elsif p_type = 'map' then
          update public.community_maps set status = 'published' where id = p_id;
        end if;
      exception when check_violation then
        null;
      end;
    end if;
  else
    is_live := t.is_public or (t.state = 'published' and p_type <> 'profile');
    -- What an owner has already taken down is private, so it can only be
    -- restricted because someone reported it while it was public.
    if held.target_id is null and not is_live and p_type <> 'profile'
      and not exists (
        select 1 from public.reports r where r.target_type = p_type and r.target_id = p_id
      ) then
      raise exception 'That isn''t public.' using errcode = 'P0002';
    end if;
    insert into public.moderation_restrictions
      (target_type, target_id, owner_id, level, reason, message, label, was_published, board_position)
    values (p_type, p_id, t.owner_id, p_level, p_reason, nullif(btrim(p_message), ''),
      coalesce(nullif(t.content ->> 'label', ''), 'Untitled'), is_live,
      case when p_type = 'recommendation' then
        (select featured_position from public.publications where id = p_id) end)
    on conflict (target_type, target_id) do update set
      level = excluded.level, reason = excluded.reason, message = excluded.message,
      created_at = now(), appeal_message = null, appealed_at = null, appeal_status = null;
    if p_type = 'recommendation' then
      update public.publications set status = 'unpublished'
      where id = p_id and status in ('published', 'in_collection');
    elsif p_type = 'collection' then
      update public.collections set visibility = 'private'
      where id = p_id and visibility = 'public';
    elsif p_type = 'map' then
      update public.community_maps set status = 'unpublished'
      where id = p_id and status = 'published';
    end if;
  end if;
  perform set_config('keepsake.moderating', '', true);

  select state into result from private.target(p_type, p_id);
  perform private.log_action(case when p_level = 'none' then 'lifted' else p_level end,
    p_type, p_id, t.owner_id, t.content ->> 'label', p_report, p_reason, p_note, t.state, result);
  perform private.notify_moderation(t.owner_id, case when p_level = 'none' then 'lifted' else p_level end,
    p_type, t.content ->> 'label');

  if p_report is not null then
    update public.reports r
    set status = case when p_level = 'under_review' then 'under_review' else 'resolved' end
    from public.reports chosen
    where chosen.id = p_report and r.target_type = chosen.target_type
      and r.target_id = chosen.target_id
      and r.status in ('pending', 'under_review')
      and p_level <> 'none';
  end if;
  return result;
end;
$$;

-- -----------------------------------------------------------------------------
-- Nothing reads the old table any more
-- -----------------------------------------------------------------------------

drop table public.guides;
drop function public.guides_before_write();

comment on column public.collections.visibility is
  'Who sees it: "public" is everyone, "private" its owner only. What others see in it is in guide_entries.';
comment on column public.collections.cover_mime is
  'Set once an uploaded cover was checked for others to see. Without it, only the owner sees that cover.';
comment on column public.collections.changed_at is
  'When what others see last changed. updated_at also moves with private saves.';
comment on column public.collection_items.hidden is
  'Its owner decided that others do not see it there. Posting it later does not change that.';
comment on table public.guide_entries is
  'What others see in a collection (guide_id is the collection), while it is public.';
comment on table private.merged_collections is
  'What collections and their former public pages said before they became one.';
