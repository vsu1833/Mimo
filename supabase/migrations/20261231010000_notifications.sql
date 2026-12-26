-- Stage 16 (2 of 3): in-app notifications.
--
-- Only triggers on real follows, likes and comments create notifications (and
-- moderators' decisions, in the next migration). Clients can't: the table has
-- no grants. People read theirs through `own_notifications` and change them
-- through two functions that only ever touch the caller's rows.
--
-- One event, one row: unique keys make repeats impossible. Undoing a follow or
-- like withdraws its notification; doing it again within a week brings the same
-- one back as it was, so toggling can't be used to nag someone.
--
-- Rows go with the profile, recommendation or comment they're about. While
-- something is only temporarily out of view (unpublished, blocked, suspended,
-- taken down), the view leaves its notifications out, so no link leads nowhere
-- and the unread count always matches the list.
--
-- To undo locally, undo 20261231020000 first, then:
--   drop trigger notify_follow, notify_unfollow on public.follows;
--   drop trigger notify_like, notify_unlike on public.recommendation_likes;
--   drop trigger notify_comment on public.recommendation_comments;
--     (one statement each)
--   drop function public.mark_notifications_read, public.dismiss_notifications,
--     public.unread_notifications, private.notify_follow, private.notify_like,
--     private.notify_comment, private.wants_notification;
--   drop view public.own_notifications;
--   drop table public.notifications;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  -- Who did it. Moderators' decisions have no actor: they come from Keepsake.
  actor_id uuid references public.profiles (id) on delete cascade,
  publication_id uuid references public.publications (id) on delete cascade,
  comment_id uuid references public.recommendation_comments (id) on delete cascade,
  -- For moderation: what happened to what ({event, target_type, label}).
  detail jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  dismissed_at timestamptz,
  withdrawn_at timestamptz,
  constraint notifications_shape check (
    case kind
      when 'follow' then actor_id is not null and publication_id is null and comment_id is null
      when 'like' then actor_id is not null and publication_id is not null and comment_id is null
      when 'comment' then
        actor_id is not null and publication_id is not null and comment_id is not null
      when 'discussion' then
        actor_id is not null and publication_id is not null and comment_id is not null
      when 'moderation' then actor_id is null and detail is not null
      else false
    end
  ),
  constraint notifications_not_self check (actor_id <> recipient_id)
);

create unique index notifications_follow_key on public.notifications (recipient_id, actor_id)
  where kind = 'follow';
create unique index notifications_like_key
  on public.notifications (recipient_id, actor_id, publication_id) where kind = 'like';
create unique index notifications_comment_key on public.notifications (recipient_id, comment_id)
  where kind in ('comment', 'discussion');
create index notifications_recent_idx
  on public.notifications (recipient_id, created_at desc, id desc)
  where dismissed_at is null and withdrawn_at is null;
create index notifications_unread_idx on public.notifications (recipient_id)
  where read_at is null and dismissed_at is null and withdrawn_at is null;
-- For the cascades.
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_publication_idx on public.notifications (publication_id);
create index notifications_comment_idx on public.notifications (comment_id);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;

create view public.own_notifications with (security_barrier = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at,
  actor.username as actor_username,
  actor.display_name as actor_display_name,
  actor.avatar_path as actor_avatar_path,
  n.publication_id,
  p.title as publication_title,
  p.user_id = n.recipient_id as publication_is_own,
  n.comment_id,
  left(c.body, 200) as comment_excerpt,
  n.detail
from public.notifications n
left join public.profiles actor on actor.id = n.actor_id
left join public.publications p on p.id = n.publication_id
left join public.profiles owner on owner.id = p.user_id
left join public.recommendation_comments c on c.id = n.comment_id
where n.recipient_id = (select auth.uid())
  and n.dismissed_at is null
  and n.withdrawn_at is null
  and (
    n.actor_id is null
    or (actor.onboarded_at is not null
      and actor.id <> all ((select private.hidden_people())::uuid[]))
  )
  and (
    n.publication_id is null
    or (p.status = 'published' and owner.id <> all ((select private.hidden_people())::uuid[]))
  )
  and (
    n.comment_id is null
    or (
      not exists (
        select 1 from public.moderation_restrictions x
        where x.target_type = 'comment' and x.target_id = n.comment_id
      )
      and not exists (
        select 1 from public.user_blocks x
        where x.blocker_id = p.user_id and x.blocked_id = n.actor_id
      )
    )
  );

revoke all on public.own_notifications from anon, authenticated;
grant select on public.own_notifications to authenticated;

-- -----------------------------------------------------------------------------
-- Creating them
-- -----------------------------------------------------------------------------

create function private.wants_notification(p_user uuid, p_kind text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (
      select case p_kind
        when 'follow' then u.notify_followers
        when 'like' then u.notify_likes
        else u.notify_comments
      end
      from public.user_preferences u where u.user_id = p_user
    ),
    true
  );
$$;

create function private.notify_follow()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.notifications set withdrawn_at = now()
    where kind = 'follow' and recipient_id = old.followed_id and actor_id = old.follower_id
      and withdrawn_at is null;
    return null;
  end if;
  if not private.wants_notification(new.followed_id, 'follow') then
    return null;
  end if;
  insert into public.notifications as n (recipient_id, kind, actor_id)
  values (new.followed_id, 'follow', new.follower_id)
  on conflict (recipient_id, actor_id) where kind = 'follow' do update set
    withdrawn_at = null,
    read_at = case when n.created_at < now() - interval '7 days' then null else n.read_at end,
    dismissed_at =
      case when n.created_at < now() - interval '7 days' then null else n.dismissed_at end,
    created_at = case when n.created_at < now() - interval '7 days' then now() else n.created_at end;
  return null;
end;
$$;

create function private.notify_like()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid;
begin
  if tg_op = 'DELETE' then
    update public.notifications set withdrawn_at = now()
    where kind = 'like' and publication_id = old.publication_id and actor_id = old.user_id
      and withdrawn_at is null;
    return null;
  end if;
  select user_id into owner from public.publications where id = new.publication_id;
  if owner is null or owner = new.user_id or not private.wants_notification(owner, 'like') then
    return null;
  end if;
  insert into public.notifications as n (recipient_id, kind, actor_id, publication_id)
  values (owner, 'like', new.user_id, new.publication_id)
  on conflict (recipient_id, actor_id, publication_id) where kind = 'like' do update set
    withdrawn_at = null,
    read_at = case when n.created_at < now() - interval '7 days' then null else n.read_at end,
    dismissed_at =
      case when n.created_at < now() - interval '7 days' then null else n.dismissed_at end,
    created_at = case when n.created_at < now() - interval '7 days' then now() else n.created_at end;
  return null;
end;
$$;

-- Tells the recommendation's owner, and people who commented before. Someone
-- in a busy discussion hears about it once until they've looked.
create function private.notify_comment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid;
begin
  select user_id into owner from public.publications where id = new.publication_id;
  if owner is null then
    return null;
  end if;
  if owner <> new.user_id and private.wants_notification(owner, 'comment') then
    insert into public.notifications (recipient_id, kind, actor_id, publication_id, comment_id)
    values (owner, 'comment', new.user_id, new.publication_id, new.id)
    on conflict do nothing;
  end if;

  insert into public.notifications (recipient_id, kind, actor_id, publication_id, comment_id)
  select earlier.user_id, 'discussion', new.user_id, new.publication_id, new.id
  from (
    select c.user_id
    from public.recommendation_comments c
    where c.publication_id = new.publication_id and c.id <> new.id
      and c.user_id <> new.user_id and c.user_id <> owner
    group by c.user_id
    order by max(c.created_at) desc
    limit 50
  ) earlier
  where private.wants_notification(earlier.user_id, 'discussion')
    and not private.blocked_between(earlier.user_id, new.user_id)
    and not private.blocked_between(earlier.user_id, owner)
    and not exists (
      select 1 from public.notifications n
      where n.recipient_id = earlier.user_id and n.publication_id = new.publication_id
        and n.kind = 'discussion' and n.read_at is null and n.dismissed_at is null
    )
  on conflict do nothing;
  return null;
end;
$$;

create trigger notify_follow after insert on public.follows
  for each row execute function private.notify_follow();
create trigger notify_unfollow after delete on public.follows
  for each row execute function private.notify_follow();
create trigger notify_like after insert on public.recommendation_likes
  for each row execute function private.notify_like();
create trigger notify_unlike after delete on public.recommendation_likes
  for each row execute function private.notify_like();
create trigger notify_comment after insert on public.recommendation_comments
  for each row execute function private.notify_comment();

revoke all on function private.wants_notification(uuid, text), private.notify_follow(),
  private.notify_like(), private.notify_comment() from public;

-- -----------------------------------------------------------------------------
-- Reading and clearing them
-- -----------------------------------------------------------------------------

create function public.unread_notifications()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*) from public.own_notifications where read_at is null;
$$;

-- Marks the caller's notifications read: these ones, or (without ids) every
-- one up to a moment, so one that arrives meanwhile stays unread. Returns how
-- many are still unread.
create function public.mark_notifications_read(
  p_ids uuid[] default null,
  p_until timestamptz default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to see your notifications.' using errcode = '42501';
  end if;
  update public.notifications set read_at = now()
  where recipient_id = (select auth.uid()) and read_at is null
    and (p_ids is null or id = any (p_ids))
    and created_at <= coalesce(p_until, now());
  return public.unread_notifications();
end;
$$;

-- Same, for clearing them from the list.
create function public.dismiss_notifications(
  p_ids uuid[] default null,
  p_until timestamptz default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to see your notifications.' using errcode = '42501';
  end if;
  update public.notifications set dismissed_at = now()
  where recipient_id = (select auth.uid()) and dismissed_at is null
    and (p_ids is null or id = any (p_ids))
    and created_at <= coalesce(p_until, now());
  return public.unread_notifications();
end;
$$;

revoke all on function public.unread_notifications(),
  public.mark_notifications_read(uuid[], timestamptz),
  public.dismiss_notifications(uuid[], timestamptz) from public, anon;
grant execute on function public.unread_notifications(),
  public.mark_notifications_read(uuid[], timestamptz),
  public.dismiss_notifications(uuid[], timestamptz) to authenticated;
