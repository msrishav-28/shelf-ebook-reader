# AGENTS.md — living map of this repository

This file is the source of truth for **what is in the repo right now**.

Charter docs in `suvadi-dev-pack/` describe the **intended product**. They are not a dump of the current tree. If a charter file and this file disagree about the code, **this file wins**. If they disagree about product rules (no pirate catalogs, no hosting other people’s books, Mihon chrome without Mihon branding), **the charter wins** until a dated note is added here.

When you change routes, stack, persistence, readers, or product behavior, update this file in the same change.

Do not reintroduce Lovable, `@lovable.dev/*`, `.lovable/`, or editor telemetry.

## Which file to open

Start every session here. Then open **one** charter file. Pack index: `suvadi-dev-pack/suvadi-docs/00_README.md`.

| Job                            | Open                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| What exists in the code today  | this file                                                               |
| Unfinished work / resume       | `TRACKER.md`                                                            |
| How to work phase by phase     | `AGENT_HANDOFF.md`                                                      |
| Clone / run / legal line       | `README.md`                                                             |
| What we are allowed to build   | `suvadi-dev-pack/suvadi-docs/01_PRODUCT_BRIEF.md`                       |
| What a screen should look like | `suvadi-dev-pack/SHELF_UI_SPEC.md`                                      |
| Data shape                     | `suvadi-dev-pack/suvadi-docs/03_DATA_MODEL.md`                          |
| Stack / rejected libraries     | `suvadi-dev-pack/SHELF_DEVELOPER_SHEET.md`                              |
| Is this story done?            | `suvadi-dev-pack/suvadi-docs/02_USER_STORIES.md` and `06_ACCEPTANCE.md` |
| Komga CORS for a tester        | `suvadi-dev-pack/suvadi-docs/07_CORS_KOMGA.md`                          |
| Invites / friends server       | `suvadi-dev-pack/suvadi-docs/04_SYNC_API.md` (Phase 3 only)             |
| What URL to code               | this file, §5                                                           |

Do not treat kickoff paths (`/library`, `/work/$workId`, `/read/$renditionId`) as the current tree.

---

## 1. What this product is

Product name: **Shelf** (all user-facing branding standardized on Shelf per 2026-12-01 client decision; historical charter pack `suvadi-dev-pack/` used the former name Suvadi).

Shelf is a private reader for **the user’s own** comics, ebooks, and PDFs. The chrome copies Mihon’s five-tab muscle memory (Library, Updates, History, Browse, More). Browse means **local files and user-configured servers** (Komga, Kavita, OPDS) — not manga websites.

The site does not host publications. Book bytes must never transit a Shelf-operated origin. There is no source catalog, no open sign-up, no Mihon/Tachiyomi name or み glyph.

Legal line (must stay in About and README):

> Shelf is a reader for files and servers you configure. We do not host publications. You are responsible for the copies you add.

---

## 2. What the code actually does today (Phases 0–4 implemented)

This is a **complete five-tab PWA reader with local PDF/EPUB/CBZ readers, Dexie v4 + OPFS persistence, History, Incognito/Downloaded-only toggles, Komga/Kavita/OPDS connectors, solo & media annotations, private Circle sync, Move, and JSON backup/restore**.

A person using the running app can:

- Open five main tabs on phone (bottom nav) and desktop (left rail): Library, Updates, History, Browse, More.
- Open and read real local **PDF**, **EPUB**, and **CBZ** publications via the Browse "Local files" picker or seeded public domain samples.
- Resume reading: locations (`pdf_page`, `epub_cfi`, `image_page`) are persisted in Dexie IndexedDB with debounced writes (500ms) and restored upon reload or clicking "Resume" from Series.
- Highlight passages in EPUB/PDF, pin comic regions (`image_region`), add text notes, ≤30s voice notes, and downscaled (≤1600px) photo notes, with Incognito confirmation.
- Track reading **History** grouped by Today, Yesterday, and Earlier, with single-entry delete and clear history.
- Toggle **Incognito mode** and **Downloaded only** in **More**, persisted in Dexie `meta`.
- Filter, sort, and adjust grid columns/density on Library via the bottom sheet (persisted in `meta`).
- Add, test (with CORS diagnostics), browse, and read from private **Komga**, **Kavita**, and **OPDS** sources in **Browse → Connectors**, and migrate works in **Browse → Move**.
- Create/join a private **Circle** (up to 10 members, Owner/Member/Viewer roles) in **More → Circle**, share works in **Series**, and sync progress/annotations via `/v1/*` with zero book-file uploads.
- Export and restore `shelf-backup.json` in **Settings → Backup** (secrets excluded from default export).
- Hide the five-tab navigation while reading (full-viewport reading experience).

There is **no public source catalog** and **no publication proxying**.

---

## 3. Stack that is actually installed

| Concern         | In this repo                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Language        | TypeScript, `strict` in `tsconfig.json`                                                                    |
| Package manager | **Bun** (`bun.lock`, `bunfig.toml`). Charter freeze says pnpm — do not switch without a decision-log line. |
| App framework   | **TanStack Start** (`@tanstack/react-start` 1.168.x) + **TanStack Router** 1.170.x                         |
| Server cache    | TanStack Query (provider in `__root.tsx`)                                                                  |
| UI              | React 19                                                                                                   |
| Style           | Tailwind CSS v4 (`src/styles.css`), dark-first tokens from `SHELF_UI_SPEC.md`                              |
| Components      | shadcn/ui “new-york” copies under `src/components/ui/`                                                     |
| Icons           | lucide-react                                                                                               |
| Bundler         | Vite 8                                                                                                     |
| Deploy adapter  | Nitro 3 (vite plugin in `vite.config.ts`)                                                                  |
| Persistence     | Dexie 4.4.x (`dexie` IndexedDB schema v4) + OPFS (`shelf-media`), `zod` 3.24.x validation                  |
| Sync store      | `FileSyncStore` (`.data/shelf-sync.json`) for `/v1/*` Circle sync                                          |
| Reader engines  | `pdfjs-dist` 5.x (PDF worker), `foliate-js` 1.0.1 (EPUB), `@zip.js/zip.js` 2.14.x (CBZ)                    |
| PWA             | `public/manifest.webmanifest` + app-shell `public/sw.js`                                                   |
| Tests           | `bun:test` + `fake-indexeddb` 6.2.x (`tests/`)                                                             |
| Lint / format   | ESLint 9 + Prettier                                                                                        |
| Path alias      | `@/*` → `./src/*`                                                                                          |

**Not installed**, per charter phase freeze: pnpm (Bun pinned), Zustand (Dexie is active store), vite-plugin-pwa (custom `public/sw.js` app-shell worker used instead), Vitest, Playwright, Temporal.

**Do not add Next.js, SvelteKit, Axios, JSZip, or a content proxy.** Those are rejected in the charter.

`package.json` name is `shelf`. Scripts: `dev` (`vite dev`), `build`, `build:dev`, `preview`, `lint`, `format`.

---

## 4. Repository layout

```
shelf-ebook-reader-main/
  AGENTS.md                 ← this file (living)
  README.md                 ← human start, stack badges, features, legal line
  TRACKER.md                ← phase completion and verification status
  package.json
  bun.lock
  bunfig.toml
  vite.config.ts
  tsconfig.json
  eslint.config.js
  components.json           ← shadcn config; CSS at src/styles.css
  public/                   ← favicon.ico, robots.txt, manifest.webmanifest, sw.js
    fixtures/               ← public domain sample publications (sample.pdf, sample.epub, sample.cbz)
  scripts/
    generate-fixtures.ts    ← script to regenerate public domain test fixtures
  src/
    router.tsx              ← getRouter(); QueryClient in router context
    start.ts                ← CSRF middleware for server functions + SSR error page
    server.ts               ← server entry; mounts /v1/* Circle sync + TanStack Start SSR
    routeTree.gen.ts        ← generated; never edit
    styles.css              ← Tailwind + design tokens
    domain/                 ← Work, Rendition, Location, Locator, Annotation, Connector types
    db/                     <- Dexie v4 schema, repos, history, settings, backup, media, circle
    connectors/             ← Pure client connectors for Komga, Kavita, and OPDS
    readers/
      pdf/                  ← pdf.js viewer engine with text layer & highlight overlays
      epub/                 ← foliate-js integration with CFI selection & highlights
      images/               ← CBZ, Komga, Kavita viewers + shared comic region overlay
    sync/                   ← Fail-closed /v1/* Circle sync handler, FileSyncStore, client
    lib/                    ← media-processing, open-publication, pick-local-file, shelf-data, error helpers
    components/shelf/       ← product chrome (AppShell, CoverCard, LibraryFilterSheet, AnnotationMediaPreview)
    components/ui/          ← shadcn primitives
    hooks/                  ← use-library.ts, use-mobile.tsx
    routes/                 ← file routes
  tests/                    ← bun:test unit and integration suites
  suvadi-dev-pack/          ← archived product charter
```

---

## 5. Routes (file-based, TanStack Router)

Only files in `src/routes/*.tsx` are routes. Do not create `src/pages/`, `app/`, or `src/routes/_app/`.

The only document shell is `src/routes/__root.tsx`. Keep `<Outlet />`, `<HeadContent />`, and `<Scripts />`.

| File                 | URL               | What it is                                             |
| -------------------- | ----------------- | ------------------------------------------------------ |
| `__root.tsx`         | (shell)           | HTML document, QueryClient, 404, error UI              |
| `index.tsx`          | `/`               | Library grid                                           |
| `updates.tsx`        | `/updates`        | Updates (empty fixture)                                |
| `history.tsx`        | `/history`        | History list                                           |
| `browse.tsx`         | `/browse`         | Sources / Connectors / Move **tabs**, not nested URLs  |
| `more.tsx`           | `/more`           | More                                                   |
| `settings.tsx`       | `/settings`       | Settings labels                                        |
| `upcoming.tsx`       | `/upcoming`       | Calendar                                               |
| `circle.tsx`         | `/circle`         | Private Circle profile, invites, and member management |
| `series.$workId.tsx` | `/series/$workId` | Series                                                 |
| `reader.$workId.tsx` | `/reader/$workId` | Reader chrome; **hides** the five-tab shell            |

Unknown `$workId` values throw `notFound()`.

**Kickoff doc routes that do not exist and must not be assumed:**

- `/library` — Library is `/`
- `/browse/connectors`, `/browse/move` — those are tabs on `/browse`
- `/work/$workId` — actual path is `/series/$workId`
- `/read/$renditionId` — actual path is `/reader/$workId` (work id, not rendition id)

Do not “fix” this by adding duplicate URLs unless product asks. If you add a route, add the screen, nav (if needed), types, and a line in this table.

`src/routeTree.gen.ts` is generated on `bun run dev` / `bun run build`. Do not edit it. It is in `.prettierignore`.

---

## 6. UI architecture

Product chrome lives in `src/components/shelf/`:

- `AppShell.tsx` — five-tab nav (frozen order: Library, Updates, History, Browse, More). Desktop: left rail. Phone: bottom bar + safe area. Also `AppBar`, `Screen`, `IconButton`, `EmptyState`.
- `pieces.tsx` — `Cover`, `CoverCard`, `ListRow`, `SectionLabel`, `DayHeader`. Covers are token gradients + initials, not images.
- `LibraryFilterSheet.tsx` — Filter / Sort / Display bottom sheet.

Reader does **not** wrap `AppShell`.

Tokens are CSS variables in `src/styles.css` (`--background` ≈ `#121212`, `--primary` blue pill, `--badge` unread). Do not hardcode hex in components. Dark first. System UI font. No custom display face except a future wordmark.

**shadcn actually used by product screens:** `sheet`, `tabs`, `switch`.
Everything else under `src/components/ui/` is unused kit. Do not delete it in drive-by cleanup. Do not build new product UI out of random kit components when `components/shelf` already has the pattern.

---

## 7. Data and state

Dexie schema v4 (`src/db/database.ts`, database name `suvadi-shelf`, preserved for existing browser data compatibility):

- `works`: id, sortTitle, updatedAt, createdAt
- `renditions`: id, workId, kind (`local_pdf`, `local_epub`, `local_cbz`, `local_images`, `komga_series`, `kavita_series`, `opds_entry`)
- `locations`: `[renditionId+userId]`, renditionId, updatedAt (500 ms debounced via `scheduleLocationSave` in `src/db/repos.ts`)
- `fileBlobs`: id, blob, fileName, mime
- `meta`: key (`deviceId`, `appSettings`, `libraryView`, non-secret `circleSession`)
- `history`: id, userId, workId, renditionId, at (`src/db/history.ts`, skipped in Incognito)
- `connectors`: id, type, baseUrl, label (`src/db/connectors.ts`)
- `secrets`: id, value (API keys and Circle bearer tokens — never in URLs, logs, or default `shelf-backup.json`)
- `shelves`: id, name, hidden
- `annotations`: id, workId, renditionId, userId, createdAt, deletedAt (`src/db/annotations.ts`)
- `mediaAssets`: id, kind, localPath (`src/db/media.ts`, backed by OPFS `shelf-media/*` with `fileBlobs` fallback)

`src/lib/shelf-data.ts` exports browse navigation definitions (`sources`, `connectors`, `updates`).

---

## 8. Server files (keep; not editor leftovers)

TanStack Start SSR is real in this repo alongside the `/v1/*` Circle sync API:

- `src/start.ts` — `createStart` with error middleware (HTML 500) and **CSRF middleware for server functions**.
- `src/server.ts` — handles `/v1/*` Circle sync requests via `handleSyncRequest()` (`src/sync/handler.ts`) and delegates all other requests to `@tanstack/react-start/server-entry`.
- `src/sync/store.ts` — `FileSyncStore` persists Circle state atomically to `.data/shelf-sync.json` (or `SHELF_SYNC_DB_PATH`).
- `src/lib/error-capture.ts` and `src/lib/error-page.ts` — SSR error recovery and HTML 500 page.

Do **not** add an upload endpoint for EPUB/PDF/CBZ. Do not proxy publication bytes. `/v1/assets` accepts `audio/*` and `image/*` note attachments only.

---

## 9. Vite config

`vite.config.ts` uses the public plugins (not a private editor wrapper):

1. `vite-tsconfig-paths` (the `@/` alias)
2. `@tailwindcss/vite`
3. `tanstackStart()` from `@tanstack/react-start/plugin/vite`
4. `nitro()` from `nitro/vite`
5. `viteReact()` — **must stay after** `tanstackStart()`

Default Vite port (typically 5173). Komga CORS notes assume `http://localhost:5173`.

---

## 10. Charter docs (read these; do not treat them as the file tree)

Canonical pack: `suvadi-dev-pack/`.

| File                                                    | Role                                     |
| ------------------------------------------------------- | ---------------------------------------- |
| `suvadi-dev-pack/suvadi-docs/00_README.md`              | Pack index                               |
| `suvadi-dev-pack/suvadi-docs/01_PRODUCT_BRIEF.md`       | Why it exists, phases, out of scope      |
| `suvadi-dev-pack/suvadi-docs/02_USER_STORIES.md`        | Stories by phase                         |
| `suvadi-dev-pack/suvadi-docs/03_DATA_MODEL.md`          | Entities and locators                    |
| `suvadi-dev-pack/suvadi-docs/04_SYNC_API.md`            | Phase 3 only — do not implement now      |
| `suvadi-dev-pack/suvadi-docs/05_ENGINEERING_KICKOFF.md` | Intended week-1 outcome and module rules |
| `suvadi-dev-pack/suvadi-docs/06_ACCEPTANCE.md`          | QA gates                                 |
| `suvadi-dev-pack/suvadi-docs/07_CORS_KOMGA.md`          | Tester CORS snippet                      |
| `suvadi-dev-pack/SHELF_UI_SPEC.md`                      | Screen-level UI                          |
| `suvadi-dev-pack/SHELF_DEVELOPER_SHEET.md`              | Stack freeze + rejected options          |
| `suvadi-dev-pack/SHELF_PRODUCT_PLAN.md`                 | Review freeze                            |

Root `01_PRODUCT_BRIEF.md` and `05_ENGINEERING_KICKOFF.md` are **pointers** to the pack. Do not fork a third copy.

`src/routes/README.md` describes **this** app’s routes, not a generic starter.

---

## 11. Intended build order (from charter) vs now

| Phase | Charter                                                | Now                                                                |
| ----- | ------------------------------------------------------ | ------------------------------------------------------------------ |
| 0     | Five-tab PWA + real PDF/EPUB/CBZ + Dexie location      | **Implemented & verified** (plus app-shell `public/sw.js`)         |
| 1     | Library persistence, History, More, Komga, backup JSON | **Implemented & verified**                                         |
| 1b    | Solo highlight + text note                             | **Implemented & verified**                                         |
| 2     | Voice/image notes, OPFS                                | **Implemented & verified**                                         |
| 3     | Invites, sync box                                      | **Implemented & verified** (`/v1/*` + `FileSyncStore` + `/circle`) |
| 4     | Kavita, OPDS, Upcoming metadata, Move identity         | **Implemented & verified**                                         |

Module rule from kickoff, when those folders exist:

- `domain/` — no React, Dexie, Vite, connectors
- `db/` — no React, no readers
- `connectors/` — no React; no Dexie (pass repos in)
- `readers/` — no Dexie, no connectors; `open` / `goTo` / `onLocation` / `destroy`

---

## 12. Hard rules for anyone editing this repo

1. Survey the tree (or re-read this file and the files you will touch) before editing.
2. Do not add Lovable packages, `.lovable/`, `window.__lovable*`, or editor error bridges.
3. Do not rewrite git history without explicit user instruction.
4. Do not commit secrets, `.env` with real values, or copyrighted manga/fixtures.
5. Fixtures, when added, must be public-domain or clearly licensed, under `fixtures/` or `public/fixtures/`.
6. No `any` without a one-line reason and a removal condition.
7. Errors shown to humans are sentences, not stacks.
8. Hiding a button is not authorization. There is no auth yet; do not fake it.
9. Do not catch-and-ignore. Do not return fake success IDs.
10. Match existing shelf chrome; do not restyle from scratch.
11. Unused shadcn files are not a license to invent a second design system.
12. After a material change, update **this file** so the next agent is not lying.

---

## 13. How to run

Need Bun, then:

```sh
bun install
bun run dev
```

Lint: `bun run lint`. Format: `bun run format`. Build: `bun run build`.

Click-path: open the dev URL → Library covers → a cover → Resume → tap center to toggle reader chrome → back → History / Browse / More.

---

## 14. Decision log (repo-local)

| Date       | Decision                                                                                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-08-25 | Charter: web PWA, React+Vite+TS, Komga first, no shadow-library connectors (see developer sheet)                                                                                                                  |
| 2026-09-08 | Charter pack renamed product to Suvadi; UI still Shelf                                                                                                                                                            |
| 2026-09-12 | Removed Lovable editor coupling. Vite uses public TanStack Start + Nitro + Tailwind plugins. This file is the living code map. Package name `shelf`. Package manager remains Bun until a freeze change is logged. |
| 2026-09-17 | Phase 0 signed off. Added Dexie v1 schema, PDF.js, foliate-js, and zip.js readers. Stripped in-memory fake catalog.                                                                                               |
| 2026-12-01 | Standardized all user-facing branding on **Shelf** (dropped Suvadi from UI/README/backup filename `shelf-backup.json`).                                                                                           |
| 2026-12-02 | Implemented Phases 1–4 end to end, added `FileSyncStore` persistence and `public/sw.js` offline app-shell caching, removed `legacy-history`, and rebuilt clean commit timeline on `main`.                         |
