-- =============================================================================
-- Reviews, ratings out of ten, and how something came in
--
-- What it's for
--   * "Saved" is what someone captured from the internet, plus their own notes.
--     "My Library" is what they watch, read, play, cook and visit.
--     `items.origin` remembers how a save came in, so the two can be told apart.
--     A recipe that was pasted as a link is both, and is still one row.
--   * `items.review` is what someone thinks of it, in their own words. `notes`
--     stay what they were: for its owner only. Nothing in the database ever
--     copies them anywhere.
--   * Ratings go up to ten. Existing ones are doubled: 4 of 5 is 8 of 10.
--
-- A shared review is written once
--   * `publications` stays the only thing other people can read. While one is
--     linked to a save, its caption, rating and experience ARE the save's
--     review, rating and status. Triggers here keep them the same, whichever
--     side is written to, so the two can't tell different stories.
--   * Nothing becomes public by this. A publication still only exists, and is
--     only published, because its owner asked for it.
--   * Where a rating was left out of a recommendation, it stays left out
--     (`shows_rating`).
--
-- To undo locally: drop trigger follow_item on public.publications and
--   share_review_changes on public.items with their functions; halve the
--   ratings and put the 1-5 checks back; drop items.review, items.origin,
--   publications.experience and publications.shows_rating (after re-creating
--   the views and `search_library` from the earlier migrations).
-- =============================================================================

-- What follows changes how existing rows are written down, not what they say:
-- they keep their "last changed" and "published" dates.
alter table public.items disable trigger items_touch_updated_at;
alter table public.publications disable trigger user;

-- -----------------------------------------------------------------------------
-- How it came in
--   link     pasted (later also shared from a phone or a browser extension)
--   file     uploaded
--   written  a note or a quote
--   library  added to the library by its name: found by searching, or by hand
-- -----------------------------------------------------------------------------

alter table public.items add column origin text;

update public.items i set origin = case
  when i.type in ('note', 'quote') then 'written'
  when exists (
    select 1 from public.item_assets a where a.item_id = i.id and a.kind in ('image', 'document')
  ) then 'file'
  -- What was found by searching has a link too (to Wikipedia, say), but that
  -- page was never read for it.
  when i.type in ('movie', 'tv_show', 'book', 'game', 'place', 'recipe') and (
    i.original_url is null
    or (
      i.enrichment_attempts = 0
      and i.enrichment_status not in ('pending', 'processing')
      and not i.metadata ? 'link'
    )
  ) then 'library'
  when i.type in ('image', 'pdf') and i.original_url is null then 'file'
  else 'link'
end;

alter table public.items
  add constraint items_origin_valid
    check (origin is not null and origin in ('link', 'file', 'written', 'library'));

-- The app says how something came in; for anything else it's worked out.
create function public.items_set_origin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.origin is null then
    new.origin := case
      when new.type in ('note', 'quote') then 'written'
      when new.original_url is not null then 'link'
      when new.type in ('movie', 'tv_show', 'book', 'game', 'place', 'recipe') then 'library'
      when new.type in ('image', 'pdf') then 'file'
      else 'link'
    end;
  end if;
  return new;
end;
$$;

revoke all on function public.items_set_origin() from public, anon, authenticated;

create trigger items_set_origin
  before insert on public.items
  for each row execute function public.items_set_origin();

comment on column public.items.origin is
  'How it came in: link, file, written (note or quote) or library (added by name).';

-- -----------------------------------------------------------------------------
-- Ratings out of ten, and a review next to them
-- -----------------------------------------------------------------------------

alter table public.items drop constraint items_rating_range;
update public.items set rating = rating * 2 where rating is not null;
alter table public.items
  add constraint items_rating_range check (rating is null or rating between 1 and 10),
  add column review text,
  add constraint items_review_length
    check (review is null or char_length(btrim(review)) between 1 and 5000);

comment on column public.items.review is
  'What the owner thinks of it. Private unless they share it with Community (see publications).';
comment on column public.items.notes is
  'Private note. Never shared, and never copied anywhere.';

alter table public.publications drop constraint publications_rating_range;
update public.publications set rating = rating * 2 where rating is not null;
alter table public.publications
  drop constraint publications_caption_length,
  add constraint publications_rating_range check (rating is null or rating between 1 and 10),
  add constraint publications_caption_length
    check (caption is null or char_length(btrim(caption)) between 1 and 5000),
  -- Whether they've watched, are reading, gave up on… it: only for what's
  -- tracked, and never that they only want to.
  add column experience text,
  add constraint publications_experience_valid check (
    experience is null
    or (
      experience = 'completed'
      and type in ('movie', 'tv_show', 'book', 'game', 'place', 'recipe')
    )
    or (experience in ('in_progress', 'dropped') and type in ('tv_show', 'book', 'game'))
  ),
  add column shows_rating boolean not null default true;

-- What was already said in public about a save is its review and rating from now
-- on. (Never the other way round: that could publish something private.)
update public.items i
set review = coalesce(p.caption, i.review), rating = coalesce(p.rating, i.rating)
from public.publications p
where p.item_id = i.id and p.user_id = i.user_id
  and (p.caption is not null or p.rating is not null);

-- A rating someone chose not to show stays their own.
update public.publications p
set shows_rating = false
from public.items i
where i.id = p.item_id and p.rating is null and i.rating is not null;

alter table public.items enable trigger items_touch_updated_at;
alter table public.publications enable trigger user;

grant insert (review, origin), update (review) on public.items to authenticated;
grant insert (shows_rating), update (shows_rating) on public.publications to authenticated;

-- -----------------------------------------------------------------------------
-- One review, two places it can be read
-- -----------------------------------------------------------------------------

-- Whatever is written to a linked publication, it says what the save says.
-- Named so that it runs before `moderation_guard`, which then judges the words
-- that would really be shown.
create function private.follow_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  mine record;
begin
  if new.item_id is null then
    return new;
  end if;
  select i.review, i.rating, i.status into mine
  from public.items i
  where i.id = new.item_id and i.user_id = new.user_id;
  if found then
    new.caption := mine.review;
    new.rating := case when new.shows_rating then mine.rating end;
    new.experience := case
      when mine.status = 'completed'
        and new.type in ('movie', 'tv_show', 'book', 'game', 'place', 'recipe')
      then mine.status
      when mine.status in ('in_progress', 'dropped') and new.type in ('tv_show', 'book', 'game')
      then mine.status
    end;
  end if;
  return new;
end;
$$;

create trigger follow_item
  before insert or update of caption, rating, experience, shows_rating on public.publications
  for each row execute function private.follow_item();

-- And a change to the save reaches its publication in the same moment.
create function private.share_review_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.publications p
  set caption = new.review, rating = new.rating
  where p.item_id = new.id
    and p.user_id = new.user_id
    -- Someone whose account is limited can still write for themselves. What's
    -- public then stays as it was.
    and (
      p.status <> 'published'
      or not exists (
        select 1 from public.moderation_restrictions r
        where r.target_type = 'profile' and r.target_id = new.user_id
      )
    );
  return null;
end;
$$;

create trigger share_review_changes
  after update of review, rating, status on public.items
  for each row
  when (
    old.review is distinct from new.review
    or old.rating is distinct from new.rating
    or old.status is distinct from new.status
  )
  execute function private.share_review_changes();

revoke all on function private.follow_item(), private.share_review_changes()
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- What people see: the same as before, plus how far the author got
-- -----------------------------------------------------------------------------

create or replace view public.public_recommendations
with (security_barrier = true) as
SELECT p.id,
    p.type,
    p.title,
    p.caption,
    p.description,
    p.rating,
    p.source_url,
    p.source,
    p.details,
    p.published_at,
    pr.username AS author_username,
    pr.display_name AS author_display_name,
    pr.avatar_path AS author_avatar_path,
    cover.id AS cover_id,
    cover.width AS cover_width,
    cover.height AS cover_height,
    p.featured_position,
    ( SELECT count(*) AS count
           FROM private.counted_likes l
          WHERE l.publication_id = p.id) AS like_count,
    ( SELECT count(*) AS count
           FROM public.recommendation_comments c
             JOIN public.profiles commenter ON commenter.id = c.user_id AND commenter.onboarded_at IS NOT NULL AND (commenter.id <> ALL ((( SELECT private.hidden_people() AS hidden_people))::uuid[]))
          WHERE c.publication_id = p.id AND NOT (EXISTS ( SELECT 1
                   FROM public.moderation_restrictions x
                  WHERE x.target_type = 'comment'::text AND x.target_id = c.id)) AND NOT (EXISTS ( SELECT 1
                   FROM public.user_blocks x
                  WHERE x.blocker_id = p.user_id AND x.blocked_id = c.user_id))) AS comment_count,
    p.experience
   FROM public.publications p
     JOIN public.profiles pr ON pr.id = p.user_id AND pr.onboarded_at IS NOT NULL AND (pr.id <> ALL ((( SELECT private.hidden_people() AS hidden_people))::uuid[]))
     LEFT JOIN LATERAL ( SELECT m.id,
            m.width,
            m.height
           FROM public.publication_media m
          WHERE m.publication_id = p.id
          ORDER BY m.created_at DESC
         LIMIT 1) cover ON true
  WHERE p.status = 'published'::text;

create or replace view public.following_recommendations
with (security_invoker = true) as
SELECT r.id,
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
    f.created_at AS followed_at,
    r.experience
   FROM public.follows f
     JOIN public.profiles author ON author.id = f.followed_id
     JOIN public.public_recommendations r ON r.author_username = author.username
  WHERE f.follower_id = (( SELECT auth.uid() AS uid));

-- -----------------------------------------------------------------------------
-- The library's own reads
-- -----------------------------------------------------------------------------

-- A review can be searched for like everything else someone wrote.
alter table public.items
  alter column search_text set expression as (
    public.item_search_text(
      title, description, coalesce(notes, '') || ' ' || coalesce(review, ''), source,
      original_url, metadata
    )
  ),
  alter column search_fts set expression as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A')
    || setweight(
      to_tsvector(
        'english'::regconfig,
        public.item_search_text(
          null, description, coalesce(notes, '') || ' ' || coalesce(review, ''), source,
          original_url, metadata
        )
      ),
      'B'
    )
  );

create or replace view public.library_type_counts
with (security_invoker = on) as
select
  type,
  count(*) filter (where deleted_at is null and archived_at is null) as active,
  count(*) filter (
    where deleted_at is null and archived_at is null and created_at > now() - interval '30 days'
  ) as recent,
  count(*) filter (where deleted_at is null and archived_at is null and is_favorite) as favorites,
  count(*) filter (where deleted_at is null and archived_at is not null) as archived,
  count(*) filter (where deleted_at is not null) as trashed,
  -- What was captured, wherever else it belongs.
  count(*) filter (
    where deleted_at is null and archived_at is null and origin <> 'library'
  ) as captured,
  -- Where someone is with it: want to, in the middle of it, done.
  count(*) filter (
    where deleted_at is null and archived_at is null and status = 'saved'
  ) as planned,
  count(*) filter (
    where deleted_at is null and archived_at is null and status = 'in_progress'
  ) as current,
  count(*) filter (
    where deleted_at is null and archived_at is null and status = 'completed'
  ) as finished
from public.items
group by type;

-- One more parameter, so the old version is replaced. Everything else about it
-- is as it was.
drop function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[], jsonb, smallint
);

create function public.search_library(
  p_state text default 'active',
  p_types text[] default null,
  p_platforms text[] default null,
  p_tag_ids uuid[] default null,
  p_collection_id uuid default null,
  p_favorite boolean default null,
  p_saved_after timestamptz default null,
  p_saved_before timestamptz default null,
  p_statuses text[] default null,
  p_terms text[] default null,
  p_sort text default 'recent',
  p_limit integer default 30,
  p_offset integer default 0,
  p_home_platforms text[] default null,
  p_facets jsonb default null,
  p_min_rating smallint default null,
  -- 'saved': only what was captured (links, files, own words), not what was
  -- added to the library by name.
  p_scope text default null
)
returns table (id uuid, total bigint)
language sql
stable
set search_path = ''
as $$
  with matches as (
    select
      i.id, i.created_at, i.updated_at, i.title_sort, i.rating, ci.position,
      substring(i.metadata #>> '{details,year}' from '\y(1[0-9]{3}|20[0-9]{2}|2100)\y')::integer
        as release_year
    from public.items i
    left join public.collection_items ci
      on ci.collection_id = p_collection_id and ci.item_id = i.id
    where i.user_id = (select auth.uid())
      and case p_state
        when 'active' then i.deleted_at is null and i.archived_at is null
        when 'archived' then i.deleted_at is null and i.archived_at is not null
        when 'kept' then i.deleted_at is null
        when 'trashed' then i.deleted_at is not null
        else false
      end
      and (p_types is null or i.type = any (p_types))
      and (p_scope is distinct from 'saved' or i.origin <> 'library')
      and (p_platforms is null or i.source_platform = any (p_platforms))
      and (p_home_platforms is null or i.platform = any (p_home_platforms))
      and (p_favorite is null or i.is_favorite = p_favorite)
      and (p_saved_after is null or i.created_at >= p_saved_after)
      and (p_saved_before is null or i.created_at < p_saved_before)
      and (p_statuses is null or i.status = any (p_statuses))
      and (p_min_rating is null or i.rating >= p_min_rating)
      and (
        p_facets is null
        or not exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(p_facets) = 'array' then p_facets else '[]'::jsonb end
          ) as f
          where coalesce(f ->> 'key', '') not in ('genre', 'author', 'platform')
            or strpos(
              lower(coalesce(i.metadata -> 'details' ->> (f ->> 'key'), '')),
              lower(btrim(coalesce(f ->> 'value', '')))
            ) = 0
        )
      )
      and (p_collection_id is null or ci.item_id is not null)
      and (
        p_tag_ids is null
        or (
          select count(distinct it.tag_id)
          from public.item_tags it
          where it.item_id = i.id and it.tag_id = any (p_tag_ids)
        ) = (select count(distinct t) from unnest(p_tag_ids) as t)
      )
      and (
        p_terms is null
        or not exists (
          select 1
          from (
            select t as term, public.search_fold(t) as plain from unnest(p_terms) as t
          ) as wanted
          where not (
            strpos(i.search_text, wanted.term) > 0
            or strpos(i.search_text, wanted.plain) > 0
            -- Only text with letters beyond plain ASCII has accents to ignore.
            or (
              octet_length(i.search_text) > length(i.search_text)
              and strpos(public.search_fold(i.search_text), wanted.plain) > 0
            )
            or i.search_fts @@ plainto_tsquery('english'::regconfig, wanted.term)
            or exists (
              select 1
              from public.item_tags it
              join public.tags t on t.id = it.tag_id
              where it.item_id = i.id and strpos(public.search_fold(t.name), wanted.plain) > 0
            )
          )
        )
      )
  )
  select m.id, count(*) over () as total
  from matches m
  order by
    case when p_sort = 'position' then m.position end asc nulls last,
    case when p_sort = 'rating' then m.rating end desc nulls last,
    case when p_sort = 'year' then m.release_year end desc nulls last,
    case when p_sort = 'title' then m.title_sort end asc,
    case when p_sort = 'oldest' then m.created_at end asc,
    case when p_sort = 'updated' then m.updated_at end desc,
    case when p_sort = 'oldest' then m.id end asc,
    m.created_at desc,
    m.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 1500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[], jsonb, smallint, text
) from public, anon;
grant execute on function public.search_library(
  text, text[], text[], uuid[], uuid, boolean, timestamptz, timestamptz, text[], text[], text,
  integer, integer, text[], jsonb, smallint, text
) to authenticated;
