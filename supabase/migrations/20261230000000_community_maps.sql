-- =============================================================================
-- Keepsake · Stage 15 · Community Maps
--
-- Privacy model
--   * Coordinates saved with a private place (`items`) are never read, copied
--     or exposed by anything here. A recommendation's public map location is a
--     separate row in `publication_locations`, which only exists because its
--     owner put it there through `share_place_location`. The row *is* the
--     permission: no row (the default, also for everything published before
--     this stage), no location. Deleting it revokes the permission at once,
--     because every public read joins it live and nothing keeps a copy.
--   * Coordinates still can't be put in a recommendation's `details`; the
--     Stage 10 allow-list is unchanged.
--   * A map points at published place recommendations and copies nothing from
--     them, so an unpublished or deleted one disappears from every map, and
--     each place keeps its own author.
--   * The tables are owner-only. The public reads published maps through
--     `public_maps`, `public_map_groups`, `public_map_entries` and
--     `public_places`, whose column lists are the allow-list.
--   * A map's text, groups and entries change only through `save_map`, which
--     checks ownership, limits and every reference.
--   * A saved map is a reference. Its saver sees the live public map or, while
--     it isn't published, only that something they saved is unavailable.
--
-- To undo locally (nothing else depends on these objects):
--   drop policy "Anyone can read published map covers" on storage.objects;
--   drop policy "Owners can read their map covers" on storage.objects;
--   drop policy "Owners can upload map covers" on storage.objects;
--   drop policy "Owners can delete their map covers" on storage.objects;
--   drop function public.discover_maps, public.discover_map_facets, public.search_places,
--     public.save_map, public.set_map_saved, public.share_place_location,
--     public.map_cover_file, public.map_cover_is_public;
--   drop view public.own_map_entries, public.own_maps, public.public_map_entries,
--     public.public_map_groups, public.public_maps, public.public_places;
--   drop table public.saved_maps, public.map_entries, public.map_groups,
--     public.community_maps, public.publication_locations;
--   drop function public.community_maps_before_write, public.map_destination_keys;
-- then empty and remove the map-covers bucket in Studio, and delete this
-- version from supabase_migrations.schema_migrations.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Map locations their owners chose to share
-- -----------------------------------------------------------------------------

create table public.publication_locations (
  publication_id uuid primary key,
  user_id uuid not null,
  -- Five decimals: about a metre.
  latitude numeric(8, 5) not null,
  longitude numeric(8, 5) not null,
  -- When sharing was turned on, and when the spot last changed.
  shared_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  foreign key (publication_id, user_id)
    references public.publications (id, user_id) on delete cascade,
  constraint publication_locations_in_range
    check (latitude between -90 and 90 and longitude between -180 and 180),
  -- 0,0 is in the ocean: "unknown", not a place.
  constraint publication_locations_known check (latitude <> 0 or longitude <> 0)
);

comment on table public.publication_locations is
  'Opt-in public map locations of place recommendations. A row is the owner''s permission; deleting it revokes it. Never filled from saved items automatically.';

create trigger publication_locations_touch_updated_at
  before update on public.publication_locations
  for each row execute function public.touch_updated_at();

alter table public.publication_locations enable row level security;
revoke all on public.publication_locations from anon, authenticated;
-- Owners see and withdraw their own; `share_place_location` is the only writer.
grant select, delete on public.publication_locations to authenticated;
create policy "Owners can read their shared locations" on public.publication_locations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can stop sharing a location" on public.publication_locations
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Shares, or moves, the map location of one of the caller's own place
-- recommendations. Someone else's looks exactly like a missing one.
create function public.share_place_location(
  p_publication_id uuid,
  p_latitude double precision,
  p_longitude double precision
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Sign in to share a location.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.publications
    where id = p_publication_id and user_id = uid and type = 'place'
  ) then
    raise exception 'That place isn''t yours.' using errcode = 'P0002';
  end if;
  if p_latitude is null or p_longitude is null
    or not (p_latitude between -90 and 90)
    or not (p_longitude between -180 and 180) then
    raise exception 'That isn''t a spot on the map.' using errcode = '22023';
  end if;
  insert into public.publication_locations (publication_id, user_id, latitude, longitude)
  values (p_publication_id, uid, p_latitude::numeric, p_longitude::numeric)
  on conflict (publication_id) do update
    set latitude = excluded.latitude, longitude = excluded.longitude;
end;
$$;

revoke all on function public.share_place_location(uuid, double precision, double precision)
  from public, anon;
grant execute on function public.share_place_location(uuid, double precision, double precision)
  to authenticated;

-- Published places, with their location only while its owner shares it. The one
-- way coordinates become public.
create view public.public_places
with (security_barrier = true)
as
select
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
  l.latitude,
  l.longitude
from public.public_recommendations r
left join public.publication_locations l on l.publication_id = r.id
where r.type = 'place';

revoke all on public.public_places from anon, authenticated;
grant select on public.public_places to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

-- "Lisbon, Portugal" → {lisbon,portugal}, so a map is found under either.
create function public.map_destination_keys(p_destination text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct k.key order by k.key), '{}')
  from (
    select public.topic_key(part) as key
    from unnest(string_to_array(p_destination, ',')) as part
  ) k
  where k.key <> '';
$$;

revoke all on function public.map_destination_keys(text) from public, anon;
-- Needed to fill the generated column when creating a map.
grant execute on function public.map_destination_keys(text) to authenticated;

create table public.community_maps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Public address. Always set by the trigger, and fixed once first published;
  -- the (invalid) default only lets inserts leave it out.
  slug text not null default '',
  title text not null,
  description text,
  category text not null,
  -- The general area, as the owner writes it. Never looked up.
  destination text,
  destination_keys text[] not null
    generated always as (public.map_destination_keys(destination)) stored,
  -- Cover: an uploaded image, or the image of one of its places. With neither,
  -- the first place's image is used.
  cover_path text,
  cover_mime text,
  cover_width integer,
  cover_height integer,
  cover_publication_id uuid references public.publications (id) on delete set null,
  status text not null default 'unpublished',
  -- When it was first published. Kept afterwards.
  published_at timestamptz,
  -- Goes up with each save, so two open editors can't overwrite each other.
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint community_maps_id_user_key unique (id, user_id),
  constraint community_maps_slug_key unique (slug),
  constraint community_maps_slug_valid
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint community_maps_title_length check (char_length(title) between 1 and 120),
  constraint community_maps_description_length
    check (description is null or char_length(description) between 1 and 2000),
  constraint community_maps_category_valid check (category in (
    'food', 'travel', 'nature', 'beaches', 'shopping', 'entertainment', 'architecture',
    'culture', 'hidden_gems', 'other'
  )),
  constraint community_maps_destination_length
    check (destination is null or char_length(destination) between 1 and 80),
  constraint community_maps_status_valid check (status in ('published', 'unpublished')),
  constraint community_maps_published_at
    check (status <> 'published' or published_at is not null),
  -- An uploaded cover lives in the owner's folder for this map.
  constraint community_maps_cover_path_owned check (
    cover_path is null
    or (
      cover_path like user_id::text || '/' || id::text || '/%'
      and cover_path !~ '\.\.'
      and char_length(cover_path) <= 200
      and cover_mime in ('image/jpeg', 'image/png', 'image/webp')
    )
  ),
  constraint community_maps_cover_dimensions_valid check (
    (cover_width is null or cover_width between 1 and 20000)
    and (cover_height is null or cover_height between 1 and 20000)
  )
);

comment on table public.community_maps is
  'Curated maps of published places. Owner-only; the public reads published ones through public_maps.';

create index community_maps_user_updated_idx
  on public.community_maps (user_id, updated_at desc);
create index community_maps_published_idx
  on public.community_maps (published_at desc, id) where status = 'published';
create index community_maps_category_idx
  on public.community_maps (category, published_at desc) where status = 'published';
create index community_maps_destination_idx
  on public.community_maps using gin (destination_keys) where status = 'published';
create index community_maps_cover_publication_idx
  on public.community_maps (cover_publication_id) where cover_publication_id is not null;
create index community_maps_cover_path_idx
  on public.community_maps (cover_path) where cover_path is not null;

create table public.map_groups (
  id uuid primary key,
  map_id uuid not null,
  user_id uuid not null,
  title text not null,
  description text,
  position integer not null,
  created_at timestamptz not null default now(),

  constraint map_groups_id_map_key unique (id, map_id),
  foreign key (map_id, user_id)
    references public.community_maps (id, user_id) on delete cascade,
  -- Checked when the save finishes, so an order can be rearranged within it.
  constraint map_groups_position_key unique (map_id, position) deferrable initially deferred,
  constraint map_groups_title_length check (char_length(title) between 1 and 120),
  constraint map_groups_description_length
    check (description is null or char_length(description) between 1 and 500),
  constraint map_groups_position_valid check (position >= 0)
);

create table public.map_entries (
  id uuid primary key,
  map_id uuid not null,
  user_id uuid not null,
  -- Null once the recommendation is deleted, so the owner can see that
  -- something is missing. Nothing about it is kept.
  publication_id uuid references public.publications (id) on delete set null,
  -- Null for places outside any group; cleared if the group goes.
  group_id uuid,
  position integer not null,
  -- The map owner's own words about this place.
  note text,
  created_at timestamptz not null default now(),

  constraint map_entries_once unique (map_id, publication_id),
  foreign key (map_id, user_id)
    references public.community_maps (id, user_id) on delete cascade,
  constraint map_entries_group_in_map foreign key (group_id, map_id)
    references public.map_groups (id, map_id) on delete set null (group_id),
  constraint map_entries_position_key unique (map_id, position) deferrable initially deferred,
  constraint map_entries_note_length
    check (note is null or char_length(note) between 1 and 1000),
  constraint map_entries_position_valid check (position >= 0)
);

create index map_entries_publication_idx on public.map_entries (publication_id);
create index map_entries_group_idx on public.map_entries (group_id);

create table public.saved_maps (
  user_id uuid not null references auth.users (id) on delete cascade,
  map_id uuid not null references public.community_maps (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, map_id)
);

comment on table public.saved_maps is
  'Maps people keep to revisit: references only. Each person sees only their own.';

create index saved_maps_user_created_idx on public.saved_maps (user_id, created_at desc);
create index saved_maps_map_idx on public.saved_maps (map_id, created_at);

-- -----------------------------------------------------------------------------
-- Rules on writing a map
-- -----------------------------------------------------------------------------

create trigger community_maps_touch_updated_at
  before update on public.community_maps
  for each row execute function public.touch_updated_at();

-- Cleans the text, owns the slug and the publication date, and decides when a
-- map may go live. Runs with elevated rights only because it has to look at
-- other people's recommendations to know whether a place is available.
create function public.community_maps_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  suffix text;
begin
  new.title := regexp_replace(public.guide_text(new.title), '\s+', ' ', 'g');
  if new.title is null then
    raise exception 'Give your map a title.' using errcode = '22023';
  end if;
  new.description := public.guide_text(new.description);
  new.destination := regexp_replace(public.guide_text(new.destination), '\s+', ' ', 'g');

  -- "Best cafés in Goa!" → "best-cafes-in-goa"; "map" when nothing is left.
  base := public.guide_slug_base(new.title);
  if base = 'collection' and public.guide_slug_base(new.title || ' x') = 'x' then
    base := 'map';
  end if;

  if tg_op = 'INSERT' then
    -- Always starts private; publishing is a separate, explicit step.
    new.status := 'unpublished';
    new.published_at := null;
    new.revision := 1;
    loop
      suffix := left(replace(gen_random_uuid()::text, '-', ''), 8);
      new.slug := base || '-' || suffix;
      exit when not exists (select 1 from public.community_maps where slug = new.slug);
    end loop;
    return new;
  end if;

  new.published_at := old.published_at;
  -- The address follows the title until it has been shared, then never changes.
  if old.published_at is null and new.title is distinct from old.title then
    new.slug := base || '-' || right(old.slug, 8);
  else
    new.slug := old.slug;
  end if;

  if new.cover_publication_id is not null
    and new.cover_publication_id is distinct from old.cover_publication_id
    and not exists (
      select 1 from public.map_entries e
      where e.map_id = new.id and e.publication_id = new.cover_publication_id
    ) then
    raise exception 'Choose a cover from this map.' using errcode = '22023';
  end if;

  if new.status = 'published' and old.status <> 'published' then
    if not exists (
      select 1 from public.profiles
      where id = new.user_id and onboarded_at is not null
    ) then
      raise exception 'Finish setting up your profile before publishing.'
        using errcode = 'check_violation', hint = 'profile';
    end if;
    if not exists (
      select 1
      from public.map_entries e
      join public.public_places r on r.id = e.publication_id
      where e.map_id = new.id
    ) then
      raise exception 'Add at least one published place first.'
        using errcode = 'check_violation', hint = 'empty';
    end if;
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end;
$$;

revoke all on function public.community_maps_before_write() from public, anon, authenticated;

create trigger community_maps_before_write
  before insert or update on public.community_maps
  for each row execute function public.community_maps_before_write();

-- Saves a map's text, groups and places together, exactly as given: what isn't
-- listed is removed, and list order is display order. The only way to change
-- any of these.
--
--   p_groups   [{ "id", "title", "description" }]
--   p_entries  [{ "id", "publication_id", "group_id", "note" }]
--
-- New ids come from the caller. An entry that already exists keeps its place
-- whatever is sent (so an unavailable one can be kept, moved or removed, but
-- never swapped); a new one needs a place recommendation that's published right
-- now. Locations aren't accepted here at all. Returns the new revision.
create function public.save_map(
  p_map_id uuid,
  p_revision integer,
  p_title text,
  p_description text,
  p_category text,
  p_destination text,
  p_groups jsonb,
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
begin
  if uid is null then
    raise exception 'Sign in to edit this map.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_groups) is distinct from 'array'
    or jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'Groups and places must be lists.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_groups) > 30 then
    raise exception 'A map can have up to 30 groups.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_entries) > 200 then
    raise exception 'A map can hold up to 200 places.' using errcode = '22023';
  end if;

  -- Someone else's map looks exactly like a missing one.
  select revision into current_revision
  from public.community_maps
  where id = p_map_id and user_id = uid
  for update;
  if not found then
    raise exception 'That map isn''t yours.' using errcode = 'P0002';
  end if;
  if current_revision is distinct from p_revision then
    raise exception 'This map was changed somewhere else.' using errcode = 'PT409';
  end if;

  -- Groups.
  delete from public.map_groups g
  where g.map_id = p_map_id
    and not exists (
      select 1 from jsonb_array_elements(p_groups) as x where (x ->> 'id')::uuid = g.id
    );

  update public.map_groups g
  set title = regexp_replace(public.guide_text(x.value ->> 'title'), '\s+', ' ', 'g'),
      description = public.guide_text(x.value ->> 'description'),
      position = (x.ord - 1)::integer
  from jsonb_array_elements(p_groups) with ordinality as x(value, ord)
  where g.map_id = p_map_id and g.id = (x.value ->> 'id')::uuid;

  insert into public.map_groups (id, map_id, user_id, title, description, position)
  select
    (x.value ->> 'id')::uuid,
    p_map_id,
    uid,
    regexp_replace(public.guide_text(x.value ->> 'title'), '\s+', ' ', 'g'),
    public.guide_text(x.value ->> 'description'),
    (x.ord - 1)::integer
  from jsonb_array_elements(p_groups) with ordinality as x(value, ord)
  where not exists (
    select 1 from public.map_groups g
    where g.map_id = p_map_id and g.id = (x.value ->> 'id')::uuid
  );

  -- Places. Removals first, so one can be taken out and added again in one
  -- save. The group keys above keep entries inside this map.
  delete from public.map_entries e
  where e.map_id = p_map_id
    and not exists (
      select 1 from jsonb_array_elements(p_entries) as x where (x ->> 'id')::uuid = e.id
    );

  update public.map_entries e
  set group_id = (x.value ->> 'group_id')::uuid,
      note = public.guide_text(x.value ->> 'note'),
      position = (x.ord - 1)::integer
  from jsonb_array_elements(p_entries) with ordinality as x(value, ord)
  where e.map_id = p_map_id and e.id = (x.value ->> 'id')::uuid;

  if exists (
    select 1
    from jsonb_array_elements(p_entries) as x
    where not exists (
        select 1 from public.map_entries e
        where e.map_id = p_map_id and e.id = (x ->> 'id')::uuid
      )
      and not exists (
        select 1 from public.public_places r where r.id = (x ->> 'publication_id')::uuid
      )
  ) then
    raise exception 'One of those places isn''t shared publicly.'
      using errcode = 'P0002', hint = 'unavailable';
  end if;

  insert into public.map_entries (id, map_id, user_id, publication_id, group_id, note, position)
  select
    (x.value ->> 'id')::uuid,
    p_map_id,
    uid,
    (x.value ->> 'publication_id')::uuid,
    (x.value ->> 'group_id')::uuid,
    public.guide_text(x.value ->> 'note'),
    (x.ord - 1)::integer
  from jsonb_array_elements(p_entries) with ordinality as x(value, ord)
  where not exists (
    select 1 from public.map_entries e
    where e.map_id = p_map_id and e.id = (x.value ->> 'id')::uuid
  );

  update public.community_maps
  set title = p_title,
      description = p_description,
      category = p_category,
      destination = p_destination,
      revision = revision + 1
  where id = p_map_id;

  return current_revision + 1;
end;
$$;

revoke all on function public.save_map(uuid, integer, text, text, text, text, jsonb, jsonb)
  from public, anon;
grant execute on function public.save_map(uuid, integer, text, text, text, text, jsonb, jsonb)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security and privileges: owner-only
-- -----------------------------------------------------------------------------

alter table public.community_maps enable row level security;
alter table public.map_groups enable row level security;
alter table public.map_entries enable row level security;
alter table public.saved_maps enable row level security;

revoke all on public.community_maps, public.map_groups, public.map_entries, public.saved_maps
  from anon, authenticated;

grant select, delete on public.community_maps to authenticated;
grant insert (title, description, category, destination) on public.community_maps to authenticated;
grant update (
  status, cover_path, cover_mime, cover_width, cover_height, cover_publication_id
) on public.community_maps to authenticated;
-- Read-only for clients: `save_map` and `set_map_saved` are the only writers.
grant select on public.map_groups, public.map_entries, public.saved_maps to authenticated;

create policy "Owners can read their maps" on public.community_maps
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can create maps" on public.community_maps
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their maps" on public.community_maps
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners can delete their maps" on public.community_maps
  for delete to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can read their map groups" on public.map_groups
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can read their map entries" on public.map_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "People can read their saved maps" on public.saved_maps
  for select to authenticated using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- Public reads: published maps by people with finished profiles
-- -----------------------------------------------------------------------------

create view public.public_maps
with (security_barrier = true)
as
select
  m.id,
  m.slug,
  m.title,
  m.description,
  m.category,
  m.destination,
  m.published_at,
  m.updated_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  -- Changes when the uploaded cover does; null without one. Not the path.
  case when m.cover_path is not null then left(md5(m.cover_path), 12) end as cover_version,
  case when m.cover_path is not null then m.cover_width end as cover_width,
  case when m.cover_path is not null then m.cover_height end as cover_height,
  -- The chosen place's image, only while that place is available.
  chosen.cover_id as cover_media_id,
  -- Available places only, and how many of them are pinned.
  contents.place_count,
  contents.pinned_count,
  contents.preview_ids,
  -- Other people (with finished profiles) who saved it.
  (
    select count(*)
    from public.saved_maps s
    join public.profiles saver on saver.id = s.user_id and saver.onboarded_at is not null
    where s.map_id = m.id and s.user_id <> m.user_id
  ) as save_count
from public.community_maps m
join public.profiles pr on pr.id = m.user_id and pr.onboarded_at is not null
left join lateral (
  select r.cover_id
  from public.map_entries e
  join public.public_places r on r.id = e.publication_id
  where e.map_id = m.id and e.publication_id = m.cover_publication_id
) chosen on true
cross join lateral (
  select
    count(*) as place_count,
    count(r.latitude) as pinned_count,
    (
      array_agg(r.cover_id order by g.position nulls first, e.position)
        filter (where r.cover_id is not null)
    )[1:4] as preview_ids
  from public.map_entries e
  join public.public_places r on r.id = e.publication_id
  left join public.map_groups g on g.id = e.group_id
  where e.map_id = m.id
) contents
where m.status = 'published';

create view public.public_map_groups
with (security_barrier = true)
as
select g.id, g.map_id, g.title, g.description, g.position
from public.map_groups g
join public.community_maps m on m.id = g.map_id and m.status = 'published'
join public.profiles pr on pr.id = m.user_id and pr.onboarded_at is not null;

-- Places that are published right now, with their own public fields (their
-- author, not the map's), and a location only while its owner shares it.
create view public.public_map_entries
with (security_barrier = true)
as
select
  e.id as entry_id,
  e.map_id,
  e.group_id,
  e.position,
  e.note,
  r.*
from public.map_entries e
join public.community_maps m on m.id = e.map_id and m.status = 'published'
join public.profiles pr on pr.id = m.user_id and pr.onboarded_at is not null
join public.public_places r on r.id = e.publication_id;

revoke all on public.public_maps, public.public_map_groups, public.public_map_entries
  from anon, authenticated;
grant select on public.public_maps, public.public_map_groups, public.public_map_entries
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Owner reads. Both run as the caller, so they only see their own maps.
-- -----------------------------------------------------------------------------

create view public.own_maps
with (security_invoker = true)
as
select
  m.id,
  m.slug,
  m.title,
  m.description,
  m.category,
  m.destination,
  m.status,
  m.published_at,
  m.created_at,
  m.updated_at,
  m.revision,
  case when m.cover_path is not null then left(md5(m.cover_path), 12) end as cover_version,
  m.cover_width,
  m.cover_height,
  m.cover_publication_id,
  (
    select r.cover_id
    from public.map_entries e
    join public.public_places r on r.id = e.publication_id
    where e.map_id = m.id and e.publication_id = m.cover_publication_id
  ) as cover_media_id,
  contents.total_count,
  contents.place_count,
  contents.pinned_count,
  contents.preview_ids
from public.community_maps m
cross join lateral (
  select
    count(*) as total_count,
    count(r.id) as place_count,
    count(r.latitude) as pinned_count,
    (
      array_agg(r.cover_id order by g.position nulls first, e.position)
        filter (where r.cover_id is not null)
    )[1:4] as preview_ids
  from public.map_entries e
  left join public.public_places r on r.id = e.publication_id
  left join public.map_groups g on g.id = e.group_id
  where e.map_id = m.id
) contents;

-- Every place, including unavailable ones (`id` is null for those). The title
-- of an unavailable one is only known when it's the caller's own. Locations are
-- the shared ones, exactly as visitors get them.
create view public.own_map_entries
with (security_invoker = true)
as
select
  e.id as entry_id,
  e.map_id,
  e.group_id,
  e.position,
  e.note,
  e.publication_id,
  own.title as own_title,
  r.*
from public.map_entries e
left join public.public_places r on r.id = e.publication_id
left join public.publications own on own.id = e.publication_id;

revoke all on public.own_maps, public.own_map_entries from anon, authenticated;
grant select on public.own_maps, public.own_map_entries to authenticated;

-- -----------------------------------------------------------------------------
-- Finding places for a map
-- -----------------------------------------------------------------------------

-- Published places by name, area, kind, other approved details or author.
create function public.search_places(
  p_query text default null,
  p_mine boolean default false,
  p_limit integer default 24,
  p_offset integer default 0
)
returns setof public.public_places
language sql
stable
security definer
set search_path = ''
as $$
  with search as (
    select public.search_patterns(p_query) as patterns
  ),
  found as (
    select p.id, p.published_at
    from search
    join public.publications p on p.status = 'published' and p.type = 'place'
    join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
    where (select auth.uid()) is not null
      and (not coalesce(p_mine, false) or p.user_id = (select auth.uid()))
      and (
        search.patterns is null
        or (
          p.search_text || ' ' || public.search_fold(
            coalesce(author.display_name, '') || ' ' || coalesce(author.username, '')
          )
        ) like all (search.patterns)
      )
    order by p.published_at desc, p.id
    limit least(greatest(coalesce(p_limit, 24), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from found
  cross join lateral (select x.* from public.public_places x where x.id = found.id) v
  order by found.published_at desc, found.id;
$$;

revoke all on function public.search_places(text, boolean, integer, integer) from public, anon;
grant execute on function public.search_places(text, boolean, integer, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Saving a map for later
-- -----------------------------------------------------------------------------

-- Saves or unsaves a map for the caller. Only one that's public can be saved;
-- a saved one can always be removed. Returns whether it's saved now.
create function public.set_map_saved(p_map_id uuid, p_saved boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Sign in to save maps.' using errcode = '42501';
  end if;
  if not coalesce(p_saved, false) then
    delete from public.saved_maps where user_id = uid and map_id = p_map_id;
    return false;
  end if;
  if not exists (select 1 from public.public_maps where id = p_map_id) then
    raise exception 'That map isn''t shared any more.' using errcode = 'P0002';
  end if;
  insert into public.saved_maps (user_id, map_id) values (uid, p_map_id)
  on conflict do nothing;
  return true;
end;
$$;

revoke all on function public.set_map_saved(uuid, boolean) from public, anon;
grant execute on function public.set_map_saved(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Discovery
-- -----------------------------------------------------------------------------

-- Published maps with something in them.
--   recent     newest first
--   popular    saved by most other people first, then newest
--   featured   only well-furnished ones (a picture, three or more pins),
--              most saved first, then newest
-- `p_following`: only by people the caller follows. Later pages rank as of
-- when the first was read, so nothing repeats.
create function public.discover_maps(
  p_sort text default 'recent',
  p_category text default null,
  p_destination text default null,
  p_following boolean default false,
  p_as_of timestamptz default null,
  p_limit integer default 12,
  p_offset integer default 0
)
returns setof public.public_maps
language sql
stable
security definer
set search_path = ''
as $$
  with request as (
    select least(coalesce(p_as_of, now()), now()) as as_of
  ),
  ranked as (
    select
      m.id,
      row_number() over (order by saves.total desc, m.published_at desc, m.id) as place
    from request
    join public.community_maps m on m.status = 'published' and m.published_at <= request.as_of
    join public.profiles author on author.id = m.user_id and author.onboarded_at is not null
    cross join lateral (
      select case when p_sort in ('popular', 'featured') then (
        select count(*)
        from public.saved_maps s
        join public.profiles saver on saver.id = s.user_id and saver.onboarded_at is not null
        where s.map_id = m.id and s.user_id <> m.user_id and s.created_at <= request.as_of
      ) else 0 end as total
    ) saves
    where (p_category is null or m.category = p_category)
      and (p_destination is null or m.destination_keys @> array[p_destination])
      and (
        not coalesce(p_following, false)
        or exists (
          select 1 from public.follows f
          where f.follower_id = (select auth.uid()) and f.followed_id = m.user_id
        )
      )
      and exists (
        select 1
        from public.map_entries e
        join public.public_places r on r.id = e.publication_id
        where e.map_id = m.id
      )
      and (
        p_sort <> 'featured'
        or (
          select count(r.latitude) >= 3
            and (m.cover_path is not null or count(r.cover_id) > 0)
          from public.map_entries e
          join public.public_places r on r.id = e.publication_id
          where e.map_id = m.id
        )
      )
    order by place
    limit least(greatest(coalesce(p_limit, 12), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from ranked
  cross join lateral (select x.* from public.public_maps x where x.id = ranked.id) v
  order by ranked.place;
$$;

revoke all on function public.discover_maps(text, text, text, boolean, timestamptz, integer, integer)
  from public;
grant execute on function public.discover_maps(text, text, text, boolean, timestamptz, integer, integer)
  to anon, authenticated;

-- The categories and destinations there are maps for. Each count is what
-- choosing it would show with the other filter kept.
create function public.discover_map_facets(
  p_category text default null,
  p_destination text default null,
  p_limit integer default 24
)
returns table (facet text, key text, label text, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with live as (
    select m.id, m.category, m.destination, m.destination_keys, m.published_at
    from public.community_maps m
    join public.profiles author on author.id = m.user_id and author.onboarded_at is not null
    where m.status = 'published'
      and exists (
        select 1
        from public.map_entries e
        join public.public_places r on r.id = e.publication_id
        where e.map_id = m.id
      )
  ),
  destinations as (
    select
      k.key,
      -- Named the way it's usually written.
      mode() within group (order by k.label) as label,
      count(distinct live.id) as total
    from live
    cross join lateral (
      select public.topic_key(part) as key, btrim(part) as label
      from unnest(string_to_array(live.destination, ',')) as part
    ) k
    where k.key <> '' and (p_category is null or live.category = p_category)
    group by k.key
    order by (k.key = p_destination) desc nulls last, count(distinct live.id) desc, k.key
    limit least(greatest(coalesce(p_limit, 24), 1), 60)
  )
  select 'category', live.category, null::text, count(*)
  from live
  where p_destination is null or live.destination_keys @> array[p_destination]
  group by live.category
  union all
  select 'destination', d.key, d.label, d.total from destinations d
  order by 1, 4 desc, 2;
$$;

revoke all on function public.discover_map_facets(text, text, integer) from public;
grant execute on function public.discover_map_facets(text, text, integer) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Uploaded covers. Same approach as public collections: not a public bucket,
-- so unpublishing closes access at once.
-- -----------------------------------------------------------------------------

-- The cover file of a map the caller may see: any published one, or their own.
create function public.map_cover_file(p_map_id uuid)
returns table (storage_path text, mime_type text, is_public boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.cover_path,
    m.cover_mime,
    (m.status = 'published' and pr.onboarded_at is not null) as is_public
  from public.community_maps m
  join public.profiles pr on pr.id = m.user_id
  where m.id = p_map_id
    and m.cover_path is not null
    and (
      (m.status = 'published' and pr.onboarded_at is not null)
      or m.user_id = (select auth.uid())
    );
$$;

create function public.map_cover_is_public(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_maps m
    join public.profiles pr on pr.id = m.user_id
    where m.cover_path = object_name
      and m.status = 'published'
      and pr.onboarded_at is not null
  );
$$;

revoke all on function public.map_cover_file(uuid) from public;
revoke all on function public.map_cover_is_public(text) from public;
grant execute on function public.map_cover_file(uuid) to anon, authenticated;
grant execute on function public.map_cover_is_public(text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'map-covers', 'map-covers', false, 8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Anyone can read published map covers"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'map-covers' and public.map_cover_is_public(name));

create policy "Owners can read their map covers"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'map-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Owners can upload map covers"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'map-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.community_maps m
      where m.id::text = (storage.foldername(name))[2]
        and m.user_id = (select auth.uid())
    )
  );

create policy "Owners can delete their map covers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'map-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
