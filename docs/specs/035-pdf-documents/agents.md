# Agents

**Status: built.** Built: the views, read in the api Worker at the PDF tab's own door
(`packages/pdf-documents/src/agent-reading.ts`, `packages/document-views/src/pdf/pdf-views.ts`,
`apps/api/src/routes/pdf-view-route.ts`).
Built: `pdf.view`, `pdf.preview` and `pdf.download` (`livedoc pdf view|preview|download`,
`packages/agent-verbs/src/verbs/pdf.ts`),
`read_pdf` and `preview_pdf_page` (`apps/mcp/src/pdf-tools.ts`), a page's picture, and the `pdf` guide.
The CLI's download bakes as a repository sync does (`apps/cli/src/commands/pdf-download.ts`).
Built: `pdf.import` and `import_pdf` (`packages/agent-verbs/src/pdf-documents/import-pdf.ts`), `download_pdf`, and
the CLI reading a file past the server's cap (`apps/cli/src/commands/pdf-read-here.ts`).
Built: changesets, every operation below, `pdf.edit` and `edit_pdf`, applied in the PDF tab's room
(`packages/pdf-documents/src/agent-changesets/`, `apps/api/src/pdf-changesets/`); `pages insert-from` reads the other
document in its own room (`apps/api/src/pdf-documents/pdf-insert-read.ts`).

How agents read and change a [PDF document](pdf-document.md) through the MCP server and the CLI. People with the
document open see an agent's change arrive at once, as anyone's. An agent never receives a PDF's bytes to work out
for itself what a page says: it reads cheap text views, asks for a page's picture when it needs eyes, and writes
through operations the room sequences. The research is [What the servers need][servers].

[servers]: ../../research/pdf-documents/servers.md

## Reading

Views of the kind in `@livedoc/document-views` ([Document views](../024-agents/document-views.md)):

| View         | Shows                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| `overview`   | Pages, the PDF version, size, whether protected, signed, scanned; counts of marks, open threads, fields filled |
| `outline`    | The bookmarks, nested, each with its page                                                                      |
| `text`       | The text by page, whole or a page range (`--pages 3-7`), in reading order; recognised text marked as such      |
| `fields`     | Every field: its name, type, value, options, whether required or read-only, its page                           |
| `marks`      | Every mark: its ref, kind, page, the text it covers or its words, author, and its thread's state               |
| `comments`   | Threads in page order: the anchor's text, each comment with author and time, resolved or open                  |
| `signatures` | Each certificate signature: signer, time, what it covers, intact or not, what changed after it                 |
| `find`       | Every occurrence of a query, with its page and a line of context                                               |

### What a view reads

- **The file as Download writes it** `(default)`: the room's bake of the live changes over the stored file, the bake
  the room makes to check a Participant's signature ([Signing](signing.md#the-signed-file-is-checked-by-the-room)).
  Text edits, the page order, inserted and deleted pages, bookmarks and properties stand as the file has them.
- **LiveDoc's own** `(default)`: marks, threads, field values and recognised words are read from the live changes, so
  a mark keeps its ref, its author and its thread's state, and a recognised page says so.
  A mark the bake wrote is told from the file's own by its `NM`, the mark's id, and listed once, as LiveDoc's.
- **Where the room cannot bake** (a form whose fields calculate or format, or marks needing a face or a picture the
  document's blobs do not hold), the view reads the stored file, and its header says
  `live changes not in the text: <reason>`; marks, threads and field values still come from the live changes.
- A file the room cannot open, or one protected with a password, answers `pdf_protected` or `pdf_unreadable`.
- A stored file past `PDF_SERVER_READ_MAX_BYTES` answers `pdf_too_large_for_server` before anything is read, and one
  of more than `PDF_SERVER_READ_MAX_PAGES` pages before a page is.
- One that asks for more than the server gives a file answers `pdf_asks_too_much`, one that stopped its engine twice
  `pdf_stops_reader`, and an asker out of its time `rate_limited`
  ([Performance](performance.md#what-a-file-asks-for)).
- Views are served at `GET /api/documents/:id/pdf-documents/:tabId/view?view=<name>` `(default)`, with `pages`
  (`3-7`, `text` and `find`), `q` (`find`), `budget`, `door` and `json`, as every view takes them
  ([Document views](../024-agents/document-views.md)).
  The tab's own views (`?view=`) refuse a PDF tab with `invalid_value`, naming this one.
- Each view opens with one header line: `pdf "<name>" · <n> pages · PDF <version> · <size> · rev <rev>`.

### How each view reads `(default)`

- `overview`: the header, then `signed <n> · scanned <n> (<n> recognised)`, then
  `<n> marks · threads <open> open of <n> · fields <filled> filled of <n>`, then the file's title, author and subject
  where it names them.
- `outline`: one bookmark a line, two spaces a level, `"<title>" → page <n>`; `→ nowhere` where it leads nowhere a
  reader goes; `no bookmarks` where the file has none.
- `text`: each page under `## Page <n>`, with `(<label>)` where its label is not its number, then its lines;
  `(No text)` for a page with none.
  A page whose text is recognised words reads `## Page <n> · recognised text` and its words; a scan not recognised
  reads `(No text: a scan, not recognised)`.
- `fields`: one field a line in page order, `<name> · <type> · <value> · page <n>`, then `required`, `read-only` and
  `options <a> | <b>` where they hold; a signature field's value reads `signed` or `not signed`, a password field's
  never its value.
- `marks`: one mark a line in page order, top first, `<ref> <kind> · page <n> · "<text>" · <author>`, then
  `thread open` or `thread resolved` where it has one, and `the file's` for a mark only the file holds.
  The text is what a text mark covers, a typed mark's words, or nothing.
  A ref is the shortest start of the mark's id, four characters at least, that no other mark's id shares.
- `comments`: each thread in page order, `<ref> page <n> · "<anchor text>" · open|resolved`, then each comment
  indented, `<author> · <time>: <words>`; `no comments` where there are none.
- `signatures`: one signature a line, `<n>. <signer> · <time> · covers <the whole file|an earlier state> · <intact|
changed|unchecked>`, then `certifies <what it allows>` where it does; the certificate itself is never printed.
- `find`: `page <n>: <a line of context>` for each occurrence of `q`, case and accents ignored, then `<n> matches`.
- A budget keeps whole lines and says what it left out, as every view's ([Document views](../024-agents/document-views.md)).

- A page's text is labelled `## Page 3` (with its label where the file has one), so an agent quotes a page it read.
- A view never prints a password, a certificate, or the text of a protected PDF the server cannot read: such a view
  answers `pdf_protected`.
- **A page's picture** is the engine's own drawing of one page of the file as Download writes it, at a stated width
  (`PDF_PREVIEW_WIDTH_PX` by default), its longer side at most `PDF_PREVIEW_MAX_PX`, light paper always, marks
  included, Dark pages never.
  It is packed as a PNG in the Worker (`packages/pdf-documents/src/engine/page-png.ts`) `(default)`, never through
  `render-png`, which draws SVG.
  Served at `GET /api/documents/:id/pdf-documents/:tabId/preview?page=<n>&width=<px>`, `X-Page-Count` naming the
  pages; a page past the file answers `page_not_found` with `pages`.
- A view of a file past what the server holds answers `pdf_too_large_for_server`; the CLI then reads the file on the
  person's machine with the same engine and gives the same views.
  It bakes the live changes in as its download does, and says on stderr that it read the file there `(default)`.
  `pdf preview` draws a page there the same way `(default)`.

## Changesets

A PDF document changeset ([Agent changesets](../024-agents/agent-changesets.md)) is atomic, sequenced by the room,
attributed to the token, and revertable. Its operations:

| Operation                                            | Does                                                                                        | Least level |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------- |
| `highlight <text>` (or `underline`, `strikethrough`) | Marks the one occurrence of `text`, on a page where given (`--page`)                        | participate |
| `note <text\|page x y> <words>`                      | A note on the one occurrence of `text`, or at a place on a page                             | participate |
| `comment <text\|ref> <words>`                        | Comments on the one occurrence of `text` (highlighting it), or replies on a mark's thread   | participate |
| `resolve <ref>` / `reopen <ref>`                     | A thread's state                                                                            | participate |
| `fill <field> <value>`                               | Sets a field's value, checked against its type, options and format                          | participate |
| `remove <ref>`                                       | Deletes a mark the token's own, or any mark at `edit`                                       | participate |
| `replace-text <old> <new>`                           | Replaces the one occurrence of `old` in a page's own text ([Editing text](editing-text.md)) | edit        |
| `pages <op>`                                         | `move`, `delete`, `rotate`, `insert-blank`, `insert-from <document>`                        | edit        |
| `bookmark <op>`                                      | Adds, renames, moves or deletes a bookmark                                                  | edit        |
| `properties <key> <value>`                           | Sets a property: title, author, subject, keywords                                           | edit        |

- Extracting pages and replacing the whole stored file are no changeset's: the CLI's file verbs and repository sync's
  stored-file door do them (Webber, 2026-12-21).
- Text matches against the PDF as the api reads it at that moment, so an agent that read minutes ago lands where the
  words are now, or is told why not.
- A changeset applies as one transaction on the live changes and merges with what people are doing; reverting one
  takes back exactly its changes.
- **An agent never signs.** A drawn or a certificate signature is a person's act; no operation places one, and a
  changeset touching a signature field's value is refused (`signature_is_a_persons`).
- **An agent never redacts, protects or removes hidden information**: those destroy content for good and are a
  person's, in the surface ([Redaction and protection](redaction-and-protection.md)).
- An `edit`-level operation on a file with certificate signatures is refused with `would_invalidate_signatures`
  unless the changeset says `allow-invalidating-signatures`, as a person is asked first
  ([Signing](signing.md#changes-after-a-signature)).

### How a changeset is written `(default)`

- One operation a line, its words split as a text changeset's are: quoted text in `"…"` with `\"` and `\n`, blank
  lines and `#` comments skipped ([A text document's changesets](../024-agents/agent-changesets.md)).
- `highlight "<text>" [--page <n>]`, and `underline` and `strikethrough` alike: a text mark over the occurrence, in
  the mark's default colour, its words the text it covers.
- `note "<text>" "<words>" [--page <n>]` places a Note at the start of the occurrence; `note page <n> <x> <y>
"<words>"` places it `x` and `y` points from the page's top left corner as it is shown, turned or not.
- `comment "<text>" "<words>" [--page <n>]` highlights the occurrence and begins its thread with the words;
  `comment <ref> "<words>"` replies on the thread of the mark `ref` names, beginning it where it has none.
- `resolve <ref>` and `reopen <ref>` set the thread's state; a thread already so changes nothing, and says so.
- `fill "<field>" "<value>"`: a tick box takes `on` or `off`, a choice one of its options, a text its words.
- `remove <ref>` deletes the mark as a person deleting one does, its thread left; a mark only the file holds is
  removed as a person removes one, at `edit`; a locked mark is refused, `mark_locked`.
- A ref is a mark's ref as the `marks` view gives it, or its whole id; one naming no mark is `ref_not_found`.
- Text is found as Find finds it ([Reading surface](reading-surface.md)): case and accents ignored, a run of spaces as
  one, across a line's end; `--page` keeps the search to one page.
- An occurrence crossing a page's end is not found.
- Text is read from the file as a view reads it, its pages in the live changes' order; a mark lands on the stored
  file's page it names, in that page's own space.
- Results, a line an operation: `highlighted <ref> page <n> "<text>"` (`underlined`, `struck through`),
  `noted <ref> page <n>`, `commented <ref> page <n>`, `replied <ref>`, `resolved <ref>`, `reopened <ref>`,
  `already resolved <ref>`, `already open <ref>`, `filled "<field>"`, `removed <ref>`.
- The Editing operations, each an Editor's, act as a person's in the surface does
  ([Organising pages](organising-pages.md), [Document tools](document-tools.md)):
  - `replace-text "<old>" "<new>" [--page <n>]` swaps the one occurrence of the old words in the pages' own text
    boxes, as Find and replace finds and puts them ([Editing text](editing-text.md#find-and-replace)): the boxes as
    people grouped and edited them, their words as they stand, a later operation finding what an earlier one wrote;
    a box added by hand is no page's own text. A box whose font maps no characters is `text_not_editable`; a box past
    `PDF_TEXT_BOX_MAX_CHARS` is `text_too_long`. Its result is `replaced page <n> "<old>"` `(default)`.
  - `pages rotate <pages> 90|180|270|-90` turns each page that much more, clockwise, as Rotate does.
  - `pages move <pages> before|after <n>` moves the pages, in their order, to stand before or after page `n`.
  - `pages delete <pages>` deletes them as Delete does, their label ranges passed on; deleting every page is refused,
    `last_page`.
  - `pages insert-blank before|after <n>` inserts a blank page the size of the page before it as shown.
  - `pages insert-from <document> before|after <n>` inserts every page of another PDF document, as Insert ▸ From a
    LiveDoc document inserts it ([Organising pages](organising-pages.md#inserting)): `<document>` is its id, one the
    token's owner owns, else `document_not_found`; this document itself is `invalid_operation`. Its first PDF tab
    is baked as Download bakes it, and the bake is kept as a blob of this document's owner, counted against their
    allowance (`file_too_large`, `usage_exceeded`), kept only once the changeset applies; a dry run keeps nothing.
    Its pages take the document's next copy number; its bookmarks are left out `(default)`. A document with no PDF
    tab is `not_a_pdf_document`; a stored file that asks a password is `pdf_protected`, one whose changes cannot be
    baked into it `pdf_unreadable`, and a stored file past `PDF_SERVER_READ_MAX_BYTES` or a bake past
    `PDF_INSERT_FROM_MAX_BYTES` `pdf_too_large_for_server`. The other document's room reads and bakes it; a room out
    of reach is `room_unavailable`.
  - `<pages>` is a page, a range `3-7` or a list `1,3-4`, by the pages' numbers before the operation.
  - `bookmark add "<title>" page <n>` adds a bookmark at the end of the outline, to the top of page `n`.
  - `bookmark rename "<title>" "<new>"`, `bookmark delete "<title>"`, and `bookmark move "<title>"
before|after|inside "<title>"`: a bookmark is named by its title, found once in the outline as it stands, case
    ignored; none is `bookmark_not_found`, more than one `bookmark_ambiguous`.
  - `properties title|author|subject|keywords "<value>"` sets the property, as Description does; `""` empties it.
  - Results: `rotated <pages>`, `moved <pages>`, `deleted <pages>`, `inserted page <n>`, `inserted pages <n>-<m>`, `added bookmark "<title>"`,
    `renamed bookmark "<title>"`, `deleted bookmark "<title>"`, `moved bookmark "<title>"`, `set <property>`.
  - `allow-invalidating-signatures`, a line of its own, says the changeset may invalidate the file's certificate
    signatures; without it an Editing operation on a file holding one is refused, `would_invalidate_signatures`.
    Its result line is `allowing invalidating signatures`.
- A changeset holds at most `PDF_CHANGESET_MAX_OPERATIONS` operations and `PDF_CHANGESET_MAX_CHARS` characters.
- Sent as `POST /api/documents/:id/tabs/:tabId/changesets` on the PDF tab, `{ ops, summary? }`, `?dryRun=1`
  answering the result lines and writing nothing, as a text changeset is.
- Its id is `pc_` and ten characters; it is recorded beside the document's other changesets with its operations,
  results, summary, agent and undo step, listed and shown through the same doors, and reverted by
  `POST …/changesets/:changesetId/revert`, an Editor's as every revert, which undoes exactly its step; its threads are
  resolved, never deleted.
- The api applies the changeset in one transaction by a client of its own and sends the room the update as the token's
  owner, at the level the operations need; the room checks it as it checks a person's.
- Editors of the document see the change arrive, and a toast names the owner and the summary with **Undo**, as for a
  text changeset; the room relays a `pdf-changeset` notice after the update.
- A Participant runs every Reviewing operation; `remove` of a mark not theirs, and every Editing operation, needs an
  Editor (`level_too_low`, naming the line). A Viewer is refused `403`.
- Answers: `200` with `changeset` (null when nothing changed or on a dry run), `results` and `text`; a refusal
  with `error`, `line`, `operation` and `message`.

- Named rejections, each writing nothing: `text_not_found`, `text_ambiguous` (with each occurrence's page and line),
  `text_not_editable`, `text_too_long`, `page_not_found`, `field_not_found`, `field_value_invalid` (with why),
  `field_read_only`, `ref_not_found`,
  `not_a_pdf_document`, `document_not_found`, `file_too_large`, `usage_exceeded`, `stale_tab`, `stored_file_changed`, `pdf_protected`, `pdf_asks_too_much`, `pdf_stops_reader`, `pdf_reader_failed`, `rate_limited`,
  `pdf_too_large_for_server`,
  `level_too_low`, `would_invalidate_signatures`, `signature_is_a_persons`, and the limits' own names.

## Verbs, tools and commands

| Verb           | CLI                          | MCP tool           | Does                                                                 |
| -------------- | ---------------------------- | ------------------ | -------------------------------------------------------------------- |
| `pdf.view`     | `livedoc pdf view <view>`    | `read_pdf`         | A view above                                                         |
| `pdf.edit`     | `livedoc pdf edit`           | `edit_pdf`         | A changeset                                                          |
| `pdf.preview`  | `livedoc pdf preview <page>` | `preview_pdf_page` | A page's picture                                                     |
| `pdf.download` | `livedoc pdf download`       | `download_pdf`     | A bake, or the stored file with `--stored`; a link for MCP           |
| `pdf.import`   | `livedoc pdf import <file>`  | `import_pdf`       | A PDF as a new PDF document, from bytes; an address is never fetched |

- Each verb has a guide in `@livedoc/agent-verbs`, as every verb has, with one worked example.
- `create_document` with kind `pdf` needs bytes: a PDF document is never made from nothing by an agent
  ([Starting and finding](starting-and-finding.md), fork F12).
- The CLI bakes a download on the person's machine; the api has no download door of its own `(default)`.
- `download_pdf` answers the document's link in the editor and the file's name, `<name>.pdf`; File › Download
  there writes the file with every change baked in.
  The MCP never carries a PDF's bytes, nor a link holding a credential.

### Importing

- `pdf.import` reads a file on the person's machine; one past `FILE_TAB_MAX_BYTES` is refused before it is read,
  `file_too_large`.
- `import_pdf` takes the file's bytes as base64 `data`, at most `PDF_MCP_IMPORT_MAX_BYTES` once decoded; more is
  refused, `file_too_large`, naming `livedoc pdf import`.
- Bytes that are not a PDF by `%PDF-` are refused, `not_a_pdf`, as the editor refuses them
  ([Opening](files-print-and-sync.md#opening)); nothing is stored and nothing is made.
- The bytes are stored as the editor stores an arriving PDF: the blob store is asked first, so bytes it holds are
  never sent again, and they are sent whole or in parts ([Blob store](../006-document/blob-store.md)).
- Then one document is made with one PDF tab naming the stored file and its size, filed where a new document of the
  token's owner goes, and tagged with the client that made it, as `create_document` tags one.
- Its name is the file's without the extension, or `--name` (`name`); an MCP import without `fileName` or `name`
  is named `Untitled PDF`.
- A refusal of the api (`files_unavailable`, `usage_exceeded`, `file_too_large`) is answered by its name, and
  nothing is made.
- The CLI prints `+ pdf <ref> "<name>" · <n> KB · <link>`; the MCP answers the document's and tab's ids, its name,
  its size and its link.

## Share roles

An agent acts with its token's level: `edit` for every operation, `participate` for marks, comments, threads and
fields, `view` for views, previews and downloads. The room checks what a changeset touches, as it checks a person's
update ([Live editing and storage](live-editing-and-storage.md#the-rooms-op-kinds)).

## Limits

| Constant                       | Value   | Why                                                                                         |
| ------------------------------ | ------- | ------------------------------------------------------------------------------------------- |
| `PDF_VIEW_MAX_CHARS`           | 60,000  | `(default)` One view's answer; more is asked for by page range                              |
| `PDF_SERVER_READ_MAX_BYTES`    | 32 MiB  | `(default)` A stored file the api reads whole within a Worker's 128 MB ([Servers][servers]) |
| `PDF_SERVER_READ_MAX_PAGES`    | 5,000   | `(default)` The most pages the api reads for a view: about half a millisecond a page.       |
| `PDF_INSERT_FROM_MAX_BYTES`    | 30 MiB  | `(default)` A bake `pages insert-from` carries between rooms, under one room call's 32 MiB  |
| `PDF_PREVIEW_MAX_PX`           | 2,000   | `(default)` A preview's longer side                                                         |
| `PDF_PREVIEW_WIDTH_PX`         | 1,000   | `(default)` A preview's width where none is asked                                           |
| `PDF_CHANGESET_MAX_OPERATIONS` | 500     | `(default)` One changeset; a larger job is several                                          |
| `PDF_CHANGESET_MAX_CHARS`      | 200,000 | `(default)` One changeset's text                                                            |
| `PDF_MCP_IMPORT_MAX_BYTES`     | 10 MiB  | A PDF sent through the MCP, as base64; a larger file goes through the CLI                   |

## Telemetry and observability

- `Cli · Used · Pdf<Verb>` (`PdfView`, `PdfEdit`, `PdfPreview`, `PdfDownload`, `PdfImport`),
  `Mcp · Used · <Tool>` (`ReadPdf`, `EditPdf`, `PreviewPdfPage`, `DownloadPdf`, `ImportPdf`),
  `Agent · Viewed · Pdf<View>`, and the changeset events agents already have
  (`Agent · Applied`, `Conflicted`, `Reverted`). Never text.
- Fingerprints: `[pdf] changeset applied operations=<n>`, `[pdf] changeset refused name=<name>`,
  `[pdf] changeset dry-run operations=<n>`, `[pdf] changeset nothing operations=<n>` (or `id=<id> why=<why>` on a
  revert), `[pdf] changeset reverted id=<id> by=<id>`, `[pdf] changeset unrecorded id=<id> error=<error>`,
  `[pdf] view name=<view> pages=<n> chars=<n> ms=<n>`, `[pdf] view-refused name=<refusal> found=<what>`,
  `[pdf] preview page=<n> width=<px> bytes=<n> ms=<n>`, `[pdf] import bytes=<n> held=<yes|no> door=<cli|mcp>`,
  `[pdf] import-refused name=<refusal>`.
- Fingerprints of `pages insert-from`, in the other document's room:
  `[pdf] insert-read document=<id> tab=<id> pages=<n> bytes=<n>`,
  `[pdf] insert-read-refused name=<refusal> found=<what>`; in this one:
  `[pdf] insert-from refused name=<refusal> document=<id> line=<n>`,
  `[pdf] insert-from room-failed document=<id> error=<error>`,
  `[pdf] insert-from kept document=<id> from=<id> key=<key> bytes=<n>`,
  `[pdf] insert-from unkept name=<refusal> document=<id> key=<key>`.

## Tests

- Each view on each corpus group prints what the surface shows; measured for cost with
  [Evaluate MCP output](../../instructions/evaluate-mcp-output.md).
- Each operation applies, merges with a person's concurrent change, and reverts; each rejection is raised by a test
  and writes nothing.
