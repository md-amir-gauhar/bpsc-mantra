# Magazine Files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins attach PDFs and images to a magazine month; learners read them in the app.

**Architecture:** Browsers upload to and read from Cloudflare R2 with signed links made by the API. Postgres holds one row per file and one reading place per learner and file. The PDF viewer is a lazily loaded page.

**Tech Stack:** Hono, Drizzle, Zod, `aws4fetch`; React, TanStack Query, `pdfjs-dist` (legacy build).

**Spec:** [magazine files design](../specs/2026-12-30-magazine-files-design.md)

## Global Constraints

- Types: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`. Size: 1 byte to 50 MB (`50 * 1024 * 1024`).
- Upload link: 15 minutes, content type signed. Reading link: 1 hour.
- Settings `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` are optional; without all four, adding or opening a file answers 503 "File storage is not set up".
- Database rows are deleted before R2 files; an R2 failure is logged and does not fail the request.
- The viewer and its files stay out of the service worker's precache list.
- No commits unless the owner asks. The owner's databases and running servers are not touched.

## Review Focus

- `finish` sent twice (double click, retry): the second call succeeds and changes nothing. Task 2.
- File names in Hindi or with `/`, `+`, `#`: shown as typed, never part of the R2 key. Task 2.
- `finish` before the file has arrived: 409, the row stays unfinished and can be deleted. Task 2.
- A saved page beyond the end of the PDF: the reader opens the last page. Task 4.
- A damaged or password-protected PDF: the reader shows a message, not a blank page. Task 4.

### Task 1: Tables, limits and storage

**Files:** Modify `packages/db/src/schema.ts`, `packages/shared/src/constants.ts`, `packages/shared/src/schemas.ts`, `apps/api/src/env.ts`, `apps/api/.env.example`, `apps/api/scripts/vercel-setup.mjs`. Create `packages/db/drizzle/0007_magazine_files.sql` (generated), `apps/api/src/lib/storage.ts`, `apps/api/scripts/r2-stand-in.ts`.

**Interfaces produced:**
- `magazineFiles` {id, magazineId, key, name, type, sizeBytes, createdAt, readyAt}; `magazineFileProgress` {ownerId, fileId, page, updatedAt}, primary key (ownerId, fileId). Both cascade.
- `MAGAZINE_FILE_TYPES`, `LIMITS.magazineFileMaxBytes`, `magazineFileSchema` {name 1–200, type, sizeBytes}, `magazinePageSchema` {page 1–10000}.
- `storage.ts`: `uploadLink(key, type): Promise<string>`, `readLink(key): Promise<string>`, `storedFile(key): Promise<{ sizeBytes: number; type: string } | null>`, `removeStored(keys: string[]): Promise<void>`.
- `startR2StandIn(port): Promise<{ files: Map<string, { body: Buffer; type: string }>; close(): void }>` supporting PUT, GET with ranges, HEAD, DELETE and CORS.

- [ ] Add the tables; `pnpm --filter @mantra/db generate --name magazine_files`; the SQL only creates two tables, their keys and indexes.
- [ ] Add the constants, schemas, settings and storage functions; `pnpm typecheck` exits 0.

### Task 2: API

**Files:** Create `apps/api/src/routes/magazine-files.ts`, `apps/api/scripts/magazine-files-test.ts`. Modify `apps/api/src/routes/magazines.ts`, `admin.ts`, `admin-content.ts`, `apps/api/src/lib/magazines.ts`.

**Interfaces produced** (paths from the spec):
- `POST /admin/magazines/:id/files` → 201 `{ file, uploadUrl }`; `POST /admin/files/:id/finish` → `{ file }`; `DELETE /admin/files/:id` → `{ ok: true }`.
- `GET /magazines/:id/files` → `{ files: { id, name, type, sizeBytes, ready, page }[] }`; `GET /magazines/files/:id/link` → `{ file, url }`; `PUT /magazines/files/:id/page` `{ page }` → `{ ok: true }`.
- `fileCount` (ready files) on every magazine summary.

- [ ] Write the test script with one check per line of "Done when" in the spec, plus the first three Review Focus lines.
- [ ] Run it on a fresh database; it fails on the first missing route (404).
- [ ] Implement; it prints `magazine files: all checks passed`. The catalog and admin scripts still pass.

### Task 3: Admin file manager

**Files:** Create `apps/web/src/pages/admin/MagazineFiles.tsx`. Modify `Topics.tsx`, `MagazinesPage.tsx` (delete confirmations), `lib/api.ts`, `lib/types.ts`.

- [ ] `MagazineFiles({ magazineId })` inside the month editor: list, progress, "Not finished", Delete, Add. Checks type and size before uploading. Uploads with `XMLHttpRequest` for progress, then calls finish.
- [ ] Both delete confirmations say the month's files are deleted too, when it has any.

### Task 4: Reader

**Files:** Create `apps/web/src/pages/ReadPage.tsx`, `apps/web/src/components/PdfReader.tsx`. Modify `App.tsx` (`/read/:id`, lazy, full page), `MagazinesPage.tsx` (Read button and list), `vite.config.ts`, `.gitignore`.

- [ ] `PdfReader({ url, page, onPage, onError })` on pdf.js's own `PDFViewer`, with page number and zoom. Copy pdf.js's `cmaps`, `standard_fonts` and `wasm` folders to `public/pdfjs` (gitignored) so scanned and older PDFs display.
- [ ] Images open in the same page. Failures offer **Try again**, which asks for a new link.
- [ ] After a build, the precache list in `dist/sw.js` has no viewer file.

### Task 5: Check everything

- [ ] Typecheck, unit tests, all three API scripts, build.
- [ ] In the running app on a temporary database and the R2 stand-in, desktop and phone size: add, read, leave, return to the same page, delete, damaged PDF.
- [ ] README: settings, Cloudflare steps, test command; remove "PDF ingestion" wording only where it is no longer true.
- [ ] Fresh review of the whole change.
