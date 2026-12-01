# Tracker — implementation status

All planned charter phases (**Phase 0, Phase 1, Phase 1b, Phase 2, Phase 3, and Phase 4**) plus persistent Circle storage (`FileSyncStore`) and the offline app-shell service worker (`public/sw.js`) are **implemented and verified** by automated checks.

## Completed Phases

- [x] **Phase 0:** Five-tab shell, local PDF/EPUB/CBZ readers, debounced reading positions, and public-domain fixtures.
- [x] **Phase 1:** Persistent History, More toggles (Incognito & Downloaded-only), Library filter/sort/display persistence, Komga connector, and `shelf-backup.json` export/restore.
- [x] **Phase 1b:** Solo highlights and text notes on EPUB passages (`epub_cfi`) and PDF pages/text (`pdf_page`, `pdf_text`), with Incognito confirmation guard.
- [x] **Phase 2:** Voice notes (<= 30 seconds), downscaled photo notes (max edge 1600 px), OPFS media storage with quota checks, and comic `image_region` pins.
- [x] **Phase 3:** Private Circle sync API (`/v1/*` with fail-closed bearer auth, 10-member cap, Owner/Member/Viewer roles, work sharing, LWW progress, no book uploads) and `/circle` UI, backed by persistent `FileSyncStore`.
- [x] **Phase 4:** Kavita and OPDS connectors, Browse -> Move work migration, live Updates & Upcoming calendar, and offline app-shell service worker (`public/sw.js`).

## Verification Status

Automated verification (`bunx tsc --noEmit`, `bun test` — 25 tests across 7 suites, `bun run lint`, `bun run build`) is green.

Remaining manual checks on physical hardware / external servers:

- [ ] Live browser testing against running Komga, Kavita, and OPDS server instances (CORS + streaming).
- [ ] Live microphone recording (`MediaRecorder`) and physical mid-range Android Chrome PWA install + 60-page CBZ verification.
