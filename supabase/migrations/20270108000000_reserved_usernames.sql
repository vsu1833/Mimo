-- The product is called Mimi, and has places called Saved and Community: nobody
-- can go by those names. Mirrors `reservedUsernames` in
-- src/features/profile/schema.ts.
--
-- Safe to run on existing data: it only applies to names chosen from now on,
-- and a profile that already has one of the new names keeps it until the row is
-- next written. (There were none when this was written.)
--
-- To undo: run the function's definition from 20261219000000_profiles.sql.

create or replace function public.is_reserved_username(name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(name) = any (array[
    'about', 'account', 'admin', 'administrator', 'api', 'app', 'auth', 'billing',
    'blog', 'collections', 'community', 'contact', 'design-system', 'explore', 'help',
    'home', 'keepsake', 'library', 'login', 'logout', 'map', 'me', 'mimi', 'mod',
    'moderator', 'new', 'null', 'onboarding', 'privacy', 'profile', 'root', 'save',
    'saved', 'settings', 'signup', 'staff', 'support', 'system', 'terms', 'undefined',
    'user', 'users', 'www'
  ]);
$$;
