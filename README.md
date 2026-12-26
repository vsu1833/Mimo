# Mimi

> Save anything. Understand everything. Track what matters. Share what inspires.

A personal internet library, a tracker for what you love, and a place to share what you think of it.
The name is defined once, in `src/config/name.ts` (the mails in `supabase/templates` and their
subjects in `supabase/config.jsonc` say it themselves).

| Place           | What it's for                                                                             |
| --------------- | ----------------------------------------------------------------------------------------- |
| **Saved**       | Everything captured from the internet, and your own notes, pictures and PDFs              |
| **My Library**  | Movies, TV shows, books, games, places and recipes: status, rating out of 10, your review |
| **Collections** | Lists you put together by hand (or by rules), each public or private                      |
| **Community**   | Reviews people chose to share: Discover (everyone), Following, and your own posts         |
| **Explore**     | Finding posts, people, collections and maps by topic, kind or name                        |

Everything you save starts private. A review is written once, in My Library, and one switch shares
it. A new collection is public, which shows its name, description and cover, and the posts in it.
What's private in it stays private until its owner says otherwise, and one switch makes the whole
collection private.

## Requirements

- Node.js **22.12+** (see `.nvmrc`)
- npm 10+
- Docker Desktop, for the local Supabase stack (database, auth, storage, test inbox)

## Getting started

```bash
npm install
npm run db:start             # local Supabase in Docker; applies supabase/migrations
cp .env.example .env.local   # set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from db:start output
npm run app                  # builds Mimi and runs it at http://localhost:3001
```

`npm run dev` runs the development server instead, at the same address (stop the other one first).
It shows changes to the code right away, but every page takes seconds to open: see [Speed](#speed).

Emails sent locally (sign-up confirmation, password reset) never leave your machine. Read them in
the Mailpit inbox at http://127.0.0.1:54324. Supabase Studio is at http://127.0.0.1:54323.

## Scripts

| Command                        | What it does                                                   |
| ------------------------------ | -------------------------------------------------------------- |
| `npm run app`                  | Build and run Mimi at full speed; again after changing code    |
| `npm run dev`                  | Start the dev server (webpack; see [Speed](#speed))            |
| `npm run build`                | Production build                                               |
| `npm start`                    | Serve the production build                                     |
| `npm run typecheck`            | Generate route types and run `tsc`                             |
| `npm run lint`                 | ESLint (Next.js core-web-vitals + TypeScript rules)            |
| `npm run format`               | Format with Prettier (sorts Tailwind classes)                  |
| `npm test`                     | Unit tests (Vitest)                                            |
| `npm run check`                | typecheck + lint + format check + tests, run before PRs        |
| `npm run test:integration`     | Database, security and auth-email tests against local Supabase |
| `npm run db:start` / `db:stop` | Start / stop the local Supabase stack                          |
| `npm run db:reset`             | Recreate the local database from `supabase/migrations`         |
| `npm run db:types`             | Regenerate `src/lib/supabase/database.types.ts`                |

## Stack

- **Next.js 16 (App Router) + React 19 + TypeScript (strict)**: one codebase for UI and server
  (Route Handlers and Server Functions), so we don't need a separate backend yet. Cache Components
  are enabled, so pages are static by default and dynamic only where they opt in.
- **Tailwind CSS 4**: the design tokens live in CSS (`globals.css`) and map straight to utilities.
- **Zod**: validates env vars, request bodies, forms and what AI services answer.
- **Vitest**: fast unit tests for the shared library code.
- **Supabase** (Postgres, Auth, Storage) via `@supabase/ssr`: accounts with cookie sessions, all data
  with Row Level Security, and files. Schema changes live in `supabase/migrations/`.
- **Claude or Gemini**, optional, for notes about what's saved (see [AI configuration](#ai-configuration)).

## Project structure

```
src/
  app/
    page.tsx                Landing page
    (app)/                  App screens (signed in and onboarded), wrapped in the AppShell
      home/                 Where it all comes together
      saved/                Saved, one route per kind, and the page of each save (saved/[id])
      library/              My Library: its shelves (movies, books, places, ...), collections/, and
                            what goes for everything (favorites, recent, tags, archive, trash)
      community/            Discover, following/, yours/
      explore/  search/  map/  profile/ (+ edit/, maps/)
      save/                 The way in from other apps: opens the Save window, filled in
      notifications/  settings/  admin/moderation/ (administrators only)
      in/                   The public pages with the app around them. Signed-in people get these
                            at the public addresses (see src/proxy.ts); /in never shows
      design-system/        Living component reference (development only, 404 in production)
      error.tsx             In-shell error boundary
    (public)/               For everyone, no sign-in needed: u/ (profiles), p/ (posts),
                            collections/, maps/, discover/
    (auth)/                 login, signup, forgot-password, update-password
    auth/confirm/route.ts   Landing point for email links and OAuth
    onboarding/             First-run profile setup
    api/                    Small reads from the browser, private files, and public images
                            (served only while published)
    api/health/route.ts     Liveness endpoint
    error.tsx, global-error.tsx, not-found.tsx, layout.tsx, globals.css (design tokens)
  components/
    ui/                     Primitives: button, input, switch, search-field, menu, popover, dialog,
                            confirm-dialog, tabs, tooltip, badge, avatar, rating, chip, notice,
                            segmented-control, card-grid, skeleton, empty-state, error-state, toast
    layout/                 PageContainer, PageHeader, SectionHeader, Rail (horizontal scroller),
                            form sections, the editor bar, public header and footer
    shell/                  AppShell, Sidebar, Topbar, mobile header + bottom nav, search box
    theme/  brand/  feedback/
  features/
    home/                   Home: what's recent and under way, quick note, first steps
    save/                   The Save window: one box for links and names, files, notes, by hand
    enrichment/             Reading links and files in the background, and AI notes (ai/)
    saved/                  The page of a save: notes, parts, its text
    lookup/                 Finding films, shows, books, games and recipes in free sources
    library/                What the lists have in common: sections, cards, filters, collections
    reviews/                Rating, review and the switch that shares them
    community/              Discover, Following, your posts, what others say about something
    social/  engagement/    Following, people cards, the Taste Board; likes and comments
    places/                 Place page, editor, map, and finding places by name (search/)
    recipes/                Recipe page, editor, Cook Mode
    media/                  Movie, TV show, book and game pages, editor, progress
    publishing/             Posts: publish dialog, cards, public page, managing your own
    guides/                 What others see of a collection: choosing it, arranging it, its public
                            page, lists on profiles and in Explore
    maps/                   Community Maps: editor, public map, discovery, saved maps
    notifications/          The bell, its popover and the notifications page
    safety/                 Blocking, reporting, preferences, restrictions and review requests
    moderation/             Report queue, decisions and audit trail for administrators
    discovery/              Explore: ranking sections, filters, search, related posts
    auth/                   Auth actions, schemas, route rules, sign-in forms
    profile/                Profile data layer, actions, schemas, editor, image upload
    onboarding/             Onboarding flow
  fixtures/                 Left over from the first mock-ups (see Sample data)
  config/  lib/ (incl. supabase/ clients)  proxy.ts  instrumentation.ts
supabase/
  migrations/               Database schema, Row Level Security and storage policies
  templates/                Branded auth emails
  config.jsonc              Local stack settings
extension/                  The browser extension, plain JavaScript, no build
tests/integration/          Tests against the local Supabase stack
scripts/generate-fixtures.mjs   Regenerates the illustrated fixture images in public/fixtures/
```

**Adding a feature:** create `src/features/<name>/` with its own `components/`, `server/`
(data access, actions) and `schemas.ts`. Routes in `src/app` import from features. Shared code
moves to `components/` or `lib/` only once a second feature needs it.

## Authentication and profiles

- **Flows:** sign up, then a confirmation email, then `/auth/confirm`, onboarding, and the app.
  Log in, log out, and forgot password (reset email, then `/update-password`). Google sign-in
  appears when `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true` (configure the provider in Supabase first).
- **Sessions:** `src/proxy.ts` refreshes the session cookie on every request and redirects
  signed-out visitors away from app routes (`src/features/auth/routes.ts`). Pages, Server Actions
  and the database each verify the user again, so the proxy is never the only check.
- **Data access:** `src/features/profile/data.ts` is the only place that reads the session and
  profile on the server. Server Actions live in `features/*/actions.ts` and validate input with the
  shared Zod schemas. The database repeats every rule as a CHECK constraint.
- **Privacy:** `profiles` holds only public fields. Email addresses stay in `auth.users`, which
  the API never exposes. Row Level Security: anyone can read _completed_ profiles; users can read
  and update only their own row, and only its editable columns; nobody can insert or delete rows
  directly.
- **Profile images:** resized and re-encoded in the browser (which strips location metadata), then
  uploaded straight to the `profile-images` bucket. Storage policies allow writes only inside each
  user's own `<user id>/` folder. JPEG, PNG and WebP only, 5 MB max. The bucket isn't public:
  `/api/profile-images/...` serves an image while a visible profile uses it, so a suspended
  account's pictures can't be opened by their address.
- **Onboarding:** `/onboarding` saves each step to `profiles.onboarding_step` so it resumes, and
  sets `onboarded_at` when finished. App pages send unfinished profiles back to it.

## Personal library

- **Saved and My Library** are two views of one table. `items.origin` remembers how something came
  in (`link`, `file`, `written` or `library`). Saved shows what wasn't added from the library's own
  search; a shelf shows everything of its kind. A recipe pasted as a link is on both, and is one row
  with one page.
- **Data:** `items` is one table for every content type (article, website, social post, video,
  image, PDF, note, quote, recipe, place, movie, TV show, book, game, product, workout, guide,
  event). Shared fields are columns; type-specific details go in the `metadata` JSON object.
  Favorite, progress status, archive (`archived_at`) and Trash (`deleted_at`) are columns.
  Tags (`tags`/`item_tags`), collections (`collections`/`collection_items`) and files
  (`item_assets` plus the private `item-assets` storage bucket) hang off items.
- **Privacy:** every library table is owner-only under Row Level Security, with no public
  policies. `user_id` comes from the session and can't be set or changed by clients; link tables
  use composite foreign keys so they can only join one person's rows.
- **Screens:** every list (Saved, the shelves, collections, `/search`, Home) reads through
  `src/features/library/data.ts`, which calls one database function, `search_library`. Search, filters, sort and page live in
  the URL, so the server returns exactly the matching saves and everything survives a refresh:
  `q`, `type`, `tags` (comma-separated ids, all required), `collection`, `platform`, `fav=1`,
  `saved` (7/30/90/365 days), `archived` (`include`/`only`), `sort`
  (`recent`/`oldest`/`title`/`updated`, plus `rating`/`year` in tracker sections and `manual`
  inside a collection) and `page`. Tracker sections add `progress`
  (`want`/`queued`/`active`/`done`/`dropped`), `genre`, `author`, `device` (a game's platform)
  and `rated` (minimum rating). Search matches every word against title, description, personal
  note, source, link, summary and other metadata, and tag names, using trigram matching
  (`items.search_text`) plus English full-text search (`items.search_fts`, so "runs" finds
  "Running"). Accents don't matter: "belem" finds Belém.
- **Changes:** Server Actions in `src/features/library/actions.ts` (Quick Note, edit, favorite,
  archive, Trash, restore, delete forever, empty Trash). The UI updates optimistically with
  `useOptimistic` and rolls back with an error toast if an action fails.

### Tags and collections

- **Tags** are per-user labels (`/library/tags`: search, create, rename, delete, counts; a tag
  opens `/search?tags=<id>`). On a save's page you add tags (several at once, separated by
  commas, with suggestions from your existing tags), remove them, and accept the AI's suggested
  tags one by one, all at once, after editing, or ignore them. Names are unique per person
  ignoring case. Deleting a tag never touches the saves.
- **Collections** (`/library/collections`, `/library/collections/<id>`) are public or private (see
  Public and private collections). Hand-picked ones hold any saves (a save can be in many; never twice
  in one), in an order you can change (Move up/down), with Add saves, Remove, and Move to another
  collection. Covers: an uploaded image (resized in the browser, stored at
  `<user id>/collections/<collection id>/` in the private bucket and served by
  `/api/library/collections/<id>/cover` to the owner only), one of its saves, or an automatic
  mosaic. Deleting a collection keeps its saves. "Add to collection" is on every card menu and on
  every page of something, with recently used collections first and quick create.
- **Smart collections** store simple rules (`collections.rules`): type, tags, source, favorite,
  date saved and progress. All conditions must match; contents and counts update by themselves.
  The database validates rules (`collection_rules_valid`) and refuses hand-picked items in a
  smart collection.
- **Privacy:** every table is owner-only under Row Level Security; composite foreign keys mean a
  tag, collection, cover save or membership can only ever join one person's rows. Kind and owner
  can't be changed, and `search_library`, `reorder_collection`, `tag_counts` and
  `collection_stats` run with the caller's permissions.
- **Changes:** Server Actions in `src/features/library/organize-actions.ts`.

### Recipes, Cook Mode and places

Recipes and places are ordinary saves (`items` of type `recipe` / `place`). Their structured
details live in `metadata.details` (filled from the page or AI in Stage 6, editable by the
owner), plus `rating` (1–10) and `completed_on` (the day a recipe was cooked or a place visited).
`status` means want to try / cooked for recipes and want to visit / visited for places.

- **Recipe page** (`/library/recipes/<id>`): photo (or upload your own cover), servings and
  times, ingredients with quantities that scale with a servings stepper, numbered method,
  status with date, rating, review, favorite, tags, collections, notes and the source link. The editor
  adds, removes and edits each ingredient (quantity and ingredient separately) and each step
  (with reordering). Cards in any list open this page.
- **Cook Mode** (`/library/recipes/<id>/cook`): full screen, one step at a time in large type,
  previous/next (and arrow keys), an ingredient checklist, one-tap timers for durations found in
  a step plus quick timers (chime, vibration and a toast when done), and the screen kept awake
  where the browser supports it. Finishing offers "Mark as cooked" and a rating.
- **Place page** (`/library/places/<id>`): category, address, city/region, hours, phone and
  website, Directions / Call / Website buttons, visited with date, rating, review and a small map. A saved
  place's location is never looked up or guessed: it comes from the page's own data, from the
  search result the owner chose, or from "Pin on map". Invalid coordinates, links and phone numbers are rejected.
  Directions open `https://www.google.com/maps/dir/?api=1&destination=…` (no key needed) with the
  saved coordinates, else the saved name and address; with neither, no directions are offered.
- **Lists:** the Recipes and Places shelves have Want to … / Cooked or Visited / Favorites chips
  (`?progress=want|done`, `?fav=1`) and a Top rated sort. Smart collections can combine type,
  tags and progress (e.g. vegetarian recipes not cooked yet) and use the same wording.
- **Personal map** (`/map`): only the signed-in person's own places that have coordinates, with
  search (name, category, area, notes, tags), status and category filters, a list/map toggle,
  a preview with Open and Directions, and places without a location listed separately.
- **Map provider:** [MapLibre GL](https://maplibre.org/) (open source, bundled) drawing
  [OpenFreeMap](https://openfreemap.org/) tiles (positron / dark styles). Free, no account or
  API key; the required OpenFreeMap / OpenMapTiles / OpenStreetMap attribution is shown on the
  map. The tile server only sees which area is being viewed. If tiles can't load (offline, no
  WebGL) the map shows a message and the list keeps working.
- **Finding a place by name:** suggestions come while typing, from
  [OpenStreetMap](https://www.openstreetmap.org/) through
  [Photon](https://photon.komoot.io/), which the browser asks directly. When none of them fits,
  the server looks more closely: it works out which of the words is the town and searches around
  it, also in [Overture Maps](https://overturemaps.org/), which knows more small businesses but
  takes 5–20 seconds the first time a town is searched (it is read straight from their published
  map file, then kept in memory). When Photon doesn't answer, the server asks
  [Nominatim](https://nominatim.org/) instead, at most once a second as its rules require. All are
  free with no key. The chosen place is saved with its address, phone, website, hours and pin.
  Photos come from Wikimedia Commons or the place's own website, so many small restaurants have
  none. A place that isn't found can be typed in and pinned by tapping the map.
- **Never overwritten:** editing details, title or description locks them (`locked_fields`), and
  a chosen cover is locked as `cover`; reprocessing skips locked fields. Ratings, status and
  dates are never touched by processing.
- **Changes:** Server Actions in `src/features/library/tracker-actions.ts`.

### Movies, TV shows, books and games

Also ordinary saves (`items` of type `movie` / `tv_show` / `book` / `game`), using the same
`rating`, `completed_on`, favorites, tags and collections. Details stay in `metadata.details`:
release year, genre, runtime, director, cast (movies); first aired, seasons, creator, cast (TV);
author, publisher, year, pages, ISBN (books); platforms, developer, year (games). They come from
the page's structured data (schema.org `Movie`, `TVSeries`, `Book`, `VideoGame`) or AI, only when
actually found, and the owner can correct everything. `supabase/migrations/20261224000000_media_trackers.sql`
adds what the trackers need:

- status `dropped` (TV shows, books and games; movies are Want to watch or Watched);
- `metadata.progress`: the season and episode you're on, or the page or percentage you've read
  to, checked by the database (whole numbers, sensible ranges, no other keys);
- smart-collection rules with `dropped` and a `genre`;
- `search_library` filters for genre, author and platform (`p_facets`), a minimum rating and a
  release-year sort;
- titles added by hand (no link) aren't queued for processing.

**Finding them by name:** the Save dialog suggests titles while typing, from free sources with no
key, and saves the chosen one with its cover and details (`src/features/lookup`):

| Type          | Source                                                                         |
| ------------- | ------------------------------------------------------------------------------ |
| Movies, games | Wikipedia, with facts from Wikidata                                            |
| TV shows      | [TVmaze](https://www.tvmaze.com/api)                                           |
| Books         | [Open Library](https://openlibrary.org/developers/api)                         |
| Recipes       | [Wikibooks Cookbook](https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents) |

The Cookbook is small; for anything else, saving a recipe page's link reads its ingredients and
steps. The browser asks these sources itself after a short pause in typing, sending the words typed
and nothing about who is asking; if it can't reach one, the server asks for it. "Everything" asks all
of them and the map search at once, and puts what fits and is well known first
(`src/features/save/suggest.ts`). Covers found this way keep the credit they came with, and a post
shows it with them.

Pages (`/library/movies/<id>`, `/library/tv-shows/<id>`, `/library/books/<id>`,
`/library/games/<id>`) show the artwork (or a typographic cover; you can upload your own),
details, status, rating, completion date, progress (TV: season/episode with Next episode; books:
page or %), your review, private notes, what others say about it, tags, collections and the source link. "Edit" also switches a save
between movie, TV show, book and game; something from a link that's on the wrong shelf altogether
is moved with "Not a movie?" in its menu. Each
section has status chips, Favorites, genre (plus author for books and platform for games) and,
for movies, a rating filter, Top rated and Release year sorts, and an Add button for manual
entries. The old `/library/movies-shows` address redirects to Movies.

Only people's own ratings are stored or shown; no external ratings (IMDb, Rotten Tomatoes…) are
fetched or invented. No streaming or platform sync, episode database, e-book reader or
achievements. Edited details, the chosen type and cover are locked; progress, ratings, status
and dates are never touched by reprocessing.

### Reviews and posts

What you think of something is yours. `items.review` and `items.rating` are private, like everything
else about a save, and `notes` are never shared at all.

- **Written once.** "Share with Community" is a switch beside the review, off until you turn it on.
  It makes a **post** (in code and in the database: a publication, or recommendation), stored in
  `publications` with its picture in `publication_media`. While the two are linked, the post's words,
  rating and experience _are_ the review's: triggers in
  `supabase/migrations/20270104000000_reviews.sql` keep them equal, whichever side is changed.
- **Taking it back.** Turning the switch off, or "Remove from Community" in the post's menu, hides
  the post at once and keeps the review, the rating and the post's likes for the day it's shared
  again. "Delete post" is for good; what's in the library stays. Deleting the thing itself forever
  leaves its post as it was, and the confirmation says so.
- **Another kind of thing.** When a film turns out to be a series, its post says so too (the trigger
  `follow_type`), with those of its details that fit. A post's type can't change in any other way.
- **Everything else** that's saved (an article, a video, a quote…) can be shared from its page or its
  card's menu: a dialog shows exactly what others will see, and each detail can be left out.
- **Never shared:** private notes, tags, progress, dates and coordinates. A place shares its
  category, city and region; its address only if picked by hand, and its spot on a map is a separate
  choice (see Community Maps). Your own uploaded photo is only shared if you choose it. The database
  has an allow-list of details per type (`publication_detail_keys`).
- **Public pages.** `/p/<id>` works signed out, with Open Graph and Twitter metadata for link
  previews; one that was taken back says so. `/u/<username>` lists someone's posts, newest first.
- **Pictures.** A post's pictures are copies in the `publication-media` bucket, which is **not** a
  public bucket: a storage policy lets anyone read a file only while its post is published, and
  `/api/public-media/<id>` checks that on every request. Posters and photos found by searching carry
  the credit they came with. Uploads are re-encoded in the browser, which drops where a photo was
  taken.
- **Access.** `publications` and `publication_media` are owner-only (Row Level Security). The public
  reads only the `public_recommendations` view, whose column list is the allow-list (no item id,
  owner id or storage paths). Only people with a finished profile can publish, and there's one post
  per saved thing.

### Following, public profiles and the Taste Board

`supabase/migrations/20261226000000_social.sql` adds following, discovery and the Taste Board.

- **Following.** One-directional, no approval. `follows` holds one row per pair (unique), never
  yourself (check constraint), and only between finished profiles (`can_follow`, the place to add
  blocking later). People can insert only their own follows (the insert grant covers
  `followed_id` alone; the follower is always the signed-in user), read only follows they're part
  of, and delete only their own. There is no update. Counts are computed from rows, never stored.
- **Buttons.** Follow, Following (reads "Unfollow" on hover), and an "Unfollowed" message with
  Undo instead of a confirmation dialog. Every button and count for a person shares one client
  store (`src/features/social/follow-store.ts`), so they agree at once; rapid clicks settle on the
  last click and the server action is idempotent. Signed-out visitors get a sign-in link that
  returns to the page.
- **Lists.** `/profile/followers`, `/profile/following`, `/u/<username>/followers` and
  `/u/<username>/following`: search by name or @username, "Load more" pagination, shared
  interests and "Follows you".
- **Public profile** `/u/<username>`: cover, photo, name, @username, location, bio, interests, real
  follower, following and post counts, Follow and Share. Tabs: Taste Board, Posts (type filters, Load
  more), Collections (every public one) and Maps.
- **Taste Board.** Up to 12 of your own posts, ordered (`publications.featured_position`; no extra
  table). Edit it from Profile, or from a post's menu in Community, Your posts. `set_taste_board` and
  `feature_recommendation`
  accept only the caller's published recommendations; unpublishing or deleting takes an item off
  the board (trigger and check constraint), and publishing again doesn't put it back.
- **Discovery.** `discover_profiles` finds real people: suggested (shared interests, people followed
  by people you follow, recent activity), recently active, popular (real follows) and new, plus
  search and browse by interest. It never lists you, unfinished profiles, or (in suggestions)
  people you already follow. Open to signed-out visitors.
- **Public reads.** `public_profiles` (approved profile fields plus counts; no email or account
  data), `profile_connections`, `public_recommendations` (now with the Taste Board position) and
  `public_recommendation_types`. `following_recommendations` (signed-in only) powers Community's
  Following.

### Community, likes and comments

`/community` (`src/features/community/`) has three lists of posts:

- **Discover**, where it opens: everyone's posts, so there's something to read before following
  anybody. `rank_recommendations('community')` puts what's new first and weighs what the reader is
  into, has in their library and follows, whether a post says something, and what people respond to;
  it spreads authors and kinds, and leaves out the reader's own. Only real posts, however few.
- **Following**: posts by the people someone follows, newest first, paged by publish time and id so
  new ones never cause repeats. While it's open it checks for new posts every minute.
- **Your posts**: share, edit, take back, delete, or give a place its spot on a map.

A post shows what it's about, the rating, how far its author got, the review and who wrote it. From it
one can like, comment, follow, open the profile, and **add the same thing to one's own library**: the
copy takes its facts and picture along, never the author's review or rating, and nobody is told. The
page of a film, a book or a place shows what others say about the same one (`posts_about`, which is
sent its name, year and author or city, and nothing else). Home has a row of posts too.

`supabase/migrations/20261227000000_engagement.sql` adds likes and comments. The header comment
explains how to undo it locally.

- **Likes.** One per person per post (primary key). People can read and remove only
  their own likes; the insert grant covers `publication_id` alone. `can_interact` allows likes
  only from finished profiles on published posts (the place to add blocking later).
  The button is optimistic, and every heart and count for the same post shares one
  client store (`src/lib/toggle-store.ts`, also used by Follow). Rapid clicks settle on the last
  one, and failures roll back. Signed-out visitors get a sign-in link that returns to the
  post.
- **Comments** on `/p/<id>`: plain text, 1 to 1,000 characters (counted like the database
  counts them), no control characters, trimmed by a trigger, which also sets "edited". Authors
  can edit and delete their own; a post's owner can remove (not edit) comments on it.
  Deleting asks first. Signed-out visitors can read, and get a sign-in link to comment.
- **Public reads.** `public_comments` exposes the comment, its dates and the commenter's
  username, name and photo, for published posts only. `public_recommendations` gains
  `like_count` and `comment_count`. Who liked what is never public.

Reposting and messages aren't built. Notifications, blocking and reporting are described below.

### Public and private collections

A collection is one thing with one setting, **Public** or **Private**
(`supabase/migrations/20270113000000_one_collection.sql`; its header comment explains the model). There
is no second, public copy of it. In code, what others see of a collection is called a "guide"
(`src/features/guides/`).

- **New ones are public.** They're on their owner's profile, in Explore once there's something in them
  to see, and open to anybody with the link, signed in or not. The setting is in the form for a new
  collection, on the collection's page and in the menu of its card, and each card says which it is.
- **Private** takes a collection off the profile, out of Explore and search, and closes its address and
  its cover, at once and for everybody else. Nothing in it changes for its owner. Public again, it's
  back as it was, at the same address. Unlike a like, this switch isn't optimistic: it says "Private"
  once the database does, not before.
- **What's private in it stays private.** Making a collection public, or putting something in a public
  one, never publishes a private save. Its owner is asked, right then, and can change it at any time
  under "Choose what others see". Their own notes and files need a tick of their own. Posts in
  Community show by themselves, since they're public already. On the collection's page, a small lock
  marks what only its owner sees there. A smart collection shows posts and saves only once they're
  ticked, never by itself.
- **What others see of a save** is its title, picture, link and what the page says about itself.
  Never the owner's rating, review, notes, tags, progress or own description. In the database it's a
  publication with the status `in_collection`
  (`supabase/migrations/20270109000000_shared_collections.sql`): public only through the view
  `guide_recommendations`, only while it's in a public collection of its owner and not in Trash.
  It isn't a post, so it's in no feed, profile, search or count, and can't be liked, commented on or
  added to someone else's collection. Sharing the same thing with Community turns it into a post, in
  the same place. What no collection uses anymore is tidied up.
- **Where it's enforced.** `collections` and `collection_items` can only be read by their owner, public
  or not. Everybody else reads the views `public_guides`, `public_guide_sections` and
  `public_guide_entries` and the functions behind Explore, which only know public collections of people
  who aren't suspended, and only what others may see in them. `guide_entries` holds that, and
  `collection_items.hidden` what the owner decided to keep to themselves. Neither can be written
  directly: `save_guide` and `show_in_collection` check the owner, every reference and the revision, so
  two windows can't overwrite each other.
- **Arranging** at `/library/collections/<id>/arrange`: optional sections, order, a note per entry,
  posts by other people (each credited to its author) and the cover. Preview renders the public
  page's own component.
- **Availability.** If a post is unpublished or deleted, or something is put in Trash, others stop
  seeing it at once and the owner sees which entry it was, to remove or replace. An entry left in
  place returns if its post is published again; a removed one never does.
- **Public page** at `/collections/<slug>`, with share metadata. The address follows the name until the
  collection is first public, then never changes. Signed-in readers can put anything on it in their own
  library; its author isn't told. A private, deleted or unknown collection gives the same "not found".
- **Before this,** a private collection could have a separate public page. The migration put each such
  page and its collection back together, kept every address, and left everything else private. What
  the pages held before is in `private.merged_collections`.

Pages someone already has open are kept in their own browser for up to 90 seconds, and pictures for up
to five minutes. Every new request is checked against the setting. Likes and comments on collections,
shared editing and notifications aren't built.

### Explore

`supabase/migrations/20261229000000_discovery.sql` adds ranking, topics and search over what people
have published. The header comment explains the privacy model and how to undo it locally. The code
is in `src/features/discovery/`.

- **Two addresses, one page.** `/explore` is inside the app; `/discover` is the same content for
  signed-out visitors. The proxy sends each visitor to the one that suits them and keeps the
  filters, so either link can be shared.
- **Front page.** Kinds, Trending, Collections, People to follow, Most liked, Topics and Maps. Reading
  what's new is what Community is for, so signed-in people see new posts here only while nothing
  stands out yet; visitors, who have no Community, get "A good place to start" and everything newest
  first as well. `explore_sections` ranks candidates in one call; `sections.ts` picks from those so
  that no post appears twice, no one person or type fills a section, and Trending and Most liked stay
  hidden until there's enough real activity.
- **Orders** (`rank_recommendations`). Trending: likes and comments by other people in the last 30
  days, fading as they age. Popular: most liked, then most discussed, then newest. For you: a plain
  score from your interests, who you follow, their interests and the types you've liked, spread
  across types and people. It leaves out your own and what you already like, and without any of
  those signals it's a general mix. There's no AI in it. Later pages rank as of when the first
  was read, so nothing repeats.
- **Topics** come only from approved details (genre, cuisine, kind of place, city, region,
  platform), never from private tags. One is listed once two different people share it. Counts are
  real, and each says what choosing it would show.
- **Search** covers posts (title, caption, description, approved details, creator),
  people (name, @username, interests) and collections (title, description, creator). Case and
  accents don't matter. It uses Postgres trigram indexes on derived columns. Every filter lives in
  the address (`filters.ts`), so results can be shared, revisited and paged.
- **Related.** A post's page ends with similar ones by other people, more by the same
  person, and collections (`related_to_recommendation`).
- **Privacy.** Every row comes from the public views. The derived columns are computed from the
  publication, never the saved item, and aren't in any view. Your interests, follows and likes only
  change the order you see.

### Community Maps

`supabase/migrations/20261230000000_community_maps.sql` adds maps of published places. The header
comment explains the privacy model and how to undo it locally. The code is in `src/features/maps/`;
the personal map at `/map` is separate and stays private.

- **Sharing a location is opt-in.** A post about a place has no public coordinates until its owner
  turns that on for that one place, from the post's page, "Map location…" in its menu under Your
  posts, the publish dialog, or a map's editor. They pick or confirm the spot on a map;
  the private pin is only offered to them as a starting point, and nothing is looked up from an
  address. The spot is a row in `publication_locations`, written only by `share_place_location`
  (owner only). Deleting the row withdraws it everywhere at once, because public views join it live
  and nothing keeps a copy. Places published earlier start with sharing off.
- **Making a map** (`/profile/maps`): title, description, category, destination, cover, places,
  groups, notes and order. Only published posts about places can be added, the owner's or
  anyone's, each credited to its own author. A place without a shared location can be added; it's
  listed but not pinned, and only the person whose post it is can change that. `save_map` is the
  only writer and checks ownership, limits, references and the revision. Drafts are private;
  publishing goes through a preview.
- **Public map** (`/maps/<slug>`): readable signed out, with share metadata. List and pins use the
  same numbers. Pins too close together become one that zooms in, or offers a choice when they share
  a spot. The order is the author's: there are no routes, distances or times.
- **Finding maps** (`/maps`, and a section on Explore): featured (a picture and three or more pins),
  popular (saved by other people), newest, by people you follow, by category and by destination.
  Sections without real maps aren't shown.
- **Saving.** Saved maps are references, listed at `/library/maps`. One that's unpublished shows as
  unavailable and returns if it's published again; a deleted one disappears. Who saved a map is
  never shown, only how many.

### Notifications

`supabase/migrations/20261231010000_notifications.sql` adds in-app notifications; the code is in
`src/features/notifications/`. There's no email, SMS or push.

- **Only real events make them.** Database triggers write one for a new follower, a like or a
  comment on your post, a comment on one you've commented on, and a moderator's decision
  about something of yours. Never your own actions, and never twice: undoing a like takes its
  notification away, and liking again within a week brings the same one back as it was. Earlier
  commenters get one per post until they've read it, and only the latest 50 of them.
- **Reading them.** The bell (top bar, or the header on phones) shows the unread count; its popover
  has the latest few, and `/notifications` has them all. The count and the list come from the same
  view, which leaves out anything whose person or content isn't available right now.
- **Freshness.** The count is checked when moving between pages or returning to the tab, at most
  every 30 seconds. Nothing runs in the background.
- **Preferences** (`/settings`) turn off followers, likes or comments from then on.

### Blocking, reporting and moderation

`supabase/migrations/20261231000000_safety.sql` and `20261231020000_moderation.sql`. The header
comments explain the design and how to undo them locally.

- **Blocking** works both ways and is enforced by the database: neither person sees the other's
  profile or content or can follow, like or comment. Follows between them end, and the blocked
  person's comments on the blocker's posts are hidden for everyone. Nothing is deleted
  and nobody is told. It can't hide what's public from someone who signs out. Likes and comments
  between them stop counting in totals and rankings, the same for every viewer.
- **Reporting** is in the "More" menu on profiles, cards, posts, comments, collections
  and maps. One open report per person per thing, 10 an hour and 30 a day. Reporters see their own
  reports in Settings. No screen or function says who sent one, including to administrators.
- **Moderation** (`/admin/moderation`) has the queue, review requests and history. Administrators
  can hide or remove content and restrict or suspend accounts. Every decision needs a confirmation,
  can be reversed, tells the owner why, and is written to `moderation_actions`, which nobody can
  change through the API. They only see what was public; saved items and notes are never included.
- **Owners** see restrictions and the reason in Settings, and can ask once for a review.
- **Limited accounts** can clear parts of their public profile but not add or change anything on
  it, and can't share a location. A post that's restored returns to its Taste Board place.

**Adding an administrator.** There's no screen for it, on purpose. With SQL, as the database owner:

```sql
insert into public.administrators (user_id)
select id from public.profiles where username = 'their_username';
```

Delete the row to take it away; both apply on their next request. Have at least two: administrators
don't see reports about themselves or ones they sent, can't decide about something (or someone)
they have an open report on, and can't moderate themselves or each other.

### Saving

Nothing is ever saved without a click, and every save is private.

- **One window** (`src/features/save/`), opened from Save in the top bar, the "+" on a phone and
  most empty pages. One box takes a name (films, shows, books, games, recipes and places are found
  with free public services) or a link from any site; notes, quotes, pictures and PDFs are added
  from the same window. It answers with what it saved and a way to its page.
- **Pasting anywhere** (`components/shell/save-dialog.tsx`): a link, a message with one link in it,
  a picture or a PDF pasted on a page, outside any field, opens the window with it filled in.
- **From other apps** (`/save?url=…&title=…&text=…`, `save/handed-over.ts`): opens the same window
  with what was handed over. It's what the manifest's `share_target` uses, so an installed app shows
  up in a phone's Share menu. Any website can link to this address, which is why it only ever fills
  in the window. A visitor signs in first and keeps the link. The one function that saves a link,
  whoever asks, is `captureLink` in `library/capture.ts`.
- **From the browser extension** (`/api/library/capture`, `library/instant.ts`; install it with
  [`extension/README.md`](extension/README.md)): saves a link or a note right away, without the
  window, and answers with where it is. A link or note that's there already isn't added again. Only
  requests whose `Origin` is an extension are listened to, so a website can't put anything into
  someone's saves. The extension says "Saved" before Mimi answers, and sends again later what didn't
  arrive. That request names the account it's `for`, and is refused when someone else is signed in.
- **Links** (`library/links.ts`): http(s) only (a bare domain gets `https://`), no credentials, up to
  2,048 characters. The original link is kept in `original_url`. `canonical_url` is a safe
  normalized form (no fragment, tracking parameters or trailing slash; known aliases such as
  `youtu.be`, `twitter.com` and `old.reddit.com` folded) used to spot duplicates: saving a link you
  already have shows the one you have, and saves another copy only if you ask for it. GitHub,
  Instagram, YouTube, TikTok, Reddit, X, Pinterest, Facebook and Threads are recognized from the
  address alone.
- **Images and PDFs** (`upload.ts`, `save-actions.ts`): the browser uploads straight into the
  user's own folder in the private `item-assets` bucket (`<user id>/<upload id>/original.<ext>`,
  plus a small `thumb.webp` for images) with progress. The `saveUpload` action then checks size
  and reads the file's first bytes to confirm it really is a JPEG, PNG, WebP, GIF, AVIF or PDF
  before creating the item and its `item_assets` rows. Anything that fails is deleted. Limits:
  images 20 MB, PDFs 25 MB. Files are write-once (no storage update policy).
- **Viewing files:** `/api/library/assets/<id>` checks the session and ownership, streams card
  thumbnails (privately cached) and redirects originals to a storage link that expires after
  60 seconds (`?download=1` downloads with the original file name). Other users get a 404.

### The page of a save

Every save has a page of its own: `/saved/<id>`, or the page of its shelf for a film, show, book,
game, place or recipe (`library/item-href.ts`). In this order (`src/features/saved/`):

1. what it is, its picture or player, and the way to the original, which is always kept;
2. **AI notes**, where an AI service is set up: an overview, key takeaways, main concepts, what's
   worth remembering, what to expect of a course or a project, topics. They say what they were made
   from (the whole text, a transcript, only a description…) and link to the moment in a video or the
   part of a page they're about;
3. what the page says about itself: a video's chapters, a project's README and features, a paper's
   abstract, the parts of an article, and its text;
4. beside them your review, private notes, tags, collections and the facts.

Where a site gives little away (most reels and posts), the page says so, and you can paste the
caption, the transcript or the text yourself; it's private, searchable by you alone, and used for
the notes if your AI service is one that may see your own files.

YouTube is contacted only once you press play (`youtube-nocookie.com`).

### Reading a page (background processing)

Saving never waits: the item appears at once with `enrichment_status = pending`, and
`src/features/enrichment/` reads it after the response is sent (`after()` from `next/server`),
running as the signed-in user so Row Level Security applies to every read and write. What a page
says about itself is shown as soon as it has been read, usually within seconds; AI notes take up to a
minute or two more and are added when they're done. Pages refresh by themselves meanwhile
(`use-enrichment-refresh.ts`), and items left waiting (for example after a restart) are picked up the
next time the library is open.

- **Links** (`read-link.ts`, `extract-link.ts`, `sites/`): GitHub projects (README, topics, license,
  language), YouTube (description, chapters, length) and papers on arXiv (read whole, from their web
  version or PDF) have readers of their own;
  TikTok, X, Reddit and Pinterest answer through their official oEmbed addresses; any other page through its
  OpenGraph and meta tags, schema.org data (recipes, places, products, films, books, events…) and
  its readable text. Pages are read only where robots.txt allows. Instagram, Facebook and Threads
  usually require signing in; nothing is bypassed, so those keep the link with a plain explanation.
  A video's transcript can't be fetched (only its owner may download captions).
- **Files:** PDF title, author, page count and text are read on the server without AI
  (`pdf.ts`; scanned PDFs have no text layer). Images and scanned documents need AI.
- **AI (optional)** (`ai/`): one structured request per item gives the type, the notes above,
  suggested tags, type-specific details and the text in images. Claude (`ai/anthropic.ts`, official
  SDK) and Gemini (`ai/gemini.ts`) sit behind one small interface (`ai/provider.ts`); with both,
  Gemini watches public YouTube videos and Claude does the rest. If a video can't be watched, the
  notes are made from its description and say so. A model that was given a video sometimes only
  repeats its description; Google's own count of what it took in shows that, and such an answer
  isn't used. Answers are validated with zod,
  cleaned and length-limited; prices, coordinates, phone numbers, websites, years, ISBNs and dates
  are dropped unless they appear in the source. AI never writes ownership, privacy or status fields.
- **What an AI service is sent:** what a link's page says, and files or text people add themselves.
  Never notes, quotes, reviews, private notes, tags, or the title and description someone wrote.
  Sites whose robots.txt blocks AI agents keep their preview and aren't sent.
- **What a free Gemini key isn't sent:** its terms let Google use what it gets and have people read
  it, so it gets public pages only. Files, added text and pages shared by a link (Google Docs,
  Dropbox, unlisted videos, pages that ask search engines to stay away; `net/listed.ts`) stay here,
  and the save's page says so. As long as a video's own page can't be read, it isn't known to be
  public, so it isn't sent either.
- **When Gemini takes no more:** with a free key that's common, because Google turns many requests
  away at busy hours and allows each model only so many a day. So there are several models to ask, one
  after the other (`DEFAULT_MODELS` in `ai/gemini.ts`). One that's overloaded is asked twice and then
  left alone for five minutes, one whose share is used up until Google counts a new day. If none of
  them can help, the save is complete except for its notes: `metadata.enrichment.ai` is `busy`
  (overloaded) or `waiting` (nothing left for today), and `ai_from` says when it's worth asking again.
  From then on they're made when the page is opened, or after the next save. In December 2026 the first
  model allowed 20 requests a day; the ones after it write shorter notes.
- **What gets stored:** better title and description, type (links only; uploads get a
  suggestion you can accept), `metadata.details` (ingredients, address, …), `metadata.insights`
  (summary, takeaways, topics, suggested tags), `metadata.link`, a preview image copied into the
  user's private folder; the longer notes in `item_notes` and readable text in `item_extracts`, both
  readable by their owner alone. Anything you edit is locked and never overwritten by reading again.
- **Statuses:** `pending`, `processing`, `ready`, `partial` (saved, but something couldn't be
  read; the reason is shown), `failed` (temporary problem; "Try again"), `skipped` (notes,
  quotes, or images without AI). Claims are atomic, a fingerprint of the content and model prevents
  reading the same thing twice, and a link saved twice reuses the first item's results.
- **Network safety** (`net/`): http(s) on ports 80/443 only, no credentials in links, every DNS
  answer and every redirect checked against private, loopback, link-local (cloud metadata),
  carrier-grade NAT and other reserved ranges, an overall deadline, a size limit applied after
  decompression, a generic user agent and no cookies.

### AI configuration

AI is optional and off until configured; everything above except the AI notes works without it, and
the app says so instead of showing something that looks like notes. All of these are server-only
(never `NEXT_PUBLIC_`), in `.env.local` locally or in your host's environment settings.
`.env.example` explains what each service costs, keeps and may see.

| Variable            | Purpose                                                                                                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AI_PROVIDER`       | `anthropic`, `gemini`, or `none` to turn AI off. Empty means whichever has a key.                                                                                                             |
| `ANTHROPIC_API_KEY` | Claude API key. On your own computer you can instead run `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)) and set `AI_PROVIDER=anthropic`. |
| `AI_MODEL`          | The Claude model, `claude-opus-5-6` by default (Anthropic keeps what it's sent for 30 days). `claude-haiku-5-5` costs far less for each save.                                                 |
| `GEMINI_API_KEY`    | Google AI Studio key. Has a free tier, on which Google may use and read what it's sent.                                                                                                       |
| `GEMINI_MODEL`      | The only model to ask. Empty means the free ones in turn, starting with `gemini-4-hydrogen` (recommended: any one of them is often overloaded).                                               |
| `GEMINI_PAID`       | `true` for a paid key, which may then also see people's own files and text, and pages shared by a link.                                                                                       |
| `YOUTUBE_API_KEY`   | Optional YouTube Data API v3 key (Google Cloud console): makes reading a video's description, date and length more dependable.                                                                |

**Gemini's free plan, step by step:**

1. Open [Google AI Studio](https://aistudio.google.com/apikey), sign in, accept the terms and create
   an API key. The free plan needs no billing.
2. Add `GEMINI_API_KEY=` followed by the key to `.env.local`, and save the file. `next dev` picks it
   up by itself. A new key can take a minute to work.
3. Open something you saved before and choose "Make AI notes". New saves get theirs by themselves.

How much is free each day depends on the account and is shown at
[aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit). A new day starts at midnight
in California. The free plan isn't allowed for apps used by people in the EEA, Switzerland or the UK.

### Connecting a hosted Supabase project

1. Create a project at supabase.com.
2. In the SQL Editor, run each file in `supabase/migrations/` in order (profiles, library,
   saving, and so on; the file names sort in the right order).
3. Authentication, URL Configuration: set the Site URL to the app URL and add `<app URL>/**` to
   Redirect URLs.
4. Authentication, Emails: paste the templates from `supabase/templates/` (the subjects are in
   `supabase/config.jsonc`). They link to `/auth/confirm`, so they work in any browser.
5. Put the project URL and publishable key in `.env.local` (and in your host's settings).
6. Before launch, set up custom SMTP. The built-in sender only allows a few emails an hour.

## Testing

- `npm test`: unit tests (validation, redirect safety, error messages, formatting).
- `npm run test:integration`: runs against local Supabase. Covers profile creation, Row Level
  Security (no reading or editing other users' data), username uniqueness, storage folder
  isolation and file limits, and the real confirmation and password-reset emails. For the
  library: items invisible to other users and signed-out visitors, owner and timestamps not
  writable, CHECK constraints, search and platform columns, cross-user tag/collection/asset links
  rejected, and private item-asset storage. For saving: allowed file types, sizes and names on
  asset records, write-once files, duplicate lookup by normalized link, and non-http(s) links
  rejected. For automatic details: protected status columns, owner-only extracted text, links to
  private addresses refused, PDF reading, locked fields, AI results stored as suggestions (with a
  test provider in place of a real model), failure and retry, no double processing, reuse of
  results for repeated links, and no access to other users' items. For tags and collections:
  duplicate names and memberships refused, counts, reordering, deleting a tag or collection keeps
  the saves, cover paths limited to the owner's folder, rule validation, smart collections that
  update as items change, search across every field with filters, sorting and pagination, and
  isolation between users for all of it. For recipes and places: rating and date limits, status
  filters and the rating sort, other users and signed-out visitors unable to read or change them
  (locations included), covers limited to the owner's files, and edited details, ratings and
  status surviving reprocessing. For movies, shows, books and games: the dropped status, progress
  limits, genre/author/platform filters, minimum rating and release-year sort, smart-collection
  genres, manual entries, isolation between users, and edited type, details and progress
  surviving reprocessing. For posts: publishing each type, only finished profiles can
  publish, the per-type detail allow-list (no coordinates), the public view's columns, notes,
  tags, collections and saved items never reachable, private edits not leaking, unpublish and
  republish, one post per item, deleting either side, other users and signed-out
  visitors unable to change anything, images readable only while published, private originals
  staying private, and storage folders limited to the owner's own posts. For reviews
  (`reviews.test.ts`): private until shared, a shared one equal to its post whichever is changed,
  taking back and sharing again. For Community (`community.test.ts`): Discover without following
  anyone, its order, what others say about the same thing, and copies without the author's words. For
  the posts, likes and comments: only followed people's published posts, newest first, paging
  without repeats, unpublishing and deleting reflected at once, one like per person even with
  simultaneous requests, likes private and untouchable by others, blank, oversized and
  control-character comments refused, editing and deleting your own, owners removing (but not
  editing) comments, signed-out visitors and unfinished profiles refused, and no ids, emails or
  notes in any public read. For Explore: every type listed, unpublished ones gone at once, paging
  without repeats, real counts, trending and popular order, For you with and without interests,
  follows changing it, topics needing two people, combined filters, search across all three kinds,
  nothing private found by any search, private and empty collections never listed, related
  posts, and the internal functions closed to everyone. For public and private collections
  (`guides.test.ts`, `shared-collections.test.ts`): the owner, another member, a blocked person and a
  visitor before and after each switch, on the profile, at the direct address, in Explore, in search
  and by direct request; what's in it, its order and its address unchanged by switching; private saves
  shown only after their owner said so, and gone at once when they're taken out or put in Trash;
  covers readable only while the collection is public; and two windows changing it at once. For notifications: each event
  reaching the right person once, undo and redo, preferences, reading and clearing, unavailable
  content, and no access for anyone else. For blocking: both directions, on every public route and
  by direct request, and a follow arriving at the same moment. For moderation: reports, limits and
  anonymity, every function closed to non-administrators, restricting and restoring each kind of
  content and accounts, simultaneous decisions, the audit trail, and private items never included.
  For the full audit (`audit.test.ts`): simultaneous edits of one item, background processing next to
  the person's own edits, Trash, tags, limited accounts, whose likes count, and lists that change
  while they're read.
  These tests remove their own reports and audit rows with `docker exec`. The sign-up
  and password-reset emails must link to
  `http://localhost:3001`.

## Design system

- **Tokens** live in `src/app/globals.css`: semantic colors (`canvas`, `surface`, `surface-raised`,
  `ink`, `ink-muted`, `line`, `accent`, `sage`, ...), elevation (`shadow-1..3`), radii
  (`rounded-control/card/panel`), a display type scale (`text-display-sm..xl`), layout sizes and
  motion. Light and dark are tuned separately. Only what floats (menus, dialogs) casts a shadow.
- **One main action:** the solid button on a screen is ink. The terracotta accent is kept for small
  signs: a favorite, a like, something unread.
- **Responsive shell:** from tablets up, a slim sidebar (68px) with the app's five places as icons
  under the mark that leads Home; an icon's name appears beside it on hover and keyboard focus. A phone
  has the same five as tabs at the bottom, with a Save button above them. What's inside a place
  is reached from its own pages, by the type menu on its lists
  (`features/library/components/library-menus.tsx`); favorites, tags, the archive and Trash hold a bit
  of everything and are in the ⋯ menu beside it. The theme is applied before paint, so there's no
  flash.
- **Saved items** are shown as a picture or as paper, whichever they have
  (`features/library/components/library-card.tsx`). A wall suits what's on it (`library/wall.ts`):
  wide pictures for the internet, covers for films and books, upright photos for places and recipes.
- Run `npm run dev` and open `/design-system` to see every component in both themes.

## Speed

- **Pages are ready before they're clicked**, in the finished build. Their frames are made by the
  build (`ensureStatic` in `src/app/(app)/layout.tsx`). After the first page, `KeepReady` gets Home
  and the five places ready, and `ReadyLinks` gets ready what someone points at. Both are in
  `src/components/shell/`.
- **Pages stay for a few minutes.** Functions that read a page's data say `"use cache: private"` and
  `keepForViewer()` (`src/lib/server/viewer-cache.ts`). What they read is kept only in that
  person's own browser, never on the server, so going back and forth doesn't wait again. That goes
  for everything a page shows: with a single read that isn't kept, the whole page is asked for again
  at every visit.
- **Kept pages don't get out of date.** A Server Action that changes something calls
  `viewerDataChanged()`, or `viewerDataOutdated()` when the screen already shows the change. What
  changed elsewhere (the browser extension, another tab or device, notes that are done) is noticed by
  `KeepCurrent`. The development server also keeps a copy for each person, and after a change made
  straight in the database it answers once more with that.
- **Content appears as soon as it's there** with `Arriving` (`src/components/ui/arriving.tsx`).
  React's own `Suspense` leaves a placeholder up for at least 0.3 seconds.
- **Long lists are asked for in parts.** The database gives at most 1,000 rows at a time, and an
  address can name about 200 ids: use `inBatches` (`src/lib/in-batches.ts`).
- **Small reads** from the browser use Route Handlers through `src/lib/own-api.ts`. Server Actions
  run one at a time, so they're only for changes.
- **Development is much slower than the real thing.** Each page is compiled when it's first opened,
  and again after it hasn't been used for a while; nothing is prepared ahead. The small
  "Compiling…" and "Rendering…" badge at the bottom right is Next's own and isn't in the built app.
- The dev server uses webpack because Turbopack once crashed here when Windows ran out of memory.
  Turbopack compiles several times faster: `npx next dev -p 3001`.

## Sample data

Everything in the app is real. Only the design-system page shows made-up examples, and the landing
and sign-in pages show a few illustrated ones from `public/fixtures/`. `src/fixtures/` and the
card components in `src/features/content/` are left over from the first mock-ups; no page uses them.

## Conventions

- **Env vars:** add each one to the schema in `src/lib/env.ts` and to `.env.example`. Never
  commit `.env*` files other than the example. The app uses only the public Supabase key. It never
  needs the secret (service role) key, which must never be added to it.
- **Database changes:** add a new file in `supabase/migrations/`, apply it with
  `npx supabase migration up` (which keeps your local data; `npm run db:reset` starts over with an
  empty database), then run `npm run db:types`.
- **Errors:** throw `new AppError(code, userSafeMessage)` for expected failures. Any other error
  reaches the client only as a generic message. Wrap Route Handlers with `withErrorHandling` so
  every response uses the `{ ok, data | error }` envelope.
- **Styling:** use the semantic tokens (`bg-canvas`, `bg-surface`, `text-ink`, `text-ink-muted`,
  `border-line`, `bg-accent`, `font-display`), not raw colors, so dark mode works automatically.
- **Theme:** light / dark / system, stored in `localStorage` and applied before paint with no
  flash. Use the `dark:` variant only when a token can't express the difference.
