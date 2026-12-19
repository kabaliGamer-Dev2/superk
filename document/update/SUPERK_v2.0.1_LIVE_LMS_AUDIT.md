# SuperK v2.0.1 — live E-learning Portal audit (19 Dec 2026)

Performed against the real, authenticated Parul elearning portal using the
account the owner supplied. The credentials were used in-memory only: they
were not written to this repository, logs, extension storage, or memory.
Only aggregate content metadata is recorded below.

## Scope

- 4 enrolled classrooms, 23 subjects, **484 content entries** returned by
  `/api/classrooms/<id>/subjects`.
- 475 downloadable entries, 471 unique file URLs (two booklets are shared by
  several subjects), 8 external web links, 1 assignment with no file URL.
- Every file type observed: PDF, PPTX, DOCX, XLSX, MP4.
- 471/471 unique file URLs replied **HTTP 200 + Content-Length** to `HEAD`.

## Root causes found in v2.0.1 as first built

1. **The subjects API is an encrypted envelope, not plain JSON.** The live
   response is `{ response: "<base64url iv>.<ciphertext>", z: 1 }`. The portal
   client decrypts AES-GCM with a client-side passphrase from its bundle, then
   gunzips the plaintext. The old scanner read `j.items` directly, so it saw
   zero API items and fell back to the performance-resource cache (PDFs seen
   so far only). Implemented `decodeSubjectsEnvelope()` in `injected.js`
   with SHA-256(passphrase) → AES-GCM → gzip via `DecompressionStream`.
2. **The live subject breadcrumb is a `span[aria-current="page"]`, not a
   button.** `crumbCandidate()` only collected `button` elements. After
   selecting a subject it found just "Subjects", returned null and could not
   scope the popup/dock to the open subject. It now reads buttons + aria-current
   crumbs and returns the subject name (`4A20_PPFD`, `4A20_AI`, …).
3. **`kind` is not a reliable file-type field.** `kind:"document"` covers PDF,
   PPTX, DOCX and XLSX; a `kind:"pdf"` entry can point to a `.pptx`;
   `downloadable` = PDFs, `presentation` = PPTX. The old code accepted only
   `kind === "pdf"` or a `.pdf` URL and therefore dropped all office files.
   Classification now uses the URL pathname extension and accepts every
   downloadable file type; types remain `pdf, pptx, docx, xlsx, mp4`.
4. **The manifest was missing the live CDN host.** 94 current entries live on
   `edorer-elearning-parul-c5bfac.sgp1.cdn.digitaloceanspaces.com`; 381 are on
   the previously allowed `edorer-parul-elearning.sgp1.digitaloceanspaces.com`.
   Both exact host patterns are now in `host_permissions`.
5. **The generalized pipeline assumed PDFs everywhere.** ZIP/single-download
   filenames were forced to `.pdf`, and validation only accepted `%PDF-`.
   Names now preserve the real extension, `planZipEntries` no longer doubles
   an existing extension, and validation is per type (PDF header, OOXML ZIP
   signature, MP4 `ftyp`, WebM magic; HTML/login pages are still rejected).
6. **Viewer-cache fallback picked up page images.** Generalizing the
   performance-resource regex to the whole CDN admitted a page PNG as an
   extra `Viewer cache` item. It is restricted to document/media extensions;
   API-returned items are 94 for the first classroom again.

## Content shape (all four classrooms)

| API `kind` | Count | Extensions found |
|---|---:|---|
| `document` | 74 | PDF 30, XLSX 6, DOCX 17, PPTX 21 |
| `pdf` | 293 | PDF 292, **PPTX 1** (mislabeled kind) |
| `downloadable` | 95 | PDF 95 |
| `presentation` | 10 | PPTX 10 |
| `video` | 10 | MP4 3, YouTube links 7 |
| `link` | 1 | YouTube link 1 |
| `assignment` | 1 | no URL (refId only) |

Final downloadable total by URL: **PDF 417 · PPTX 32 · DOCX 17 · XLSX 6 · MP4 3
= 475**. Non-file entries intentionally skipped: 8 web links + 1 un-attached
assignment. The UI now says “files” (and shows real extensions) instead of
“PDFs”.

## Size findings / automatic fallback

The live sizes matter now that all file types are included:

- `4A20_DAA`: 19 files, **2019.7 MB** (one 1885.1 MB MP4)
- `4A20_PPFD`: 19 files, **498.6 MB** (one 454.4 MB MP4)
- `303105210_COMA`: 23 files, **245.0 MB** (one 212.8 MB PDF book)

3 of 23 subjects exceed the 150 MB ZIP cap. The validated `HEAD` pre-flight
now identifies that before fetching bytes, and the popup/dock path auto-calls
the existing `PU_DOWNLOAD_MANY` individual-download queue (all files kept).
The byte cap remains the final defense if a HEAD reply is missing or wrong.

## Live extension checks after the fix

- All four classrooms: stored counts **94, 111, 156, 114** (sum 475);
  **missing 0, extra 0** versus the decrypted API file URLs for every
  classroom. `meta.fallback=false`, `meta.error=null`.
- One real `Download all` on **4A20_AI** (27 files, 80,523,605 source bytes):
  Chrome download state `complete`; ZIP 80,529,407 bytes; 27 entries matching
  the storage plan byte-for-byte: **PDF 11, PPTX 7, DOCX 6, XLSX 2, MP4 1**;
  `job.ok=27`, `job.fail=0`. The lightbox screenshot was inspected to confirm
  the dock reads “4A20_AI · 27 files · Download all”.
- The live dock after selecting `4A20_PPFD` reads “4A20_PPFD · 19 files”.
- No console errors or page exceptions were reported in the live run.

## Re-run instructions

The reusable gap tests are:

- `tests/unit/api-envelope.test.js` — real AES-GCM+gzip route, malformed and
  tampered envelope rejection, URL-based classification.
- `tests/unit/crumb.test.js` — live span-based breadcrumb and root state.
- `tests/unit/zip-resilience.test.js` — mixed-type ZIP and signature checks.
- `tests/unit/filenames-edge.test.js` — extension-preserving names.
- `tests/e2e/extension.spec.js` — mock API now returns the **encrypted**
  envelope; the fixture has PPTX/DOCX/XLSX/MP4/PDF and non-file entries; the
  full ZIP is opened and checked.

Do not put the test account password into code, fixtures, or memory.
