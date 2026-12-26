-- =============================================================================
-- Keepsake · Stage 13 · Public collections (shareable guides)
--
-- Called "guides" in the database, to keep them clearly apart from the private
-- `collections` tables, which this migration doesn't change.
--
-- Privacy model
--   * A guide is its own record. Its title, description, sections and notes are
--     written by the owner for the public; nothing is copied from the private
--     collection it may have started from. The link to that collection
--     (`collection_id`) is only visible to the owner.
--   * Entries point at public recommendations and never copy them, so the
--     original author and content always come from the recommendation itself.
--     An entry can only be added while its recommendation is published, and is
--     only public while it stays published.
--   * The tables are owner-only. The public reads published guides through the
--     `public_guides`, `public_guide_sections` and `public_guide_entries`
--     views, whose column lists are the allow-list (never the owner's account
--     id, the private collection, storage paths or unavailable entries).
--   * Title, description, sections and entries change only through
--     `save_guide`, which checks ownership, limits and every reference.
--   * Deleting a guide never touches the private collection, saved items or
--     recommendations. Deleting the private collection keeps the guide.
--
-- To undo locally (nothing else depends on these objects):
--   drop view public.own_guide_entries, public.own_guides,
--     public.public_guide_entries, public.public_guide_sections, public.public_guides;
--   drop policy ... on storage.objects (the four "guide cover" policies below);
--   drop function public.save_guide, public.search_recommendations,
--     public.guide_cover_file, public.guide_cover_is_public;
--   drop table public.guide_entries, public.guide_sections, public.guides;
--   drop function public.guides_before_write, public.guide_text, public.guide_slug_base;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Plain text as stored: line breaks normalised, control characters dropped,
-- ends trimmed, and null when nothing is left.
create function public.guide_text(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    btrim(
      regexp_replace(
        replace(value, E'\r\n', E'\n'),
        '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g'
      ),
      E' \t\n\r'
    ),
    ''
  );
$$;

-- "Best cafés in Goa!" → "best-cafes-in-goa". Titles with no Latin letters or
-- digits fall back to "collection".
create function public.guide_slug_base(title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(
      btrim(
        left(
          btrim(
            regexp_replace(
              lower(regexp_replace(normalize(title, NFKD), '[\u0300-\u036f]', '', 'g')),
              '[^a-z0-9]+', '-', 'g'
            ),
            '-'
          ),
          60
        ),
        '-'
      ),
      ''
    ),
    'collection'
  );
$$;

revoke all on function public.guide_text(text) from public, anon, authenticated;
revoke all on function public.guide_slug_base(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The private collection it was made from, if any. Only the owner sees this.
  collection_id uuid,
  -- Public address. Always set by `guides_before_write`, and fixed once first
  -- published; the (invalid) default only lets inserts leave it out.
  slug text not null default '',
  title text not null,
  description text,
  -- Cover: an uploaded image, or the image of one of its entries. With
  -- neither, the first entry's image is used.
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

  constraint guides_id_user_key unique (id, user_id),
  constraint guides_slug_key unique (slug),
  constraint guides_slug_valid check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  -- Only one's own collection; the link (not the guide) goes when it's deleted.
  constraint guides_collection_owned foreign key (collection_id, user_id)
    references public.collections (id, user_id) on delete set null (collection_id),
  constraint guides_title_length check (char_length(title) between 1 and 120),
  constraint guides_description_length
    check (description is null or char_length(description) between 1 and 2000),
  constraint guides_status_valid check (status in ('published', 'unpublished')),
  constraint guides_published_at check (status <> 'published' or published_at is not null),
  -- An uploaded cover lives in the owner's folder for this guide.
  constraint guides_cover_path_owned check (
    cover_path is null
    or (
      cover_path like user_id::text || '/' || id::text || '/%'
      and cover_path !~ '\.\.'
      and char_length(cover_path) <= 200
      and cover_mime in ('image/jpeg', 'image/png', 'image/webp')
    )
  ),
  constraint guides_cover_dimensions_valid check (
    (cover_width is null or cover_width between 1 and 20000)
    and (cover_height is null or cover_height between 1 and 20000)
  )
);

comment on table public.guides is
  'Public collections. Owner-only; the public reads published ones through public_guides.';

-- One public version per private collection.
create unique index guides_user_collection_key
  on public.guides (user_id, collection_id) where collection_id is not null;
create index guides_user_updated_idx on public.guides (user_id, updated_at desc);
create index guides_published_idx on public.guides (published_at desc, id)
  where status = 'published';
create index guides_cover_publication_idx on public.guides (cover_publication_id)
  where cover_publication_id is not null;

create table public.guide_sections (
  id uuid primary key,
  guide_id uuid not null,
  user_id uuid not null,
  title text not null,
  description text,
  position integer not null,
  created_at timestamptz not null default now(),

  constraint guide_sections_id_guide_key unique (id, guide_id),
  foreign key (guide_id, user_id) references public.guides (id, user_id) on delete cascade,
  constraint guide_sections_title_length check (char_length(title) between 1 and 120),
  constraint guide_sections_description_length
    check (description is null or char_length(description) between 1 and 500),
  constraint guide_sections_position_valid check (position >= 0)
);

create index guide_sections_guide_idx on public.guide_sections (guide_id, position);

create table public.guide_entries (
  id uuid primary key,
  guide_id uuid not null,
  user_id uuid not null,
  -- Null once the recommendation is deleted, so the owner can see that
  -- something is missing. Nothing about it is kept.
  publication_id uuid references public.publications (id) on delete set null,
  -- Null for entries outside any section; cleared if the section goes.
  section_id uuid,
  position integer not null,
  -- The guide owner's own words about this entry.
  note text,
  created_at timestamptz not null default now(),

  constraint guide_entries_once unique (guide_id, publication_id),
  foreign key (guide_id, user_id) references public.guides (id, user_id) on delete cascade,
  constraint guide_entries_section_in_guide foreign key (section_id, guide_id)
    references public.guide_sections (id, guide_id) on delete set null (section_id),
  constraint guide_entries_note_length
    check (note is null or char_length(note) between 1 and 1000),
  constraint guide_entries_position_valid check (position >= 0)
);

create index guide_entries_guide_idx on public.guide_entries (guide_id, position);
create index guide_entries_publication_idx on public.guide_entries (publication_id);
create index guide_entries_section_idx on public.guide_entries (section_id);

-- -----------------------------------------------------------------------------
-- Rules on writing a guide
-- -----------------------------------------------------------------------------

create trigger guides_touch_updated_at
  before update on public.guides
  for each row execute function public.touch_updated_at();

-- Cleans the text, owns the slug and the publication date, and decides when a
-- guide may go live. Runs with elevated rights only because it has to look at
-- other people's recommendations to know whether an entry is available.
create function public.guides_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  suffix text;
begin
  new.title := regexp_replace(public.guide_text(new.title), '\s+', ' ', 'g');
  if new.title is null then
    raise exception 'Give your collection a title.' using errcode = '22023';
  end if;
  new.description := public.guide_text(new.description);

  if tg_op = 'INSERT' then
    -- Always starts private; publishing is a separate, explicit step.
    new.status := 'unpublished';
    new.published_at := null;
    new.revision := 1;
    loop
      suffix := left(replace(gen_random_uuid()::text, '-', ''), 8);
      new.slug := public.guide_slug_base(new.title) || '-' || suffix;
      exit when not exists (select 1 from public.guides where slug = new.slug);
    end loop;
    return new;
  end if;

  new.published_at := old.published_at;
  -- The address follows the title until it has been shared, then never changes.
  if old.published_at is null and new.title is distinct from old.title then
    new.slug := public.guide_slug_base(new.title) || '-' || right(old.slug, 8);
  else
    new.slug := old.slug;
  end if;

  if new.cover_publication_id is not null
    and new.cover_publication_id is distinct from old.cover_publication_id
    and not exists (
      select 1 from public.guide_entries e
      where e.guide_id = new.id and e.publication_id = new.cover_publication_id
    ) then
    raise exception 'Choose a cover from this collection.' using errcode = '22023';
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
      from public.guide_entries e
      join public.public_recommendations r on r.id = e.publication_id
      where e.guide_id = new.id
    ) then
      raise exception 'Add at least one published recommendation first.'
        using errcode = 'check_violation', hint = 'empty';
    end if;
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end;
$$;

revoke all on function public.guides_before_write() from public, anon, authenticated;

create trigger guides_before_write
  before insert or update on public.guides
  for each row execute function public.guides_before_write();

-- Saves a guide's text, sections and entries together, exactly as given: what
-- isn't listed is removed, and list order is display order. The only way to
-- change any of these.
--
--   p_sections  [{ "id", "title", "description" }]
--   p_entries   [{ "id", "publication_id", "section_id", "note" }]
--
-- New ids come from the caller. An entry that already exists keeps its
-- recommendation whatever is sent (so an unavailable one can be kept, moved
-- or removed, but never swapped); a new one needs a recommendation that's
-- published right now. Returns the new revision.
create function public.save_guide(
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
    raise exception 'A collection can hold up to 200 recommendations.' using errcode = '22023';
  end if;

  -- Someone else's guide looks exactly like a missing one.
  select revision into current_revision
  from public.guides
  where id = p_guide_id and user_id = uid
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

  -- Entries. Removals first, so a recommendation can be taken out and added
  -- again in one save. The section keys above keep entries inside this guide.
  delete from public.guide_entries e
  where e.guide_id = p_guide_id
    and not exists (
      select 1 from jsonb_array_elements(p_entries) as x where (x ->> 'id')::uuid = e.id
    );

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

  update public.guides
  set title = p_title, description = p_description, revision = revision + 1
  where id = p_guide_id;

  return current_revision + 1;
end;
$$;

revoke all on function public.save_guide(uuid, integer, text, text, jsonb, jsonb)
  from public, anon;
grant execute on function public.save_guide(uuid, integer, text, text, jsonb, jsonb)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security and privileges: owner-only
-- -----------------------------------------------------------------------------

alter table public.guides enable row level security;
alter table public.guide_sections enable row level security;
alter table public.guide_entries enable row level security;

revoke all on public.guides, public.guide_sections, public.guide_entries
  from anon, authenticated;

grant select, delete on public.guides to authenticated;
grant insert (title, description, collection_id) on public.guides to authenticated;
grant update (
  status, cover_path, cover_mime, cover_width, cover_height, cover_publication_id
) on public.guides to authenticated;
-- Read-only for clients: `save_guide` is the only writer.
grant select on public.guide_sections, public.guide_entries to authenticated;

create policy "Owners can read their guides" on public.guides
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can create guides" on public.guides
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their guides" on public.guides
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners can delete their guides" on public.guides
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their guide sections" on public.guide_sections
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can read their guide entries" on public.guide_entries
  for select to authenticated using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- Public reads: published guides by people with finished profiles
-- -----------------------------------------------------------------------------

create view public.public_guides
with (security_barrier = true)
as
select
  g.id,
  g.slug,
  g.title,
  g.description,
  g.published_at,
  g.updated_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  -- Changes when the uploaded cover does; null without one. Not the path.
  case when g.cover_path is not null then left(md5(g.cover_path), 12) end as cover_version,
  case when g.cover_path is not null then g.cover_width end as cover_width,
  case when g.cover_path is not null then g.cover_height end as cover_height,
  -- The chosen entry's image, only while that entry is available.
  chosen.cover_id as cover_media_id,
  -- Available entries only.
  contents.entry_count,
  -- Real likes on the recommendations in it.
  contents.like_count,
  -- Images of its first entries, in order.
  contents.preview_ids
from public.guides g
join public.profiles pr on pr.id = g.user_id and pr.onboarded_at is not null
left join lateral (
  select r.cover_id
  from public.guide_entries e
  join public.public_recommendations r on r.id = e.publication_id
  where e.guide_id = g.id and e.publication_id = g.cover_publication_id
) chosen on true
cross join lateral (
  select
    count(*) as entry_count,
    coalesce(sum(r.like_count), 0)::bigint as like_count,
    (
      array_agg(r.cover_id order by s.position nulls first, e.position)
        filter (where r.cover_id is not null)
    )[1:4] as preview_ids
  from public.guide_entries e
  join public.public_recommendations r on r.id = e.publication_id
  left join public.guide_sections s on s.id = e.section_id
  where e.guide_id = g.id
) contents
where g.status = 'published';

create view public.public_guide_sections
with (security_barrier = true)
as
select s.id, s.guide_id, s.title, s.description, s.position
from public.guide_sections s
join public.guides g on g.id = s.guide_id and g.status = 'published'
join public.profiles pr on pr.id = g.user_id and pr.onboarded_at is not null;

-- Entries whose recommendation is published right now, with the
-- recommendation's own public fields (its author, not the guide's).
create view public.public_guide_entries
with (security_barrier = true)
as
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
  r.comment_count
from public.guide_entries e
join public.guides g on g.id = e.guide_id and g.status = 'published'
join public.profiles pr on pr.id = g.user_id and pr.onboarded_at is not null
join public.public_recommendations r on r.id = e.publication_id;

revoke all on public.public_guides, public.public_guide_sections, public.public_guide_entries
  from anon, authenticated;
grant select on public.public_guides, public.public_guide_sections, public.public_guide_entries
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Owner reads. Both run as the caller, so they only see their own guides.
-- -----------------------------------------------------------------------------

create view public.own_guides
with (security_invoker = true)
as
select
  g.id,
  g.slug,
  g.title,
  g.description,
  g.status,
  g.published_at,
  g.created_at,
  g.updated_at,
  g.revision,
  g.collection_id,
  c.name as collection_name,
  case when g.cover_path is not null then left(md5(g.cover_path), 12) end as cover_version,
  g.cover_width,
  g.cover_height,
  g.cover_publication_id,
  (
    select r.cover_id
    from public.guide_entries e
    join public.public_recommendations r on r.id = e.publication_id
    where e.guide_id = g.id and e.publication_id = g.cover_publication_id
  ) as cover_media_id,
  contents.total_count,
  contents.entry_count,
  contents.preview_ids
from public.guides g
left join public.collections c on c.id = g.collection_id
cross join lateral (
  select
    count(*) as total_count,
    count(r.id) as entry_count,
    (
      array_agg(r.cover_id order by s.position nulls first, e.position)
        filter (where r.cover_id is not null)
    )[1:4] as preview_ids
  from public.guide_entries e
  left join public.public_recommendations r on r.id = e.publication_id
  left join public.guide_sections s on s.id = e.section_id
  where e.guide_id = g.id
) contents;

-- Every entry, including unavailable ones (`id` is null for those). The title
-- of an unavailable one is only known when it's the caller's own.
create view public.own_guide_entries
with (security_invoker = true)
as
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
  r.comment_count
from public.guide_entries e
left join public.public_recommendations r on r.id = e.publication_id
left join public.publications own on own.id = e.publication_id;

revoke all on public.own_guides, public.own_guide_entries from anon, authenticated;
grant select on public.own_guides, public.own_guide_entries to authenticated;

-- Published recommendations to put in a guide: the caller's own, or anyone's,
-- by title or author. Reads nothing but the public view (and the caller's own
-- username); definer rights are only for the internal `escape_like` helper.
create function public.search_recommendations(
  p_query text default null,
  p_mine boolean default false,
  p_limit integer default 24,
  p_offset integer default 0
)
returns setof public.public_recommendations
language sql
stable
security definer
set search_path = ''
as $$
  with search as (
    select nullif(left(btrim(regexp_replace(coalesce(p_query, ''), '^\s*@', '')), 80), '') as term
  )
  select r.*
  from public.public_recommendations r
  cross join search s
  where (select auth.uid()) is not null
    and (
      not coalesce(p_mine, false)
      or r.author_username = (
        select p.username from public.profiles p where p.id = (select auth.uid())
      )
    )
    and (
      s.term is null
      or r.title ilike '%' || public.escape_like(s.term) || '%'
      or r.author_username ilike '%' || public.escape_like(s.term) || '%'
      or r.author_display_name ilike '%' || public.escape_like(s.term) || '%'
    )
  order by r.published_at desc, r.id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

revoke all on function public.search_recommendations(text, boolean, integer, integer)
  from public, anon;
grant execute on function public.search_recommendations(text, boolean, integer, integer)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Uploaded covers. Same approach as recommendation images: not a public
-- bucket, so unpublishing closes access at once.
-- -----------------------------------------------------------------------------

-- The cover file of a guide the caller may see: any published one, or their own.
create function public.guide_cover_file(p_guide_id uuid)
returns table (storage_path text, mime_type text, is_public boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    g.cover_path,
    g.cover_mime,
    (g.status = 'published' and pr.onboarded_at is not null) as is_public
  from public.guides g
  join public.profiles pr on pr.id = g.user_id
  where g.id = p_guide_id
    and g.cover_path is not null
    and (
      (g.status = 'published' and pr.onboarded_at is not null)
      or g.user_id = (select auth.uid())
    );
$$;

create function public.guide_cover_is_public(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.guides g
    join public.profiles pr on pr.id = g.user_id
    where g.cover_path = object_name
      and g.status = 'published'
      and pr.onboarded_at is not null
  );
$$;

create index guides_cover_path_idx on public.guides (cover_path) where cover_path is not null;

revoke all on function public.guide_cover_file(uuid) from public;
revoke all on function public.guide_cover_is_public(text) from public;
grant execute on function public.guide_cover_file(uuid) to anon, authenticated;
grant execute on function public.guide_cover_is_public(text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'guide-covers', 'guide-covers', false, 8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Anyone can read published guide covers"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'guide-covers' and public.guide_cover_is_public(name));

create policy "Owners can read their guide covers"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'guide-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Owners can upload guide covers"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'guide-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.guides g
      where g.id::text = (storage.foldername(name))[2]
        and g.user_id = (select auth.uid())
    )
  );

create policy "Owners can delete their guide covers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'guide-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
