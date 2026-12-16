# reMarkable import

**Status: built**: the editor's import, and the CLI's `notebook import`, `notebook send` and `notebook ls` in
`@livedoc/cli` 0.7.0. Checked against rmscene's test pages; a real Paper Pro notebook of a sent board is still to
confirm the PDF units (R32).
Folders that sync to the tablet are specified, for `@livedoc/cli` 0.9.0.

**Import from reMarkable** brings notebooks written on a reMarkable paper tablet (reMarkable 2, Paper Pro and later)
across as **documents**, one per notebook, each page a tab that opens in Sketch mode
([Sketch mode](../023-draw-mode/draw-mode.md)): pen strokes as marker ink with their pressure, highlighter as
highlighter, typed text as text, all editable.
The parser turns each page into a [Board scene](board-scene.md); the shared landing does the rest.
Built on [Board import](board-import.md).

## Decisions

- **The conversion lives here, in LiveDoc** (operator, 2026-11-29): reMarkable is an import format like Microsoft
  Whiteboard or draw.io, open to anyone with a notebook file. A sync that moves notebooks from a tablet to docs.nu
  (such as the operator's assistant) only moves files; it never converts them itself.
- **The input is a notebook file, `.rmdoc`**: what the reMarkable desktop app exports, and what cloud clients download.
  How a file is obtained is outside this repository.
- **Only the v6 page format** (tablet software 3.0 and later, every Paper Pro): older pages are refused by name.
- **Nothing leaves the browser** for an import in the editor: no reMarkable account, no network call.
- **Each notebook becomes a new document**, named and dated after the notebook. The editor's import never overwrites
  anything.
- **Programs import through the CLI** (operator, 2026-11-29): `notebook import <file>` takes a `.rmdoc`, so a sync
  hands over files and nothing else ([The CLI door](#the-cli-door)).
- **A notebook imported again replaces the document it made before** (operator, 2026-11-29), unless that document was
  edited in LiveDoc since; then nothing is written and the caller asks its person
  ([Importing again](#importing-again)).
- **The notebook origin is kept on the document, in the database** (operator, 2026-11-29), so any machine finds it
  and the editor can say where a document came from ([Notebook origin](#notebook-origin)).
- **Notes written on a board's PDF come back to that board, as a layer** (operator, 2026-11-29)
  ([Notes on a board](#notes-on-a-board)).

| Term         | Means                                                                       | Never called       |
| ------------ | --------------------------------------------------------------------------- | ------------------ |
| **notebook** | One reMarkable document: its pages and their strokes, as one `.rmdoc`       | file, rmdoc (copy) |
| **page**     | One page of a notebook, one v6 `.rm` entry                                  | sheet, slide       |
| **line**     | One stroke on a page as the tablet records it: a tool, a colour, its points | path, ink (source) |
| **tool**     | The tablet's pen a line was drawn with (ballpoint, pencil, brush, ...)      | pen type, brush    |

## The notebook file

A `.rmdoc` is a zip holding, by name:

| Entry                   | Contents                                                      | Used for           |
| ----------------------- | ------------------------------------------------------------- | ------------------ |
| `<id>.metadata`         | JSON: `visibleName`, `createdTime`, `lastModified`, `type`, … | Name, dates, kind  |
| `<id>.content`          | JSON: the page order (`cPages`, or the older `pages` list), … | Page order         |
| `<id>/<pageId>.rm`      | One page's lines and text, v6 binary                          | The page           |
| `<id>.pdf`, `<id>.epub` | The document an annotated PDF or EPUB writes on               | Detection, refused |
| anything else           | Thumbnails, page metadata                                     | Not read           |

- A zip is a notebook when it holds exactly one `<id>.metadata` and its `<id>.content`.
- The zip is read by the shared zip reader of [Office packages](office-packages.md), with its budgets and its
  entry-name rules; this format adds no second reader.
- The entry layout above is from public format notes; the parser's fixtures pin it against real files.

## The page format

A v6 page is a header (`reMarkable .lines file, version=6`) then **tagged blocks**; scene items are kept as CRDT
sequences, so a page's lines are read in the order their sequence gives, not file order.

- A **line** carries its tool, its colour, a thickness scale and its points; a **point** carries `x`, `y`, speed,
  direction, width and pressure.
- A **text** block carries typed paragraphs with a style (plain, heading, bold, bullet, checkbox).
- Blocks of a kind the parser does not know, and blocks it cannot read, are skipped and counted ("Parts of a page
  this reader doesn't know were skipped" `(default)`); reading goes on. A page whose header, or first block's
  framing, cannot be read is `page-unreadable`; one cut short after some blocks keeps them and counts the rest.
- A page in the page order with no `.rm` entry (a page never written on) is an empty page, an empty tab.
- Pages the notebook deleted (`cPages` marks them) are not read; a notebook with no pages lands as one empty tab.
- A content with no page order (neither `cPages` nor `pages`) takes the page entries in name order `(default)`.
- The reader is a TypeScript port of [rmscene](https://github.com/ricklupton/rmscene)'s reader (MIT, Rick Lupton),
  credited in `THIRD_PARTY_NOTICES.md`; rmscene's test pages (MIT) are its fixtures beside real Paper Pro notebooks.

## Mapping

| Source                         | Lands as                                                    | Note                                             |
| ------------------------------ | ----------------------------------------------------------- | ------------------------------------------------ |
| Line, any pen tool             | `ink`: its points, pressure per point, nearest marker width | Pencil, brush and calligraphy textures: degraded |
| Line, highlighter tool         | `ink` as a highlighter mark, its colour from `color_rgba`   |                                                  |
| Line, shader tool              | `ink` as a highlighter mark                                 |                                                  |
| Line, eraser tools             | Nothing                                                     | Not ink; never counted                           |
| Line, a tool not listed        | `ink`, as a pen                                             | `(default)`                                      |
| Highlight of a PDF's text      | Nothing                                                     | Skipped, counted `(default)`                     |
| Text block                     | `text`, one per block, its paragraphs as lines              | Paragraph styles: degraded to plain `(default)`  |
| Layers                         | Flattened, back to front                                    | Degraded `(default)`                             |
| A layer hidden on the tablet   | Nothing                                                     | Skipped, counted `(default)`                     |
| Page template (lines, grid, …) | Nothing                                                     | Skipped `(default)`                              |

- **Coordinates**: one tablet unit is one canvas px `(default)`; a page's lines keep their place relative to the page.
  The tablet measures `x` from the page's centre, so it moves right by half the page's width: the width the page
  states (its scene info's paper size), else 1404 by 1872 `(default)`.
- **Strokes beside typed text** hang from a line of it on the tablet; they land below that line, as rmc places them:
  typed text starts 88 units above its stated top, and a paragraph is 70 units tall, a heading 150 and a bullet or
  checkbox 35 `(default)`.
- **Colours**: black is `'ink'`; grey, blue, red, green, yellow and pink take the stock colour of that name, cyan
  takes Teal and magenta Violet `(default)` ([Board scene, Colours](board-scene.md#colours)); white keeps its hex,
  white on every board `(default)`. A highlighter's colour, and a colour the tablet names by a number not listed
  here, is its `color_rgba` as a hex; with none, ink, and a highlighter yellow. The tablet's own hex for each is pinned by the fixtures.
- **Typed text** lands at 32 px `(default)`, about half the 70-unit pitch of its paragraphs.
- **Widths**: a point's width and the line's thickness scale give the line's width at medium pressure, which the
  landing maps to the nearest marker width ([Board scene, Widths](board-scene.md#widths)): the median of its points'
  widths, a quarter unit each, else its thickness scale times 1.8 (rmc's fineliner) `(default)`.

## Documents

- **Name**: the notebook's `visibleName`, collapsed and capped like any document name; a blank one is "reMarkable
  notebook, 29 Nov 2026" after its created date.
- **Dates**: `createdTime` and `lastModified` (milliseconds since 1970), validated as in
  [Document dates](../015-api/api.md#document-dates).
- **Tabs**: one per page, in the notebook's page order, named "Page 1", "Page 2", … `(default)`, each opening in
  Sketch mode. One tab per page keeps a dense page inside the tab's size cap, which a whole notebook on one tab
  would pass.

## Where it lives

- On the full-page **Explorer**'s **Import from** toolbar, beside Microsoft Whiteboard, because each notebook
  becomes a document; its icon is an original glyph, not reMarkable's mark.
- The panel takes one `.rmdoc` or several; several list first, as Microsoft Whiteboard's boards do.

## The CLI door

- `notebook import <file> [--name <name>] [--in <folder | root>] [--replace-edited | --as-new] [--dry-run]` reads one
  `.rmdoc` and makes or updates its document; it prints the document's id, what it did (`created`, `replaced`,
  `unchanged`) and the report. `--in` files a new document in that folder (`root`: the top of My documents); a replace
  leaves the document where it is.
- The parser and the landing are DOM-free, so the editor and the CLI run the same code: the landing is the package
  `@livedoc/board-scene`, the parser `@livedoc/remarkable`, whose `landNotebook` lands every page as the editor does
  `(default)`. The editor then fits typed text to its words in the browser's fonts; the CLI keeps the landing's own
  text size `(default)`.
- A notebook without a valid `lastModified` is dated by its created date, else now, in the origin the CLI writes
  `(default)`; the editor's import records no origin for it.
- A new document is made by `POST /api/documents` with its tabs inline, `source: 'cli'`, its dates the notebook's and
  `markUsed: false`, as an import of several documents sends ([API](../015-api/api.md)).
- A replace is one `replace` changeset per tab, based on the revision the last import left, so the api refuses a tab
  changed since ([Agent changesets](../024-agents/agent-changesets.md)); the CLI never makes a whole-tab save.
- Exit codes are the CLI's own ([CLI, Exit codes](../015-api/cli.md#exit-codes)): `1` for a rejection below, `5` for
  `edited-since-import`.
- A notebook none of whose pages lands is refused whole, with its first page's rejection; nothing is written.
- A program signs in without a person: `LIVEDOC_TOKEN`, an API token made in Settings › API Tokens (six months),
  and `LIVEDOC_HOST` beside it for a self-host ([CLI, Authentication](../015-api/cli.md#authentication)).

### What the CLI prints

With `--json`, a command that succeeds prints one JSON object on stdout and exits `0`; one that fails prints one on
stderr and exits as below. This shape is a contract with the programs that sync (default): a field may be added, never
renamed or removed, and a reader ignores fields it does not know.

`notebook import`, stdout:

```json
{
  "target": "notebook",
  "action": "replaced",
  "dryRun": false,
  "documentId": "8f0c2d1e-...",
  "url": "https://docs.nu/document/8f0c2d1e-...",
  "name": "Meeting notes",
  "notebookId": "2b6e4c1a-...",
  "notebookModifiedAt": 1764400000000,
  "layer": null,
  "tabs": [
    { "pageId": "p-1", "tabId": "t-1", "name": "Page 1", "action": "replaced", "rev": 4 },
    { "pageId": "p-2", "tabId": "t-2", "name": "Page 2", "action": "created", "rev": 1 }
  ],
  "report": {
    "pages": 2,
    "landed": { "ink": 412, "text": 1 },
    "degraded": [{ "rule": "Pencil, brush and calligraphy textures", "count": 12 }],
    "skipped": [],
    "pageErrors": [
      {
        "page": 3,
        "pageId": "p-3",
        "error": "page-too-old",
        "message": "A page from older tablet software was skipped."
      }
    ]
  }
}
```

- `target`: `notebook` (a document made from a notebook) or `board` (notes on a board,
  [Notes on a board](#notes-on-a-board)).
- `action`: `created`, `replaced` or `unchanged`; for a board, `created` when the notes layer is made, `replaced`
  when its notes are, `unchanged` when the notebook is.
- `dryRun`: `true` under `--dry-run`: the same object, nothing written; a document it would create has
  `documentId` and `url` `null`, and every `rev` is `null`.
- `layer`: `null` for a notebook; the notes layer's name for a board.
- `tabs`: one per page in page order, then the tabs of pages gone from the notebook; `action` is `created`,
  `replaced`, `removed` or `unchanged`; `rev` is the tab revision left (`null` for a removed tab). A board has one,
  the annotated tab, its `pageId` the PDF page's.
- `report`: the landing's report summed over the pages ([Board scene, The report](board-scene.md#the-report)),
  `pages` the pages read, and `pageErrors` the pages refused, each with its rejection below.

`notebook send`, stdout:

```json
{
  "documentId": "8f0c2d1e-...",
  "tabId": "t-1",
  "file": "/home/me/board.pdf",
  "bytes": 48213,
  "page": { "width": 447.3, "height": 596.4 },
  "rect": { "x": -120, "y": -40, "width": 1600, "height": 2133.33 }
}
```

- `file` is the absolute path written; `page` the PDF page in points; `rect` the canvas rectangle the page shows, as
  the PDF's `LiveDocBoard` key holds it.

A failure, stderr, as every CLI error ([CLI, Output](../015-api/cli.md#output)):

```json
{
  "error": "edited-since-import",
  "message": "Edited in LiveDoc since its last import: Page 2.",
  "candidates": ["t-2 Page 2"],
  "hint": "run again with --replace-edited, or --as-new"
}
```

| `error`                                                            | Exit | When                                                                 |
| ------------------------------------------------------------------ | ---- | -------------------------------------------------------------------- |
| `no-notebooks`, `zip-damaged`, `annotated-pdf`, `notebook-too-big` | 1    | The file is refused ([Errors](#errors))                              |
| `page-too-old`, `page-unreadable`, `page-too-large`                | 1    | No page landed; the first page's rejection                           |
| `board-not-found`                                                  | 1    | The PDF's key names a board the token cannot edit, or gone           |
| `tab-not-drawable`                                                 | 1    | `notebook send` of a tab with no canvas (text, sheet, PDF)           |
| `edited-since-import`                                              | 5    | Edited in LiveDoc since; `candidates` are `<tabId> <name>`           |
| `file_not_found`                                                   | 3    | No file at the path given                                            |
| `not_found`                                                        | 3    | `notebook send`: no such document or tab                             |
| `usage`                                                            | 2    | The command line does not parse (`--replace-edited` with `--as-new`) |
| `auth`, or the api's code                                          | 4    | No token, or the token's role cannot write                           |
| the api's code (`http_429`)                                        | 6    | The api's limiter; retry later                                       |
| `network`, or the api's code                                       | 7    | The api is unreachable or failed                                     |

- For exits `4`, `6` and `7` the `error` is the api's own code: a caller reads the exit code, not the string.

#### What the folder mirror reads

The folder verbs and `notebook ls` keep the same promise ([CLI, Defaults](../015-api/cli.md#defaults) CLI89 to CLI93):

- `folder ls --json`: `{ folders: [{ id, path, library, name, parentId, createdAt }] }`, `parentId` null at the top
  of its library, `createdAt` ms since 1970.
- `folder create <name> [--in <f>] --json`: `{ id, path }`.
- `folder rename <f> <name> --json` and `folder move <f> --to <parent | root> --json`: `{ id, name, parentId, path }`.
- `folder rm <f> --json`: `{ id, parentId }`, the parent its contents moved up to (null: the top).
- `document move <doc> --to <folder | root> --json`: `{ id, folderId }`.
- `document where <doc>... --json`: `{ documents: [{ id, folderId, trashed } | { id, error: "not_found" }] }`, one
  entry per document asked, in order, at most 20; exit 0 whatever the mix.
- `notebook ls --json`: `{ notebooks: [{ notebookId, documentId, folderId, trashed }] }`, the Trash included.
- `root` names the top of My documents wherever a folder is asked for; `--` ends the flags, so a folder named "-x"
  is `folder rename <f> -- -x`.
- Their failures print as every CLI error, with the exits of the table above: a folder or document not found 3, a
  move into its own subtree `cycle` 5, a name refused 1.

#### What else a sync may rely on

The CLI's other answers a sync reads keep the same promise (fields added, never renamed or removed):

- `--tab <t>`: a tab's id, an id prefix of at least 4 characters, or its name (any case); absent, the first tab
  ([CLI](../015-api/cli.md), CLI22). A sync passes the `tabId` an import printed.
- `document ls [query] [--limit <n>] --json`: `{ documents: [{ ref, id, name, library, updated }], more, query? }`,
  newest saved first, `updated` a UTC `YYYY-MM-DD`, `more` how many the limit left out. A sync finds a notebook's
  document by the `documentId` its import printed, never by name.
- `tab ls <doc> --json`: `{ tabs: [{ index, ref, id, name }] }`, in order, `index` from 1.
- `watch <doc> --json`: one JSON object a line, until interrupted (SIGTERM ends it within 250 ms), each one of:
  - `{ kind: "changeset", tabId, id, author, summary, counts: { added, changed, removed } }`
  - `{ kind: "element", tabId, elementId, change: "added" | "changed" | "removed" }`
  - `{ kind: "comment", tabId, elementId, authorName, text }`
  - `{ kind: "tab", tabId }` (a tab added, renamed or removed)
  - `{ kind: "document", name, tabs: [{ id, name }] }` (the document renamed or its tabs changed)
  - A board to send again is one whose tab a `changeset` or `element` line names; one `watch` per document.
- **Headless sign-in**: `LIVEDOC_TOKEN` (a `livedoc_` token from Settings › API Tokens, six months), with
  `LIVEDOC_HOST` for a self-host; nothing is read from a keychain or written to disk. `LIVEDOC_NO_UPDATE_CHECK=1`
  and `LIVEDOC_TELEMETRY=0` keep a container's runs quiet. A token past its expiry exits `4`.
- **Version**: `notebook` ships in `@livedoc/cli` 0.7.0 `(default)`; a sync pins that version or later.

## Importing again

- A document made from a notebook records its **notebook origin**: the notebook's id, the notebook's `lastModified`,
  and per page its page id, its tab, the tab's revision the import left and a **fingerprint** of the tab's elements as
  it left them.
- `notebook import` looks the notebook's id up among the caller's documents; none (or one in the Trash) makes a new
  document.
- **Unchanged**: the notebook's `lastModified` equals the origin's; nothing is written.
- **Replaced**: no tab was edited in LiveDoc since (below). Each page's tab takes the new landing, written on the
  revision the check read, so a person's edit between the check and the write is still refused; a new page appends a tab in page order; a page gone from the notebook removes its tab; the document
  takes the notebook's name, and is modified when the replace runs; the origin takes the new revisions.
- **Edited since import** (operator, 2026-12-03): a tab is edited when its revision is past the origin's **and** the
  fingerprint of its elements is not the one the import left. A save that changed no element, such as one that writes
  the tab's defaults or a stroke drawn and undone, moves the revision and is no edit. Only elements are compared `(default, R37)`: a
  tab's name, background and mode are the person's own and a replace leaves them, as it does today.
  A page whose origin holds no fingerprint (made by 0.7.0) is judged by its revision alone, until its next import
  writes one `(default, R36)`. Nothing is written and the command exits `5`
  with `edited-since-import`, naming the edited tabs. The caller asks its person, then runs again with:
  - `--replace-edited`: replace anyway; the LiveDoc edits go, kept in the tabs' history.
  - `--as-new`: import as a new document beside the edited one, which keeps its origin.
- Two imports of one notebook at once: the second's changesets are refused as changed since their base (exit `5`,
  `edited-since-import`), and a re-run finds the first's work.
- The editor's import panel never replaces: a notebook it imports is always a new document, with an origin of its own.

## Notebook origin

- The origin is a field of the document in the api's database, `notebook_origin` (JSON), added by one migration; a
  document not made from a notebook has none.
- `GET /api/documents/:id` returns it as `notebookOrigin`; only `notebook import` writes it, through the api.
- The origin is `{ notebookId, modifiedAt, syncedAt, pages: [{ pageId, tabId, rev, fingerprint }] }`: the notebook's id
  and `lastModified`, when the api last wrote it, and per page in page order its id, its tab, the tab revision the
  import left and the fingerprint of its elements ([the element fingerprint](../024-agents/agent-changesets.md), as
  for a board's notes, over every element in z-order).
  `fingerprint` is 16 lowercase hex characters, read from the tab as the api holds it after the import wrote it, or
  null on a page recorded before fingerprints; a client may leave it out and it is stored as null. The api stamps `syncedAt` with its own clock; a client's is ignored.
- **Writing it** `(default)`: `POST /api/documents` takes `notebookOrigin` with the new document, in the same write.
  A re-commit of an id the caller already holds never rewrites it.
  `PUT /api/documents/:id` takes `notebookOrigin` beside the rename and the tab order; absent leaves it
  alone and `null` clears it. Only the owner or a joined team member, or a token acting for one, may send it; a share
  link's editor is refused `403`.
- A replace writes its changesets first and the `PUT` last, with the new name, the page order and the revisions the
  changesets left: the `PUT` is the import's commit point. A run cut short before it reads as edited since on the
  next run, which `--replace-edited` settles `(default)`. The document's modified date is the replace's own: its
  changesets are changes made now, and a document's modified date never moves back.
- The api validates an origin whole and refuses it `400 invalid_notebook_origin`: ids of 1 to 64 characters
  (letters, digits, `-`, `_`), `modifiedAt` a [document date](../015-api/api.md#document-dates), revisions whole
  numbers of 0 or more, no page or tab twice, at most 2,000 pages `(default)`.
- The api finds the caller's document by a notebook's id (`GET /api/documents?notebook=<id>`), so a re-import from
  any machine finds the document an earlier import made. It answers `{ notebooks: [...] }`, the caller's own
  documents with that origin, newest saved first, the Trash left out; each is
  `{ documentId, name, folderId, teamId, inTrash, notebookOrigin }`.
- `GET /api/documents?notebooks=all` answers the same rows for every document the caller owns with an origin, the
  Trash included, for `notebook ls`.
- The origin is not a credential: every reader of the document receives it.
- The document's info in the editor reads "From reMarkable, last synced <date>" `(default)`: a small reMarkable
  glyph beside the document's name, whose hover card reads "From reMarkable" over "Last synced 3 Dec 2026." and
  whose accessible name is the whole line; `<date>` is the origin's `syncedAt`. Not drawn on a phone, where the
  name is not either.
- Duplicating a document leaves its origin behind: the copy is the person's own, and a sync never replaces it.
- **Board notes** `(default)`: a board that took notes keeps, beside its origin, `notebook_notes` (JSON, the same
  migration), returned as `notebookNotes` and written as the origin is: one entry per notebook that wrote on it,
  `{ notebookId, modifiedAt, tabId, layerId, fingerprint }`, the fingerprint covering the notes layer's elements as
  the import left them (each element's changeset fingerprint, in z-order, joined by commas and hashed as one is,
  CS6). A board is not found by `?notebook=`.
  The api refuses notes as it refuses an origin: ids as above, a fingerprint of 16 lowercase hex characters (the
  changeset fingerprint's form), one entry per notebook, at most 100 entries `(default)`.

## Notes on a board

A board travels to the tablet as a PDF; what is written on that PDF comes back to the board as a layer of ink.

- `notebook send <doc> [--tab <t>] --to <file.pdf>` writes the tab as a one-page PDF, its content fitted to the
  tablet's portrait page `(default)`, drawn by the same renderer as every export
  ([Export fidelity](export-fidelity.md)).
- The page is the reMarkable 2's screen at its 226 dots an inch, 447.3 by 596.4 points; the Paper Pro's is the same
  3:4 shape `(default)`.
- The **canvas rectangle** the page shows is the tab's drawing as the api renders it (its content and the export's
  padding), grown to the page's 3:4 shape about its centre, and never smaller than 1404 by 1872 canvas px, so a small
  board is not enlarged past one tablet unit a canvas px `(default)`.
- It is drawn without a DOM, so the CLI draws it `(default)`: the api's SVG of the tab (`render.svg`), rasterised by
  resvg (`@livedoc/render-png`) at 1800 by 2400 pixels, about four a point, past the Paper Pro's 3.6 so the tablet
  never enlarges it `(default)`; written as one picture page by the repository's one PDF writer
  (`@livedoc/pdf-documents/pictures`), as the editor's Download as PDF writes a tab, titled as the tab is named.
- The canvas beyond the drawing takes the drawing's own background colour.
- The PDF names where it came from in its document information, under the key `LiveDocBoard` `(default)`: the
  document's id, the tab's id, and the canvas rectangle the page shows, as JSON
  `{"v":1,"documentId":"...","tabId":"...","rect":{"x":-120,"y":-40,"width":1600,"height":2133.33}}`, numbers to
  two decimals `(default)`.
- A tab with a canvas sends: a general tab or an Event Storming board; any other kind (a text document, a sheet, a
  PDF, a Plan tab, a form) is `tab-not-drawable` `(default)`.
- The tablet keeps that PDF inside the `.rmdoc` it makes when he writes on it. `notebook import` reads the key and
  takes the **annotated board** path instead of making a document:
  - The strokes land on that tab, mapped from the page to the canvas rectangle the key names, so a note sits where it
    was written on the board as it was sent.
  - The tablet writes on a PDF in its own units at 226 to the inch, `x` from the page's centre and `y` from its
    top, so the sent page is 1404 units wide; a unit is `rect.width / 1404` canvas px, widths and typed text scaled
    alike `(default)`.
  - The **board page** is the notebook's page that shows the PDF's page (its `redir` in `cPages`, or its place in
    `redirectionPageMap`); pages added on the tablet are left out and counted ("Pages added on the tablet were left
    out") `(default)`. A notebook none of whose pages shows the PDF's page is `zip-damaged` `(default)`.
  - They land on a layer named **reMarkable notes** `(default)`, made on top of the tab's layers the first time.
  - Each import replaces that layer's elements and nothing else, by a `replace` scoped to the layer
    ([Agent changesets](../024-agents/agent-changesets.md)).
  - Another tab edited since is no conflict. An element **on the notes layer** edited in LiveDoc since is
    `edited-since-import`, exit `5`, as for a notebook: `--replace-edited` replaces anyway, and `--as-new` lands
    the notes on a new layer, "reMarkable notes 2", or the next number free on the tab `(default)`.
  - The board's notes record says what the last import left: the notes layer's id and the fingerprint of its
    elements. The layer gone, or its elements fingerprinting otherwise, is edited since `(default)`; the record's
    `modifiedAt` and fingerprint both unchanged is `unchanged`, nothing written.
  - `--name` and `--in` name and file a new document, so a board ignores them.
- A board edited after it was sent keeps its edits; the notes land where the board was when sent.
- A key naming a document or tab the caller cannot edit, or one gone, is `board-not-found`; nothing is written.
- An annotated PDF without the key, or an annotated book, is still `annotated-pdf`.

## Folders that sync to the tablet

A folder can be set to sync to the tablet: the documents in it reach the reMarkable as PDFs, one per tab, and stay
current (operator, 2026-12-05).
The setting is LiveDoc's; what carries it to the tablet is a sync program that reads it through the CLI
([What a sync reads](#what-a-sync-reads)).

- **The setting** is **Sync to reMarkable** on a folder of My documents, off for every folder until it is set `(default)`.
  It is the folder's own, stored on it as `remarkableSync`.
- **It covers what is inside**: a folder is **synced** when it, or any folder above it, has the setting on.
  A folder inside a synced one needs nothing set, and a folder made or moved into one is synced from then on.
  The folder that carries the setting is **the source** of those inside it.
- **A folder inside a synced one cannot be set off by itself** `(default)`: its menu shows the setting on, unavailable,
  and names the source; the setting goes off where it was set.
- **Team folders carry no setting** `(default)`: the tablet is one person's, and a team's folder is shared.
  The api refuses it `400 remarkable_sync_team_folder`, and a team folder's menu has no such row.
- **Who may set it**: the owner of the folder, as every change to a personal folder.
  A share link, in any role, reaches no folder route, so an Editor, a Participant and a Viewer never see or set it; the
  setting is not part of a shared document.
  A guest, with no sign-in, may set it on their own folders in the browser's account, but nothing reads it
  until they sign in `(default)`.
- **Where it is** (the folder menu, in every place that shows one: the Explorer page's rows, cards and sidebar, the
  editor's Explorer): **Sync to reMarkable**, a checkable row between **Use as Default for** and **Delete**, with a
  small tablet glyph.
  - It is checked when the folder is the source, checked and unavailable when a folder above is, and then reads "Synced
    through <source's name>" beneath its label.
  - A choice shows at once and is put back, with an error toast, when the write fails: "Could not change “Plans”.
    Try again." ([Folders, a write that fails says so](../013-workspace/folders.md#standalone-explorer-page)).
  - The menu closes on a choice, as every other row of it.
- **The marker**: a synced folder shows the tablet glyph after its name, solid on the source and muted on a folder
  inside it, in the sidebar tree, the Explorer's lists and cards, and the editor's Explorer.
  Its tooltip says "Syncs to reMarkable" or "Syncs to reMarkable through <source's name>", and assistive technology
  hears the same words as the row's description; it is never colour alone.
  It takes space the row already holds after the name, and after the default marker where there is one.
- **Setting it moves nothing in LiveDoc**: no document is changed, and no document leaves its folder.
  It only says which documents the sync program carries, so setting it off stops the program, and the PDFs already on
  the tablet stay where the program left them.
- **Deleting a synced folder** moves its contents up, as any deletion does; those documents are synced only if the
  parent now holding them is.
  **Trashing a document** leaves it out of what a sync program reads, and restoring it brings it back.
  A document **moved** into or out of a synced folder enters or leaves what a sync program reads at once.

### The API

- `Folder` gains `remarkableSync` (boolean): the folder's own setting; the column `folders.remarkable_sync`, `0` or
  `1`, `NOT NULL DEFAULT 0`, added by one migration.
- `PUT /api/folders/:id` takes `remarkableSync` beside `name` and `parentId`, each optional: absent leaves it alone, a
  boolean sets it, anything else is `400 invalid_remarkable_sync`.
  A change of it alone does not move the folder's `updatedAt`, which orders nothing the Explorer shows.
  A team folder is `400 remarkable_sync_team_folder` for `true`, and `false` is accepted and changes nothing.
- `POST /api/folders` takes none: a folder is made off.
- `GET /api/folders` returns it; a copy of a folder (none exists) would never carry it.
- `GET /api/documents?remarkable=synced` answers `{ synced: [...] }`: the caller's own documents, outside the Trash,
  whose folder is synced, **newest saved first**, each
  `{ documentId, name, folderId, savedAt, tabCount }`, `savedAt` when the document was last saved and `tabCount` how
  many tabs it has, as D1's listing knows them ([Document storage](../006-document/document-storage.md#what-d1-keeps)).
  - At most **1,000** documents `(default)`; past that it answers the newest 1,000 with `truncated: true`, else `false`.
  - It reads D1 alone, never a document's room: one recursive walk of the caller's own folders and one query of their
    documents, so a program may ask it every minute without waking a room.
  - `savedAt` trails a write by up to about a minute, as the listing does ([Document storage, the outbox](../006-document/document-storage.md#the-outbox)).
  - A document in a team's library is never in it.
- `TabSummary` gains `rev` (the tab revision, [Agent changesets](../024-agents/agent-changesets.md#the-tab-revision)),
  so a read of one document's tabs says which have changed; the room's outline already holds it.
- Every refusal is the api's own: `401` with no sign-in, `400` for the codes above.

### What a sync reads

The CLI door of the folder setting is `folder` and `notebook`, and their `--json` answers keep the promise of
[What the CLI prints](#what-the-cli-prints): fields are added, never renamed or removed.

- `folder ls --json` carries two more fields on each folder: `remarkableSync` (the folder's own setting) and
  `remarkableSyncVia` (the id of its source, the folder itself when it has the setting on, else the nearest folder
  above that has; `null` when the folder is not synced).
  A folder of a team has `false` and `null`.
- `folder remarkable <folder> [--off] --json` sets the folder's own setting and prints
  `{ id, path, remarkableSync, remarkableSyncVia }`; text `~ folder <id> "<path>" syncs to reMarkable`, or
  `~ folder <id> "<path>" does not sync to reMarkable`, or, for a folder still synced through one above,
  `~ folder <id> "<path>" syncs to reMarkable through "<source path>"`.
  A team's folder is refused `team-folder`, exit `1`; a folder not found is exit `3`.
- `notebook synced --json` lists the documents the sync carries, from the one api read above:

  ```json
  {
    "documents": [
      {
        "documentId": "8f0c2d1e-...",
        "name": "VehicleTD",
        "folderId": "f0000002",
        "path": "Games/Minigames",
        "savedAt": 1764400000000,
        "tabCount": 3
      }
    ],
    "truncated": false
  }
  ```

  - `path` is the folder's path as `folder ls` prints it.
  - Text: `<documentId> <path> "<name>" <tabCount>` a line each, and a last line when truncated.

- `tab ls <doc> --json` carries three more fields on each tab: `rev` (the tab revision), `kind` (`diagram` for a tab
  with none) and `drawable` (whether `notebook send` can draw it: a diagram tab or an Event Storming board), so a
  program skips the rest without asking. It is the one read that wakes the document's room.
- A program notices a document changed when its `savedAt` moved, then reads its tabs, and a tab changed when its `rev`
  moved; a document leaving is one no longer listed. It needs no `watch` for any of them.
- **The version**: these arrive in `@livedoc/cli` 0.9.0 `(default)`; a sync that reads them pins that version or later.
- **Telemetry**: `track('Folder', 'Changed', 'RemarkableSync')` and `track('Folder', 'Cleared', 'RemarkableSync')` in the
  editor and the Explorer, once per change that landed; the CLI's `folder remarkable` and `notebook synced` are in the
  CLI's telemetry list.

## Errors

| Rejection             | When                                                                           | Copy                                                               |
| --------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `no-notebooks`        | The pick holds no notebook                                                     | "No reMarkable notebooks found. Pick a .rmdoc file."               |
| `zip-damaged`         | The zip cannot be read                                                         | "This file couldn't be read."                                      |
| `annotated-pdf`       | The notebook writes on a PDF or EPUB                                           | "This is an annotated PDF or book. Only notebooks import for now." |
| `page-too-old`        | A page is not v6 (per page, others go on)                                      | "A page from older tablet software was skipped."                   |
| `page-unreadable`     | A page's blocks cannot be read at all (per page)                               | "A page couldn't be read and was skipped."                         |
| `page-too-large`      | A page lands more elements than a tab holds (per page)                         | The landing's `too-many-elements` copy                             |
| `notebook-too-big`    | Over what one save carries (the 413), or what the zip reader reads `(default)` | "This notebook is too big for one document."                       |
| `board-not-found`     | The PDF names a board the caller cannot edit, or one gone                      | "The board this PDF came from can't be found."                     |
| `edited-since-import` | The document was edited in LiveDoc since its import (CLI)                      | "Edited in LiveDoc since its last import: <tabs>."                 |

## Telemetry

`track('Tab', 'Imported', 'Remarkable')` once per notebook imported.

## Non-goals

- Reading the reMarkable cloud, or any account: obtaining a notebook is outside this repository.
- Annotated PDFs and EPUBs other than a board's own (`LiveDocBoard`), until a notebook import has shipped.
- Sending a board as native tablet ink rather than a PDF.

## Defaults

- **R1** Paragraph styles of typed text: land as plain text.
- **R2** Layers: flattened, back to front.
- **R3** Page templates: skipped.
- **R4** Scale: one tablet unit is one canvas px.
- **R5** Tabs: one per page, named "Page N".
- **R6** Package names: `@livedoc/board-scene` for the landing, `@livedoc/remarkable` for the parser.
- **R7** Document info copy: "From reMarkable, last synced <date>".
- **R8** A sent board: one portrait page, its content fitted to it.
- **R9** The PDF's key: `LiveDocBoard` in its document information, as JSON with a version `v`.
- **R10** The notes layer: "reMarkable notes", on top; then "reMarkable notes 2" for `--as-new`.
- **R11** Page size when a page states none: 1404 by 1872, the reMarkable 2's.
- **R12** Strokes beside typed text: placed as rmc places them (88 units above; 70 a paragraph, 150 a heading, 35 a
  bullet).
- **R13** Cyan and magenta: Teal and Violet, so the tablet's colours stay apart.
- **R14** White: its hex, white on every board.
- **R15** Typed text size: 32 px.
- **R16** A line's width: the median point width over 4, else thickness scale times 1.8.
- **R17** A tool not listed: lands as a pen; a highlight of PDF text: skipped and counted.
- **R18** The `--json` answers: a contract; fields are added, never renamed or removed.
- **R19** The origin's write route: `POST /api/documents` and `PUT /api/documents/:id`, the `PUT` last.
- **R20** A board's notes record: `notebookNotes`, one entry per notebook, beside the origin.
- **R21** `notebook send`'s drawing: the api's SVG through resvg (1800 by 2400 px) into the one PDF writer.
- **R22** A file over the zip reader's budgets: `notebook-too-big`.
- **R23** A layer hidden on the tablet: left out, counted as skipped.
- **R24** A content with no page order: the page entries in name order.
- **R25** The CLI version that ships `notebook`: 0.7.0.
- **R26** The info line's place: a reMarkable glyph beside the document's name, its hover card the line.
- **R27** "Last synced": the origin's `syncedAt`, the api's clock when it last wrote the origin.
- **R28** A board's notes record: at most 100 notebooks.
- **R29** A sent board's page: 447.3 by 596.4 points, the reMarkable 2's screen at 226 dots an inch.
- **R30** The canvas rectangle sent: the drawing grown to 3:4, at least 1404 by 1872 canvas px.
- **R31** Tabs that send: a general tab and an Event Storming board; every other kind is `tab-not-drawable`.
- **R32** The tablet's units on a sent page: 226 to the inch, the page 1404 wide; one is `rect.width / 1404` canvas px.
- **R33** Pages added on the tablet beside a board's page: left out, counted as skipped.
- **R34** `--as-new` on a board: "reMarkable notes 2", or the next number free on the tab.
- **R35** A notes layer gone since the import: edited since.
- **R36** A page recorded without a fingerprint (an origin made by 0.7.0): judged by its revision alone until its next
  import writes one.
- **R37** What a notebook's edited check compares: the elements only; a tab's name, background and mode are not compared.
- **R38** The folder setting: `remarkableSync`, off by default, covering every folder inside; a folder inside a synced
  one cannot be set off alone.
- **R39** Team folders: no setting; `400 remarkable_sync_team_folder`.
- **R40** Where it is: a checkable row in the folder menu between Use as Default for and Delete, and a tablet glyph
  after the name of a synced folder, solid on the source and muted inside it.
- **R41** `GET /api/documents?remarkable=synced`: the caller's own documents of synced folders, outside the Trash, newest
  saved first, at most 1,000, with `truncated`.
- **R42** The CLI door: `folder remarkable <folder> [--off]`, `notebook synced`, `tab ls`'s `rev`, `kind`, `drawable`, and `remarkableSync` and
  `remarkableSyncVia` on `folder ls`; `@livedoc/cli` 0.9.0.
- **R43** A guest's setting: stored with their folders, read by no program until they sign in.
