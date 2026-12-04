# Migration of stored sheets

**Status: specified; the plan and its dry run are built** (`planSheetMigration` in `@livedoc/sheets`, what a
document becomes, worked out without touching it, and counted across documents behind `SHEETS_MIGRATION=dry`).
The run is built in place and split (`sheetMigrationRun` in its room, `runSheetSplit` for the spreadsheet, the sweep at
`run`), with its re-pointing, and its way back (`sheetMigrationRestore` in its room, the sweep at `restore`, the copy's
expiry in the room's upkeep). Run on docs.nu on 30 November 2026: 177 documents asked, 12 migrated in place, 1 split
into a new spreadsheet, 164 with nothing to move, none failed; the switch is off again. The way back stays open for
30 days: its copies expire on 30 December 2026, and the Plan Sheet's code, this migration and `restore` go after
that (plan 0020 Phase 16, R2).

How the Plan Sheets already stored become spreadsheets (S3, ruled 2026-11-18: migrated once into the new model,
with no compatibility layer beyond the 30-day way back).

## What there is

On 2026-11-18 production held 124 documents and its telemetry since 2026-10-25 held no Sheet event; stored sheets
are likely none or a handful (inferred: rooms are not countable from D1). The migration is still specified whole,
so no stored sheet is ever left behind.

## What it does

- A document whose tabs are **all Sheet tabs** becomes a spreadsheet in place: each Sheet tab a sheet tab, same name
  and order. Other sheets on one tab (copies, older Sheets) become sheet tabs after it, in element order.
- A document **mixing** Sheet tabs with other tabs keeps the other tabs; its Sheet tabs (and Sheet elements on
  general tabs, from before Sheet tabs) move to one new spreadsheet named "<Document> Sheets" in the same folder, with
  the same owner and share links, in tab order (default). The tabs they leave are removed; a Sheet element's tab keeps
  its other elements.
- Cells, formats (each distinct format becomes a style), merges, filters, validation and format rules, named ranges,
  freeze, sizes and comments carry over unchanged in meaning; charts anchored in a Sheet become charts of
  the workbook at the same place.
- A card table's rows stay as the plain cells they last showed; only its links, drafts and Controls column are
  dropped (a Controls column no longer on the sheet is skipped: no write has kept a stored table in step since card
  tables went), and a sheet set up from Plan cards becomes an ordinary sheet (C6 and S3, ruled 2026-11-18).
  Nothing a person typed is lost; a draft row's typed values stay in its cells.
- A Sheet tab's first Sheet keeps its tab and name; a sheet's name that breaks the sheet name's rules, or is taken,
  is fitted to them (`SheetName.fit`), and a second Sheet of the same sheet (a paste) moves nothing more (default).
- A sheet no Sheet element shows only waits to expire, and is left; a Sheet tab with no Sheet goes (default).
- The workbook's file format is ODF (C5); its settings take the document owner's locale
  and time zone.
- Formulas reading another sheet that moved with them still read it; dashboard slots and form responses are
  re-pointed at the spreadsheet's sheets ([Plan's links](plan-links.md)).

## How it runs

Ruled (director, 2026-11-20): a background job behind a Worker variable, as the content move was
([Moving content into rooms](../006-document/document-storage-move.md)); no admin routes.

- **The switch**: the api's plain variable `SHEETS_MIGRATION`; absent (every fork's default) is off, `dry` plans,
  `run` migrates ([The run](#the-run)) and `restore` puts migrated documents back ([The way back](#the-way-back)).
  docs.nu sets it in `hosted-vars.json`.
- **A dry run** (built): while the switch is `dry`, each minute up to 25 documents not planned yet, oldest first,
  are asked by their rooms what they would become. Each room reads through its read-only view (the summaries'
  refresh's: no schema step, no move, no handover, no write noted), reading only the tables its schema holds.
  Each answer is written to D1's `sheet_migration_plans` as counts (kind, tabs, sheets, cells, card tables, charts,
  tabs removed, sheets left), never content, with the room's own Durable Object id (an opaque id), logged
  `[sheets-migrate] dry <documentId> kind=<kind> tabs=<n> sheets=<n> cells=<n> room=<roomId>`. A failed plan is
  named and tried again after an hour; a room whose content has not moved yet fails as not ready.
- **Nothing written, room by room** (director, 2026-11-29): people write rooms too, so a namespace's total proves
  nothing. Each counted room's rows written are read from Cloudflare's analytics by its id in the minute its count was
  planned; every one must be 0, and a room that shows writes is checked against its own requests that minute.
- **Where it runs** (director, 2026-11-29): the switch moves only through a merged PR and its deploy. A preview
  first, holding seeded documents of every kind it counts (all Sheet tabs, Sheet tabs mixed with others, Sheet
  elements on general tabs, card tables, charts, none); then production; then the switch goes off by PR, the counts
  staying in D1 as the record for the run's decision.
- **The operator's read** (built): `scripts/sheets-migration.ts dry (--local | --remote)` in `apps/api` reads those
  rows through wrangler, never writing, prints the totals by kind and every failure, and exits non-zero until every
  document is planned and none failed. Run on preview, then production, before any write, with Webber's yes.
- **The run's read** (built): `scripts/sheets-migration.ts run (--local | --remote)` reads `sheet_migration_runs` the
  same way: the documents by outcome (none, in place, split, failed, restored, not run yet), each migrated document
  with its room (and a split's spreadsheet), and every failure; it exits non-zero until every document has run and
  none failed.

## The run

Built where its targets exist (Phase 16): with the switch at `run`, once Plan no longer makes Sheet tabs.

- **Which documents**: each minute up to 5 documents not run yet, oldest first, are asked by their rooms to migrate
  (default, D526: a run writes whole documents, so fewer a minute than a count). Every document is asked, not only
  those the dry run planned, so a document copied since is migrated too. Each outcome is written to D1's
  `sheet_migration_runs` (none, migrated, failed, restored; the plan's counts; the spreadsheet a split made; when):
  logged `[sheets-migrate] <documentId> kind=<kind> tabs=<n> sheets=<n> cells=<n> room=<roomId> checks=passed` (a
  split's adding `spreadsheet=<id> copy=passed`: written only once its checks held, so each line is its room's proof),
  a document with
  nothing to move `[sheets-migrate] none <documentId>`, a failure `[sheets-migrate] failed <documentId> <reason>`, tried
  again after an hour. One document is run at a time. The links scoped to a tab a run removed are revoked, as a removed
  tab's are, logged `[sheets-migrate] links.revoked <documentId> tab=<tabId> count=<n>`.
- **In the room**: the room plans its document again from what it holds now, through its gate (a run writes), and
  carries the plan out in one transaction: all of it lands, or none of it and the failure is named. A document already
  migrated, or a spreadsheet, answers `none`: the run is idempotent.
- **Quiet rooms only** (default, D538): a room carries out a plan only when nothing but its own upkeep and drain has
  written to it for 10 minutes (`SHEET_RUN_QUIET_MS`: a person at work writes within a minute or two, as the dry run's
  one room written to showed, while the hourly retry still finds nearly every document quiet). A busy room answers
  `failed busy` and is tried again after the hour. The room counts those writes; the run reads the count when it
  plans and again inside its transaction, just before writing, and a write between fails it (`check=edited`). A split
  carries the count from its first ask to its second, so an edit while its spreadsheet is made fails it too.
- **In place**: the document gains its workbook (en-GB and UTC, as a spreadsheet the api makes from a template: no
  person's locale or time zone is stored, default, D527),
  and its Cards From names the document itself. Each Sheet tab keeps its id and order and loses its elements; each
  further sheet gets a new sheet tab after its own; each sheet takes its planned name. Charts anchored in a sheet
  become charts of that sheet at the same place, their type, range, columns and look kept. Card tables, their drafts and
  their Controls columns go; a waiting setup is dropped.
  - A chart's place is the cell its px fall in by the sheet's stored sizes (a row fitted to its text counts at its
    stored height), and the px into that cell; its size is held to a sheet chart's (default, D533).
  - A Controls column goes as a person's Delete Column takes it, only while no cell lies in it and no formula reads
    it; one that does stays a plain column (default, D534: nothing typed is lost, and no other cell changes).
  - A sheet that would hold more objects than a sheet takes, or a chart that is not one, fails its document
    (`check=charts`) and nothing of it moves (default, D535).
  - A sheet left (one no Sheet element shows) is set aside under a tab no document holds, as a spreadsheet's deleted
    sheet is kept, so no sheet tab shows it and it expires (default, D541: in a spreadsheet a sheet tab is its sheet,
    so one left on its tab would stay referenced beside the sheet the tab shows).
- **Split**: the run first makes the spreadsheet "<Document> Sheets" through the create every document takes, as the
  document's owner, in the document's folder, with the workbook, the Cards From naming the document, and every moved
  sheet whole (cells, formats, layout) as in place. Its id is keyed by the document (default, D528: as D523's key, so
  a retry finds the one made before and never makes a second). Then, in the document's own transaction: its Sheet tabs
  go; Sheet elements and the charts anchored in them leave general tabs; where its first Sheet tab was, a Dashboard tab
  of the same name links the spreadsheet through a Spreadsheet slot ([Starts and tours](plan-links.md)). When that
  transaction fails, the spreadsheet just made goes to the Trash, logged `[sheets-migrate] spreadsheet.discarded`.
  - The room is asked twice: first for the sheets as the spreadsheet takes them, with a digest of each one's cells;
    then, once the spreadsheet holds them, to carry its own half out. A sheet whose cells changed between the two
    fails its document (`check=cells`), and the spreadsheet goes to the Trash.
  - Each moved sheet keeps its id in the spreadsheet (default, D536: so a formula between moved sheets, and anything
    re-pointed, names the same sheet by the spreadsheet alone).
  - The Dashboard is a new tab (default, D537: the Sheet tabs all go, so a link scoped to one is revoked as any
    removed tab's is, never left opening a Dashboard it was not given for).
  - A document whose Sheets sat only on general tabs, with no Sheet tab, gains the Dashboard named "Sheets" right
    after the first tab a moved Sheet element sat on (default, D542: beside where the Sheet was).
  - Before the document's half, the spreadsheet's own room reads back each sheet's cells by count and digest; one
    that differs fails its document (`check=copy`) and the spreadsheet goes to the Trash.
  - A create the owner is refused (their limits) fails the document (`spreadsheet_refused <status>`), nothing made.
- **Share links** (default, D529): for each share link the document has, the spreadsheet gains one of the same role;
  the codes differ, as a code opens one document. The document's own links reach the spreadsheet through its slot's
  **Open**, where the spreadsheet's access decides.
  Only links to the whole document are twinned, each keeping its end, and the spreadsheet takes the document's share
  password, so no one reaches its cells who could not reach them before. Twins are made once the document's half
  lands, logged `[sheets-migrate] links.twinned <documentId> count=<n>`.
- **Re-pointing** in a split document, inside its transaction ([Plan's links](plan-links.md)):
  - a Dashboard slot showing a Sheet tab shows the spreadsheet (a Spreadsheet slot);
  - a Sheet Figure, Column Summary or Trend of a moved sheet names the spreadsheet (`documentId`), same cells;
  - a Sheet Chart slot showing a chart element of a moved sheet becomes a Sheet Chart from the spreadsheet over the
    same range and type, and the element leaves the dashboard tab;
  - a form answering into a moved sheet answers into the spreadsheet's sheet (`documentId` on `form.sheet`), and the
    spreadsheet keeps the form's connection, made with it; more such forms than a spreadsheet keeps fail the document
    (`check=forms`) before anything is made;
  - a slot or form naming a sheet that did not move (one left to expire) is left as it was, and reads as a sheet
    deleted reads.
- **Its checks**: before the transaction commits, the room reads back what it wrote. Every moved sheet holds the cells
  it planned, by count and by a digest of their inputs; the document is a spreadsheet (in place) or holds no Sheet
  (split); no slot or form names a moved sheet or a removed Sheet tab in the document's own terms (`repoint`), so
  every re-pointed one names the spreadsheet. A check that fails rolls the transaction back and
  fails the document by name (`[sheets-migrate] failed <documentId> check=<check>`).
- **Open editors** (default, D532): a migrated room ends its open connections, and each editor loads the document
  again as it now is; a Plan document become a spreadsheet opens as one.
  - The room closes every socket once its transaction lands with **4009** (`DOCUMENT_MIGRATED_CLOSE`, reason
    `document-migrated`), logged `[sheets-migrate] sessions.closed <documentId> count=<n>`: in place, and a split's
    document once its half lands (its spreadsheet is new, so none is open on it). A run that fails closes none.
  - The editor stops reconnecting and loads its page again, as after an access change, with no notice: what it
    shows next is the document as it now is.
  - The command line's room stream joins again, as after any drop, and reads the document as it now is.

## The way back

- Before the transaction, the room keeps the document's rows the run changes as they were: its tabs, their order and
  folders, and its sheets' heads (tab, title, layout) and row and column orders (default, D530: a run changes no
  cell's input, so cells need no copy; the formats it moved into styles are moved back from the styles). The copy is
  kept 30 days from the run, then removed by the room's upkeep, logged `[sheets-migrate] backup.expired <documentId>`.
- With the switch at `restore`, each minute up to 5 documents recorded migrated in the last 30 days, not restored,
  and not tried in the last hour are asked by their rooms, one at a time, to put their document back. A restore does
  not wait for a quiet room (default, D540: it is the operator's way back, and what is put back is the copy, whatever
  was written since).
- **In the room**, in one transaction: the tabs the document holds now that the copy does not (a split's Dashboard,
  a sheet tab added since) go, their tab-scoped links revoked as a run's removed tabs' are; each copied tab's name,
  body, order and folder come back; each copied sheet's head and row and column orders come back; the formats in
  styles go back into their cells, and the styles and the workbook go; the sheets are settled, so each sheet a tab
  shows again is referenced again and none expires. A cell typed since stays, in its sheet; a sheet added since is
  left to expire.
- **Its checks**: every copied sheet is still held before anything is written (`check=sheets`); before it commits,
  the document has no workbook (`check=workbook`) and holds exactly the copy's tabs in the copy's order
  (`check=tabs`). A check that fails rolls it back.
- **Once**: the copy goes in the same transaction (default, D539: a document is put back once, and a second ask
  changes nothing). A room holding no copy answers so; as only a restore removes a copy within its 30 days, the
  sweep records it restored.
- A room that puts its document back ends its open connections as a run does ([Open editors](#the-run)), so each
  editor loads the document as it was.
- A split document's spreadsheet goes to the Trash once its room has answered (default, D531: kept there 30 days, so
  nothing typed in it since is lost at once).
- Each is logged `[sheets-migrate] restored <documentId>` (with `copy=none` when the room held none) and recorded
  `restored` in `sheet_migration_runs`. A failure is logged `[sheets-migrate] restore.failed <documentId> <reason>`;
  the document stays recorded migrated, with the failure and its time, and is tried again after an hour. Each sweep
  logs `[sheets-migrate] restore sweep found=<n> restored=<n> failed=<n>`.
- Once the Plan Sheet's code is removed, `restore` is no longer offered, and the copies go with it.

## What a person sees

Nothing changes in what they see beyond the new surface: their Sheet tab opens as a sheet of a spreadsheet with the
same cells, and a document that mixed them shows a link to "<Document> Sheets" where its Sheet tabs were.
A one-time notice on the first open says "Sheets are now spreadsheets: same cells, more of Google Sheets'
tools." with **Learn More** (the help article) and **Got It**.
