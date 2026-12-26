-- =============================================================================
-- Keepsake · Stage 10 · Public recommendations
--
-- Privacy model
--   * A public recommendation is its own row in `publications`: a snapshot of
--     exactly what the owner approved (title, caption, description, rating,
--     link, a list of allowed details). It is never the saved item itself.
--     `items` keeps its owner-only policies; nothing in this migration grants
--     anyone else access to items, notes, tags, collections or item files.
--   * The `publications` and `publication_media` tables are owner-only. The
--     public reads published rows only through the `public_recommendations`
--     view, which lists an explicit set of columns (never `item_id`, never the
--     owner's private data, never storage paths).
--   * Which details may be shared is enforced here, per content type, so no
--     client can publish a field the app doesn't offer (e.g. coordinates).
--   * Published images are separate copies in the `publication-media` bucket.
--     The bucket is not public: a file can be read by anyone only while its
--     recommendation is published, and by its owner. The private
--     `item-assets` bucket is untouched.
--   * Deleting a saved item keeps its recommendation (the link to the item is
--     cleared). Deleting or unpublishing a recommendation never touches the
--     saved item.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Details that may be shared, per content type. Mirrors PUBLIC_DETAIL_KEYS in
-- src/features/publishing/public-details.ts. Coordinates are never shareable.
-- -----------------------------------------------------------------------------

create or replace function public.publication_detail_keys(content_type text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case content_type
    when 'recipe' then array['servings', 'prep_time', 'cook_time', 'total_time', 'cuisine',
      'ingredients', 'instructions']
    when 'place' then array['place_category', 'address', 'city', 'region', 'website', 'phone',
      'hours']
    when 'movie' then array['year', 'genre', 'director', 'cast', 'runtime']
    when 'tv_show' then array['year', 'genre', 'creator', 'cast', 'seasons']
    when 'book' then array['author', 'genre', 'publisher', 'year', 'pages', 'isbn']
    when 'game' then array['platform', 'genre', 'developer', 'year']
    when 'product' then array['brand', 'price', 'availability']
    when 'workout' then array['duration', 'level', 'exercises', 'steps']
    when 'guide' then array['duration', 'steps']
    when 'event' then array['start_date', 'end_date', 'venue', 'address']
    when 'article' then array['author', 'published']
    when 'video' then array['creator', 'duration', 'published']
    when 'social_post' then array['author', 'published']
    when 'quote' then array['attribution', 'source_title']
    else array[]::text[]
  end;
$$;

-- An object whose keys are allowed for the type and whose values are short
-- strings or short lists of strings.
create or replace function public.publication_details_valid(content_type text, details jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    jsonb_typeof(details) = 'object'
    and octet_length(details::text) <= 16384
    and not exists (
      select 1
      from jsonb_each(details) as entry(key, value)
      where not (entry.key = any (public.publication_detail_keys(content_type)))
        or not (
          (
            jsonb_typeof(entry.value) = 'string'
            and char_length(entry.value #>> '{}') between 1 and 500
          )
          or (
            jsonb_typeof(entry.value) = 'array'
            and jsonb_array_length(entry.value) between 1 and 60
            and not exists (
              select 1 from jsonb_array_elements(entry.value) as element(value)
              where jsonb_typeof(element.value) <> 'string'
                or char_length(element.value #>> '{}') not between 1 and 500
            )
          )
        )
    );
$$;

-- -----------------------------------------------------------------------------
-- publications
-- -----------------------------------------------------------------------------

create table public.publications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The saved item it was published from. Cleared if that item is deleted.
  item_id uuid,
  type text not null,
  title text not null,
  -- The owner's own words about why they recommend it.
  caption text,
  -- An approved description (edited or copied from the saved item).
  description text,
  rating smallint,
  -- Only present when the owner chose to share the original link.
  source_url text,
  -- Where the link is from ("YouTube", "nytimes.com"); only with a link.
  source text,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'published',
  -- When it was last published. Kept while unpublished.
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint publications_id_user_key unique (id, user_id),
  -- Only one's own items, and the link is cleared (not the row) when the item goes.
  constraint publications_item_owned foreign key (item_id, user_id)
    references public.items (id, user_id) on delete set null (item_id),
  constraint publications_type_valid check (type in (
    'article', 'website', 'social_post', 'video', 'image', 'pdf', 'note', 'quote',
    'recipe', 'place', 'movie', 'tv_show', 'book', 'game', 'product', 'workout',
    'guide', 'event'
  )),
  constraint publications_title_length check (char_length(btrim(title)) between 1 and 300),
  constraint publications_caption_length
    check (caption is null or char_length(btrim(caption)) between 1 and 1000),
  constraint publications_description_length
    check (description is null or char_length(btrim(description)) between 1 and 5000),
  constraint publications_rating_range check (rating is null or rating between 1 and 5),
  constraint publications_source_url_valid
    check (source_url is null or public.is_item_url(source_url)),
  constraint publications_source_valid check (
    source is null or (source_url is not null and char_length(source) between 1 and 120)
  ),
  constraint publications_details_valid check (public.publication_details_valid(type, details)),
  constraint publications_status_valid check (status in ('published', 'unpublished')),
  constraint publications_published_at
    check (status <> 'published' or published_at is not null)
);

comment on table public.publications is
  'Public recommendations: approved snapshots of saved items. Owner-only; the public reads published rows through public_recommendations.';

-- One recommendation per saved item.
create unique index publications_user_item_key
  on public.publications (user_id, item_id) where item_id is not null;
create index publications_user_created_idx on public.publications (user_id, created_at desc);
create index publications_published_idx
  on public.publications (user_id, published_at desc) where status = 'published';

create trigger publications_touch_updated_at
  before update on public.publications
  for each row execute function public.touch_updated_at();

-- Stamps the publication date each time it goes (back) live, and only lets
-- people with a finished, public profile publish.
create or replace function public.publications_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published'
    and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not exists (
      select 1 from public.profiles
      where id = new.user_id and onboarded_at is not null
    ) then
      raise exception 'Finish setting up your profile before publishing.'
        using errcode = 'check_violation';
    end if;
    new.published_at = now();
  elsif tg_op = 'UPDATE' then
    new.published_at = old.published_at;
  else
    new.published_at = null;
  end if;
  return new;
end;
$$;

create trigger publications_before_write
  before insert or update on public.publications
  for each row execute function public.publications_before_write();

-- -----------------------------------------------------------------------------
-- publication_media: approved image copies for a recommendation
-- -----------------------------------------------------------------------------

create table public.publication_media (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null,
  user_id uuid not null default auth.uid(),
  storage_path text not null unique,
  mime_type text not null,
  byte_size bigint not null,
  width integer,
  height integer,
  created_at timestamptz not null default now(),

  foreign key (publication_id, user_id)
    references public.publications (id, user_id) on delete cascade,
  -- Files live in the owner's folder for this recommendation.
  constraint publication_media_path_owned check (
    storage_path like user_id::text || '/' || publication_id::text || '/%'
    and storage_path !~ '\.\.'
  ),
  constraint publication_media_mime_allowed
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  constraint publication_media_size_limit check (byte_size between 1 and 8388608),
  constraint publication_media_dimensions_valid check (
    (width is null or width between 1 and 20000) and (height is null or height between 1 and 20000)
  )
);

create index publication_media_publication_idx
  on public.publication_media (publication_id, created_at desc);
create index publication_media_user_idx on public.publication_media (user_id);

-- -----------------------------------------------------------------------------
-- Row Level Security and privileges: owner-only.
-- -----------------------------------------------------------------------------

alter table public.publications enable row level security;
alter table public.publication_media enable row level security;

revoke all on public.publications, public.publication_media from anon, authenticated;

grant select, delete on public.publications to authenticated;
grant insert (
  item_id, type, title, caption, description, rating, source_url, source, details, status
) on public.publications to authenticated;
-- The type and the saved item can't change after publishing.
grant update (title, caption, description, rating, source_url, source, details, status)
  on public.publications to authenticated;

grant select, delete on public.publication_media to authenticated;
grant insert (publication_id, storage_path, mime_type, byte_size, width, height)
  on public.publication_media to authenticated;

create policy "Owners can read their publications" on public.publications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can publish" on public.publications
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can update their publications" on public.publications
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners can delete their publications" on public.publications
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Owners can read their publication media" on public.publication_media
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners can add publication media" on public.publication_media
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners can delete their publication media" on public.publication_media
  for delete to authenticated using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- Public read model: published recommendations by people with public profiles.
-- Runs with the view owner's rights on purpose, so the base tables stay
-- owner-only; the column list is the allow-list of what the public can see.
-- -----------------------------------------------------------------------------

create view public.public_recommendations
with (security_barrier = true)
as
select
  p.id,
  p.type,
  p.title,
  p.caption,
  p.description,
  p.rating,
  p.source_url,
  p.source,
  p.details,
  p.published_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  cover.id as cover_id,
  cover.width as cover_width,
  cover.height as cover_height
from public.publications p
join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null
left join lateral (
  select m.id, m.width, m.height
  from public.publication_media m
  where m.publication_id = p.id
  order by m.created_at desc
  limit 1
) cover on true
where p.status = 'published';

revoke all on public.public_recommendations from anon, authenticated;
grant select on public.public_recommendations to anon, authenticated;

-- An image of a recommendation that the caller may see: any image of a
-- published one, or the caller's own. Returns nothing otherwise.
create or replace function public.publication_media_file(p_media_id uuid)
returns table (storage_path text, mime_type text, is_public boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.storage_path,
    m.mime_type,
    (p.status = 'published' and pr.onboarded_at is not null) as is_public
  from public.publication_media m
  join public.publications p on p.id = m.publication_id
  join public.profiles pr on pr.id = p.user_id
  where m.id = p_media_id
    and (
      (p.status = 'published' and pr.onboarded_at is not null)
      or p.user_id = (select auth.uid())
    );
$$;

revoke all on function public.publication_media_file(uuid) from public;
grant execute on function public.publication_media_file(uuid) to anon, authenticated;

-- Storage check: is this object an image of a published recommendation?
create or replace function public.publication_media_is_public(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.publication_media m
    join public.publications p on p.id = m.publication_id
    join public.profiles pr on pr.id = p.user_id
    where m.storage_path = object_name
      and p.status = 'published'
      and pr.onboarded_at is not null
  );
$$;

revoke all on function public.publication_media_is_public(text) from public;
grant execute on function public.publication_media_is_public(text) to anon, authenticated;

revoke all on function public.publications_before_write() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Storage: approved public copies of images
--
-- Not a public bucket: reads go through the policy below, which allows an
-- object only while it belongs to a published recommendation (or to the
-- reader). Owners write into `<user id>/<their publication id>/` only, and
-- files are write-once (no update policy).
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'publication-media',
  'publication-media',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Anyone can read published recommendation images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'publication-media' and public.publication_media_is_public(name));

create policy "Owners can read their recommendation images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'publication-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Owners can upload recommendation images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'publication-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.publications p
      where p.id::text = (storage.foldername(name))[2]
        and p.user_id = (select auth.uid())
    )
  );

create policy "Owners can delete their recommendation images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'publication-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
