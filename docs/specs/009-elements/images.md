# Image element + per-owner gallery

Users can drop an image element on the canvas, upload the bytes, and reuse anything they've previously uploaded from a per-owner gallery. Images live in Cloudflare R2, with a D1 table indexing them. See [Document structure](../006-document/document-structure.md) for the broader element model and [API app](../015-api/api.md) for the API conventions this spec extends.

## Element model

An element kind alongside `ShapeElement` / `TextElement` / `StickyElement` / `ArrowElement` (see [Document structure](../006-document/document-structure.md)). Canonical type in `@livedoc/document` (declared in `src/element-types.ts` with the other boxed elements, re-exported through the package):

```ts
type ImageElement = {
  id: ElementId;
  type: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  // R2 object key for the uploaded bytes. Null when the user has
  // dropped a placeholder but not yet picked an image (the canvas
  // renders the empty-state thumbnail in that case). Once set, the
  // element renders `/api/images/<imageId>` via `<img>`.
  imageId: string | null;
  // Captured from the upload's natural dimensions so the renderer
  // can preserve aspect ratio when the user resizes via a corner
  // handle. Not load-bearing for layout (the element's own
  // width/height drive the box); just kept around for the "reset
  // to natural size" affordance and for the aspect-lock default.
  naturalWidth?: number;
  naturalHeight?: number;
  // Optional alt text (accessibility + future export-to-markdown).
  alt?: string;
  // Creator + licence credit of a picture picked from Image search
  // (image-search.md); absent for uploads.
  credit?: ImageCredit;
  // Inherited from the boxed-element shared fields:
  locked?: boolean;
  opacity?: number;
  link?: ElementLink;
};
```

`ImageElement` is treated as a boxed element by `isBoxed()`, so move / resize / lock / link / format-painter all work without per-kind branches. `supportsColours()` returns false: images don't carry fill / stroke / text colour fields.

Resizing aspect-locks by default (the image's `naturalWidth:naturalHeight` ratio) so the user doesn't accidentally squash the picture. Shift does not break the lock: it only constrains a resize whose lock is off, matching the existing aspect-lock toggle convention. To stretch an image freely, turn its aspect lock off.

## Storage

- **R2 bucket:** `docs-nu-images`. Binding name `IMAGES` in `apps/api/wrangler.toml`. One bucket per environment: production's `docs-nu-images`, and each preview its own `docs-nu-pr-<n>-images` ([Preview deployments](../016-platform/preview-deployments.md)).
- **D1 table:** `images`, created by `apps/api/migrations/0014_images.sql`:
  ```sql
  CREATE TABLE images (
    id              TEXT PRIMARY KEY,           -- R2 object key (uuid v4)
    owner_id        TEXT NOT NULL,
    content_type    TEXT NOT NULL,              -- 'image/png' etc, narrowed at upload
    byte_size       INTEGER NOT NULL,
    width           INTEGER NOT NULL,
    height          INTEGER NOT NULL,
    sha256          TEXT NOT NULL,              -- hex; (owner_id, sha256) is unique
    original_name   TEXT,                       -- optional, surfaces in the gallery
    created_at      INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX images_owner_sha_idx ON images (owner_id, sha256);
  CREATE INDEX images_owner_created_idx ON images (owner_id, created_at DESC);
  ```
  Per-owner sha index drives dedupe: a second upload of the same bytes by the same owner reuses the existing row without touching R2.
- **R2 object lifecycle:** the object key matches `images.id` so the API layer can read+delete without a separate lookup. Object metadata carries `owner_id` and `content_type` so a future garbage collector can verify orphans without joining D1.
- **EXIF stripping on upload.** The api worker walks the JPEG byte stream and drops every APP1 (Exif), APP0 (JFIF metadata blob), APP2 (ICC profile), and COM (comment) marker segment before writing to R2. Strips GPS coordinates, camera serial, original-filename / software fields, and any other identifying metadata a phone may have embedded. Pure byte-level rewrite (no JPEG decode required): the image content stays bit-identical, only the metadata segments are removed. PNG / WebP / GIF aren't currently stripped (they carry less identifying metadata by convention; revisit if a real-world leak shows up).

## Accepted formats and limits

### Format whitelist

| MIME                                     | Verdict | Why                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image/png`                              | ✓       | Canonical for screenshots + UI mocks + anything needing transparency. Universal browser support in `<img>`.                                                                                                                                                                                                                                                                                          |
| `image/jpeg`                             | ✓       | Phone photos + any user export from another tool. Universal browser support in `<img>`. EXIF / JFIF / ICC / comment markers are stripped server-side before R2 write (see [Storage](#storage)) so GPS + camera-serial metadata never leaks to share-link visitors.                                                                                                                                   |
| `image/webp`                             | ✓       | Modern format the user might paste straight from a screenshot tool; ~30 % smaller than PNG / JPEG at the same quality. Supported in every browser LiveDoc targets (Chrome 32+, Firefox 65+, Safari 14+).                                                                                                                                                                                             |
| `image/gif`                              | ✓       | Animated screen recordings + diagrams referencing existing memes / annotations. Renders fine via `<img>`; animation plays automatically. No special handling.                                                                                                                                                                                                                                        |
| `image/svg+xml`                          | ✗       | SVG is XML and can carry inline `<script>`, `foreignObject`, external `<image href>`, and `xlink:href` payloads that bypass `<img>`'s sandbox or fire side-effect network requests. Serving user-uploaded SVG would be an XSS / SSRF surface unless every upload were sanitised server-side, which is out of scope. Rejected with a "convert to PNG and re-upload" hint in the picker error message. |
| `image/avif`                             | ✗       | Best modern compression but Safari support landed only late 2022; a non-trivial subset of share-link visitors still on older Safari would see broken images. Revisit when the support baseline shifts.                                                                                                                                                                                               |
| `image/heic` / `image/heif`              | ✗       | iPhone photo default. No native `<img>` support outside Safari. Rejected with a "save as JPEG and re-upload" hint.                                                                                                                                                                                                                                                                                   |
| `image/bmp` / `image/tiff` / `image/ico` | ✗       | Not canvas-grade; uncompressed BMP can be 50 MB for a screen-sized image. Rejected.                                                                                                                                                                                                                                                                                                                  |

Server-side enforcement: the upload endpoint checks `Content-Type` against the whitelist + sniffs the first ~16 bytes against the expected magic numbers, so a malicious client can't slip an SVG through by lying about its `Content-Type`. Rejected requests return 415 with `{ error: 'unsupported-type', acceptedTypes: [...] }` so the client can rebuild its picker error copy without hardcoding the list.

### Size cap

- **Per-file cap: 10 MB.** Sits comfortably above typical phone JPEGs (2–4 MB) and 4K screenshots (~3–6 MB as PNG), while staying well below the Workers request-body limit (100 MB). Going higher hurts the picker UX (long uploads on slow networks) without serving real diagram content; canvas images render at thumbnail or modest sizes, so an 8K original is wasted bytes.
- **Per-owner soft cap: configurable via two env vars** in the api worker, `IMAGE_MAX_PER_OWNER` and `IMAGE_MAX_BYTES_PER_OWNER` (decimal strings, parsed with `parseInt`). Hosted docs.nu sets them to `100` and `104857600` (100 MB) respectively, through its hosted profile (`apps/api/hosted-vars.json`, sent with every hosted deploy and read back off the live worker, [Deployment](../016-platform/deployment.md) "Hosted profile"). Both are optional: unset, blank, `0`, or non-numeric values read as "no limit", which is the OSS self-host default where the operator runs their own storage budget (see [Open source + distribution](../002-project-scope/open-source-and-business-model.md)). When either cap is exceeded the worker returns 403 with `{ error: "gallery_full", reason: "count" | "bytes", limit, current }` so the client can render an accurate message.
- Enforcement order on POST: `Content-Length` against the per-file cap first (rejects oversize uploads before any D1 round-trip), then an early `X-Image-Sha256` dedupe lookup (returns the existing image without parsing the body when the header matches a row at `(owner, sha)`; only for the owner's own editor or a guest: a [workbench session](../013-workspace/workbench-embeds.md) or an API token skips it and uploads the body, which still dedupes on its real hash, because the shortcut would otherwise hand them the matching gallery row, its id, original name and size, for nothing more than a hash), then per-owner totals against the soft cap (a single grouped `COUNT + SUM(byte_size) WHERE owner_id = ?` query). Only uploads that clear all three actually parse the body and write to R2. The early totals check is a fast path, not the guarantee: the row's `INSERT` repeats both cap checks inside the statement, so uploads racing each other (the [Import image pipeline](../020-import-export/import-image-pipeline.md) sends three at once) cannot together pass a cap. An insert the caps refuse deletes the R2 object it just wrote and answers the same 403 `gallery_full`; in the rare case that the gallery has room again by then (an image was deleted meanwhile) it answers 409 `{ error: "upload_conflict" }` and the client may retry (the [Import image pipeline](../020-import-export/import-image-pipeline.md) retries once).

## API endpoints

Extends the routes in [API app](../015-api/api.md). All JSON except where noted.

| Method | Path                 | Auth          | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------ | -------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/images`        | owner         | List the owner's gallery, newest first. Returns `{ images: ImageSummary[] }` where `ImageSummary = { id, contentType, byteSize, width, height, originalName?, createdAt }`. Drives the "Pick from gallery" tab of the upload modal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| POST   | `/api/images`        | owner         | Body: raw bytes. Headers: `Content-Type: <accepted>`, `Content-Length`, `X-Image-Sha256: <hex>`, `X-Image-Width: <px>`, `X-Image-Height: <px>`, optional `X-Image-Original-Name`. Client computes the sha + reads dimensions before posting. Server checks `(owner_id, sha256)` for an existing row and short-circuits without an R2 write when found. Returns `{ image: ImageSummary, deduped: boolean }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| GET    | `/api/images/:id`    | owner / share | Returns the image bytes. Authorisation checks, in order: (1) image's `owner_id` matches the caller's resolved owner; (2) the query param `?d=<documentId>` is present, the caller has read access to document `d` (owner or a valid X-Share-Code for it), AND one of document `d`'s tabs references image `id` (a tab-scoped visitor's tab only, [Tab-scoped share links](../013-workspace/tab-scoped-share-links.md)), answered by the document's room from its [reference index](#reference-index) without reading a tab body, AND document `d` may serve it: the image's owner owns `d`, or `d` holds a [placement grant](#placement-grants) for it. Otherwise 404 (no existence leak). Response carries `Cache-Control: private, max-age=86400` so each authorised viewer caches their own copy on disk without leaking through a shared CDN. The id stays content-addressed via the sha index so the body itself can't go stale within the cache window. It carries the object's `ETag` too: a browser revalidating its copy after the window passes the same checks and hears `304` with no bytes. Bytes are never served unauthenticated; an attacker can't guess UUIDs out of the gallery. |
| DELETE | `/api/images/:id`    | owner         | Removes the D1 row, then the R2 object (row first, so a failure part-way never leaves a row that dedupe or a read would hand out with no bytes behind it; a failed R2 delete is logged and leaves only unreachable bytes). Returns 200 even if the image is still referenced by an `ImageElement` in some tab (the renderer's broken-image fallback covers that case). Documented as "deletes from gallery; existing references break."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| GET    | `/api/images/by-url` | owner         | A picture of the public web fetched with the guards of [A picture by its address](#a-picture-by-its-address), answered as its bytes for the browser to upload.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| GET    | `/api/images/usage`  | owner         | Inverse index of which of the owner's documents reference each owned image. Returns `{ usage: Record<imageId, { id, name, inVersions? }[]> }`, `inVersions` on a document that no longer shows the image and only [holds it](#what-holds-an-image) for a version. One query over the [reference index](#reference-index)'s pushed sets: the owner's `documents → document_images`, no tab body read and no room asked, each document listed once per image; it trails a save by up to about a minute. Images with no references are omitted from the map (treat a missing key as "unused"). Drives the Explorer Image Gallery's "Used in N documents" badge ([Folders](../013-workspace/folders.md)). Returns `{ usage: {} }` (a 503 to the caller) when the api worker has no R2 binding, so the explorer page renders an empty gallery instead of erroring.                                                                                                                                                                                                                                                                                                                                      |

`ImageSummary` lives in `packages/api-schema/src/index.ts` so the client and server can't drift on the shape.

## A picture by its address

Insert > Image > By URL ([Objects](../034-text-documents/objects.md#inserting)) brings a picture from the public web into
the person's gallery, fetched once by the api and never hot-linked (director, 2026-11-29: specified as a security
surface before it is built). The api only fetches and checks; the browser then uploads the bytes it was answered
through `POST /api/images`, so the gallery's own checks, caps, EXIF stripping and dedupe apply unchanged.

`GET /api/images/by-url?url=<address>` answers the picture's bytes, or a refusal `{ error }`:

- **Where**: only where the deployment sets `IMAGES_BY_URL = "on"` (the hosted profile does); elsewhere `404
not_enabled`, as a spreadsheet's imports are off until `SHEET_IMPORTS` (a self-hosted api may sit on a private
  network the checks alone guard).
- **Who**: an owner (a signed-in person or a guest), as `POST /api/images`; an API token or a workbench session is
  refused `403 forbidden` (D661): By URL is a person's menu item. Without the `IMAGES` bucket it answers
  `503 images_unavailable`, as every `/api/images*` endpoint.
- **The address**: at most 2048 characters (D662); `https:` only (director); no port written but 443; no user name or
  password; else `400 url_refused`.
- **The host**: refused when it is, or resolves to, a loopback, private, link-local, cloud-metadata, shared (CGNAT),
  multicast or reserved address, an IPv6 unique-local, link-local or NAT64 one, or a `localhost` or `.local` name
  (`isBlockedHost`, `apps/api/src/public-fetch.ts`, the guard the link cards and the spreadsheet imports share). The
  name is resolved over DNS over HTTPS before every fetch, and every answer must be public; a name that does not
  resolve is not fetched: `422 host_refused`.
- **Redirects**: followed by hand, at most 3 (D663), each one checked as the first address was (https, its port, its
  host, its resolution): past the cap `422 too_many_redirects`; a hop that fails a check, that check's refusal.
- **Time**: the whole fetch, redirects included, at most 10 seconds (D664): `504 timeout`. A status that is not 2xx:
  `422 fetch_failed`.
- **Size**: read as it streams and stopped past the gallery's per-file cap, 10 MB: `413 file_too_large`, as an upload.
- **What it is**: the server's `Content-Type` must name one of the gallery's types (PNG, JPEG, GIF, WebP), and the first
  bytes must show that same type (`sniffImage`); an SVG, a page, another picture type, or a type and bytes that
  disagree: `415 not_an_image`. The answer carries the bytes' type, never the server's.
- **Sent**: no cookie, no credential and no referrer of the caller; `User-Agent: livedoc-image/1.0 (+https://docs.nu)`
  and `Accept` naming the four types (D665).
- **Rate**: 30 fetches a minute per owner (`IMAGE_URL_RATE_LIMITER`, keyed `image-url:<owner>`) (D666): `429
rate_limited`. A deployment without the binding has no limit, as every limiter.
- **Answered** as `rasterImage` answers a picture: its type, `nosniff`, a policy that runs and loads nothing, and
  `Cache-Control: no-store`; with `X-Image-Original-Name` the address's last path segment, decoded, at most 255
  characters, else `image`.
- **Logged**: `[image-url] refused { reason, host, owner }` for every refusal and failure, `[image-url] fetched { host,
type, bytes, ms, hops }` for each picture; never the whole address, which may carry a token in its query.
- **Its limit**: the name is resolved again by the Worker's own fetch, so a host that answers differently in between
  (DNS rebinding) passes the check alone. A Cloudflare Worker reaches no private network, which is the guard behind it;
  a self-hosted api on a private network relies on the check alone ([Self-hosting](../../operations/self-hosting.md)).

## Frontend wiring

### Palette

The **Image** entry (`tools:image`) in the Palette's **Media** section (see [Canvas and palette](../008-canvas/canvas-and-palette.md)). Like the other draw-capable tools, picking it arms the draw-to-size gesture: a tap drops a default-size `ImageElement` (`imageId: null`) and a drag sizes it. The new image lands selected as its empty placeholder; no picker opens on its own. Its **Select Image** button, or a double-click, opens the picker when the person is ready (below).

### Placeholder rendering

When `imageId === null`, `<ImageElementView>` (`apps/live/components/canvas/ImageElementView.tsx`) renders the app's [empty state](../004-interface-design/empty-states.md) on the canvas (`ImageEmptyFace`): a dashed-border box holding the image glyph in a badge with two soft rings, the heading **No image yet**, the line **Upload one, or pick from your gallery.** and a **Select Image** button. The button opens the image picker modal (below), as a double-click anywhere on the box does; a single click on the box selects it, so it can still be moved and resized, while a press on the button never starts a drag or a selection. A hover lifts the badge and tints the outline (held still under reduced motion).

- **Share roles.** An Editor (the document owner, an edit-role visitor) gets the button, the double-click and the hover tint. A Participant or a Viewer, who cannot change the element, sees the badge and **No image yet** only, with no button, no line and no hover tint.
- **Trimmed to the box.** The face is drawn at its regular empty-state size (a 40 px badge, a 13 px heading, a 12 px line, a 28 px button) and grows with the box up to three times that, filling no more than about three fifths of it so the box still reads as a frame. A box too small for the whole face drops the line, then the heading; one too small for the button shows the badge alone, and for an Editor the badge is then the button (named **Select Image**). A round box (`borderRadius: 'full'`, an avatar) fits its face inside the circle's inscribed square (`imageEmptyLayout`).

- **Inked for its paper, never the chrome.** The placeholder, the broken-image state (**Image unavailable**, rose) and the loading skeleton take the surface of the canvas's paper (`useCanvasSurface`). The app's light or dark appearance plays no part, so a light canvas in dark chrome keeps a light box with dark ink, and a dark canvas in light chrome a dark box with light ink.
- **Dressed in the tab's theme.** On a tab whose theme has colours of its own (an element stroke, or a palette for a multi-colour theme), the empty placeholder looks like part of it: the body is the theme's element fill where that fill's lightness matches the paper, else the theme's accent (its element stroke, else its first palette colour) washed toward the paper (a pale tint on light paper, a deep shade on dark); the dashed outline, the badge and the button are the accent; the heading is the theme's element text (else the accent) and the line a softer shade of it; a hover deepens the outline toward the accent. The Default theme, and any theme without colours, leaves elements uncoloured and so keeps the neutral slate placeholder. The broken state stays rose: it is a warning, not content.
- **Opaque body, AA ink, whatever the theme.** Each state's body is opaque, so the ink's contrast is against the body alone and holds over any page fill, gradient or pattern. Where a theme colour falls short, it is pushed toward contrast keeping its hue, as the page re-inking does (`legibleOn`): lightened on a dark body, darkened on a light one, until the heading, the line and the hover outline reach 4.5:1 and the dashed outline and the accent 3:1; the button's label and the badge's glyph are white, the app's near-black or black, whichever reads best on the accent (always at least 4.5:1). The neutral tones are fixed values per surface (`IMAGE_PLACEHOLDER_TONE`, `IMAGE_BROKEN_TONE`, `IMAGE_SKELETON_BODY`), the themed ones derived by `imagePlaceholderTone` (both in `apps/live/components/canvas/image-placeholder-look.ts`), never Tailwind theme tokens, which the chrome's `.dark` class redefines.
- **Only where the picker opens.** The Select Image button (and the badge as a button) shows only for someone who can pick a picture right now: an Editor, or a Participant who may add content, on a tab that is not locked and outside an embed. Everyone else, a Viewer or anyone on a locked tab, sees the same face with no button, never one that does nothing.
- **In the tab's font.** The face's words are set in the element's font, else the tab's theme font, as its page's text is (the app's sans where neither is set).
- **The broken state is sized to the box.** It shows whenever the picture cannot be drawn: its bytes could not be fetched, or they arrived and will not decode (a truncated `data:` URL, a corrupt upload), never the browser's own broken-image glyph. Its label is a tenth of the box's shorter side, between 10 and 40 canvas px, and the icon twice the label (at least 16 px, at most 40% of the shorter side) (`imagePlaceholderMetrics`). A box too small to hold the label under the icon shows the icon alone and carries the label as its accessible name.
- **Telemetry.** Pressing Select Image tracks `Element / Used / ImagePlaceholder`.

### Shown at the size they are seen

A picture is kept whole in the gallery, and exports draw the original, but the editor shows a copy
no larger than a screen can use (`apps/live/lib/image-display.ts`): at most 2048 px on its longest
side on a phone or tablet (a coarse pointer), 4096 px elsewhere, and 512 px in a gallery tile.
A camera photo or a retina screenshot decodes to 25 to 100 MB of pixels whatever size it is drawn
at, and a phone closes a tab that holds too many, so a slide deck of a dozen screenshots on an
iPhone was closed while moving between its pages.

- **Made once, one at a time.** The copy is made when the picture is first shown, in the browser
  (decoded off the main thread, drawn smaller, saved as JPEG for a JPEG and PNG otherwise, so a
  transparent picture stays transparent), one picture after another so two large decodes never
  overlap. A picture that already fits, a GIF (whose frames a still copy would lose) and a browser
  without `createImageBitmap` show the original.
- **Shared by every view.** The last 24 copies are kept by picture and size, and every view of the
  same copy (an element used twice, a page background and an element) shows it through one URL,
  given back when its last view goes, so the browser decodes it once.
- **Never seen by others.** The copy lives in this browser's memory only; nothing about it is
  uploaded or stored.

### Image picker modal

`apps/live/components/panels/ImagePicker.tsx`, lazy-loaded via `next/dynamic` (matches the other on-demand modals like `ExportTabDialog` and `ShareDialog`). Three-tab modal:

- **Upload tab.** Drag-and-drop zone + file-input fallback. On drop:
  1. Client checks the file's content type + size against the accepted list / cap.
  2. Client reads the file into an `ArrayBuffer`, computes the SHA-256 via `crypto.subtle.digest`, decodes width/height via a transient `<img>` + `URL.createObjectURL`.
  3. POSTs to `/api/images` with the sha + dimensions in headers. If `deduped: true`, the modal flashes "Already in your gallery" and selects the existing image.
  4. The element's `imageId` is set to the returned id; the modal closes.
- **Gallery tab.** Renders `apiListImages()` as a 4-column grid of thumbnails (re-uses `/api/images/:id` with native `<img>` lazy loading). Hovering a tile surfaces a small "Use" button + a trash icon for delete. Clicking a tile sets the element's `imageId` and closes.
- **Search tab.** Searches openly licensed pictures on Openverse and stores the picked one in the gallery, with a creator credit on the element. See [Image search](image-search.md).

The modal also surfaces the soft-cap usage as a tiny bar at the bottom ("3.2 / 100 MB used") so users see the cap before they hit it.

When the picker is opened for an element that already has an attached image, a **Remove from element** action sits in the modal footer. It clears the element's `imageId` (returning the canvas back to the placeholder state) and drops `naturalWidth` / `naturalHeight` so a later "Reset to natural size" doesn't snap to stale dimensions. The gallery copy is untouched; users can re-attach the same image (or a different one) without re-uploading.

### Imported images

Images inside an imported board (an Excalidraw scene's `files`, and the other importers') are
resized in the browser and stored through the same `POST /api/images`, under the same caps, by the
[Import image pipeline](../020-import-export/import-image-pipeline.md). Hitting the per-owner cap
there leaves placeholders and a count, never a failed import.

### Resize behaviour

`naturalWidth` / `naturalHeight` are captured on load so a future "Reset to natural size" affordance can snap back to them — but that menu entry is **not yet wired** (the right-click context menu currently exposes Link / Remove Icon / layer order / Note / Comment only). Aspect lock defaults to true on first paint (the user can explicitly unlock via the Shape accordion's existing aspect-lock toggle, which works on ImageElement the same way it works on shapes).

### Visual export (PNG / SVG / PDF)

The visual tab exporters embed the bitmap so an image / avatar element looks the same in a downloaded file as on the canvas, rather than a dashed placeholder. Because the bytes live behind the authenticated `GET /api/images/<id>` endpoint (a native `<img src>` can't send the owner / share headers), the export **prefetches** each referenced image as a base64 `data:` URL via `apiFetchImageDataUrl` (`apps/live/lib/export-tab-images.ts` → `loadTabImages`), then threads a `imageId → bytes` map into the renderers:

- **SVG** inlines an `<image>` with the data URL (so the downloaded `.svg` stays self-contained), a per-element `clipPath` for the corner radius (a `full`-radius avatar clamps to a circle), and `preserveAspectRatio` mapping `objectFit` (`cover` → `slice`, `contain` → `meet`), over a white backing rect that matches the on-screen white background.
- **PNG / PDF** `ctx.drawImage` the decoded bitmap into the same rounded, clipped box (data URLs are same-origin, so the canvas isn't tainted and the PDF's `getImageData` read still works).

The decision is centralized in `describeBoxedExport` (`packages/document/src/svg-render-describe.ts`, re-exported through `svg-render.ts`), which carries `href` / `objectFit` / `radius` on the image `ExportShape` and takes an optional `resolveImageHref` resolver. A missing / failed image (or any caller that supplies no resolver) keeps the placeholder, so the snapshot degrades gracefully per-image.

### Preview / live image (server-rendered SVG)

The same `renderElementsToSvg` powers the headless snapshot behind the Explorer **preview** thumbnail (`GET /api/documents/:id/thumbnail`) and the public **live image** (`GET /api/share/:code/image.svg`) — both via `getDocumentThumbnailSvg` ([Document SVG snapshots](../006-document/document-snapshots.md), [Live image share link](../013-workspace/live-image-share.md)). That path embeds images too: it runs in the api Worker (no DOM, no fetch-with-auth), so instead of the browser's `apiFetchImageDataUrl` it reads each referenced id that the document [may serve](#placement-grants) straight from the R2 `IMAGES` bucket (key = `imageId`); an id it may not serve keeps the placeholder, base64-encodes the bytes with the object's stored content type, and passes the `resolveImageHref` resolver to the renderer. A per-snapshot **embed budget** (`IMAGE_EMBED_BUDGET_BYTES`, 3 MB raw) bounds how much bitmap is inlined so a photo-heavy document can't produce a multi-megabyte cached thumbnail; images past the budget (or missing from R2) keep the placeholder. The snapshot is cached in R2 and invalidated by `saved_at`, so swapping an element's image (an edit, which bumps `saved_at`) re-renders with the new bytes.

## Self-host degradation

R2 is a Cloudflare-only binding. Self-hosters on alternative runtimes (Node, Bun, other edge providers) won't have it. To keep [Open source + distribution](../002-project-scope/open-source-and-business-model.md)'s self-host promise intact:

- `apps/api/src/types.ts`: `Env.IMAGES` is optional. When unbound, every `/api/images*` endpoint returns 503 with `{ error: 'images_unavailable' }`.
- `apps/live/components/panels/ImagePicker.tsx`: a 503 response surfaces as a friendly "Image uploads aren't enabled on this deployment" notice instead of a generic error.
- The Image palette entry hides entirely when a probe `GET /api/images` returns 503, so self-hosters without R2 don't see a dead-end button.
- A future "S3-compatible storage" adapter can land alongside without changing the schema or the client (the R2 calls are localized to a handful of `env.IMAGES` put / get / delete calls in `apps/api/src/routes/images.ts`, so a Node-fs / S3 alternative could be slotted in from there).

## Reference index

Which images a tab places lives in its `tabs.data` body, and that stays the source of truth. `image_refs` is a projection of it that SQL can query without reading a single tab body, so retention, the usage map and share-visitor image reads scale with the number of references, not with the bytes of every tab in the store.

Where it lives ([Document storage](../006-document/document-storage.md)):

- `image_refs` is in each document's room, written in the same transaction as the tab body it projects.
- D1 keeps `document_images` (`document_id`, `image_id`, `shown`): every image the document [holds](#what-holds-an-image), and whether it shows it now, replaced by the room's outbox when the set changes, so it trails a save by up to about a minute. Its rows cascade from `documents`.
- Retention, the usage map and the placement grants read `document_images`; the byte endpoint also asks the document's room whether its reader sees the image there, so an image placed a moment ago serves at once.

```sql
-- the room's schema (apps/api/src/document-room/document-schema.ts)
CREATE TABLE IF NOT EXISTS image_refs (
  tab_id   TEXT NOT NULL REFERENCES tabs (id) ON DELETE CASCADE,
  image_id TEXT NOT NULL,
  PRIMARY KEY (tab_id, image_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS image_refs_image_idx ON image_refs (image_id);
```

- **What is a reference.** An element in the tab's top-level `elements` array with `type: 'image'` whose `imageId` is a gallery id: a string of 1 to 128 characters that is not a `data:` URI. So is a stored page's picture: a page in the tab's top-level `pages` array whose `background.fill` has `kind: 'image'` and a gallery `imageId`, so the picture outlives Pages mode while the migration can still restore its page ([Migration](../034-text-documents/migration.md#pages-mode-removed)). A placeholder (`imageId: null`) references nothing, and neither does a data URI (an [Offline Mode](../006-document/offline-mode.md) document embeds its bytes that way; it names no gallery row). Undo history and offline copies are not references. One extractor says this, in JavaScript (`apps/api/src/image-refs/extract.ts`): `imageRefIds` over parsed elements and pages, and `imageRefIdsFromData` over a stored body. A body that isn't valid JSON but mentions `"imageId"` counts every id after an `"imageId"` key, so a corrupt tab keeps its images.
- **A live tab's references.** A tab of a [live tab kind](../006-document/kinds-outside-the-canvas.md#live-state) has no body to read: its kind's digest names the gallery images its state places (a text document's: the `image` of each `media` entry a picture or the image watermark holds, [Objects](../034-text-documents/objects.md#where-the-bytes-live)), and the outbox's drain of the tab replaces its `image_refs` rows with them in the digest's batch. An update the room stores that writes gallery media (a text document's `media` entry naming an `image`) also adds that image to the tab's rows at once, add only, before the update is relayed, so a reader who draws the picture the moment it arrives is served its bytes (`placedImages` of the kind, read from the update alone); the drain's replace then corrects the rows to what the state places. Otherwise the index trails such a tab by one drain; retention's age margin covers it.
- **A sheet's references.** A spreadsheet's sheets live in the room's `sheets` table, not in a tab body; an image over cells in a sheet's layout (an object of kind `image` with a gallery `imageId`, [Inserted objects](../029-sheets/inserted-objects.md#images-over-cells)) is a reference of its document. They are indexed in the room's `sheet_image_refs` (`document_id`, `sheet_id`, `image_id`), whose rows cascade from `sheets`, kept apart from `image_refs` because a tab body's replace would delete them. The room's triggers on `sheets` keep them: a sheet inserted with a layout (a new sheet, a file's sheets, a copy, the move) adds its images, every write of a layout replaces its sheet's rows in the same transaction, so no writer can leave them behind, and a sheet deleted or swept takes them by the cascade. A cell holding a picture ([Images in a cell](../029-sheets/inserted-objects.md#images-in-a-cell)) is a reference too, indexed in `sheet_cell_image_refs` (`document_id`, `sheet_id`, `row_id`, `col_id`, `image_id`), cascading from `sheets` and kept by the room's triggers on `sheet_cells`: a cell inserted or updated with a picture input sets its row, one updated or deleted takes it away (default, D633). The room's view `placed_images` reads both with `image_refs` by tab (a sheet's tab), so the room's set of placed images, its push to `document_images` (and so the placement grants) and the byte endpoint's question read both (default, D624).
- **Keyed by tab.** A room's tab is its document's alone (a tab shared with another document is a copy in that document's room, [Tab ↔ document many-to-many](../006-document/tab-document-many-to-many.md)), so the room resolves its document's set through its own `document_tabs`.
- **Cascades from its tab.** The reference goes with its tab row (the foreign key's cascade), so a room never holds a reference whose tab is gone. A room never rebuilds `tabs` with `DROP TABLE`, so the cascade cannot empty the index.
- **No foreign key to `images`.** A reference may name another owner's image or one deleted from its gallery.
- **Maintained in the body's own batch.** Every write of `tabs.data` carries its index statements in the same room batch, one transaction, so the index can't drift from the body:
  - **Replace** (`upsertTab`: the autosave, which the realtime room and the MCP server reach through the tab PUT, and the comment / action routes; `seedTabs`: create, JSON import and Offline Mode's Sync Document): delete the tab's references not in the new set, then insert the new set, ignoring ones already there. A save that changes no image writes no index row.
  - **Copy** (`importDocumentCopy`, Copy to my files) and **the move into a room** ([Moving content into rooms](../006-document/document-storage-move.md), `content-move.ts`): the references come from each copied or moved body through `imageRefIdsFromData`.
  - **Compare-and-swap** (`swapTabData`, the [Q&A board](../012-collaboration/qa-board.md)): add only. The swap can lose to a concurrent save, and a delete would then remove references the winner wrote.
  - **Tab removal** (`deleteTabRow`): the tab's references go by the cascade. **Document removal** (the Explorer delete, a team-library delete, Take Offline, account deletion, the Trash's purge): the room's purge deletes its whole storage, references included, and the D1 `document_images` rows go with the `documents` row.
  - Any new writer of `tabs.data` maintains `image_refs` the same way. A census test fails when SQL writing `tabs` appears outside the known writers.
- **Trash.** A document in the Trash keeps its room and its `document_images` rows, so its images stay held until the purge.
- **No backfill.** Every room indexes its tabs as its content arrives (a create, a copy, the move), so the index is complete from a room's first write; the D1-era `image_refs` and `image_refs_backfill` go with the move.

## What holds an image

Two questions have two answers.

- **Does the document show it?** Its [references](#reference-index) say, and they decide who may fetch it: a picture taken
  out is served to nobody who only reads what the document shows.
- **Does the document hold it?** It does while it shows it, or while something it can bring back does, and that alone
  decides the [retention](#retention-unused-image-cleanup). What it can bring back:
  - a text document's versions, automatic and named
    ([Versions](../034-text-documents/live-editing-and-storage.md#versions));
  - a spreadsheet's history, for its cells and its images over cells ([History](../029-sheets/sheet-store.md#history));
  - a sheet whose tab was deleted, while it is stored ([Deleting a sheet](../029-sheets/sheet-store.md#deleting-a-sheet));
  - the tabs a migration put aside, while its way back is kept
    ([Migration](../034-text-documents/migration.md#the-way-back)).
- **A version says what it holds.** What a version shows never changes, so the room reads it once, from the state that holds
  it, when it next tells D1, and keeps it on the version's row (`holds`), gone with it. A history's images are read from its records.
- **Whatever goes lets go**: a version thinned, a history trimmed, a stored sheet swept or a document purged tells D1 the
  document's images again, so storage follows what can still be shown.
- **Who may read a version sees its pictures.** The byte endpoint serves an image only a version shows to an Editor, and
  on a link to one tab only those of that text document's versions; a Participant and a Viewer are answered `404`.
- **A version that cannot be read** is logged (`version-holds-failed`). The room then takes back nothing it told before, and
  is [asked again](#asking-the-rooms).

### Asking the rooms

A document that has not told D1 everything it holds is **untold**: its room never pushed (`documents.content_summary IS
NULL`), or it has yet to say what its versions hold (`documents.holds_ask_at` is set).

- Each minute up to 25 untold documents that are due are asked by their rooms (`HOLDS_ASK_BATCH`), which queue what they
  owe and answer whether D1 has it all; one that is telling is asked again after two minutes, one that failed after an
  hour (default). Logged `[holds] asked=<n> told=<n> failed=<n>`.
- With none untold the minute costs one indexed read.

## Placement grants

A reference alone does not let a document serve an image. Image ids are random, but anyone who can read a document sees the ids it places, and once they lose that access the id must not keep working because they wrote it into a document of their own. So a document serves an image only when **the image's owner owns the document**, or the document holds a **placement grant** for it.

```sql
-- apps/api/migrations/0075_image_grants.sql
CREATE TABLE image_grants (
  document_id TEXT NOT NULL,
  image_id    TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (document_id, image_id)
) WITHOUT ROWID;
```

- **Granted when the image's owner places it.** Every writer that maintains the [reference index](#reference-index) also writes grants, in the same batch: for each image the new body places, in each document holding the tab, when the image's owner is at that moment a joined member of the document's team or an edit collaborator of it (a `shared_with` row with role `edit` whose link is still live: a visit through a revoked or expired link earns nothing, [Share roles](../013-workspace/share-roles.md#share-links)). The writer's identity is not needed: the rule asks whether the image's owner was entitled to place it there. An image the document's owner owns needs no grant.
- **An owner change grants what the owner placed.** When a document changes owner (a member leaving a team hands their work on; a team document moved into someone's own library; a guest's documents moving to their new account at sign-up, where an image whose bytes the account already holds stays on the guest id), every image its previous owner placed in it is granted to it in the same batch, since those served only by ownership.
- **Kept when the tie ends.** A grant outlives the membership or link that earned it, so a teammate who leaves, or a collaborator whose link is revoked, does not break the pictures they added for everyone else.
- **Carried by a copy.** `copyDocument` (Copy to my files, a tab-scoped copy) grants the new document every image of the copied tabs that the source document may serve. A copy cannot launder an image its source could not serve. The copied tabs' images are those of their bodies as they are copied (below Editor without a hidden layer's, [Who takes a hidden layer](../006-document/layers.md#who-takes-a-hidden-layer)), their live states and their sheets.
- **Carried by a create.** A copy made in the browser (a version's Make a copy, a Duplicate, a comparison) is a new document seeded with its content, which names the documents its pictures come from (`imagesFrom`, at most two). The new document is granted, of the images it was seeded with, those its maker reads in the source (a version's too, for an Editor) and the source may serve. A source the maker cannot read grants nothing, logged `[images] carried from unreadable`; the create stands.
- **Carried by a linked tab.** Adding a tab to another document ([Tab ↔ document many-to-many](../006-document/tab-document-many-to-many.md)) grants the new holder every image the tab places that a document already holding it may serve.
- **Not earned by pasting an id.** Placing another owner's image in a document that owner has no tie to (a pasted element, an imported file) writes no grant, so that document serves the placeholder. To reuse someone else's picture, copy their document or upload the picture.
- **Readers.** The byte endpoint (`GET /api/images/:id?d=`) and the server-rendered snapshots (preview, live image, tab render) apply the rule; both answer it in one indexed query. The image's owner always reads their own image directly.
- **Existing references.** Migration 0075 grants every reference that already crossed owners when it ran (13 document and image pairs in production), so nothing that rendered before stops rendering. It cannot tell an old paste from a legitimate placement, so those keep working.
- **Removal.** Document removal (`documentRemovalStatements`) deletes the document's grants with its references. A document in the Trash keeps them.
- **Refusals log** `[images] not servable by document` with the document and image ids, never an owner id.

## Retention (unused-image cleanup)

Uploaded bytes that no document holds are dead weight in R2 + D1. A daily sweep reclaims them so an abandoned upload (dropped a placeholder, never picked a file; uploaded then deleted the element; tried a few candidates and kept one) doesn't accrue storage forever.

- **Schedule.** Runs on the api worker's daily `0 3 * * *` cron (see [Timeline](../013-workspace/timeline.md) and [Telemetry + public transparency dashboard](../017-telemetry/telemetry.md), which run their own retention sweeps off the same trigger). There is no separate worker or cron entry: the reuse principle puts this sweep alongside the other retention sweeps in `apps/api/src/index.ts`'s `scheduled()` handler, not in a standalone worker that would re-declare the same D1 + R2 bindings.
- **What's eligible.** An image is deleted only when **no** document [holds](#what-holds-an-image) it **and** 30 days have passed since it was uploaded (`images.created_at`) and since something last let go of it (`images.let_go_at`). So an image not placed yet, and one just taken out, which an Undo in an open page or a paste elsewhere brings back, both have 30 days.
- **When it was let go of.** D1 notes the moment itself, as a `document_images` row is deleted, whatever deleted it: a push, a purge, Take Offline. An upload of bytes the gallery already holds starts the 30 days anew.
- **Not before its document has told.** An [untold](#asking-the-rooms) document has an unknown set of images. It can only hold its owner's images and those granted to it, so these wait for it, and everybody else's are swept all the same.
- **Holding is store-wide, not owner-scoped.** An image is held when any `document_images` row names it, shown or not, whoever owns the document: a shared tab ([Tab ↔ document many-to-many](../006-document/tab-document-many-to-many.md)) can place an image inside another owner's document. A purged document's rows went with it. No tab body is read, and no room is asked.
- **Tripwire.** Before deleting, the sweep counts the images past the floor and how many of them are eligible, in one pass. When their share is over **50 %** and more than **20** images, the run is slowed rather than stopped: it deletes at most **1000** images (`IMAGE_SWEEP_TRIPPED_MAX`, one page, one R2 call), the oldest first, and logs `image-sweep-tripwire: <unused> of <old> old images unreferenced; deleting at most 1000, oldest first` with `console.error` on every tripped run. A gap in the index would look exactly like that share, so the cap bounds what a gap could cost to one page a day while the daily error is noticed and the gap fixed.
  - **Why it never deletes zero.** The tripwire used to delete nothing until the ratio fell, but only the sweep brings the ratio down, so once unused images legitimately outnumbered used ones (a large Trash purge, a burst of abandoned guest uploads) it latched: every later run deleted nothing, for ever, and storage only grew. A capped page drains any real backlog over days and cannot latch. Comparing against the previous run's count was the alternative; it needs stored state, and an index gap persists across runs just as a real backlog does, so the second day would proceed uncapped and protect nothing. The cap is the least surprising behaviour: the sweep always makes bounded progress, and an operator who sees the error can stop the cron while investigating.
- **Deletion order.** D1 first, then R2. Each page of at most 1000 ids is deleted from `images` by one statement that re-checks what holds it at the moment of deletion (`DELETE … WHERE id IN (…) AND NOT (held) RETURNING id`), so an image pushed as placed after it was counted survives. Their R2 objects go next, in one call. D1 first because the re-check is only atomic there; if the R2 delete then fails, the objects stay behind with no row (bytes kept, never a broken picture) and the ids are logged with `image sweep: R2 delete failed`. An image placed less than about a minute ago and not yet pushed is still inside the 30-day floor, so the push's lag cannot reap it.
- **Self-host.** A no-op when the worker has no `IMAGES` (R2) binding — a deployment without image storage has nothing to sweep. Matches the rest of this spec's R2-optional degradation.
- **Observability.** Logs `image sweep: deleted N images older than <cutoff>` via `console.log` (visible in `wrangler tail`), the same as the timeline / events sweeps; a zero is the normal case on most days. A thrown sweep logs `image sweep failed`. A failed push of a document's images is the outbox's `[outbox] unit failed id=<id> unit=summary`, retried a minute later.
- **Tested against real SQLite.** The index, its writers, the push and the sweep run against every migration in a real SQLite database (`test-sqlite-d1.ts`, each room's tables beside D1's and the outbox drained before every D1 read), and the extractor is held to one corpus of tab bodies.

## Realtime

Image uploads / deletes don't go through the realtime room. The element's `imageId` change is just another field mutation, carried by the existing `update-element` op + the per-tab autosave (see [API app](../015-api/api.md) realtime model). Other participants pull the bytes lazily on next render. There is no "upload progress" broadcast.

## Undo

Setting or clearing an image is one undoable step. Undo restores the prior `imageId` (which may resolve to a still-live image, a deleted one rendering broken, or `null`). Clearing the image doesn't delete the gallery row — gallery management is a separate gesture in the picker modal.

## Agents

An assistant places the user's own pictures through the MCP and the CLI; it never uploads them.

- **Finding a picture.** `list_images` (MCP, [MCP server §4.5b](../015-api/mcp-server.md#45b-list_images)) and
  `image ls` (CLI, [CLI](../015-api/cli.md)) list the caller's gallery (`GET /api/images`): each image's id, name,
  width, height, size and upload time, newest first, filtered by name. The MCP's `image: true` adds a contact sheet
  of the listed images, so an assistant can tell which screenshot is which without names that say so.
- **Placing it.** An `image` element takes the id as `imageId`, with optional `alt` and `objectFit`, on any write
  that takes elements (`create_document`, `add_tab`, `update_document`, a changeset). Before writing, the MCP checks
  every `imageId` the elements carry against the caller's gallery, in one gallery read for the whole call, and
  refuses one that is not there, naming the element and `list_images` (`imageId "…" on element "hero" is not in
your image gallery: list_images lists the pictures you can place`). That keeps the [placement
  grant](#placement-grants) rule honest: an id read from someone else's document would only draw a placeholder for
  everyone, so it is refused where it was typed rather than discovered later as a dashed box.
- **A placeholder on purpose.** An `image` element without `imageId` is the empty "pick an image" placeholder, which
  the user fills in the editor. An assistant laying out a page before the user has uploaded anything places
  captioned placeholders and says so.
- **Seeing it.** The MCP's preview embeds placed images ([Preview / live
  image](#preview--live-image-server-rendered-svg)), so the assistant's own picture of the page shows the
  screenshot, not a box.
- **Why no upload.** A chat assistant cannot hand an attachment's bytes to a tool, and a fetch from a URL would bring
  server-side requests to arbitrary hosts and pictures the user never chose. Pictures reach the gallery through the
  editor (upload, paste, drop or Image search), where the user chooses them.

## Out of scope

- **EXIF on non-JPEG formats.** PNG / WebP / GIF can technically embed XMP / EXIF chunks too. Only JPEG metadata is stripped, because that's where ~all real-world leaks come from (phone-camera output). Stripping the other formats would require per-format chunk parsers; revisit if a leak case surfaces.
- **Image cropping / rotation.** The picker accepts the file as-is. Resize works via the existing canvas handles.
- **Per-image share links.** The same image can be referenced by multiple documents of the same owner; the document-scoped `GET /api/images/:id?d=<documentId>` read endpoint covers cross-document sharing for visitors holding a share code, without any per-image plumbing.
- **CDN / image-optimisation.** Cloudflare's edge cache (via the `immutable` Cache-Control) is the only transform layer. No on-the-fly resize / format conversion. Future: Cloudflare Image Resizing or a custom transform Worker.
- **External-source image clipboard via `navigator.clipboard.read()`.** The Cmd+V image-paste path listens to the browser's native `paste` event and reads `clipboardData.items`, which is permissionless. The picker modal + drag-drop + the `paste` shortcut (Cmd/Ctrl+V on the canvas, image MIME on the clipboard data routes through `uploadImageFile` and lands as a new image element) are the entry paths today; `navigator.clipboard.read()` (which would let us probe the clipboard on a button click without requiring an actual paste gesture) needs the browser's clipboard-read permission prompt and is not used.
- **External-URL images.** No `imageId === 'https://...'` shape. Every image is internal so the bytes survive an upstream taking the source down + don't leak referrer headers. [Image search](image-search.md) copies a picked picture into the gallery for the same reason.

## Invariants and edge cases

The invariants and edge cases the code and its tests cite by id.

- **E1** SVG, HTML or other bytes declared as PNG: Sniff mismatch, 415 `unsupported_type`.
- **E2** Truncated or malformed JPEG: 415 `malformed_jpeg`; nothing written.
- **E3** Lying `Content-Length`: Body re-checked after read, 413.

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D1** How the migration stamps `created_at`: Retired: the index lives in each room and has no backfill row to stamp
  (default).
- **D2** How often a worker asks whether it's complete: Retired: no backfill, so nothing to ask; the sweep's gate reads
  which documents are untold each run (default).
- **D3** Order of the usage map's document lists: Document name, then id, so the response is deterministic (default).
- **D33** Owner-only route with no resolved owner: 400 via `requireOwner` (default).
- **D661** Who fetches a picture by its address: an owner's own session or guest id, never an API token or a
  workbench session (default).
- **D662** The longest address fetched: 2048 characters, as browsers keep addresses short in practice (default).
- **D663** Redirects a picture's fetch follows: 3 (default); safe range 0 to 5.
- **D664** How long a picture's fetch may take: 10 seconds, the spreadsheet imports' (default); safe range 5 to 30.
- **D665** How the fetch names itself: `livedoc-image/1.0 (+https://docs.nu)` (default).
- **D666** Pictures by address one owner fetches a minute: 30 (default); safe range 10 to 120.
- **D34** Deleting a missing / someone else's image: Missing: 200 `{ ok: true }`; other owner: 403 (default).
- **D35** Cap comparison: Early check: refuse when `count >= limit` or `bytes + Content-Length > limit`; the insert
  repeats both against the stored size (default).
- **D36** Malformed JPEG: 415 `malformed_jpeg`, nothing stored (default).
- **D37** Hash before or after the strip: Dedupe hash over original bytes; `byte_size` is the stored (stripped) size
  (default).
- **D38** Declared width / height: Trusted after a finite-and-positive check; never decoded server-side (default).
- **D40** Size of an image placed from gallery / paste: 240 px on the longer side, natural ratio, at the viewport centre
  (default).
- **D41** Alt text on attach: `alt ?? originalName` (default).
- **D42** Uploads inside an embed: Off: picker, paste and Add image no-op (default).
- **D43** Name of a pasted screenshot: Empty or `image.png` renamed `pasted-<ms>.<ext>` (default).
- **D44** Order when the snapshot budget runs out: Document order, one at a time; a too-big image is skipped, later
  smaller ones may fit (default).
- **D45** Client export fetch policy: Concurrent, no budget, per-image failure keeps the placeholder (default).
- **D46** Blob URL lifetime: Revoked on unmount and on `imageId` change (default).
- **D47** Backdrop behind a bitmap: White in every theme, canvas and export (default).
- **D48** Corner radius and fit: 4 px unless `borderRadius`; `objectFit` `contain` (default).
- **D49** Tap size of a new image: 200 × 150 (default).
- **D142** Account deletion of an image a surviving shared tab of another owner places: The bytes go with the account;
  that element renders broken (default).
- **D624** A sheet's image references: their own room table, `sheet_image_refs`, cascading from `sheets` and kept by
  triggers on its layout, so no writer leaves them behind and a tab body's replace cannot delete them (default).
