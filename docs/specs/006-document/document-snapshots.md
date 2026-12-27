# Document SVG snapshots

A single cached SVG snapshot per document, used two ways:

1. **Explorer thumbnails** — a small preview on each row of the Recent /
   folder lists so you can recognise a document without opening it.
2. **Live image share** — an `<img>`-able URL ([Live image share link](../013-workspace/live-image-share.md)) that embeds the
   diagram in a README / wiki / doc and stays up to date.

Both render the same artifact through the same DOM-free renderer; they
differ only in how they're authorised and cached.

## Why one artifact, not two

The document list endpoint (`GET /api/documents`) deliberately ships no
element data ([Per-tab storage](per-tab-storage.md)) so listing 100 documents stays cheap. Rendering a
preview per row from element data would re-load exactly what the list
avoids. So previews come from a **pre-rendered SVG**, not from element
data at list time.

The SVG is the one drawing; a list shows a **picture** of it ([Pictures](#pictures)).
A vector is never cheap for being shown small: a browser lays out and paints every element of the board, for a 36 px
box as for a full-size embed, and again whenever anything beside it changes.

## Pictures

What an Explorer surface shows is a bitmap, so a list costs the same however much its documents hold.

- `GET /api/documents/:id/thumbnail?size=small|large` answers a PNG whose longer side is at most 480 px (small) or
  1,600 px (large) (default). Any other value is refused (400). No `size` answers the SVG, as before.
- **A box picks its size by its own width**: small while its width in device pixels fits in 480, else large.
- **A large picture never makes anyone wait**: the small one, when the page has it, stands in its place at once, and
  the large one fades in over it.
- The server draws a picture once for each save and half, with `@livedoc/render-png`, from the half's SVG.
  It is kept in R2 (`thumb/<documentId>/<appearance>/<size>`) with the `saved_at` it was drawn from, and goes wherever
  the document's other snapshots go.
- `X-Thumbnail-Background` carries the drawing's own background, which the box's letterbox wears.

### Where the server leaves it to the browser

The server's renderer has one typeface and reads three picture formats.
Rather than show a wrong picture, or hold up a room in use, the same request is answered with the SVG (`[thumbnail] left to the browser`):

- a text in a character Inter lacks (emoji, Japanese, Arabic), when it would stand 5 px or taller in the picture;
- a photo in a format other than PNG, JPEG or GIF;
- a drawing past 3,000,000 characters, whose elements would not fit in a Worker's memory (13 MB for each million);
- a document saved less than 10 seconds ago (default): its room draws, the same one that carries what people write in
  it, and an open Explorer asks again after every autosave;
- a tab-scoped visitor's tab, which has no snapshot of its own to keep a picture beside.

The browser then draws it **once** into a bitmap of the same size and shows that: one at a time, when the page is idle,
a large one before the small ones.
A browser that cannot draw it shows the SVG itself.

## Render-on-read, cached in R2

The snapshot bytes live in R2 (the existing `IMAGES` bucket, key
`thumb/<documentId>`); a `documents.thumb_rendered_at` column records the
save they were drawn from: the document's `saved_at` as it was read before
the render, never the time the render finished. A save that lands while a
snapshot is drawing is newer than that stamp, so the next read draws again
instead of trusting a picture of the older writing.

On a read of either delivery path:

- **Fresh** (`thumb_rendered_at >= saved_at`): stream the stored R2
  bytes. No render, no element load.
- **Stale** (or never rendered, or the object is missing): render the
  first tab (a Form tab as its form, the picture respondents see on its
  tab's look: `formArt` from `@livedoc/plan-art`, as the MCP preview
  draws it, since a form is not an element) with `renderElementsToSvg` (`@livedoc/document`, the same
  DOM-free renderer the MCP worker uses), write it to R2, stamp
  `thumb_rendered_at` with the save it was drawn from, and return it. Icon elements render their real
  glyph (line art + Technology brand tiles) via the
  `@livedoc/icons/resolve` resolver the worker passes in — see
  [Technology icons](../010-palette/technology-icons.md) "Rendering". Image elements render their real picture: the
  worker reads each upload from R2 and inlines it as a base64 data URL
  through `embedTabImages` (`@livedoc/api-schema`, shared with the
  MCP preview, [MCP server](../015-api/mcp-server.md) §5), in document order under a 3 MB total budget
  so a tab of large photos can't produce a multi-megabyte snapshot. An
  image past the budget, missing from R2, or not a recognised raster
  format keeps its placeholder box.

This is **render-on-read**, not render-on-save, on purpose:

- **Covers every write path.** `saved_at` is bumped by every tab write
  (editor, collaborators, MCP server, API token), and by every card write
  and Sheet write that lands (a board draws its cards and a Sheet its
  cells, which live in their own tables: in the statement each already
  runs on the document row, never moving the time back), so the snapshot
  invalidates uniformly regardless of who edited — no client upload to
  keep in sync.
- **No wasted renders.** A document is only rendered when it has been
  edited _and_ subsequently viewed (in a list or an embed). A document
  nobody opens never costs a render.
- **Cheap steady state.** Once cached, reads are a straight R2 stream
  until the next save.

### Drawn once

Whatever the server draws of a tab, it draws once for each state of what the picture shows, and keeps it until that
changes: the tab `render.svg` answers, a tab-scoped or named tab's live image, a share card, and the file a
spreadsheet or a text document downloads as.

- **Kept where**: in the data centre's cache (the Workers Cache API), in a store of the api Worker's own that no
  request from outside can address. It costs nothing to keep and empties itself, so a picture far larger than its tab
  is never an owner's bytes. A document's room lies in one place, so one copy serves all its readers. The first tab's
  snapshot and card stay in R2 as above: a list of a hundred documents reads them from anywhere, at any time.
- **Until when**: the key names what was drawn from, the tab's revision and its workbook's, and for a picture that
  shows cards or other sheets the document's `saved_at` too. A change makes a new key; nothing is ever cleared. An hour
  without one draws it again (`KEPT_SECONDS`, default), since a sheet's `TODAY()` moves on by itself.
- **For whom**: a reader passes the document's gate on every request, before the store is asked, and `render.svg` is
  answered `no-store`, so no browser or proxy hands it on. The key names what else decides the picture: the whole
  workbook or the one tab a link reaches, the range, the half. A sheet whose functions read cards is drawn for its
  asker alone and never kept.
- Readers who ask while it is being drawn wait for that one drawing.

### A drawing has an end

- A drawing on a server comes to at most `SERVER_DRAWING_MAX_SIZE` (8,000,000 characters, default). A tab of 2,000
  boxes and 2,000 labelled arrows between them draws in 2.2 million.
- It stops **while** it draws: every piece of SVG is written through the `markup` tag, which counts, so one element is
  stopped inside as a thousand are. `apps/api` draws through one door (`drawings/draw-on-server.ts`), and a test holds
  every other file to it.
- That it was too large is kept like a picture, so it is found out once for each change.
- **What is answered**: `render.svg` says 413 `drawing_too_large` in words a person or an agent can act on, and an MCP
  preview says the same in place of its picture. A thumbnail, a live image and a share card show a card that says so,
  since an `<img>` cannot show an error.
- The editor and the CLI's own drawings have no such end: that work is their own computer's.

### Tabs stored in Pages

A first tab stored in Pages snapshots as any tab: its elements on its canvas, never its pages, their backgrounds or an
article's writing, which are read as nothing ([Migration](../034-text-documents/migration.md#pages-mode-removed)). No
page's picture is read for it.

### Spreadsheets

A first tab that is a **spreadsheet's sheet** snapshots as that sheet drawn from its cells, as a sheet is drawn for an
image ([Sheet store](../029-sheets/sheet-store.md) "Previews": `spreadsheetSheetImage` from `@livedoc/plan-art`,
the renderer `render.svg`, the CLI and the MCP previews use): from A1, its charts and pictures over its cells. Its
cells are written by the sheet store, whose landed writes move `saved_at`, so the snapshot follows them, and it is
there before anyone opens the spreadsheet: one made from a file, never opened, has its picture at once. One picture
serves every reader, so its card functions read no one's cards and show `#REF!`; a reader's own render reads them
with their access ([Plan's links](../029-sheets/plan-links.md)). A Plan Sheet tab (a `sheet` tab in a document
with no workbook) is drawn from its elements, as any canvas tab is. A spreadsheet with no cell filled, or whose
picture cannot be had, shows its grid, never the undrawn diagram
([Spreadsheets](../029-sheets/spreadsheet.md#in-the-explorer)).

A first tab that is a **PDF document** snapshots as a white page holding the picture a browser sent of its first
page ([A browser's thumbnail](../035-pdf-documents/live-editing-and-storage.md#a-browsers-thumbnail)): the api
Worker holds no PDF engine yet. With no picture sent it has no snapshot, and that answer is never kept by the
browser (`Cache-Control: no-store`), since a picture can arrive without the document being saved again.

An empty / unparseable first tab yields no snapshot (the endpoints 404
and the row shows its kind's placeholder). Deleting a document clears its R2
object. The freshness column needs no backfill: the first read of each
document renders lazily.

## Delivery path 1 — Explorer thumbnail (owner-authed)

`GET /api/documents/:id/thumbnail?v=<savedAt>`

- Read-gated exactly like `GET /api/documents/:id`: the owner, a joined
  team member, or a valid share-code visitor.
- A native `<img>` can't send auth headers, so the live app fetches this
  through the authenticated client and wraps the bytes in a blob URL
  (the same pattern image elements use, [Image element + per-owner gallery](../009-elements/images.md)). `?v=<savedAt>` busts
  the browser cache when the document changes; the worker ignores it.
  `Cache-Control: private, max-age=86400`.
- One D1 read gates it: `getDocumentThumbMeta` returns the owner, team,
  name, `saved_at` and `thumb_rendered_at` in one query, so a fresh
  snapshot costs that query, the access gate and the R2 read. The full
  document (participant and tab summaries) is never loaded for a preview.
- A stale snapshot is returned as soon as it is rendered; the R2 write
  and the freshness stamp run in the request's `waitUntil`.
- The Explorer row fetches **lazily** (IntersectionObserver): only rows
  scrolled into view fetch, so a long list never fires dozens of
  requests / renders for rows the user never reaches.
- The live app keeps settled thumbnails in a page-wide, least-recently-used
  cache of 200 entries keyed by viewer, document, version, share code and size
  (`lib/thumbnail-cache.ts`). A remount (a view switch, a folder, coming
  back to the Explorer) paints from it at once, and two thumbnails of one
  document share one request. The cache owns each blob URL and revokes it
  on eviction. **A mounted thumbnail's picture is never the one evicted**:
  each thumbnail holds its entry while it is mounted, the cache grows past
  200 to the number held (at most 1,000, `THUMBNAIL_CACHE_HELD_MAX`) and
  shrinks back as they unmount. Evicting a picture still on screen once
  made its box ask for it again, which evicted another: a fetch loop with
  more than 200 previews mounted.
- While the snapshot is on its way the box shows the **loader**: the
  placeholder's three-node sketch in the placeholder's own slate, so it
  never reads as a real preview. It starts as the **still sketch**, the
  finished drawing with a spinner's arc in the first node, held still. Most
  snapshots land within half a second and replace it without the loader
  ever moving.
- A snapshot slower than that sets the loader **drawing**: 500ms after its
  box first comes within 200px of the view, plus a stagger of up to 400ms
  derived from the document id so a loading grid ripples rather than
  starting in step, the still sketch fades out and the 5.4s loop begins.
  The first node traces, the spinner appears and turns inside it, the
  connectors grow and their arrowheads land, the other two nodes trace, a
  dot runs down each connector, and the sketch fades to start over. A
  snapshot that lands first means the drawing never starts.
- In a box narrower than 160 px, a row's or a tile's, the loader is the still sketch throughout (default): nobody sees it
  draw there, and a screenful of drawing loaders held half a processor core while the pictures were on their way.
- Under reduced motion the loader is the still sketch throughout. A
  drawing loader more than 200px from the view holds where it is in its
  loop, and moves on from there once its box comes within 200px: nobody
  sees it in between, and a long list draws rows past the view's edge.
- Loader to snapshot is a **crossfade**, never a cut: the image stays
  hidden until the browser has decoded it, then fades and settles in
  (`duration-long`) while the loader fades out, and the box eases into the
  document's background colour. A snapshot already cached when the
  thumbnail mounts paints at once, with no loader. The box never changes
  size.
- **An empty document is never asked for.** Every document list carries
  `empty` per document (`DocumentSummary`, `SharedWithItem`): true when its
  first tab has nothing to draw (no element and no form: `drawnCount` in
  `@livedoc/document`), or it has no tab. Such a row shows the still,
  dashed sketch at once, captioned "Nothing drawn yet" where there is room,
  and makes no request, so an Explorer of new or blank documents fires no
  404s. The list knows without reading any tab body: each tab row keeps its
  drawn count (`tabs.element_count`: its elements, plus one for a form), and a list reads the first tab's
  count (a tab-scoped share reads its own tab's). Every tab write binds the
  count in the same statement, from the tab the api already holds parsed;
  a copy carries its source's. A count not known (`null`) reads as not
  empty, so the row asks as before. The editor's own row follows its saves:
  after an autosave it says `empty` from the first tab when that tab is
  loaded, and keeps what the list said when it is not. A Form tab stored
  before its form counted keeps a count of 0 until its next write (any
  builder edit), which stamps it afresh; no migration reads the bodies.
- **The count is filled lazily, never by a bulk backfill.** The migration
  only adds the column. A tab stored before it starts unknown and gets its
  count from its next write, or from the thumbnail route: having parsed the
  body to render it, the route stamps a still-unknown count (in the
  request's `waitUntil`, best effort, never overwriting a known count). An
  old empty document is therefore asked for at most once. A deploy without
  the R2 binding renders no snapshot, so there its counts fill from writes only.
- **Why no trigger and no backfill** (measured with SQLite, D1's engine,
  sync off to isolate the work itself):

  | Tab body | Save, no count | Save, bound count | Save, trigger re-parse |
  | -------- | -------------- | ----------------- | ---------------------- |
  | 10 KB    | 0.005 ms       | 0.005 ms          | 0.015 ms               |
  | 500 KB   | 0.09 ms        | 0.05-0.10 ms      | 0.9-3.1 ms             |
  | 2 MB     | 0.8-0.9 ms     | 0.6-0.7 ms        | 7.9-8.1 ms             |

  A trigger re-parses the body and rewrites the row a second time, about
  ten times the cost of a 2 MB autosave, on the hot path (one save about
  every 600 ms per active editor). A one-statement backfill parses at about
  480 MB/s locally (250 tabs of 2 MB in 1.0 s), so a full 10 GB D1
  database needs over 20 s even before D1's replicated writes, against
  D1's 30 s query limit and its guidance that a statement touching
  hundreds of MB exceeds execution limits. Adding the column alone takes
  under 5 ms on the same 500 MB table.- Degrades gracefully otherwise: no R2 binding or no access → 404 → the row
  shows the still, dashed sketch, captioned "Nothing drawn yet" where there
  is room. The no-snapshot 404 (past the access gate)
  carries the same `private, max-age=86400` as the image, because it is
  version-keyed too; an access-denied 404 carries no cache header.

### In the viewer's half

A thumbnail is the tab as the person looking at it would see it on opening it
([Light and dark halves](../011-theme/light-and-dark.md)): a Default tab is on the dark canvas in dark chrome and
on the light one in light chrome, whichever half the last save happened to store. Drawing what is stored made a
new, imported or untouched document preview in its author's half (or the light one), and only come right once
someone in the viewer's appearance opened and saved it.

- The live app asks with `&appearance=light|dark`, the viewer's resolved appearance. It is part of the
  page cache's key, so switching appearance asks for the other half and never shows the old one meanwhile.
  The Details view's prefetch asks for the same half, so the two share one entry.
- Any other value is refused (400, `[thumbnail] appearance refused`) before the gate; no value is drawn as
  stored, as before.
- The worker draws the first tab through `tabAsSeen` (`@livedoc/document`, the one the editor's exports use):
  the backdrop in that half of its theme (a colour someone picked stays), every theme colour mapped to the
  same slot in that half, stock colours for that canvas, and labels re-inked where the half sank them. A Form tab's form is drawn by `formArt` in that half: the theme's backdrop and accent for
  it, and the dark card colours the builder uses.
- A custom theme is read from its saved row (`custom_themes`) and drawn the same way. One that is gone
  (`[thumbnail] theme not found`) or unreadable (`[thumbnail] theme unreadable`) leaves the tab drawn as
  stored.
- Each half is cached in R2 on its own (`thumb/<documentId>/light`, `thumb/<documentId>/dark`), carrying the
  `saved_at` it was drawn from as custom metadata (`savedAt`): fresh when that is at or after the document's,
  otherwise drawn again. A half has no freshness column, so `thumb_rendered_at` stays the stored snapshot's
  alone. A failed write (`[thumbnail] half write failed`) still returns the drawing. Deleting a document
  clears both halves with the rest of its snapshots.
- A tab-scoped visitor's tab is drawn in their half too, and kept as [Drawn once](#drawn-once) says.

## Delivery path 2 — Live image share (public, share-code-scoped)

`GET /api/share/:code/image.svg` — this is [Live image share link](../013-workspace/live-image-share.md)'s endpoint.

- Public: the share code in the URL is the only credential, matching a
  share link's "anyone with the URL" semantics (an `<img>` can't carry
  an auth header). Resolves through `getShareLink`, so revoking /
  expiring the link kills the image too.
- **Password-protected shares ([Share password](../013-workspace/share-password.md)) get no image**: an `<img>` can't
  supply the password, so serving one would bypass the gate. The route
  404s a gated document _before_ rendering, and the Share dialog hides the
  live-image option while a password is set.
- `Cache-Control: public, max-age=30, stale-while-revalidate=300` so an
  embed stays close to live without hammering the origin (the bytes come
  from R2; the worker only re-renders when the document was saved since).

## Delivery path 3: Share card (public, share-code-scoped)

`GET /api/share/:code/image.png`, the picture a pasted share link previews with
([Share-link previews](../013-workspace/share-link-previews.md)): the same drawing,
behind the same gate, fitted onto a 1200 x 630 PNG. The PNG is cached in R2 beside
the snapshots (`og/<documentId>`), stamped with its
own render time, and deleted with them.

### Share dialog

A per-active-link **Live image** control (non-password links only) opens
a menu to copy the URL, a Markdown `![](...)` snippet, or an HTML
`<img>` snippet. Sits beside the existing Copy / Embed actions.

The menu also carries a **tab picker** (a `<select>` header, shown only
when the document has more than one tab) so the copied URL / snippet can
target any tab, not just the first ([Live image share link](../013-workspace/live-image-share.md)'s `?tab=<id>`). Picking the
first tab clears back to the default (no `?tab=`, so the cached
first-tab snapshot serves it); picking another appends `?tab=<id>` and
the endpoint draws that tab on read ([Drawn once](#drawn-once)). The
choice is document-wide, applying to every share link's image.

### Where thumbnails appear

The thumbnail shows on **every** Explorer surface that lists a document:
the full-page `/explorer` rows (Recent / Documents / folders / Search results /
This Browser), the team library page, the "Shared With Me" list, and the
in-editor Explorer. A single shared `DocumentThumbnail`
component (`components/panels/DocumentThumbnail.tsx`) backs them all, fed
the **viewer's** owner id (never the document's) plus, for a shared row,
its share code — so the authed fetch authorises the same way the document
itself does (owner / team membership / share code). A stranger with none
of those gets a 404 and the row falls back to its icon.

### List / card view

The browse views (Recent / Documents / folders / Search results / This Browser)
have a **List / Card / Details** toggle in the header's actions, left of Help and
Create, which always sit further right (device-local preference,
`livedoc:explorer-view`). **Card is the default**:
a diagram is a picture, and a wall of names in one typeface makes you read
every line to find the one you would have recognised on sight. Somebody who
prefers the density of rows knows where the toggle is; somebody opening the
Explorer for the first time does not know there is anything to look for, so
the unchosen view is the one that shows them their work. Card view renders the
same folders + documents as a responsive grid (1 / 2 / 3 columns
by width): each document a card with a large snapshot and every column the list shows
(name, owner, visibility badge, updated time, actions menu), each folder a compact tile ([Folder tiles](../013-workspace/folder-tiles.md)). List and
card share one badge module (`document-badges.tsx`) and one actions-menu
module (`document-row-shared.tsx`) so they can't drift. A real switch (not a click on the already-active side)
emits `UI / Toggled / ExplorerViewList | ExplorerViewCard | ExplorerViewDetails` ([Telemetry + public transparency dashboard](../017-telemetry/telemetry.md)). The Details view, a sortable table with a snapshot preview on a resting hover, is [Explorer Details view](../013-workspace/explorer-details-view.md).

**On a phone** (the `phone:` breakpoint: narrower than `sm`, or a touch screen under 500px tall)
List and Details are not offered: they are for larger screens. The browse views and the team
library always show cards, and the toggle is hidden so it takes no room in the header. The saved
choice is left alone, so the same device shows it again once the window is wide enough.

**The actions menu** (the ⋯ on a row or card, and on a Timeline document
card, [Timeline](../013-workspace/timeline.md) §2.8) has one shape wherever it opens: a **header row**
naming the document with its visibility badge, because a menu opens away
from its trigger and on a grid of near-identical cards the menu itself
has to say which one it belongs to; then **Open on its own, under a
separator**, unless the row is the document already open in this editor
(the verb people reach for first sits first, and the current document's
row doesn't offer a no-op); then **one full-width row per verb, icon on
the left** (Rename, Duplicate, Change Folder, Favourite,
History, Hide from Recent, Open Team, Take Offline / Sync); then
**Delete last, under a separator** (styled as every other row: a delete is never red). It was an icon-over-
label tile grid, two columns and then three: eight verbs in a grid read
in two directions with labels wrapping under their icons, and a list of
verbs scans down in one. The rows are `MenuActionRow` in its `plain`
(sentence-case, 13px) form rather than the uppercase category-header
form the note menu uses, because here the rows are the whole menu. A
shared-with-you document's menu (Open, Dismiss) is the same shape.
**The editor's Explorer rows use this same menu** (both the
personal rows and a team library's rows). The panel used to carry its
own toolbar-and-accordion menu with a Share section; sharing is the
editor actions group's job, and a menu that looked like no other in the app was
one people had to learn twice. A row that can't offer a verb (the panel
has no star or history) simply doesn't pass its handler, and the menu
leaves that tile out.

The snapshot preview paints its letterbox in the document's own
background colour (`X-Thumbnail-Background`, or the SVG's background rect)
instead of a generic slate, so a card reads as a continuation of the
document rather than a framed cut-out. The client also strips the
snapshot's fixed `width`/`height` (keeping the `viewBox`) where it shows
the SVG itself, so the vector scales to the box rather than rasterising at
its intrinsic size and upscaling.

The same toggle is on the **team library** ([Team shared documents](../013-workspace/team-shared-documents.md)) — its shared
documents + folders reuse the same `CardView`, sharing the
`livedoc:explorer-view` preference so a card-view user gets cards
there too. Team cards hide the visibility badge (every card is a team
document, so a per-card badge is noise — the team list omits it as well).

## Scope (v1)

- **R2 holds the first tab only.** The persisted snapshot
  (`thumb/<documentId>`, one per document, shared by the Explorer
  thumbnail and the default live image) always renders the **first**
  tab: one key and one freshness stamp have no room for a second. Any
  other tab's picture is kept as [Drawn once](#drawn-once) says.
- The List/Card toggle covers the main browse views and the team
  library; the "Shared With Me" page keeps its fixed layout (it already
  shows the thumbnail).

## Self-hosting

The whole feature is gated on the optional `IMAGES` R2 binding, exactly
like the image gallery ([Image element + per-owner gallery](../009-elements/images.md)): with no bucket, both endpoints 404 and
the Explorer row shows its icon. No new binding, no required SaaS.
