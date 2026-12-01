# Instructions for the next agent

This repository is **Shelf** (all user-facing branding standardized on Shelf). Phases 0, 1, 1b, 2, 3, and 4, persistent Circle sync (`FileSyncStore`), and the offline app-shell service worker (`public/sw.js`) are implemented and verified by automated checks (`bunx tsc --noEmit`, `bun test`, `bun run lint`, `bun run build`).

## Before making changes

1. Read `AGENTS.md` first — it is the living map of the repository.
2. Read `TRACKER.md` for current implementation and manual-verification status.
3. Survey the relevant files directly with tools before editing.

## Architectural boundaries

- **Content rule:** User files and user-configured servers only (Komga, Kavita, OPDS). Never add public catalogs or proxy publication bytes through a Shelf origin.
- **Stack:** Bun, TanStack Start, TanStack Router, React 19, Tailwind CSS v4, Dexie v4 + OPFS, Nitro 3. Do not introduce Next.js, Axios, JSZip, or editor telemetry.
- **Module rules:**
  - `src/domain/` — zero React, zero Dexie, zero Vite.
  - `src/db/` — zero React, zero reader engines.
  - `src/connectors/` — zero React, zero Dexie.
  - `src/readers/` — zero Dexie, zero connectors.
- **Secrets & Privacy:** API keys and Circle bearer tokens live only in Dexie `secrets` (never in URLs, logs, or default `shelf-backup.json` exports). Sync tokens are stored server-side as SHA-256 hashes.
- **Service worker (`public/sw.js`):** Caches only same-origin app-shell assets. Never cache `/v1/*` sync API calls or remote Komga/Kavita/OPDS book responses.
- **Consent & Verification:** Speak to the client in plain business outcomes, get an explicit YES before destructive or schema/auth changes, and always run `bunx tsc --noEmit`, `bun test`, `bun run lint`, and `bun run build` after edits.
