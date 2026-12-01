# Shelf

![Bun](https://img.shields.io/badge/Bun-1.4%2B-000000?style=flat-square&logo=bun&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TanStack Start](https://img.shields.io/badge/TanStack_Start-1.168-FF4154?style=flat-square)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Dexie](https://img.shields.io/badge/Dexie-4.4-2563EB?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8.1-646CFF?style=flat-square&logo=vite&logoColor=white)
![Nitro](https://img.shields.io/badge/Nitro-3.0-18181B?style=flat-square)

A private progressive web reader for **your own** comics, ebooks, and PDFs. Shelf follows a familiar five-tab layout (`Library`, `Updates`, `History`, `Browse`, `More`) where **Browse** means local files and personal servers you configure — never a public catalog or content proxy.

> Shelf is a reader for files and servers you configure. We do not host publications. You are responsible for the copies you add.

## Features

- **Local Readers (PDF, EPUB, CBZ):** Open files directly from disk or test immediately with three bundled public-domain fixtures (`public/fixtures/sample.pdf`, `sample.epub`, `sample.cbz`) powered by `pdfjs-dist`, `foliate-js`, and `@zip.js/zip.js`.
- **On-Device Persistence & History:** Reading positions (`pdf_page`, `epub_cfi`, `image_page`) save automatically via Dexie IndexedDB (500 ms debounce). Reading sessions appear in **History** grouped by Today, Yesterday, and Earlier with single-entry delete and clear history.
- **Library Controls & Privacy Toggles:** Search, filter (`Downloaded`, `Unread`, `Started`), sort (`Alphabetical`, `Last read`, `Date added`), and customize grid columns/density. Toggle **Incognito mode** (pauses history and location saves, and guards against silent note creation) and **Downloaded only** in **More**.
- **Annotations & Media Notes:** Highlight passages in EPUBs and PDFs, add PDF page-level notes, pin comic panel regions (`image_region`), record voice notes (up to 30 seconds), and attach photos (automatically downscaled to max 1600 px) stored via OPFS/IndexedDB with storage quota checks.
- **Personal Server Connectors & Move:** Connect directly from the browser to your own **Komga**, **Kavita**, or **OPDS** servers (API keys stay in the local `secrets` store and never transit a Shelf proxy). Migrate works across sources in **Browse -> Move** without losing reading progress or notes.
- **Private Circle Sync:** Create or join an invite-only circle (up to 10 members, `Owner`, `Member`, and `Viewer` roles) under **More -> Circle**, share specific works on the **Series** screen, and sync progress/annotations via `/v1/*` backed by persistent file storage (`FileSyncStore`). The sync server rejects any book file uploads.
- **Backup, Restore & Offline App Shell:** Export and restore `shelf-backup.json` in **Settings** (server API keys are excluded by default), with an app-shell service worker (`public/sw.js`) for offline UI loading.

## Quick Start

Requires [Bun](https://bun.sh):

```sh
bun install
bun run dev
```

Open the URL printed by Vite (typically `http://localhost:5173`).

## Scripts

| Command             | Purpose                                      |
| ------------------- | -------------------------------------------- |
| `bun run dev`       | Start local development server               |
| `bun run build`     | Build client and Nitro SSR production bundle |
| `bun run preview`   | Preview the production build                 |
| `bun test`          | Run automated unit and integration tests     |
| `bunx tsc --noEmit` | Run strict TypeScript typechecking           |
| `bun run lint`      | Run ESLint across the repository             |
| `bun run format`    | Format files with Prettier                   |

## Repository Structure

```text
shelf-ebook-reader-main/
  AGENTS.md                  Living repository map and architectural rules
  README.md                  Project overview and quick start
  TRACKER.md                 Phase completion and verification status
  public/                    Manifest, favicon, public-domain fixtures, sw.js
  scripts/                   Fixture generator script
  src/
    domain/                  Pure TypeScript domain models, locators, format helpers
    db/                      Dexie v4 repositories, OPFS media store, backup/restore
    connectors/              Pure client connectors for Komga, Kavita, and OPDS
    readers/                 PDF, EPUB, CBZ, Komga, and Kavita reader engines
    sync/                    Fail-closed /v1/* Circle sync handler, FileSyncStore, client
    components/shelf/        Five-tab shell, cover cards, filter sheet, media previews
    routes/                  TanStack Router file routes
    server.ts                Server entry mounting /v1/* sync API + TanStack Start SSR
  tests/                     Automated unit and integration test suites (bun:test)
```

## Documentation Index

- Living repository map: [AGENTS.md](AGENTS.md)
- Implementation tracker: [TRACKER.md](TRACKER.md)
- Route conventions: [src/routes/README.md](src/routes/README.md)
- Komga CORS setup guide: [suvadi-dev-pack/suvadi-docs/07_CORS_KOMGA.md](suvadi-dev-pack/suvadi-docs/07_CORS_KOMGA.md)
