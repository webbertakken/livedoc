# Document storage

Each document's content lives in its own SQLite-backed Durable Object, its `DocumentRoom`, one object per document id.
D1 keeps what the Explorer lists and what reads across documents need, and hears about content through the room's
outbox.
Both sit in the one live service, the api Worker ([One live service](../003-system-architecture/one-live-service.md)).

Ported by hand from upstream `77e511638f` (content into each canvas's room, a listing fed by an outbox) and
`8be9a0be46` (shared tabs between rooms); the outbox mechanics follow upstream's index-app outbox kit
([Upstream](../002-project-scope/livediagram-upstream.md)).

## Words

- **Room**: a document's `DocumentRoom` object; it relays the document's realtime traffic and stores its content.
- **Content**: what a document holds, as opposed to where it is filed or who may open it (the list below).
- **Listing**: the D1 rows the Explorer, Home, the Inbox and the Timeline read; never the content itself.
- **Content summary**: the small JSON a room pushes to its `documents` row: what the listing shows of the content.
- **Outbox**: the room's own table of what D1 still has to hear, a key per changed thing.
- **Drain**: one pass of the room's alarm that pushes outbox keys to D1 and deletes the keys it pushed.
- **Holder**: a document holding a shared tab ([Tab ↔ document many-to-many](tab-document-many-to-many.md)).

## What the room holds

Everything a document holds as content, in its SQLite, made on first use and versioned by its own schema steps:

- **The document row**: the slide deck ([Presentation mode](../012-collaboration/presentation-mode.md)), the item type
  catalogue and its revision, the item counter and revision ([Item types](../026-plan/item-types.md)), the content's
  last save and its creation time.
- **Tabs**: one row per tab, its body as JSON ([Per-tab storage](per-tab-storage.md)), with its revision.
- **Tab order and folders**: the document's tab order and each tab's folder ([Tab folders](tab-folders.md)).
- **Tab stats**: each tab's mode, element count, comment count and size, for the Details view.
- **Image references**: which gallery images each tab places ([Images](../009-elements/images.md)).
- **Agent changesets**: the changeset log and its parts ([Agent changesets](../024-agents/agent-changesets.md)).
- **Items**: the document's cards and their fields ([Working in Plan](../026-plan/plan-mode.md)).
- **Plan board statuses**: which statuses each board shows, derived from the tab, for the document's own reads.
- **Sheets**: each sheet, its cells and which tabs reference it ([Sheet](../029-sheets/sheet.md)).
- **Tab shares**: the other holders of each shared tab, and what they are still to hear.
- **The outbox** (below).
- **Room state**, in the object's key-value storage as before: the order state, the collaboration ledger, the live
  poll, the facilitator baton, selections and agent presence ([API app, Realtime model](../015-api/api.md)).

A tab is still one row, capped at the size in [API app, Tab size](../015-api/api.md); a Durable Object's SQLite holds
at most 2 MB in a row, so the cap stands.

## What D1 keeps

- **The listing**: `documents` (title, owner, team, folder, source, the creation intent, Trash, sharing, the share
  password, dates) with its **content summary**, opens, favourites, tags, hide from Recent.
- **Sharing**: share links, shared-with rows, form links and their reads and reports.
- **Cross-document indexes** the room's outbox feeds: the Inbox's comment threads and actions, the cards assigned to
  someone, the images each document places, the blobs each tab holds ([Blob store](blob-store.md#holds-and-retention)),
  and content search ([Content search](../013-workspace/content-search.md)).
- **The Timeline** and everything else not content: people, teams, folders, tokens, images and grants, the Google
  Drive mirror, shape libraries, the workbench, guest voters, telemetry.

No tab body, tab order, tab stat, image reference by tab, changeset, item, sheet or cell is in D1.

## The content summary

`documents.content_summary` is the listing's view of the content, pushed by the room:

- how many tabs the document has;
- the first tab's element count, which decides an empty row's preview;
- the document's stats (last mode, elements, comments, bytes), the Details view's columns;
- whether any of the document's tabs holds content, by the
  [Empty document clean-up](../013-workspace/empty-document-cleanup.md#which-documents)'s test. The clean-up moves
  nothing on this answer alone: it asks the room again, which also looks beside the tabs and in the history;
- whether it is a spreadsheet (Copy To's picker) and whether it holds a text document (Compare documents' picker,
  [Review](../034-text-documents/review.md#the-dialog)); a document not summarised since reads as neither.
- where its first tab is a PDF tab, `pdf`: its pages as they stand and whether its stored file is signed, protected or
  unreadable, as the room read it ([Starting and finding](../035-pdf-documents/starting-and-finding.md#finding-it)).

In a [spreadsheet](../029-sheets/spreadsheet.md) a sheet tab's content is its sheet's filled cells (default):

- a sheet tab counts its filled cells where a tab counts its elements, so a spreadsheet with a cell is never empty;
- a tab that holds only what no count takes in (a chart over empty cells, a page with a text box) counts one, so the
  Explorer asks for its preview;
- its stats count the filled cells as elements and add their stored bytes to the tabs';
- a cell write marks the document saved, which pushes the summary again.

A create writes the first summary with the document, so a new row never reads empty for want of a push.
A summary that is missing reads as unknown: never empty in the Explorer, and never moved to the Trash by the clean-up.

### Refreshing the summaries

A field added to the summary reaches a document only when its room pushes again, so a document unedited since lacks
it: an older text document never lists in Compare documents' picker. A one-off refresh re-pushes every document's
summary from its room (director, 2026-11-26), as a background job behind a Worker variable, as the
[content move](document-storage-move.md) and the [Sheets migration](../029-sheets/migration.md#how-it-runs) are; no
admin routes.

- **The switch**: the api's plain variable `SUMMARY_REFRESH`; absent (every fork's default) is off, `dry` counts and
  `run` writes. docs.nu sets it in `hosted-vars.json`: a dry run on preview, then production, with the director's
  yes; the run only with Webber's, given the dry run's counts.
- **A dry run**: while the switch is `dry`, each minute up to 25 documents not checked yet, oldest first, are asked by
  their rooms for their summary, compared with D1's, and the answer is written to D1's `summary_refreshes` as flags
  (would change, would gain `textDocument`), never content. Each is logged as
  `[summary-refresh] dry <documentId> changed=<0|1> textDocument=<0|1>`. A failed check is named as
  `[summary-refresh] failed <documentId> <reason>` and tried again after an hour. The switch goes back off, a change
  of its own, once the counts are in.
- **What changed** (director, 2026-11-26): each check also records which of the summary's fields differ, by name
  (`v`, `tabs`, `firstTabCount`, `tabCounts`, `stats`, `stats.mode`, `stats.elements`, `stats.comments`,
  `stats.bytes`, `hasContent`, `spreadsheet`, `textDocument`, `pdf`; `order` when every value is the same but the text is
  not; `other` when a key none of these names differs; `missing` with no stored summary; `unparseable` with one that is not JSON), `hasContent` before and after, and
  the numeric differences (tabs, first tab's count, elements, comments, bytes, and how many tabs' counts differ). Never
  a tab's id, a name or any text. The log line adds `fields=<names>`. The pass that first records them starts from an
  emptied table, still `dry`.
- **Content never lost by the refresh**: the run writes no summary that turns `hasContent` from true to false, since
  that would offer a document to the empty clean-up. Such a document is skipped, recorded as skipped
  (`has_content_lost`), logged as `[summary-refresh] skipped <documentId> has_content_lost`, and never tried again.
  A false-to-true flip is written.
- **A read that writes nothing** (director, 2026-11-26): a room asked for its summary reads its SQLite through a
  read-only view, which takes no schema step, refuses any write and tells the room of none, so no upkeep or
  compaction is armed. A room whose schema is behind lacks the newer tables: the summary asks only of the tables the
  room holds, a live tab kind whose digest table is not there yet having no tab and no sheets table meaning no
  spreadsheet (director, 2026-11-27: the second production dry pass read such rooms' tabs as none). A read the view
  cannot make is never taken for no rows: it fails by name (`DocumentReadFailedError`), logged as `[document-db]
read-failed statement=<the tables it names> error=<SQLite's message>`, and the document is recorded failed with that
  name; a room never written (no schema) reads as empty, logged `[document-db] read-no-schema`. It skips the handover and the move: a room whose
  content has not moved is refused, a named failure. A room's wake sets no alarm it already holds, and a batch of
  reads arms nothing. A wake's clean-up of agent presence already past its expiry is the only write it may still make.
- **The run**: while the switch is `run`, each minute up to 25 documents not written yet are asked the same, and a
  changed summary is written only if D1's is still the one compared (a push in between is newer and stands); a
  document's saved time never moves. Each is recorded written and logged as
  `[summary-refresh] wrote <documentId> changed=<0|1> textDocument=<0|1>`. Running it twice changes nothing more.
- **The operator's read**: `scripts/summary-refresh.ts report (--local | --remote) [--run]` in `apps/api` reads those
  rows through wrangler, never writing. It prints for its environment the documents, how many are checked, would
  change, would gain `textDocument` and are written, how long the pass took (first check to last), and every failure
  with its reason. Then how many documents each field differs in, with each numeric field's range of differences,
  every `hasContent` flip by document id and direction, and every document skipped. A skipped document counts as
  settled. It exits non-zero until every document is checked (dry) or written (`--run`) and none failed.
- **No way back is kept**: a summary is derived from the room, which still holds everything it is made from; the
  next push writes the same again.
- **Afterwards**: `summary_refreshes` is the run's record until the run is complete; the change that removes the
  switch then empties it by a migration, leaving the table and the sweep, empty and off, for a later field's refresh
  (director, 2026-11-26).

## Reaching the content

- The api Worker authenticates the caller and runs its cross-cutting gates (rate limits, read-only tokens,
  workbench confinement, body caps), then hands every request under `/api/documents/:id/` to the document's room,
  with the caller as plain data.
- The room runs the same route handlers, with the same access checks, against its own SQLite for content and D1 for
  everything else; the editor, the MCP server and the CLI see the same wire.
- Creating a document writes its D1 row and has its room store the content; the request answers once both have.
- Reads that span documents (lists, Home, the Inbox, search) read D1 only, never a room.
- A request about one document's content from outside its routes (a snapshot, an image's place, a copy, a share
  link's preview, a public form's response) asks that document's room.

## The outbox

- **Kept by triggers.** Triggers on the room's tables add a key in the same transaction as every write: the summary,
  each changed tab, the document's images. No write path can forget the listing, and a save makes no D1 round trip.
- **Queued once.** A key that waits is left as it is by every write after the first; one a drain has read
  (`outbox_taken`) is queued anew, so what is written while a drain runs goes with the next
  ([What one cell costs](../016-platform/written-rows.md#what-one-cell-costs)).
- **Drained on idle.** The room's alarm drains the outbox 2 seconds after a write, and at most once a minute.
- **Bounded.** A drain pushes at most 50 tabs; the rest go in the next drain, straight after.
  At most 6 D1 writes are in flight at once.
- **Retried.** A drain that fails keeps every key it did not push and tries again a minute later.
  A key written again during a drain stays for the next one.
- **Never stranded** (issue #802): while the outbox owes D1, the room holds an alarm. A part of the alarm that fails
  (agent presence, the baton, the drain, the shares, upkeep) is logged as `[room-alarm] failed id=<documentId>
part=<part>` and the others still run; the next alarm is set whatever failed. An alarm the storage refused to set is
  logged as `[room-alarm] arm failed id=<documentId>` and set again at the room's next write or wake. The room
  keeps when its outbox first came to owe D1; a drain of an outbox owed for over 10 minutes (`OUTBOX_OVERDUE_MS`,
  (default)) is logged as `[outbox] overdue id=<documentId> keys=<n> age=<minutes>m`, whether D1 was down or the room
  lay without an alarm until a wake. A wake drains what is owed at once.
- **What a drain pushes**: the content summary and `saved_at` to `documents`; per changed tab, its comment threads and
  actions for the Inbox, its cards assigned to someone, its search text, and the blobs it holds where its kind holds
  any; the document's whole set of placed images. A tab that has gone takes its rows and its tab-scoped share
  links with it.
- **Lag.** The listing, the Inbox, image usage and search trail a write by up to about a minute; the editor and every
  read of one document's content never do.

## Purging and copying

- Purging a document (the [Trash](../013-workspace/trash.md)'s purge, Take Offline, deleting an account) deletes its
  D1 rows and has its room delete everything it stores, after telling the holders of its shared tabs.
- A room that cannot be reached stays owed a purge: D1 keeps a tombstone until the room confirms, tried again by the
  daily sweep. A tombstoned document cannot be opened.
- Copying a document copies its content from one room into the other's, in one transaction there.

## Upkeep

Each room runs its own upkeep from its alarm: changesets past their retention and unreferenced sheets go.
The D1 crons for them, the tab stats backfill and the image reference backfill go away.

## Cost

A room is billed while it answers a request or runs its alarm; an idle document costs nothing and its sockets
hibernate. A document under heavy API traffic keeps its room awake for that traffic.

## Existing documents

Documents saved before this change move from D1 into their rooms once, verified one by one, before D1's content
tables are dropped ([Moving content into rooms](document-storage-move.md)).

## Cross-references

- [Per-tab storage](per-tab-storage.md): why a tab body is a row of its own.
- [Tab ↔ document many-to-many](tab-document-many-to-many.md): shared tabs between rooms.
- [API app](../015-api/api.md): the endpoints and the realtime model.
- [Content search](../013-workspace/content-search.md): what the search text is and how it is matched.
- [Inbox](../013-workspace/inbox.md): what the outbox feeds it.

## Invariants and edge cases

The invariants and edge cases the code and its tests cite by id.

- **G2** no write after purge: `document-outbox.test.ts`.
- **G3** a tombstoned document cannot be opened, at no read of its own: the removal deletes the document's D1 row in
  the batch that writes its tombstone, a create of the same id purges the room first, and every route under
  `/api/documents/:id/` reads that row before it serves or writes anything (`document-purge-guard.test.ts`, every
  documented route).
- **R1** schema on first write only: `document-schema.test.ts`, `document-db.test.ts`.
- **R3** every write path keys the outbox: `document-outbox-keys.test.ts`, one case per table.
- **R4** a room owing D1 always holds an alarm: after any part of its alarm fails, after the storage refuses an alarm,
  and across a wake (`room-alarm.test.ts`).

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D7** Which outbox keys a room keeps: Five kinds: `summary`, `tab` (per tab id), `cards`, `items`, `images`; the four
  document kinds share one D1 unit, each tab has its own, so a tab's push fails alone (default).
- **D8** How a drain groups its D1 writes: One D1 batch per unit, at most 6 in flight; the tabs' units are built
  first and the document's after them, since a tab's unit refreshes what the document's reads (a live tab's digest and
  the image references it holds), so one drain carries both; only succeeded units' keys go (default).
- **D9** Where the stats and the empty test are worked out: In the room, the D1-era SQL moved unchanged into the room's
  queries (default).
- **D10** Which requests the worker hands to the room: Every path under `/api/documents/:id/`, as upstream; the
  collection (list, create), the realtime admission and the copy stay in the worker (default).
- **D11** The order of a create's two writes: The room first, then the D1 row; a failed D1 insert purges the room
  (default).
- **D12** How an unreachable room is purged later: A D1 tombstone, retried by the daily cron, 300 a run, at most hourly
  per room (default).
- **D13** Which write wins when two holders write in the same millisecond: The larger SHA-256 of the body, so every
  holder picks the same (default).
- **D14** What the row-cap constants are called once D1 no longer holds tabs: `SQLITE_ROW_MAX_BYTES`,
  `SQLITE_ROW_HEADROOM_BYTES`; `MAX_TAB_BYTES` unchanged (default).
- **D15** How a worker call to a content module is prevented: Content modules take `DocumentEnv`; the worker's `Env` has
  no `DOCUMENT_DB`, so it does not compile (default).
- **D16** What a request answers when its room fails: 503 `room_unavailable` with `Retry-After`, logged
  `[room-route] failed` with the document's id, the path and the error's `retryable` and `overloaded` marks, and the error
  itself, its `internal error; reference = <id>` included (default). A create names the id it was making, which its
  path (`POST /api/documents`) does not hold. A create so refused has kept nothing, so the api client sends it once more, the same id
  ([CLI](../015-api/cli.md) E25). A `GET` or `HEAD`
  whose error is marked `retryable` and not `overloaded` asks once more first, through a fresh stub
  ([api: When a request fails](../015-api/api.md#when-a-request-fails), "A read asks once more").
