# reMarkable import

**Status: specified, not built.**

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
- Blocks of a kind the parser does not know are skipped and counted; reading goes on.
- The reader is a TypeScript port of [rmscene](https://github.com/ricklupton/rmscene)'s reader (MIT, Rick Lupton),
  credited in `THIRD_PARTY_NOTICES.md`; rmscene's test pages (MIT) are its fixtures beside real Paper Pro notebooks.

## Mapping

| Source                         | Lands as                                                    | Note                                             |
| ------------------------------ | ----------------------------------------------------------- | ------------------------------------------------ |
| Line, any pen tool             | `ink`: its points, pressure per point, nearest marker width | Pencil, brush and calligraphy textures: degraded |
| Line, highlighter tool         | `ink` as a highlighter mark, its colour from `color_rgba`   |                                                  |
| Line, shader tool              | `ink` as a highlighter mark                                 |                                                  |
| Line, eraser tools             | Nothing                                                     | Not ink; never counted                           |
| Text block                     | `text`, one per block, its paragraphs as lines              | Paragraph styles: degraded to plain `(default)`  |
| Layers                         | Flattened, back to front                                    | Degraded `(default)`                             |
| Page template (lines, grid, …) | Nothing                                                     | Skipped `(default)`                              |

- **Coordinates**: one tablet unit is one canvas px `(default)`; a page's lines keep their place relative to the page.
- **Colours**: black is `'ink'`; grey, blue, red, green, yellow, pink, cyan and magenta take the stock colour of that
  name ([Board scene, Colours](board-scene.md#colours)); white is the board's paper colour. The tablet's own hex for
  each is pinned by the fixtures.
- **Widths**: a point's width and the line's thickness scale give the line's width at medium pressure, which the
  landing maps to the nearest marker width ([Board scene, Widths](board-scene.md#widths)).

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

- `notebook import <file> [--name <name>] [--replace-edited | --as-new] [--dry-run]` reads one `.rmdoc` and makes or
  updates its document; it prints the document's id, what it did (`created`, `replaced`, `unchanged`) and the report.
- The parser and the landing are DOM-free, so the editor and the CLI run the same code: the landing moves from
  `apps/live/lib/board-scene/` to the package `@livedoc/board-scene`, and the parser is `@livedoc/remarkable`
  `(default)`. Every other importer keeps landing through it unchanged.
- A new document is made by `POST /api/documents` with its tabs inline, `source: 'cli'`, its dates the notebook's and
  `markUsed: false`, as an import of several documents sends ([API](../015-api/api.md)).
- A replace is one `replace` changeset per tab, based on the revision the last import left, so the api refuses a tab
  changed since ([Agent changesets](../024-agents/agent-changesets.md)); the CLI never makes a whole-tab save.
- Exit codes are the CLI's own ([CLI, Exit codes](../015-api/cli.md#exit-codes)): `1` for a rejection below, `5` for
  `edited-since-import`.

## Importing again

- A document made from a notebook records its **notebook origin**: the notebook's id, the notebook's `lastModified`,
  and per page its page id, its tab and the tab's revision the import left.
- `notebook import` looks the notebook's id up among the caller's documents; none (or one in the Trash) makes a new
  document.
- **Unchanged**: the notebook's `lastModified` equals the origin's; nothing is written.
- **Replaced**: every tab's revision still equals the origin's, so nobody edited it in LiveDoc. Each page's tab takes
  the new landing; a new page appends a tab in page order; a page gone from the notebook removes its tab; the document
  takes the notebook's name and last-modified date; the origin takes the new revisions.
- **Edited since import**: any tab's revision is past the origin's. Nothing is written and the command exits `5`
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
- The api finds the caller's document by a notebook's id (`GET /api/documents?notebook=<id>`), so a re-import from
  any machine finds the document an earlier import made.
- The document's info in the editor reads "From reMarkable, last synced <date>" `(default)`.
- Duplicating a document leaves its origin behind: the copy is the person's own, and a sync never replaces it.

## Notes on a board

A board travels to the tablet as a PDF; what is written on that PDF comes back to the board as a layer of ink.

- `notebook send <doc> [--tab <t>] --to <file.pdf>` writes the tab as a one-page PDF, its content fitted to the
  tablet's portrait page `(default)`, drawn by the same renderer as every export
  ([Export fidelity](export-fidelity.md)).
- The PDF names where it came from in its document information, under the key `LiveDocBoard` `(default)`: the
  document's id, the tab's id, and the canvas rectangle the page shows.
- The tablet keeps that PDF inside the `.rmdoc` it makes when he writes on it. `notebook import` reads the key and
  takes the **annotated board** path instead of making a document:
  - The strokes land on that tab, mapped from the page to the canvas rectangle the key names, so a note sits where it
    was written on the board as it was sent.
  - They land on a layer named **reMarkable notes** `(default)`, made on top of the tab's layers the first time.
  - Each import replaces that layer's elements and nothing else, by a `replace` scoped to the layer
    ([Agent changesets](../024-agents/agent-changesets.md)).
  - Another tab edited since is no conflict. An element **on the notes layer** edited in LiveDoc since is
    `edited-since-import`, exit `5`, as for a notebook: `--replace-edited` replaces anyway, and `--as-new` lands
    the notes on a new layer, "reMarkable notes 2".
- A board edited after it was sent keeps its edits; the notes land where the board was when sent.
- A key naming a document or tab the caller cannot edit, or one gone, is `board-not-found`; nothing is written.
- An annotated PDF without the key is still `annotated-pdf`.

## Errors

| Rejection             | When                                                      | Copy                                                               |
| --------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| `no-notebooks`        | The pick holds no notebook                                | "No reMarkable notebooks found. Pick a .rmdoc file."               |
| `zip-damaged`         | The zip cannot be read                                    | "This file couldn't be read."                                      |
| `annotated-pdf`       | The notebook writes on a PDF or EPUB                      | "This is an annotated PDF or book. Only notebooks import for now." |
| `page-too-old`        | A page is not v6 (per page, others go on)                 | "A page from older tablet software was skipped."                   |
| `page-unreadable`     | A page's blocks cannot be read at all (per page)          | "A page couldn't be read and was skipped."                         |
| `page-too-large`      | A page lands more elements than a tab holds (per page)    | The landing's `too-many-elements` copy                             |
| `notebook-too-big`    | The document is over what one save carries (the 413)      | "This notebook is too big for one document."                       |
| `board-not-found`     | The PDF names a board the caller cannot edit, or one gone | "The board this PDF came from can't be found."                     |
| `edited-since-import` | The document was edited in LiveDoc since its import (CLI) | "Edited in LiveDoc since its last import: <tabs>."                 |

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
- **R9** The PDF's key: `LiveDocBoard` in its document information.
- **R10** The notes layer: "reMarkable notes", on top; then "reMarkable notes 2" for `--as-new`.
