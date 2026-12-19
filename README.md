# Keepsake

> Save what you love. Share what matters. Discover what others love.

A free personal memory and social discovery platform. "Keepsake" is a working name, defined once in
`src/config/site.ts`.

## Requirements

- Node.js **22.12+** (see `.nvmrc`)
- npm 10+

## Getting started

```bash
npm install
cp .env.example .env.local   # optional for now; defaults work locally
npm run dev                  # http://localhost:3000
```

## Scripts

| Command             | What it does                                            |
| ------------------- | ------------------------------------------------------- |
| `npm run dev`       | Start the dev server (Turbopack)                        |
| `npm run build`     | Production build                                        |
| `npm start`         | Serve the production build                              |
| `npm run typecheck` | Generate route types and run `tsc`                      |
| `npm run lint`      | ESLint (Next.js core-web-vitals + TypeScript rules)     |
| `npm run format`    | Format with Prettier (sorts Tailwind classes)           |
| `npm test`          | Unit tests (Vitest)                                     |
| `npm run check`     | typecheck + lint + format check + tests, run before PRs |

## Stack

- **Next.js 16 (App Router) + React 19 + TypeScript (strict)**: one codebase for UI and server
  (Route Handlers and Server Functions), so we don't need a separate backend yet. Cache Components
  are enabled, so pages are static by default and dynamic only where they opt in.
- **Tailwind CSS 4**: the design tokens live in CSS (`globals.css`) and map straight to utilities.
- **Zod**: validates env vars now, and later request bodies and forms.
- **Vitest**: fast unit tests for the shared library code.

The database, auth, storage and AI providers come in later stages, each when its feature needs it.

## Project structure

```
src/
  app/
    page.tsx                Landing page
    (app)/                  App screens, wrapped in the AppShell (sidebar, top bar, bottom nav)
      home/  explore/  map/  profile/
      library/              All Saves + one static route per section (favorites, recipes, ...)
      design-system/        Living component reference (development only, 404 in production)
      error.tsx             In-shell error boundary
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
  fixtures/                 DESIGN FIXTURES: fictional sample data (see below)
  config/  lib/  instrumentation.ts
scripts/generate-fixtures.mjs   Regenerates the illustrated fixture images in public/fixtures/
```

**Adding a feature:** create `src/features/<name>/` with its own `components/`, `server/`
(data access, actions) and `schemas.ts`. Routes in `src/app` import from features. Shared code
moves to `components/` or `lib/` only once a second feature needs it.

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

Screens currently render **design fixtures** from `src/fixtures/`: fictional people, places and
titles with generated illustrations. They're labeled in the UI ("Sample data"). Actions that
need a backend (saving, following, favoriting...) show an honest "not available yet" toast
instead of pretending to succeed. Replace fixture imports with real data sources as features land.

## Conventions

- **Env vars:** add each one to the schema in `src/lib/env.ts` and to `.env.example`. Never
  commit `.env*` files other than the example. Server secrets will go in a `server-only` module.
- **Errors:** throw `new AppError(code, userSafeMessage)` for expected failures. Any other error
  reaches the client only as a generic message. Wrap Route Handlers with `withErrorHandling` so
  every response uses the `{ ok, data | error }` envelope.
- **Styling:** use the semantic tokens (`bg-canvas`, `bg-surface`, `text-ink`, `text-ink-muted`,
  `border-line`, `bg-accent`, `font-display`), not raw colors, so dark mode works automatically.
- **Theme:** light / dark / system, stored in `localStorage` and applied before paint with no
  flash. Use the `dark:` variant only when a token can't express the difference.
