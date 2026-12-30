# Magazine PDFs and images

Status: approved 30 December 2026.

## Why

Learners practise monthly current affairs questions in the app but have to read the magazine somewhere
else. Admins should be able to attach the magazine to its month, and learners should be able to read it
in the app. Expected size: a few thousand learners.

## Goals

- Admins add and delete PDFs and images on a magazine month.
- Learners read them inside the app, on a phone, and return to the page they left off on.
- Files are private: only signed-in learners get a link, and the link expires.
- Downloads cost nothing extra as the number of learners grows.

## Not included

- Turning a PDF into questions. The stored files could be used for that later.
- Pictures inside questions.
- Pro-only magazines. Every signed-in learner can read everything.
- Offline reading, search inside a PDF, highlights and notes.
- Copy protection. A learner can still save a file and share it.

## Approaches

| Option | Trade-off |
| --- | --- |
| **Cloudflare R2 (chosen)** | No download charges, 10 GB stored free. One more account to manage. |
| Vercel Blob | No new account. Downloads are charged, and the free plan locks for 30 days past 10 GB downloaded. |
| Firebase Storage | Same Google project. Needs the paid plan, and its free amounts only cover US regions. |

## What people see

**Admin**, in Admin → Topics and tests → Monthly magazines → edit a month:

```
Files
  July Current Affairs.pdf      18.2 MB   [Delete]
  Budget chart.png               0.6 MB   [Delete]
  August.pdf        uploading    64%
  [Add PDF or image]
```

- PDF, JPG, PNG and WebP, up to 50 MB each. Anything else is refused before the upload starts.
- To replace a file, add the new one and delete the old one.
- An upload that was interrupted is listed as "Not finished", with Delete. Learners never see it.

**Learner**, in Practice → Current affairs:

- A month with files has a **Read** button. One file opens straight away; several show a short list.
- The reader is a full page: scrolling pages, page number, zoom and back. PDFs reopen at the last page read.
- If a link has expired or the connection drops, the reader says so and offers **Try again**.

## How it works

Files never pass through our API, because Vercel limits request bodies to 4.5 MB by default.

1. The admin's browser sends the file's name, type and size to the API.
2. The API checks them, records the file as unfinished and returns an upload link valid for 15 minutes.
   The link only accepts the declared file type.
3. The browser uploads straight to R2, showing progress.
4. The browser tells the API it has finished. The API asks R2 for the real size and type, and only then marks
   the file ready. If they are wrong, the file is deleted and the upload fails with a clear message.
5. When a learner opens a file, the API checks that they can see that month and returns a link valid for one hour.

### Database (one new migration, `0007`)

- `magazine_files`: id, magazine, R2 key, display name, type, size, created at, ready at (empty until step 4).
- `magazine_file_progress`: learner, file, last page, updated at. One row per learner and file.

Both are deleted with their month. `magazines.pdf_key`, `page_count` and `last_page` exist but are unused. They stay
unused, since they allow only one file per month and one shared page number for all learners.

### API

| Route | Who | Does |
| --- | --- | --- |
| `POST /api/admin/magazines/:id/files` | admin | steps 1 and 2 |
| `POST /api/admin/files/:id/finish` | admin | step 4 |
| `DELETE /api/admin/files/:id` | admin | deletes the file |
| `GET /api/magazines/:id/files` | learner | ready files, with the learner's last page |
| `GET /api/magazines/files/:id/link` | learner | step 5 |
| `PUT /api/magazines/files/:id/page` | learner | saves the last page |

Admins also see unfinished files in the list. Files can only be added to shared months.

### Settings

`R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, in the API only. They are optional: without
them the app works as it does today, and adding a file says that storage is not set up. `vercel-setup.mjs` saves
them for the live site.

### New dependencies

- `aws4fetch` (API): signs R2 links. Used instead of the much larger AWS SDK.
- `pdfjs-dist` (web): shows PDFs. Phone browsers do not reliably show a PDF inside a page, and the built-in viewers
  cannot report the page number. Use its legacy build so older Android phones work.

## Rules that are easy to miss

- **Undoing a CSV upload** deletes a month that upload created once it has no questions. It must keep a month that
  has files.
- **Deleting a month** also deletes its files. Months can be deleted from two pages (Current affairs, and
  Topics and tests); both confirmations must say so. Today they only mention questions.
- **R2 is not part of the database transaction.** Delete the database rows first, then the R2 files. If R2 fails,
  log it: the leftover file has no working link and only takes up space.
- **The installed app downloads every script in advance.** The PDF viewer must be loaded only when a file is opened and
  left out of that list, or every learner downloads it.

## What the owner sets up in Cloudflare

1. Create a Cloudflare account and add R2 (this has a checkout step, even for free use).
2. Create two private buckets with the Asia-Pacific location: `bpsc-mantra` (local) and `bpsc-mantra-live` (live).
3. On each bucket, allow browser access (CORS) from its own site only: the live address, or `http://localhost:5173`.
   Methods GET and PUT; request headers Content-Type and Range; exposed headers Content-Range, Content-Length,
   Accept-Ranges and ETag.
4. Create one **Object Read & Write** key per bucket, limited to that bucket. Keys go in `apps/api/.env` and Vercel,
   never in git or chat.

## Done when

- An automated test, using a stand-in for R2, covers: only admins can add or delete; wrong type and oversized files are
  refused; a file whose real size or type differs is rejected; learners never see unfinished files; page numbers are
  separate per learner; undoing an upload keeps a month with files; deleting a month removes its files.
- Existing typechecks, unit tests, catalog and admin tests, and the build pass.
- With the real development bucket: upload and read an actual magazine, including a Hindi one, on desktop and phone
  sizes. This also confirms that R2 serves PDFs in parts, which its documentation does not spell out for browsers.
- The live site is changed only after a separate go-ahead: run the migration, save the settings, deploy.
