-- =============================================================================
-- Keepsake · Stage 3 · User profiles, onboarding state and profile images
--
-- Privacy model
--   * Email addresses and auth details live only in `auth.users`, which is never
--     exposed through the API. `public.profiles` holds public-facing fields only.
--   * A profile becomes publicly readable once onboarding is complete. Before
--     that, only its owner can read it.
--   * Users can update only their own row, and only the editable columns.
--   * Profiles are created by a trigger; clients can't insert or delete them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Validation helpers (immutable so they can be used in CHECK constraints)
-- -----------------------------------------------------------------------------

create or replace function public.is_reserved_username(name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(name) = any (array[
    'about', 'account', 'admin', 'administrator', 'api', 'app', 'auth', 'billing',
    'blog', 'collections', 'contact', 'design-system', 'explore', 'help', 'home',
    'keepsake', 'library', 'login', 'logout', 'map', 'me', 'mod', 'moderator',
    'new', 'null', 'onboarding', 'privacy', 'profile', 'root', 'settings', 'signup',
    'staff', 'support', 'system', 'terms', 'undefined', 'user', 'users', 'www'
  ]);
$$;

create or replace function public.is_http_url(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value ~* '^https?://[^\s/$.?#][^\s]*$' and char_length(value) <= 200;
$$;

create or replace function public.are_http_urls(value text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(public.is_http_url(v)), true) from unnest(value) as v;
$$;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text not null,
  bio text,
  location text,
  website text,
  social_links text[] not null default '{}',
  interests text[] not null default '{}',
  avatar_path text,
  cover_path text,
  -- Last onboarding step the user reached, so the flow resumes where they left it.
  onboarding_step smallint not null default 0,
  -- Set once onboarding is finished; the profile is public from then on.
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_username_format
    check (username ~ '^[a-z0-9_]{3,30}$' and not public.is_reserved_username(username)),
  constraint profiles_display_name_length
    check (char_length(btrim(display_name)) between 1 and 50),
  constraint profiles_bio_length check (bio is null or char_length(bio) <= 280),
  constraint profiles_location_length check (location is null or char_length(location) <= 60),
  constraint profiles_website_url check (website is null or public.is_http_url(website)),
  constraint profiles_social_links_valid
    check (cardinality(social_links) <= 4 and public.are_http_urls(social_links)),
  constraint profiles_interests_valid check (
    cardinality(interests) <= 12
    and interests <@ array[
      'food', 'recipes', 'travel', 'movies', 'tv', 'books', 'photography', 'music',
      'entertainment', 'art', 'design', 'architecture', 'fashion', 'fitness',
      'technology', 'nature', 'podcasts', 'gaming'
    ]::text[]
  ),
  -- Image paths must live in the owner's own storage folder.
  constraint profiles_avatar_path_owned
    check (avatar_path is null or avatar_path like id::text || '/%'),
  constraint profiles_cover_path_owned
    check (cover_path is null or cover_path like id::text || '/%'),
  constraint profiles_onboarding_step_range check (onboarding_step between 0 and 8)
);

create unique index profiles_username_key on public.profiles (username);

comment on table public.profiles is
  'Public-facing profile for each user. Never stores email or auth details.';

-- Keep updated_at current.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Once onboarding is complete it can't be undone by the client.
create or replace function public.keep_onboarded_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.onboarded_at is not null then
    new.onboarded_at = old.onboarded_at;
  end if;
  return new;
end;
$$;

create trigger profiles_keep_onboarded_at
  before update on public.profiles
  for each row execute function public.keep_onboarded_at();

-- -----------------------------------------------------------------------------
-- Create a profile for every new auth user
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate text;
  suggested_name text;
begin
  -- A provisional, non-identifying username. The user picks a real one during
  -- onboarding. Never derived from the email address.
  loop
    candidate := 'user_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    exit when not exists (select 1 from public.profiles where username = candidate);
  end loop;

  -- OAuth providers (e.g. Google) may supply a name; email sign-ups don't.
  suggested_name := left(btrim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), 50);
  if suggested_name = '' then
    suggested_name := 'New member';
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, candidate, suggested_name);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Row Level Security and privileges
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;

-- Start from nothing, then grant exactly what each role needs.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (
  username, display_name, bio, location, website, social_links, interests,
  avatar_path, cover_path, onboarding_step, onboarded_at
) on public.profiles to authenticated;

create policy "Completed profiles are public"
  on public.profiles for select
  to anon, authenticated
  using (onboarded_at is not null);

create policy "Users can read their own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No insert or delete policies: rows are created by the trigger above and
-- removed when the auth user is deleted.

-- Lets anyone signed in check whether a username is free, including usernames
-- held by profiles that are still private. Returns only a boolean.
create or replace function public.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    name ~ '^[a-z0-9_]{3,30}$'
    and not public.is_reserved_username(name)
    and not exists (
      select 1 from public.profiles p
      where p.username = name and p.id is distinct from (select auth.uid())
    );
$$;

revoke all on function public.username_available(text) from public, anon;
grant execute on function public.username_available(text) to authenticated;

-- Trigger functions don't need to be callable through the API.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.keep_onboarded_at() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Storage: profile images
--
-- Public read (avatars and covers appear on public profiles), but only the
-- owner can write, and only inside a folder named after their user id. The
-- bucket rejects anything other than JPEG, PNG or WebP over 5 MB (no SVG, which
-- could carry scripts).
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-images',
  'profile-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can upload their own profile images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can replace their own profile images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete their own profile images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Owners can list their own folder (used to clean up replaced images). Public
-- files are served by URL, so nobody needs to list anyone else's folder.
create policy "Users can list their own profile images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
