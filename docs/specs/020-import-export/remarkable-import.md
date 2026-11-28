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
- **Each notebook becomes a new document**, named and dated after the notebook. Importing never overwrites anything.

## Domain language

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

## Errors

| Rejection          | When                                                   | Copy                                                               |
| ------------------ | ------------------------------------------------------ | ------------------------------------------------------------------ |
| `no-notebooks`     | The pick holds no notebook                             | "No reMarkable notebooks found. Pick a .rmdoc file."               |
| `zip-damaged`      | The zip cannot be read                                 | "This file couldn't be read."                                      |
| `annotated-pdf`    | The notebook writes on a PDF or EPUB                   | "This is an annotated PDF or book. Only notebooks import for now." |
| `page-too-old`     | A page is not v6 (per page, others go on)              | "A page from older tablet software was skipped."                   |
| `page-unreadable`  | A page's blocks cannot be read at all (per page)       | "A page couldn't be read and was skipped."                         |
| `page-too-large`   | A page lands more elements than a tab holds (per page) | The landing's `too-many-elements` copy                             |
| `notebook-too-big` | The document is over what one save carries (the 413)   | "This notebook is too big for one document."                       |

## Telemetry

`track('Tab', 'Imported', 'Remarkable')` once per notebook imported.

## Non-goals

- Reading the reMarkable cloud, or any account: obtaining a notebook is outside this repository.
- Annotated PDFs and EPUBs, until a notebook import has shipped.
- Exporting to the tablet; a board reaches it as a PDF through the existing exports.

## Open questions

1. **A door for programs.** The landing lives in `apps/live`, so only the editor can import. A sync that only moves
   files needs the API, the CLI or the MCP server to take a `.rmdoc` and make the document, which means the parser
   and the landing in a DOM-free package. Which door, and is moving the landing out of `apps/live` the change?
2. **Updating a synced notebook.** Importing never overwrites. A sync sends the same notebook again after each edit:
   does it replace the document it made before (keyed by the notebook's id), add a new one, or append new pages?

## Defaults

- **R1** Paragraph styles of typed text: land as plain text.
- **R2** Layers: flattened, back to front.
- **R3** Page templates: skipped.
- **R4** Scale: one tablet unit is one canvas px.
- **R5** Tabs: one per page, named "Page N".
