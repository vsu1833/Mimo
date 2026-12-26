-- Stage 12: likes and comments on published recommendations, engagement
-- counts on the public view, and the following feed with those counts.
--
-- Likes and comments belong to the public recommendation (`publications`),
-- never to anyone's private saved item. Interactions are only possible while
-- a recommendation is published by a finished profile, and only by people
-- with a finished profile. Unpublishing hides a recommendation's comments and
-- stops new interactions; deleting it removes them.
--
-- To undo locally (nothing else depends on these objects):
--   drop view public.following_recommendations;
--   (re-create it and public.public_recommendations from 20261226000000_social.sql)
--   drop view public.public_comments;
--   drop table public.recommendation_comments, public.recommendation_likes;
--   drop function public.can_interact(uuid), public.recommendation_comments_normalize();

-- -----------------------------------------------------------------------------
-- Who may interact
-- -----------------------------------------------------------------------------

-- True when the signed-in user may like or comment on a recommendation right
-- now: both they and the author have finished profiles, and it's published.
-- The single place to add blocking later.
create function public.can_interact(p_publication uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid()) and me.onboarded_at is not null
    )
    and exists (
      select 1
      from public.publications p
      join public.profiles author on author.id = p.user_id and author.onboarded_at is not null
      where p.id = p_publication and p.status = 'published'
    );
$$;

revoke all on function public.can_interact(uuid) from public, anon;
grant execute on function public.can_interact(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Likes
-- -----------------------------------------------------------------------------

create table public.recommendation_likes (
  publication_id uuid not null references public.publications (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- One like per person per recommendation.
  constraint recommendation_likes_pkey primary key (publication_id, user_id)
);

create index recommendation_likes_user_idx
  on public.recommendation_likes (user_id, created_at desc);

alter table public.recommendation_likes enable row level security;

revoke all on public.recommendation_likes from anon, authenticated;
grant select, delete on public.recommendation_likes to authenticated;
-- The liker is always the signed-in user (column default); only the
-- recommendation can be chosen.
grant insert (publication_id) on public.recommendation_likes to authenticated;

-- Who liked what isn't public: people see only their own likes. Counts are
-- public through the views below.
create policy "People see their own likes"
  on public.recommendation_likes for select to authenticated
  using (user_id = (select auth.uid()));

create policy "People like as themselves, while it's available"
  on public.recommendation_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_interact(publication_id));

create policy "People remove their own likes"
  on public.recommendation_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Comments
-- -----------------------------------------------------------------------------

create table public.recommendation_comments (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.publications (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  -- Set when the author changes the text.
  edited_at timestamptz,
  constraint recommendation_comments_body_length
    check (char_length(body) between 1 and 1000 and body = btrim(body)),
  -- Plain text: no control characters other than line breaks and tabs.
  constraint recommendation_comments_body_text
    check (body !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]')
);

create index recommendation_comments_publication_idx
  on public.recommendation_comments (publication_id, created_at, id);
create index recommendation_comments_user_idx
  on public.recommendation_comments (user_id, created_at desc);

-- Trims the text and records edits.
create function public.recommendation_comments_normalize()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.body := btrim(replace(new.body, E'\r\n', E'\n'), E' \t\n\r');
  if tg_op = 'UPDATE' then
    if new.body is distinct from old.body then
      new.edited_at := now();
    else
      new.edited_at := old.edited_at;
    end if;
  else
    new.edited_at := null;
  end if;
  return new;
end;
$$;

create trigger recommendation_comments_normalize
  before insert or update on public.recommendation_comments
  for each row execute function public.recommendation_comments_normalize();

alter table public.recommendation_comments enable row level security;

revoke all on public.recommendation_comments from anon, authenticated;
grant select, delete on public.recommendation_comments to authenticated;
grant insert (publication_id, body) on public.recommendation_comments to authenticated;
grant update (body) on public.recommendation_comments to authenticated;

-- The table itself is visible to the comment's author and to the owner of the
-- recommendation (for moderation). Everyone reads comments through
-- `public_comments`.
create policy "Authors and recommendation owners see comments"
  on public.recommendation_comments for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.publications p
      where p.id = publication_id and p.user_id = (select auth.uid())
    )
  );

create policy "People comment as themselves, while it's available"
  on public.recommendation_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_interact(publication_id));

create policy "People edit their own comments, while it's available"
  on public.recommendation_comments for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.can_interact(publication_id));

create policy "Authors and recommendation owners remove comments"
  on public.recommendation_comments for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.publications p
      where p.id = publication_id and p.user_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- Public reads
-- -----------------------------------------------------------------------------

-- Comments on published recommendations, with the commenter's public profile
-- fields only. Never an account id or email.
create view public.public_comments
with (security_barrier = true)
as
select
  c.id,
  c.publication_id,
  c.body,
  c.created_at,
  c.edited_at,
  commenter.username as author_username,
  commenter.display_name as author_display_name,
  commenter.avatar_path as author_avatar_path
from public.recommendation_comments c
join public.publications p on p.id = c.publication_id and p.status = 'published'
join public.profiles owner on owner.id = p.user_id and owner.onboarded_at is not null
join public.profiles commenter on commenter.id = c.user_id and commenter.onboarded_at is not null;

revoke all on public.public_comments from anon, authenticated;
grant select on public.public_comments to anon, authenticated;

-- Published recommendations, now with their like and comment counts
-- (appended; every earlier column is unchanged).
create or replace view public.public_recommendations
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
  cover.height as cover_height,
  p.featured_position,
  (
    select count(*) from public.recommendation_likes l where l.publication_id = p.id
  ) as like_count,
  (
    select count(*)
    from public.recommendation_comments c
    join public.profiles commenter
      on commenter.id = c.user_id and commenter.onboarded_at is not null
    where c.publication_id = p.id
  ) as comment_count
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

-- The following feed: published recommendations by the people the signed-in
-- user follows, with counts. Runs as the caller, so it only sees their own
-- follows. Re-created to pick up the new columns.
drop view public.following_recommendations;

create view public.following_recommendations
with (security_invoker = true)
as
select r.*, f.created_at as followed_at
from public.follows f
join public.profiles author on author.id = f.followed_id
join public.public_recommendations r on r.author_username = author.username
where f.follower_id = (select auth.uid());

revoke all on public.following_recommendations from anon, authenticated;
grant select on public.following_recommendations to authenticated;
