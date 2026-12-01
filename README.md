# Shelf

A private reader for **your** comics, ebooks, and PDFs. The screens follow Mihon muscle memory. Browse means local files and home servers you configure — not a website catalog.

> Shelf is a reader for files and servers you configure. We do not host publications. You are responsible for the copies you add.

**What you can do today:** open and read local PDF, EPUB, and CBZ files (plus three built-in public-domain samples), resume reading positions, highlight and add text notes on EPUBs and PDFs, track reading history (with Incognito mode), filter/sort your library, connect a private Komga server, and export/restore backups (`shelf-backup.json`).

Developers and agents: read `AGENTS.md` before changing code. Product charter: `suvadi-dev-pack/`.

## Run locally

You need [Bun](https://bun.sh).

```sh
bun install
bun run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

- `bun run lint` — lint
- `bun run format` — format
- `bun run build` — production build
