# Presentation canvas workspace

The browser app is plain HTML, CSS, and JavaScript modules. Rename the app in `public/studio/model.mjs` (`APP_NAME`).

## Run

- Offline only: serve `public/` with any HTTP static server. For example, `python3 -m http.server 3000 --directory public`. No install or build step is needed for the browser app. Use a trailing slash when serving from a subfolder so relative links resolve. The Home button points one directory up.
- Optional online server: use Node 22+, install dependencies with `pnpm install`, then run `pnpm dev` for local testing or `pnpm start` with environment variables supplied by the host. `PORT` defaults to 3000; `STUDIO_BASE_PATH` can mount the app under a prefix. Vercel can serve `public/` statically with `api/online.mjs` as the server adapter.
- Tests: `pnpm test` runs the Node test suite without using an online service.

## Online access

Connect Neon (`DATABASE_URL`) and a **private** Vercel Blob store (`BLOB_READ_WRITE_TOKEN`). The server expects `public.canvas_studio_copies` with columns `workspace_hash text`, `presentation_id text`, `version integer`, `document jsonb`, `files jsonb`, `backup jsonb`, and `stored_bytes bigint`, keyed by `(workspace_hash, presentation_id)`. The connected project has this schema. Use a separate database and private store for an independent install. Keep database and Blob credentials server-side. An optional dedicated `STUDIO_SIGNING_SECRET` keeps short-lived upload tokens independent of database credential rotation.

The host should restrict access to the entire site and the API. If using a trusted reverse proxy, optionally set `STUDIO_HOST_SECRET` and inject the matching `X-Canvas-Host` header server-side after the proxy has removed any client-supplied copy. The application has no user accounts. An unguessable workspace key lets another device open the same workspace; anyone holding it can read and replace its online copies. Treat the key like a password. The online total is shown after opening or saving to the online workspace, not fetched on startup.

## Scope and limitations

- A JSON export contains presentation data and attachment metadata, not binary files. Download attachments separately. Imports create a new presentation and discard attachment references. Open `?view=1` and choose a JSON file to start the read-only presenter; it does not read or modify the viewer’s library. No share-link publishing service is included.
- Browser storage is origin-local. Clearing site data removes local presentations and attachments. The local data limit is 4 MB and files are up to 100 MB, subject to the browser’s own IndexedDB quota. Online saves are limited to 30 MB total per presentation, including up to 4 MB of JSON, with uploads sent in individually bounded chunks. Online backups keep the prior presentation data but never keep attachments explicitly removed from the latest copy. Replaced or interrupted uploads can leave unused chunks in private storage; a host-operated retention or reconciliation job is recommended in production.
- Attachment removal deletes the local binary if nothing else uses it. Undo restores the attachment reference; it cannot restore a removed binary. If online deletion fails, retry by saving the updated presentation online again.
- No accounts, billing, live collaboration, or slide-file export.
