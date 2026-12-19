# Keepsake

> Save what you love. Share what matters. Discover what others love.

A free personal memory and social discovery platform. "Keepsake" is a working name, defined once in
`src/config/site.ts`.

## Requirements

- Node.js **22.12+** (see `.nvmrc`)
- npm 10+
- Docker Desktop, for the local Supabase stack (database, auth, storage, test inbox)

## Getting started

```bash
npm install
npm run db:start             # local Supabase in Docker; applies supabase/migrations
cp .env.example .env.local   # set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from db:start output
npm run dev                  # http://localhost:3000
```

Emails sent locally (sign-up confirmation, password reset) never leave your machine. Read them in
the Mailpit inbox at http://127.0.0.1:54324. Supabase Studio is at http://127.0.0.1:54323.

## Scripts

| Command                        | What it does                                                   |
| ------------------------------ | -------------------------------------------------------------- |
| `npm run dev`                  | Start the dev server (Turbopack)                               |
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
- **Zod**: validates env vars now, and later request bodies and forms.
- **Vitest**: fast unit tests for the shared library code.

- **Supabase** (Postgres, Auth, Storage) via `@supabase/ssr`: email/password auth with cookie
  sessions, the `profiles` table, and profile image storage. Schema changes live in
  `supabase/migrations/`.

AI providers and the library backend come in later stages, each when its feature needs it.

## Project structure

```
src/
  app/
    page.tsx                Landing page
    (app)/                  App screens (signed in and onboarded), wrapped in the AppShell
      home/  explore/  map/  profile/ (+ edit/)
      library/              All Saves + one static route per section (favorites, recipes, ...)
      design-system/        Living component reference (development only, 404 in production)
      error.tsx             In-shell error boundary
    (auth)/                 login, signup, forgot-password, update-password
    auth/confirm/route.ts   Landing point for email links and OAuth
    onboarding/             First-run profile setup
    u/[username]/           Public profile (no sign-in needed)
    api/health/route.ts     Liveness endpoint
    error.tsx, global-error.tsx, not-found.tsx, layout.tsx, globals.css (design tokens)
  components/
    ui/                     Primitives: button, input, search-field, menu, dialog, confirm-dialog,
                            tabs, tooltip, badge, avatar, rating, chip, segmented-control,
                            skeleton, empty-state, error-state, toast
    layout/                 PageContainer, PageHeader, SectionHeader, Rail (horizontal scroller)
    shell/                  AppShell, Sidebar, Topbar, mobile header + bottom nav, Save dialog
    theme/  brand/  feedback/
  features/
    content/                Content types + per-type cards (ContentCard), list rows, ContentGrid
    library/                Library sections config + page/toolbar components
    social/                 Profile/collection/activity types, CollectionCard, UserCard,
                            ActivityItem, TasteBoard
    places/                 Map placeholder canvas + place preview card
    auth/                   Auth actions, schemas, route rules, sign-in forms
    profile/                Profile data layer, actions, schemas, editor, image upload
    onboarding/             Onboarding flow
  fixtures/                 DESIGN FIXTURES: fictional sample data (see below)
  config/  lib/ (incl. supabase/ clients)  proxy.ts  instrumentation.ts
supabase/
  migrations/               Database schema, Row Level Security and storage policies
  templates/                Branded auth emails
  config.jsonc              Local stack settings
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
  user's own `<user id>/` folder. JPEG, PNG and WebP only, 5 MB max.
- **Onboarding:** `/onboarding` saves each step to `profiles.onboarding_step` so it resumes, and
  sets `onboarded_at` when finished. App pages send unfinished profiles back to it.

### Connecting a hosted Supabase project

1. Create a project at supabase.com.
2. In the SQL Editor, run `supabase/migrations/20261219000000_profiles.sql`.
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
  isolation and file limits, and the real confirmation and password-reset emails.

## Design system

- **Tokens** live in `src/app/globals.css`: semantic colors (`canvas`, `surface`, `surface-raised`,
  `ink`, `ink-muted`, `line`, `accent`, `sage`, ...), elevation (`shadow-1..3`), radii
  (`rounded-control/card/panel`), a display type scale (`text-display-sm..xl`), layout sizes and
  motion. Light and dark are tuned separately; dark uses highlight borders instead of shadows.
- **Responsive shell:** phone (< 768px) uses a header + bottom tab bar with a central Save
  button; tablet uses an icon rail; desktop uses a full sidebar that collapses to the rail. The
  collapsed state and theme are applied before paint, so there's no layout shift or flash.
- **Content cards** have a treatment per type (article, post, image, video, recipe, place,
  film/series, book, quote, note, product) and work in masonry, grid and list layouts.
- Run `npm run dev` and open `/design-system` to see every component in both themes.

## Sample data

Accounts and profiles are real. The library, feed, map and profile tabs still render **design
fixtures** from `src/fixtures/`: fictional people, places and
titles with generated illustrations. They're labeled in the UI ("Sample data"). Actions that
need a backend (saving, following, favoriting...) show an honest "not available yet" toast
instead of pretending to succeed. Replace fixture imports with real data sources as features land.

## Conventions

- **Env vars:** add each one to the schema in `src/lib/env.ts` and to `.env.example`. Never
  commit `.env*` files other than the example. The app uses only the public Supabase key. It never
  needs the secret (service role) key, which must never be added to it.
- **Database changes:** add a new file in `supabase/migrations/`, run `npm run db:reset`, then
  `npm run db:types`.
- **Errors:** throw `new AppError(code, userSafeMessage)` for expected failures. Any other error
  reaches the client only as a generic message. Wrap Route Handlers with `withErrorHandling` so
  every response uses the `{ ok, data | error }` envelope.
- **Styling:** use the semantic tokens (`bg-canvas`, `bg-surface`, `text-ink`, `text-ink-muted`,
  `border-line`, `bg-accent`, `font-display`), not raw colors, so dark mode works automatically.
- **Theme:** light / dark / system, stored in `localStorage` and applied before paint with no
  flash. Use the `dark:` variant only when a token can't express the difference.
