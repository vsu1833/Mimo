-- =============================================================================
-- Mimi · Sharing a whole collection
--
-- Until now only what somebody had shared with Community, one thing at a time,
-- could be in a public collection: a list of ten useful projects took ten
-- posts. Now things can be shown inside a collection and nowhere else.
--
--   * `publications.status` gets a third value, 'in_collection'. Everything
--     that lists posts asks for 'published', so none of it had to change:
--     what's shared like this is in no feed, on no profile and in no search,
--     and nobody can like it, comment on it or put it in their own collection.
--   * It can be seen only while it's in a collection that its owner has
--     published. Taken out of it, with the collection taken back, or with the
--     thing itself in Trash, it's private again at once, and so is its picture.
--   * What its owner thinks of it is never shown. `guide_recommendations`
--     leaves out the review, the rating and how far they got.
--   * What moderators took down can't come back through a collection.
--   * It goes when the thing itself is deleted.
--
-- To undo locally: take 'in_collection' rows out of `publications`, put back
-- the functions and views below as the migrations before this one have them,
-- and drop `guide_recommendations`, `private.in_public_collection` and
-- `private.forget_picks`.
-- =============================================================================

alter table public.publications drop constraint publications_status_valid;
alter table public.publications add constraint publications_status_valid
  check (status in ('published', 'unpublished', 'in_collection'));

-- Something can turn out to be a recipe rather than a website after it was put
-- in a collection; it says so there from the next time that's shared.
-- `publications_details_valid` still holds its details to its type.
grant update (type) on public.publications to authenticated;

-- -----------------------------------------------------------------------------
-- What can be seen inside a collection
-- -----------------------------------------------------------------------------

-- Whether something is in a collection its owner has published, and not in
-- their Trash. Only their own collections count: nobody else can keep it
-- visible.
create function private.in_public_collection(p_publication uuid, p_owner uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.guide_entries e
    join public.guides g on g.id = e.guide_id and g.status = 'published' and g.user_id = p_owner
    where e.publication_id = p_publication
  )
  and not exists (
    select 1
    from public.publications p
    join public.items i on i.id = p.item_id
    where p.id = p_publication and i.deleted_at is not null
  );
$$;

revoke all on function private.in_public_collection(uuid, uuid) from public;
grant execute on function private.in_public_collection(uuid, uuid) to anon, authenticated;

-- Everything a public collection can show: posts as everyone sees them, and
-- what's shared only inside a collection, without a word of its owner's.
-- Owners see their own while they're still choosing, except what's in their
-- Trash: nobody sees that, so it shouldn't look to them as if somebody did.
create view public.guide_recommendations
with (security_barrier = true) as
select r.*, false as only_here
from public.public_recommendations r
union all
select
  p.id,
  p.type,
  p.title,
  null::text as caption,
  p.description,
  null::smallint as rating,
  p.source_url,
  p.source,
  p.details,
  null::timestamptz as published_at,
  pr.username as author_username,
  pr.display_name as author_display_name,
  pr.avatar_path as author_avatar_path,
  cover.id as cover_id,
  cover.width as cover_width,
  cover.height as cover_height,
  null::smallint as featured_position,
  0::bigint as like_count,
  0::bigint as comment_count,
  null::text as experience,
  cover.credit as cover_credit,
  cover.credit_url as cover_credit_url,
  true as only_here
from public.publications p
join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
left join lateral (
  select m.id, m.width, m.height, m.credit, m.credit_url
  from public.publication_media m
  where m.publication_id = p.id
  order by m.created_at desc
  limit 1
) cover on true
where p.status = 'in_collection'
  and (
    private.in_public_collection(p.id, p.user_id)
    or (
      p.user_id = (select auth.uid())
      and not exists (
        select 1 from public.items i where i.id = p.item_id and i.deleted_at is not null
      )
    )
  );

revoke all on public.guide_recommendations from anon, authenticated;
grant select on public.guide_recommendations to authenticated;

-- The four views on collections, as they were but with that in it. Each entry
-- is looked up by itself, so a collection costs what's in it, not what
-- everybody ever shared: `offset 0` keeps the planner from joining the whole
-- view first.
create or replace view public.public_guides
with (security_barrier = true) as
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
  case when g.cover_path is not null then left(md5(g.cover_path), 12) end as cover_version,
  case when g.cover_path is not null then g.cover_width end as cover_width,
  case when g.cover_path is not null then g.cover_height end as cover_height,
  chosen.cover_id as cover_media_id,
  contents.entry_count,
  contents.like_count,
  contents.preview_ids
from public.guides g
join public.profiles pr on pr.id = g.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
left join lateral (
  select r.cover_id
  from public.guide_entries e
  cross join lateral (
    select v.cover_id, v.only_here, v.author_username
    from public.guide_recommendations v where v.id = e.publication_id
    offset 0
  ) r
  where e.guide_id = g.id and e.publication_id = g.cover_publication_id
    and (not r.only_here or r.author_username = pr.username)
) chosen on true
cross join lateral (
  select
    count(*) as entry_count,
    coalesce(sum(r.like_count), 0)::bigint as like_count,
    (array_agg(r.cover_id order by s.position nulls first, e.position)
      filter (where r.cover_id is not null))[1:4] as preview_ids
  from public.guide_entries e
  cross join lateral (
    select v.cover_id, v.like_count, v.only_here, v.author_username
    from public.guide_recommendations v where v.id = e.publication_id
    offset 0
  ) r
  left join public.guide_sections s on s.id = e.section_id
  where e.guide_id = g.id and (not r.only_here or r.author_username = pr.username)
) contents
where g.status = 'published';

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
join public.guides g on g.id = e.guide_id and g.status = 'published'
join public.profiles pr on pr.id = g.user_id and pr.onboarded_at is not null
  and pr.id <> all ((select private.hidden_people())::uuid[])
cross join lateral (
  select v.* from public.guide_recommendations v where v.id = e.publication_id
  offset 0
) r
where not r.only_here or r.author_username = pr.username;

-- These two run as whoever asks, and Row Level Security leaves them only their
-- own rows of `publications`.
create or replace view public.own_guides
with (security_invoker = true) as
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
    select v.cover_id
    from public.guide_recommendations v
    where v.id = g.cover_publication_id
      and exists (
        select 1 from public.guide_entries e
        where e.guide_id = g.id and e.publication_id = g.cover_publication_id
      )
      and (not v.only_here or exists (select 1 from public.publications mine where mine.id = v.id))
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
    (array_agg(r.cover_id order by s.position nulls first, e.position)
      filter (where r.cover_id is not null))[1:4] as preview_ids
  from public.guide_entries e
  left join lateral (
    select v.id, v.cover_id
    from public.guide_recommendations v
    where v.id = e.publication_id
      and (not v.only_here or exists (select 1 from public.publications mine where mine.id = v.id))
    offset 0
  ) r on true
  left join public.guide_sections s on s.id = e.section_id
  where e.guide_id = g.id
) contents;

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
  own.status as own_status
from public.guide_entries e
left join public.publications own on own.id = e.publication_id
left join lateral (
  select v.*
  from public.guide_recommendations v
  where v.id = e.publication_id and (not v.only_here or own.id is not null)
  offset 0
) r on true;

-- Pictures follow what they belong to.
create or replace function public.publication_media_is_public(object_name text)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.publication_media m
    join public.publications p on p.id = m.publication_id
    join public.profiles pr on pr.id = p.user_id
    where m.storage_path = object_name
      and (p.status = 'published' or (p.status = 'in_collection' and private.in_public_collection(p.id, p.user_id)))
      and pr.onboarded_at is not null and pr.id <> all ((select private.hidden_people())::uuid[])
  );
$$;

create or replace function public.publication_media_file(p_media_id uuid)
returns TABLE(storage_path text, mime_type text, is_public boolean)
language sql
stable security definer
set search_path = ''
as $$
  select
    m.storage_path,
    m.mime_type,
    (
      (p.status = 'published' or (p.status = 'in_collection' and private.in_public_collection(p.id, p.user_id)))
      and pr.onboarded_at is not null and pr.id <> all ((select private.hidden_people())::uuid[])
    ) as is_public
  from public.publication_media m
  join public.publications p on p.id = m.publication_id
  join public.profiles pr on pr.id = p.user_id
  where m.id = p_media_id
    and (
      (
        (p.status = 'published' or (p.status = 'in_collection' and private.in_public_collection(p.id, p.user_id)))
        and pr.onboarded_at is not null and pr.id <> all ((select private.hidden_people())::uuid[])
      )
      or p.user_id = (select auth.uid())
    );
$$;

-- -----------------------------------------------------------------------------
-- Putting things in one
-- -----------------------------------------------------------------------------

-- As before, and one's own things that are shared only inside a collection.
create or replace function public.save_guide(p_guide_id uuid, p_revision integer, p_title text, p_description text, p_sections jsonb, p_entries jsonb)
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

  update public.guides
  set title = p_title, description = p_description, revision = revision + 1
  where id = p_guide_id;

  return current_revision + 1;
end;
$$;

create or replace function public.guides_before_write()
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
      where e.guide_id = new.id
        and (
          exists (select 1 from public.public_recommendations r where r.id = e.publication_id)
          or exists (
            select 1 from public.publications p
            where p.id = e.publication_id
              and p.user_id = new.user_id
              and p.status = 'in_collection'
          )
        )
    ) then
      raise exception 'Add at least one published recommendation first.'
        using errcode = 'check_violation', hint = 'empty';
    end if;
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end;
$$;

create or replace function public.discover_guides(p_query text DEFAULT NULL::text, p_types text[] DEFAULT NULL::text[], p_topics text[] DEFAULT NULL::text[], p_interest text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_as_of timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
returns SETOF public_guides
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
      g.id,
      row_number() over (
        order by
          case
            when p_sort = 'relevance' and search.patterns is not null
              then not public.search_fold(g.title) like all (search.patterns)
          end,
          case when p_sort = 'popular' then contents.likes end desc nulls last,
          g.published_at desc,
          g.id
      ) as place
    from search
    join public.guides g on g.status = 'published' and g.published_at <= search.as_of
    join public.profiles author on author.id = g.user_id and author.onboarded_at is not null and author.id <> all ((select private.hidden_people())::uuid[])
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
        and (p.status = 'published' or (p.status = 'in_collection' and p.user_id = g.user_id))
      join public.profiles pr on pr.id = p.user_id and pr.onboarded_at is not null and pr.id <> all ((select private.hidden_people())::uuid[])
      where e.guide_id = g.id
    ) contents
    where contents.available > 0
      and contents.matching * 4 >= contents.available
      and (
        search.patterns is null
        or g.search_text like all (search.patterns)
        or public.search_fold(coalesce(author.display_name, '') || ' ' || coalesce(author.username, ''))
          like all (search.patterns)
      )
    order by place
    limit least(greatest(coalesce(p_limit, 12), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  )
  select v.*
  from ranked
  cross join lateral (select x.* from public.public_guides x where x.id = ranked.id) v
  order by ranked.place;
$$;

-- What somebody has already of what's in a collection counts there too.
create or replace function public.own_copies(p_ids uuid[])
returns TABLE(publication_id uuid, item_id uuid, item_type text, item_status text, item_rating smallint)
language sql
stable
set search_path = ''
as $$
  with posts as materialized (
    select r.id, r.type, public.search_fold(r.title) as name, r.details, r.source_url as url
    from public.guide_recommendations r
    where r.id = any (p_ids[1:100])
  ),
  mine as materialized (
    select
      i.id,
      i.type,
      public.search_fold(i.title) as name,
      i.metadata -> 'details' as details,
      coalesce(i.canonical_url, i.original_url) as url,
      i.status,
      i.rating,
      i.updated_at
    from public.items i
    where i.user_id = (select auth.uid())
      and i.deleted_at is null
      and (
        i.type in (select posts.type from posts)
        or i.canonical_url in (select posts.url from posts)
      )
  ),
  found as (
    select posts.id as post, mine.*
    from posts
    join mine on mine.type = posts.type and mine.name = posts.name
    where private.same_thing(posts.type, posts.details, posts.url, mine.details, mine.url)
    union all
    select posts.id as post, mine.*
    from posts
    join mine on mine.url = posts.url
  )
  select distinct on (found.post)
    found.post, found.id, found.type, found.status, found.rating
  from found
  order by found.post, found.updated_at desc, found.id;
$$;

-- -----------------------------------------------------------------------------
-- Moderation
-- -----------------------------------------------------------------------------

-- Showing something inside a collection is publishing it. The review and the
-- rating aren't shown there, so keeping those in step is no change.
create or replace function private.moderation_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Not a change to what people see: links to private rows, positions, and
  -- generated columns (which aren't computed yet here).
  ignored text[] := array['item_id', 'collection_id', 'featured_position', 'updated_at',
    'published_at', 'search_text', 'topics', 'interests', 'destination_keys', 'slug'];
begin
  if new.status not in ('published', 'in_collection')
    or current_setting('keepsake.moderating', true) = 'on' then
    return new;
  end if;
  if new.status = 'in_collection' then
    ignored := ignored || array['caption', 'rating', 'experience', 'shows_rating', 'shows_experience'];
  end if;
  if tg_op = 'UPDATE' and old.status = new.status
    and to_jsonb(new) - ignored = to_jsonb(old) - ignored then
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

create or replace function public.moderate_target(p_type text, p_id uuid, p_level text, p_from text, p_reason text, p_message text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_report uuid DEFAULT NULL::uuid)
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
    perform 1 from public.guides where id = p_id for update;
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
      -- A collection or map whose entries are all gone can't be published;
      -- it stays with its owner, unpublished.
      begin
        if p_type = 'recommendation' then
          update public.publications set status = 'published' where id = p_id;
          perform private.return_to_board(t.owner_id, p_id, held.board_position);
        elsif p_type = 'collection' then
          update public.guides set status = 'published' where id = p_id;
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
      update public.guides set status = 'unpublished' where id = p_id and status = 'published';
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
-- When the thing itself is deleted
-- -----------------------------------------------------------------------------

-- A post stays when what it's about is deleted, and says so before. What was
-- only ever in a list goes with it; one that was a post before is private.
create function private.forget_picks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.publications p set status = 'unpublished'
  where p.user_id = old.user_id and p.item_id = old.id and p.status = 'in_collection'
    and p.published_at is not null;
  delete from public.publications p
  where p.user_id = old.user_id and p.item_id = old.id and p.status = 'in_collection';
  return old;
end;
$$;

revoke all on function private.forget_picks() from public;

create trigger forget_picks
  before delete on public.items
  for each row execute function private.forget_picks();
