-- =============================================================================
-- Community: posts with their pictures, for everyone
--
--   * A poster, a cover or a photo found by searching belongs to someone else.
--     It could be saved, but not shared: there was nowhere to say whose it is.
--     A shared picture now carries its credit, which the post shows with it.
--   * A post can say how far its author got with it, if they want it to.
--   * `rank_recommendations` gets a 'community' order, for Community's Discover.
--     It needs nobody to be followed, and mixes what's new, what suits the
--     viewer and what people respond to.
--
-- Nothing here makes anything public that wasn't. To undo locally: re-create
-- the views, `rank_recommendations` and `follow_item` from the earlier
-- migrations and drop publications.shows_experience, publication_media.credit
-- and .credit_url.
-- =============================================================================

alter table public.publication_media
  add column credit text,
  add column credit_url text,
  add constraint publication_media_credit_valid check (
    (credit is null or char_length(btrim(credit)) between 1 and 300)
    and (credit_url is null or (credit is not null and public.is_item_url(credit_url)))
  );

comment on column public.publication_media.credit is
  'Whose picture it is, shown with it. Null for the owner''s own.';

grant insert (credit, credit_url), select (credit, credit_url)
  on public.publication_media to authenticated;

-- -----------------------------------------------------------------------------
-- Whether a post says how far its author got ("Watched", "Reading") is their
-- choice, like the rating. What was shared before didn't, and still doesn't
-- until its owner says so.
-- -----------------------------------------------------------------------------

alter table public.publications disable trigger user;
alter table public.publications add column shows_experience boolean not null default true;
update public.publications set shows_experience = false, experience = null;
alter table public.publications enable trigger user;

grant insert (shows_experience), update (shows_experience) on public.publications to authenticated;

create or replace function private.follow_item()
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
      when not new.shows_experience then null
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

drop trigger follow_item on public.publications;
create trigger follow_item
  before insert or update of caption, rating, experience, shows_rating, shows_experience
  on public.publications
  for each row execute function private.follow_item();

-- -----------------------------------------------------------------------------
-- What people see. The same as before, with the credit (and, inside guides and
-- maps, how far the author got with it) at the end.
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
    p.experience,
    cover.credit AS cover_credit,
    cover.credit_url AS cover_credit_url
   FROM public.publications p
     JOIN public.profiles pr ON pr.id = p.user_id AND pr.onboarded_at IS NOT NULL AND (pr.id <> ALL ((( SELECT private.hidden_people() AS hidden_people))::uuid[]))
     LEFT JOIN LATERAL ( SELECT m.id,
            m.width,
            m.height,
            m.credit,
            m.credit_url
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
    r.experience,
    r.cover_credit,
    r.cover_credit_url
   FROM public.follows f
     JOIN public.profiles author ON author.id = f.followed_id
     JOIN public.public_recommendations r ON r.author_username = author.username
  WHERE f.follower_id = (( SELECT auth.uid() AS uid));

create or replace view public.public_places
with (security_barrier = true) as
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
    l.latitude,
    l.longitude,
    r.experience,
    r.cover_credit,
    r.cover_credit_url
   FROM public.public_recommendations r
     LEFT JOIN public.publication_locations l ON l.publication_id = r.id
  WHERE r.type = 'place'::text;

create or replace view public.public_guide_entries
with (security_barrier = true) as
SELECT e.id AS entry_id,
    e.guide_id,
    e.section_id,
    e."position",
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
    r.cover_credit_url
   FROM public.guide_entries e
     JOIN public.guides g ON g.id = e.guide_id AND g.status = 'published'::text
     JOIN public.profiles pr ON pr.id = g.user_id AND pr.onboarded_at IS NOT NULL AND (pr.id <> ALL ((( SELECT private.hidden_people() AS hidden_people))::uuid[]))
     JOIN public.public_recommendations r ON r.id = e.publication_id;

create or replace view public.own_guide_entries
with (security_invoker = true) as
SELECT e.id AS entry_id,
    e.guide_id,
    e.section_id,
    e."position",
    e.note,
    e.publication_id,
    own.title AS own_title,
    own.type AS own_type,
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
    r.cover_credit_url
   FROM public.guide_entries e
     LEFT JOIN public.public_recommendations r ON r.id = e.publication_id
     LEFT JOIN public.publications own ON own.id = e.publication_id;

create or replace view public.public_map_entries
with (security_barrier = true) as
SELECT e.id AS entry_id,
    e.map_id,
    e.group_id,
    e."position",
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
    r.latitude,
    r.longitude,
    r.experience,
    r.cover_credit,
    r.cover_credit_url
   FROM public.map_entries e
     JOIN public.community_maps m ON m.id = e.map_id AND m.status = 'published'::text
     JOIN public.profiles pr ON pr.id = m.user_id AND pr.onboarded_at IS NOT NULL AND (pr.id <> ALL ((( SELECT private.hidden_people() AS hidden_people))::uuid[]))
     JOIN public.public_places r ON r.id = e.publication_id;

create or replace view public.own_map_entries
with (security_invoker = true) as
SELECT e.id AS entry_id,
    e.map_id,
    e.group_id,
    e."position",
    e.note,
    e.publication_id,
    own.title AS own_title,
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
    r.latitude,
    r.longitude,
    r.experience,
    r.cover_credit,
    r.cover_credit_url
   FROM public.map_entries e
     LEFT JOIN public.public_places r ON r.id = e.publication_id
     LEFT JOIN public.publications own ON own.id = e.publication_id;

-- -----------------------------------------------------------------------------
-- An order for Community
-- -----------------------------------------------------------------------------

create or replace function public.rank_recommendations(p_sort text, p_query text, p_types text[], p_topics text[], p_interest text, p_as_of timestamp with time zone, p_limit integer, p_offset integer)
 RETURNS TABLE(ranked_id uuid, ranked_place bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $$
#variable_conflict use_column
declare
  viewer uuid := (select auth.uid());
  patterns text[] := public.search_patterns(p_query);
  term text := public.search_fold(btrim(coalesce(p_query, '')));
begin
  if p_sort = 'popular' then
    return query
    with liked as (
      select l.publication_id, count(*) as total
      from private.counted_likes l
      where l.created_at <= p_as_of
      group by l.publication_id
    ),
    discussed as (
      select c.publication_id, count(*) as total
      from private.counted_comments c where c.created_at <= p_as_of
      group by c.publication_id
    )
    select
      p.id,
      row_number() over (
        order by coalesce(liked.total, 0) desc, coalesce(discussed.total, 0) desc,
          p.published_at desc, p.id
      ) as place
    from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
    left join liked on liked.publication_id = p.id
    left join discussed on discussed.publication_id = p.id
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'trending' then
    return query
    with activity as (
      select l.publication_id, l.user_id, l.created_at, 1.0::double precision as weight
      from private.counted_likes l
      where l.created_at > p_as_of - interval '30 days' and l.created_at <= p_as_of
      union all
      -- One voice per person, however many comments they leave.
      select c.publication_id, c.user_id, max(c.created_at), 0.5
      from private.counted_comments c where c.created_at > p_as_of - interval '30 days' and c.created_at <= p_as_of
      group by c.publication_id, c.user_id
    ),
    scored as (
      select
        p.id,
        p.published_at,
        sum(a.weight * exp(-extract(epoch from p_as_of - a.created_at)::double precision / 604800))
          as score
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
      -- Liking your own doesn't make it trend.
      join activity a on a.publication_id = p.id and a.user_id <> p.user_id
      group by p.id, p.published_at
    )
    select s.id, row_number() over (order by s.score desc, s.published_at desc, s.id) as place
    from scored s
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'for_you' then
    -- A plain, explainable score, not a learned model:
    --   +3    it matches one of the viewer's interests
    --   +1.5  they follow its author
    --   +0.3  per interest they share with its author (up to 3)
    --   up to +1    how common its interests are among people they follow
    --   up to +1.5  how much of what they've liked is this type
    --   plus a little for likes and for being new
    -- Then each further pick of the same type, by the same person or of the
    -- same thing is moved down, so one kind or one voice can't fill the page.
    -- Never the viewer's own, or what they already like. Without interests,
    -- follows or likes this is simply a varied mix of new and liked.
    return query
    with me as (
      select coalesce(
        (select pr.interests from public.profiles pr where pr.id = viewer), '{}'
      ) as interests
    ),
    followed as (
      select f.followed_id
      from public.follows f
      where f.follower_id = viewer and f.created_at <= p_as_of
    ),
    circle as (
      select i.interest, count(*)::double precision / (select count(*) from followed) as share
      from followed
      join public.profiles pr on pr.id = followed.followed_id
      cross join lateral unnest(pr.interests) as i(interest)
      group by i.interest
    ),
    taste as (
      select p.type, count(*)::double precision / sum(count(*)) over () as share
      from public.recommendation_likes l
      join public.publications p on p.id = l.publication_id and p.status = 'published'
      where l.user_id = viewer and l.created_at <= p_as_of
      group by p.type
    ),
    pool as (
      select p.id, p.user_id, p.type, p.title, p.interests, p.published_at
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
      where p.user_id is distinct from viewer
        and not exists (
          select 1 from public.recommendation_likes mine
          where mine.publication_id = p.id and mine.user_id = viewer and mine.created_at <= p_as_of
        )
      order by p.published_at desc, p.id
      limit 2000
    ),
    scored as (
      select
        c.*,
        case when c.interests && me.interests then 3 else 0 end
        + case when exists (select 1 from followed f where f.followed_id = c.user_id)
            then 1.5 else 0 end
        + least(cardinality(array(
            select unnest(author.interests) intersect select unnest(me.interests)
          )), 3) * 0.3
        + coalesce(
            (select max(circle.share) from circle where circle.interest = any (c.interests)), 0
          )
        + coalesce((select taste.share from taste where taste.type = c.type), 0) * 1.5
        + ln(1 + (
            select count(*) from private.counted_likes l
            where l.publication_id = c.id and l.created_at <= p_as_of
          )::double precision) * 0.6
        + 2 * exp(-extract(epoch from p_as_of - c.published_at)::double precision / 1209600)
          as score
      from pool c
      join public.profiles author on author.id = c.user_id
      cross join me
    ),
    spread as (
      select
        s.id,
        s.published_at,
        s.score
        - 0.35 * (row_number() over (
            partition by s.type order by s.score desc, s.published_at desc, s.id) - 1)
        - 0.8 * (row_number() over (
            partition by s.user_id order by s.score desc, s.published_at desc, s.id) - 1)
        - 1.5 * (row_number() over (
            partition by s.type, public.search_fold(s.title)
            order by s.score desc, s.published_at desc, s.id) - 1) as score
      from scored s
    )
    select s.id, row_number() over (order by s.score desc, s.published_at desc, s.id) as place
    from spread s
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'community' then
    -- What Community shows under Discover. A plain, explainable score again,
    -- so that someone who follows nobody yet has something to read too:
    --   up to +3    for being new (half of it is gone after a week)
    --   +2.5  it matches one of the viewer's interests
    --   +1.5  it's about something in their own library
    --   up to +1.5  how much of what they've liked is this type
    --   +1    they follow its author (who has a page of their own: Following)
    --   +0.3  per interest they share with its author (up to 3)
    --   up to +1    for having something to say
    --   plus a little for likes, and for people talking about it
    -- What they like already moves down, but doesn't disappear on them. And as
    -- in "for you", one kind, one voice or one film can't fill the page.
    -- Never the viewer's own.
    return query
    with me as (
      select coalesce(
        (select pr.interests from public.profiles pr where pr.id = viewer), '{}'
      ) as interests
    ),
    followed as (
      select f.followed_id from public.follows f where f.follower_id = viewer
    ),
    library as (
      select distinct i.type, public.search_fold(i.title) as title
      from public.items i
      where i.user_id = viewer and i.deleted_at is null
        and i.type in ('movie', 'tv_show', 'book', 'game', 'place', 'recipe')
    ),
    liked as (
      select l.publication_id
      from public.recommendation_likes l
      where l.user_id = viewer and l.created_at <= p_as_of
    ),
    taste as (
      select p.type, count(*)::double precision / sum(count(*)) over () as share
      from liked
      join public.publications p on p.id = liked.publication_id and p.status = 'published'
      group by p.type
    ),
    pool as (
      select p.id, p.user_id, p.type, p.title, p.caption, p.interests, p.published_at
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
      where p.user_id is distinct from viewer
      order by p.published_at desc, p.id
      limit 2000
    ),
    likes as (
      select l.publication_id, count(*) as total
      from private.counted_likes l
      where l.created_at <= p_as_of
      group by l.publication_id
    ),
    talk as (
      select c.publication_id, count(distinct c.user_id) as people
      from private.counted_comments c
      where c.created_at <= p_as_of
      group by c.publication_id
    ),
    scored as (
      select
        c.*,
        3 * exp(-extract(epoch from p_as_of - c.published_at)::double precision / 864000)
        + case when c.interests && me.interests then 2.5 else 0 end
        + case when exists (
            select 1 from library
            where library.type = c.type and library.title = public.search_fold(c.title)
          ) then 1.5 else 0 end
        + coalesce((select taste.share from taste where taste.type = c.type), 0) * 1.5
        + case when c.user_id in (select f.followed_id from followed f) then 1 else 0 end
        + least(cardinality(array(
            select unnest(author.interests) intersect select unnest(me.interests)
          )), 3) * 0.3
        + case
            when char_length(coalesce(c.caption, '')) >= 40 then 1
            when c.caption is not null then 0.5
            else 0
          end
        + ln(1 + coalesce(likes.total, 0)::double precision) * 0.6
        + ln(1 + coalesce(talk.people, 0)::double precision) * 0.4
        - case when c.id in (select liked.publication_id from liked) then 2 else 0 end
          as score
      from pool c
      join public.profiles author on author.id = c.user_id
      cross join me
      left join likes on likes.publication_id = c.id
      left join talk on talk.publication_id = c.id
    ),
    spread as (
      select
        s.id,
        s.published_at,
        s.score
        - 0.35 * (row_number() over (
            partition by s.type order by s.score desc, s.published_at desc, s.id) - 1)
        - 0.8 * (row_number() over (
            partition by s.user_id order by s.score desc, s.published_at desc, s.id) - 1)
        - 1.5 * (row_number() over (
            partition by s.type, public.search_fold(s.title)
            order by s.score desc, s.published_at desc, s.id) - 1) as score
      from scored s
    )
    select s.id, row_number() over (order by s.score desc, s.published_at desc, s.id) as place
    from spread s
    order by place
    limit p_limit offset p_offset;

  elsif p_sort = 'relevance' and patterns is not null then
    return query
    select
      m.id,
      row_number() over (order by m.tier, m.likes desc, m.published_at desc, m.id) as place
    from (
      select
        p.id,
        p.published_at,
        case
          when public.search_fold(p.title) = term then 0
          when starts_with(public.search_fold(p.title), term) then 1
          when public.search_fold(p.title) like all (patterns) then 2
          else 3
        end as tier,
        (
          select count(*) from private.counted_likes l
          where l.publication_id = p.id and l.created_at <= p_as_of
        ) as likes
      from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
    ) m
    order by place
    limit p_limit offset p_offset;

  else
    return query
    select p.id, row_number() over (order by p.published_at desc, p.id) as place
    from public.discoverable_publications(patterns, p_types, p_topics, p_interest, p_as_of) p
    order by place
    limit p_limit offset p_offset;
  end if;
end;
$$;
