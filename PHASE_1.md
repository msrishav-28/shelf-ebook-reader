# Phase 1 — Library persistence, History, More, Komga, and Backup

Paused after Phase 0 sign-off (2026-09-17). This document specifies the complete Phase 1 deliverable per charter specs (`01_PRODUCT_BRIEF.md`, `02_USER_STORIES.md`, `03_DATA_MODEL.md`, `06_ACCEPTANCE.md`).

Do not code Phase 1 until the client approves this plan.

---

## 1. What a person will be able to do

1. **Persistent History:**
   - Reading any publication automatically creates or updates a `HistoryEvent` in IndexedDB (Dexie).
   - The History screen displays real reading sessions grouped by date (Today, Yesterday, Earlier), with work titles, formats, progress percentages, and timestamps.
   - Users can delete individual history events or clear history.
2. **Incognito Mode (More Tab):**
   - Toggle **Incognito mode** in More.
   - When active, reading sessions do not write to History and do not record updated timestamps.
3. **Downloaded-only Filter (More Tab):**
   - Toggle **Downloaded-only** in More.
   - Filters the Library grid so only locally stored publications (e.g., local CBZ, EPUB, PDF files) appear, hiding remote-only library items.
4. **Library Filtering, Sorting, and Display Sheet:**
   - Filter tab: Filter by unread status, completed status, or local storage.
   - Sort tab: Sort by title, last read, or date added.
   - Display tab: Adjust grid column sizing and badge displays.
5. **Komga Connector (User-Configured Comics Server):**
   - In Browse → Connectors, users can add a private Komga server with Server URL and credentials (API Key or Basic Auth).
   - Credentials are stored strictly in the browser's local Dexie `secrets` table (never logged, never in URLs, never exported in default backup).
   - Test Connection button validates the endpoint and provides a helpful setup guide if CORS needs to be enabled on the Komga server (referencing `07_CORS_KOMGA.md`).
   - Browse Komga libraries and series directly in Suvadi.
   - Read Komga comic chapters in the reader with images streamed directly from the Komga origin (zero proxying).
6. **Backup and Restore (`suvadi-backup.json`):**
   - Export all works, renditions, locations, shelves, and history as a standard `suvadi-backup.json` file.
   - Safe by default: secrets and API keys are strictly excluded from default backups.
   - Import `suvadi-backup.json` to restore libraries and reading progress (< 2 seconds for 50 works).
7. **Updates Empty State:**
   - Polished empty state with authentic kaomoji and caption per Mihon/Shelf UI specification.

---

## 2. What will look different

- **History Screen:** Switches from ephemeral React state to live Dexie-backed rows with real titles, timestamps, and delete/heart actions.
- **Library Screen:** Reacts to the bottom sheet filter/sort controls and More toggles.
- **More Screen:** Toggles (Downloaded-only, Incognito) persist in local storage/Dexie and actively control library filtering and history recording.
- **Browse → Connectors:** Shows real configured servers and an "Add Komga Server" modal with connection test feedback and CORS diagnostics.
- **Settings / Backup:** Working "Export backup" and "Restore backup" controls with file picker and status toast.

---

## 3. What will not change

- **Product Integrity:** User's files and user's servers only. No pirate catalogs, no shadow libraries, no scraping, no publisher proxying.
- **URLs & Navigation:** The 5-tab shell (`/`, `/updates`, `/history`, `/browse`, `/more`, `/settings`, `/series/$workId`, `/reader/$workId`) remains identical.
- **Stack:** Bun, TanStack Start, TanStack Router, React 19, Tailwind CSS v4, Dexie. No Axios, no Next.js, no JSZip.
- **Reader Isolation:** Readers continue to talk to pure location protocols (`pdf_page`, `epub_cfi`, `image_page`) without embedding Dexie directly in reader engines.

---

## 4. Libraries added

- **Zero new external runtime packages needed.**
  - Persistence: Dexie 4.x (already installed; schema v2 adds `history`, `connectors`, `secrets`, `shelves`).
  - Network: Native browser `fetch` for Komga REST calls with explicit CORS handling.
  - Backup: Native browser `Blob` and `FileReader` for JSON export and import.

---

## 5. Honest gaps

- **Komga CORS requirement:** Browsers enforce CORS on cross-origin `fetch` requests. Komga instances running on a separate host/port must allow the Suvadi origin (e.g., `http://localhost:3000`). Suvadi will provide a 1-click test button and the exact `application.yml` CORS snippet from `07_CORS_KOMGA.md`. We will NOT bypass CORS using a backend proxy, as that violates the charter rule against server-side publication proxying.
- **Komga offline caching:** Full offline chapter downloads to OPFS is slated for Phase 2. In Phase 1, Komga reads stream online directly from the server origin.
- **Annotations (Highlights/Notes):** Solo annotations are scheduled for Phase 1b.

---

## 6. How the code is shaped

- `src/domain/`:
  - Add connector, secret, history event, and backup types (`Connector`, `Secret`, `HistoryEvent`, `SuvadiBackup`).
- `src/db/`:
  - Upgrade Dexie schema to v2:
    - `history`: `id, userId, workId, renditionId, at`
    - `connectors`: `id, type, baseUrl, label, secretId`
    - `secrets`: `id, value`
    - `shelves`: `id, name, hidden`
  - Repositories: `historyRepo`, `connectorRepo`, `backupRepo`.
  - Settings store for Incognito and Downloaded-only flags.
- `src/connectors/komga/`:
  - Pure client connector: `testConnection()`, `listSeries()`, `listBooks()`, `getBookPages()`.
  - Zero React, zero Dexie.
- `src/routes/`:
  - `history.tsx`: wire to live Dexie history events.
  - `browse.tsx`: wire Connectors tab to add/view/test Komga servers.
  - `more.tsx` & `settings.tsx`: wire toggles, backup export, and backup import.
  - `index.tsx`: wire Library filter sheet and Downloaded-only filtering.

---

## 7. Click-path that proves done

1. **Verify Typecheck and Build:**
   - `bunx tsc --noEmit` exits with code 0.
   - `bun run build` exits with code 0.
2. **History & Incognito Click-path:**
   - Open Sample PDF, advance to page 2, go back.
   - Open `/history` → verify "Sample PDF" appears under "Today" with correct timestamp and page 2 locator.
   - Click delete icon → verify the entry is removed from history.
   - Go to `/more` → turn **Incognito** ON.
   - Open Sample EPUB, read pages, go back.
   - Open `/history` → verify no history event was created.
   - Turn Incognito OFF.
3. **Downloaded-only Filter Click-path:**
   - In `/more`, turn **Downloaded-only** ON.
   - Open Library → verify only local ingested publications appear.
4. **Backup Export / Restore Click-path:**
   - Go to More → Settings → Backup → click "Export backup".
   - Verify `suvadi-backup.json` downloads.
   - Inspect JSON: verify `works`, `locations`, `history` are present; verify `secrets` are empty/absent.
   - Wipe local IndexedDB / delete a book.
   - Click "Restore backup", pick `suvadi-backup.json`.
   - Verify all works and reading positions are restored in < 2 seconds.
5. **Komga Connector Click-path:**
   - In Browse → Connectors, click "Add Connector" → select Komga.
   - Enter server URL and API key.
   - Click "Test Connection" → verify status indicator (success or descriptive CORS message).
