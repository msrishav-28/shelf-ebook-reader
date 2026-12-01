# Shelf Phase 0 Closure Design

**Date:** 2026-11-30  
**Status:** Approved design; awaiting written-spec review and implementation-plan approval  
**Scope:** Close the remaining Phase 0 reliability, installability, and documentation gates before Phase 1 begins

## 1. Purpose

Phase 0 already provides a working five-tab Shelf application with local PDF, EPUB, and CBZ readers and IndexedDB persistence. This slice closes the accepted Phase 0 gaps without adding Phase 1 features.

The visible product name remains **Shelf**. This slice does not rename the package, database, routes, or historical internal identifiers.

## 2. Current Baseline

The following behavior has been verified in the current repository:

- The five-tab phone and desktop navigation works.
- Local PDF, EPUB, and CBZ files open through the real reader engines.
- Reading locations persist across reloads for all three formats.
- Local imports and public-domain samples are stored in IndexedDB.
- The Library displays ingested works and supports basic search, sorting, density, and column controls.

The following gaps prevent Phase 0 from being fully closed:

- The manifest has no installable icon set and there is no service worker.
- Reading-position writes are debounced but cannot be explicitly flushed, can reject without handling, and can lose the final locator on immediate exit.
- Replacing an existing local work is not atomic and can leave a locator from the old format.
- Concurrent first calls to `getDeviceId()` can race.
- The Library does not update when IndexedDB changes after the initial mount.
- EPUB cleanup is incomplete when opening or initialization fails.
- CBZ location is reported before the image decodes, and neighbor preload failures are unhandled.
- PDF percentage seeking is a no-op.
- Current-state documentation is stale.
- Installability, offline-shell behavior, update prompting, and physical Android stability still require acceptance evidence.

## 3. Scope

### 3.1 PWA foundation

- Add `vite-plugin-pwa` using the charter-approved Workbox approach.
- Keep the existing TanStack Start, Nitro, React, Tailwind, and TypeScript architecture.
- Generate the web app manifest from one source of truth in the PWA configuration.
- Provide installable icons:
  - 192×192 standard icon
  - 512×512 standard icon
  - 512×512 maskable icon with safe-zone padding
  - 180×180 Apple touch icon
- Link the Apple touch icon from the document head and include the standard and maskable icons in the generated manifest.
- Use a simple Shelf-owned mark with no third-party publication, app, or franchise branding.
- Keep the existing manifest colors: background `#121212` and theme `#1A73E8`.
- Register the service worker only in the browser and only in production.
- Use prompt-based updates. A waiting worker must never reload the page automatically.
- Show an accessible, non-blocking update notice with **Update** and **Later** actions.
- Before a user-requested update reloads the page, flush pending reading-position saves.
- Precache only the application shell: generated HTML, JavaScript, CSS, manifest, and local icon assets.
- Do not precache or runtime-cache:
  - `/fixtures/**`
  - imported publication bytes
  - IndexedDB/Blob data
  - remote Komga, Kavita, or OPDS responses
  - any future user-uploaded content
- Use a navigation fallback to the cached Shelf shell so client-side routes can open offline when their code is already cached.
- Remove the hand-maintained `public/manifest.webmanifest` after the generated manifest is verified, so two manifests cannot drift.

### 3.2 Reading-position persistence

- Replace the current fire-and-forget timer with a per-rendition serialized save queue.
- Keep the 500 ms debounce for normal page turns and scrolling.
- Coalesce locators that arrive before a write starts, but serialize writes that arrive while a write is in progress.
- Add an explicit flush operation that:
  - clears pending timers for the requested rendition, or all renditions when no ID is supplied;
  - waits for active writes;
  - persists the latest pending locator;
  - resolves only after the latest locator is stored;
  - rejects with a human-readable error if storage still fails.
- Retain the latest locator after a failed write so a later page turn or explicit flush can retry it.
- Report background save failures once through a caller-provided callback. Do not leave rejected promises unhandled.
- Flush when the reader's visible back control is used. Navigation remains available if the flush fails, but Shelf must show a save-failure message rather than imply success.
- Start a best-effort flush on page hide. A hard browser or operating-system termination cannot be guaranteed to persist an IndexedDB write.
- Make `getDeviceId()` race-safe with a transactional read/create operation on the `meta` table.

### 3.3 Atomic local imports

- Perform existing-work replacement in one read/write Dexie transaction covering `works`, `renditions`, `fileBlobs`, and, when needed, `locations`.
- Replace the primary rendition's blob, metadata, and work title atomically.
- If the replacement changes format, or the stored locator type does not match the replacement rendition kind, delete that rendition's local reading location in the same transaction.
- Preserve the existing stable sample work IDs and the current one-primary-rendition behavior.
- Preserve human-readable storage errors. Do not return success if any part of the transaction fails.

### 3.4 Live Library data

- Load works, renditions, and local locations in a batch rather than issuing sequential per-work queries.
- Subscribe the Library hook to Dexie's live-query facility so imports, replacements, and location changes update the mounted Library without a manual refresh.
- Keep the existing `reload` capability for explicit retry.
- Set `ready` after the first successful load or first reported error.
- Unsubscribe cleanly on unmount and ignore late results after cancellation.

### 3.5 Reader reliability

- **EPUB:** if `open()` or `init()` fails, remove the event listener and element, close an opened book when applicable, and rethrow a human-readable error. Cleanup must be safe for partial initialization.
- **CBZ:** decode a candidate image before swapping it into view. Only then update the page, emit the locator, and emit progress. A decode or extraction failure must preserve the previous page and surface a readable error.
- **CBZ preload:** neighbor preload remains best-effort. A failed preload must release any created object URL and leave the current page unaffected; it must not create an unhandled rejection.
- **CBZ cleanup:** close the archive and revoke all remaining object URLs on destroy.
- **PDF:** implement `seekPercent()` by clamping the percentage to 0–100 and mapping it to the nearest valid page, with 0 selecting the first page and 100 selecting the last page. Continue using `pdf_page` locators.

### 3.6 Security and content boundaries

- Do not weaken the existing Content Security Policy.
- Do not add `unsafe-eval`, broaden `connect-src` to remote servers, or allow publication bytes through a Shelf origin.
- Keep the existing worker, blob, data, and frame allowances required by the readers.
- Do not add server functions, upload endpoints, remote authentication, or a publication proxy in this slice.
- Do not log file contents, reading locations, API keys, or other personal data.

### 3.7 Documentation

After implementation and verification, update:

- `AGENTS.md` with the PWA stack, actual database name/schema, reader behavior, current routes, and Phase 0 closure status.
- `README.md` with the real local-reader feature set, install/run commands, PWA behavior, and Shelf legal line.
- `TRACKER.md` with evidence for each closed gate and the still-pending Phase 1 approval.
- `PHASE_0.md` with the closure result and any external acceptance gate that remains pending.

New or revised user-facing copy uses **Shelf**, not Suvadi. Historical charter documents are not rewritten as part of this slice.

## 4. Non-Goals

This slice does not implement:

- History events or Incognito mode
- Downloaded-only filtering or additional Library filters
- Komga, Kavita, or OPDS connectors
- Backup or restore
- Annotations, media notes, OPFS, sharing, invites, or sync
- Upcoming metadata or Move identity
- A database schema version change
- New product routes
- A visual redesign of the Shelf chrome
- Deployment, publishing, pushing, or creating a git commit

## 5. Data and State Flow

### Reading position

1. A reader emits a locator.
2. The persistence queue stores the latest locator for that rendition and starts or resets the 500 ms timer.
3. When the timer fires, the queue writes the latest locator through `saveLocation()`.
4. Additional locators received during the write remain pending for the next serialized write.
5. Visible back, update reload, or page hide triggers a flush.
6. A successful flush clears the pending locator. A failed flush retains it, reports the error, and allows a later retry.

### Local import or replacement

1. Shelf validates the file type and derives the title.
2. A Dexie transaction reads the target work and primary rendition.
3. The transaction writes the work, rendition, and blob together.
4. If the format or locator kind is incompatible, the transaction also deletes the old local location.
5. The Library's live query receives the committed change and rerenders.
6. A failed transaction leaves the previous work, rendition, blob, and location intact.

### PWA update

1. The browser registers the production service worker after React mounts.
2. A newly downloaded worker enters the waiting state.
3. Shelf displays the update notice without changing the current page.
4. If the user chooses **Later**, the current version remains active.
5. If the user chooses **Update**, Shelf flushes pending location saves and asks the waiting worker to activate. The page reloads only after a successful flush. If the flush fails, Shelf reports the error and leaves the worker waiting so the user can retry; it never reloads automatically.

## 6. Error Handling

- Storage and reader errors shown to people must be short sentences, not stacks.
- Scheduled location writes must never produce an unhandled rejection.
- A failed save must not be represented as successful persistence.
- Failed CBZ preloading is isolated from current-page rendering and cleaned up.
- Failed EPUB initialization must not leave a custom element or listener behind.
- PWA registration failure must not prevent Shelf from running as a normal website.
- Service-worker update failures must not trigger an automatic reload.
- Import transactions must preserve the previous state on failure.

## 7. Verification and Acceptance

### 7.1 Automated checks

All of the following must pass in the implementation session:

- `bunx tsc --noEmit`
- `bun test`
- `bun run lint`
- `bun run build`

The existing untracked `tests/` work and the existing `fake-indexeddb` dependency changes are user work and must be preserved. Any lint formatting fixes must be limited to making those tests conform to the repository configuration.

Add focused automated coverage for:

- location debounce, serialization, retry retention, and flush behavior
- race-safe device ID creation
- incompatible-locator deletion during replacement
- atomic rollback when an import write fails
- PDF percentage-to-page mapping
- batch Library assembly and live updates where the test environment permits

### 7.2 Production-preview browser checks

Against `bun run build` output served locally:

- The manifest is generated with the Shelf name, colors, start URL, standalone display, and required icons.
- A production service worker installs and controls the page.
- Shelf can be installed in a supported desktop browser.
- The cached shell reloads offline and client-side navigation still opens.
- Cache Storage contains app-shell assets but no sample PDF, EPUB, CBZ, imported blob, or remote-server response.
- PDF, EPUB, and CBZ reading still works online.
- Turning to a new location and immediately using visible back persists the new location for all three formats.
- Replacing an existing work with another format removes the incompatible saved locator and opens the replacement from its beginning.
- A mounted Library updates immediately after an import or replacement.
- A corrupted CBZ image reports an error without advancing the saved page.
- PDF percentage seeking reaches the expected first, middle, and last pages.
- No new console errors or CSP violations appear on the golden paths.

### 7.3 Update-prompt check

1. Build and serve a first production version.
2. Build a second version with a visible asset change.
3. Keep the first page open while serving the second build.
4. Confirm the update notice appears and the page does not reload automatically.
5. Choose **Later** and confirm the old page remains usable.
6. Trigger the prompt again, choose **Update**, and confirm the waiting worker activates and the new build loads.
7. Confirm a pending reader location is flushed before the user-requested reload.

### 7.4 CBZ stability gates

- Desktop browser: read and navigate a 20-page CBZ without crashes, missing pages, unhandled rejections, or runaway object URLs.
- Physical mid-range Android device in Chrome: install Shelf, read and navigate a 60-page CBZ, background and reopen the app, and confirm the page and reading position remain stable.
- The Android gate requires real-device evidence. Desktop emulation is not sufficient. If a trustworthy local preview cannot be provided over USB or another approved secure method, the gate remains pending and Phase 0 must not be marked fully signed off.

### 7.5 Documentation check

- Current-state docs match the implemented tree.
- No current user-facing copy introduced by this slice says Suvadi.
- The Shelf legal line reads: “Shelf is a reader for files and servers you configure. We do not host publications. You are responsible for the copies you add.”
- No documentation claims a gate passed without evidence from this implementation session or explicit user confirmation.

## 8. Delivery Boundaries

- Preserve all existing uncommitted user changes.
- Do not deploy, publish, push, or create a commit unless the user separately requests it.
- Do not begin Phase 1 until Phase 0 closure is verified and the Phase 1 implementation plan receives explicit approval.
- If production-preview testing exposes a new architectural issue, stop and revise this specification before expanding scope.

## 9. Acceptance Dependencies

- A physical mid-range Android device and a secure local preview method are required for the final Android gate.
- No other design decisions are unresolved.
