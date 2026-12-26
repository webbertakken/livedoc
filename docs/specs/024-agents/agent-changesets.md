# Agent changesets

**Status: built.** Closed livediagram-app/livediagram.app#343. Operations are the full
[edit operations](edit-operations.md), in the line form or JSON, plus `replace`. Every answer carries the [lint](diagram-lint.md) of the tab it leaves; the
[agent presence](agent-presence.md) refresh is not built yet.

Every agent write to a tab is a **changeset**: one atomic write, applied by the api, sequenced by the document's
room, shown live to everyone with the tab open, credited to the person whose token wrote it, and revertable as one
unit. The whole-tab `PUT` stays the editor's own autosave path and nothing else's (see
[Whole-tab saves and tab renames](#whole-tab-saves-and-tab-renames)).

## Why

Before changesets an agent wrote a tab with the editor's whole-tab `PUT` ([API app](../015-api/api.md), "The
persistence boundary"). That write never reached the room, so:

- **A person never saw the agent's edit** until they reloaded, and their next autosave of the tab, built from a copy
  without it, erased it from the stored tab.
- **An agent erased a person's edits.** The MCP's `update_document` read the tab, waited while the model thought,
  then wrote the whole tab back over anything saved in between.
- **A personal document had no room**, on the premise that it has one writer. An agent is a second writer.

## What a changeset is

| Field        | Meaning                                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | `cs_` and 10 base32 characters, minted by the api                                                                                                                                                       |
| `documentId` | The document                                                                                                                                                                                            |
| `tabId`      | The one tab it writes; a changeset never spans tabs                                                                                                                                                     |
| `agent`      | The token id and the owner id; absent when a signed-in session writes                                                                                                                                   |
| `summary`    | Optional, up to 80 characters, written by the agent ("add payment service"); shown in the toast and the history                                                                                         |
| `body`       | Either ordered [edit operations](edit-operations.md), or one `replace` (graph, Mermaid, template, dashboard, a new Form tab's `form`, or elements, which may make a new Board or Sheet tab with `kind`) |
| `base`       | Optional: the tab revision the agent read, and a fingerprint of every element the operations target                                                                                                     |
| `results`    | The result lines it printed, kept for `GET /api/documents/:id/changesets/:changesetId` and `changeset show`                                                                                             |
| `rev`        | The tab revision the changeset produced                                                                                                                                                                 |
| `elementOps` | The `ElementOp`s it compiled to (`add`, `update`, `remove`, `reorder`), the unit the room and editors apply                                                                                             |
| `inverse`    | The element ops that undo it, computed from the before-images                                                                                                                                           |

- **Atomic.** Every operation lands or none does. A rejected changeset writes nothing and says why.
- **One tab, one changeset.** A new tab is a changeset that creates it (`replace` on a tab id the document lacks).
  A `replace`'s name names the tab it creates, and its `opensIn` and `backgroundPattern` set that tab's mode and
  paper; on an existing tab all three are ignored.
- **A replace scoped to one layer**: a `replace` of elements with `layer: <name>` replaces only the elements of
  the topmost layer of that name, making the layer on top of the tab's when it has none (the implicit "Layer 1"
  kept under it); elements on other layers are untouched, and only the replaced layer's fingerprints count as
  changed since: its elements before are the replace's targets, so a person's element added to it since is a
  conflict and one they hold holds it ([reMarkable import](../020-import-export/remarkable-import.md#notes-on-a-board)).
  `layer` is a name of 1 to the name cap's characters, trimmed, with `elements` only, else `400 invalid_body`.
- **A new document** is not a changeset: nothing else can hold it yet. `POST /api/documents` creates it, compiling
  graph, Mermaid or template tabs with the same engine.
- **A fingerprint** covers the element without its live multi-writer fields (`LIVE_ELEMENT_FIELDS`: comments,
  answers, ideas, ticks and the like), which people change through deltas that never conflict with an agent's
  edit.

## The tab revision

Every tab carries `rev`, an integer that every write to it increments: an editor save, a changeset, a revert.
Every tab read returns it (the `rev` field and an `ETag`). It is how an agent says what it read and how an editor
says what it has seen.

## The write path

1. **Submit.** `POST /api/documents/:id/tabs/:tabId/changesets` with the body and optional base. Any identity with
   edit access to the tab may submit; only a token makes it an agent changeset. `?dryRun=1` runs steps 2 to 4 and
   returns the plan without writing.
2. **Check the base** (see [Conflicts](#conflicts)).
3. **Check held elements** (see [Held elements](#held-elements)).
4. **Compile.** The shared engine resolves selectors, applies the operations to the stored tab, normalises and lays
   out what they touched ([Edit operations](edit-operations.md)), and validates the result with `isValidTab`.
5. **Write** the tab with compare-and-swap on `rev`. A lost race repeats steps 2 to 5 once, then answers `409`.
6. **Record** the changeset in `agent_changesets`, in the document's room with the tab, in the same transaction
   ([Document storage](../006-document/document-storage.md)), with its element ops and inverse.
7. **Relay** it to the submitting document's room as one sequenced `changeset` op. A relay failure is logged and
   never fails the write: the room's store already holds it, and step 8 keeps it there. A tab shared with other
   documents reaches them as a body send ([Tab ↔ document many-to-many](../006-document/tab-document-many-to-many.md)),
   not as a changeset.
8. **Merge on save.** An editor's tab `PUT` carries `X-Changeset-Seen: <rev>`, the highest changeset revision it has
   applied. The api re-applies every recorded changeset after that revision to the incoming tab before writing,
   element by element:
   - an element the changeset **added** and the save lacks is added back;
   - an element the changeset **changed or removed** takes the changeset's version only when the save still holds
     the element exactly as the changeset found it (its before-image fingerprint). A save holding anything else
     changed it after, so the person's version stands. Taking the changeset's version keeps the save's live fields;
   - a **reorder** is re-applied only when the save still holds those elements in the order the changeset found.
     A save without the header (a bundle older than this spec) is treated as having seen nothing newer than
     `CHANGESET_MERGE_WINDOW_MS` (10 minutes) ago.

Because the merge reads the stored changesets rather than the room's relay, a changeset survives a dropped relay, a sleeping room and an
editor that was offline when it landed.

## What the room does

- Sequences the `changeset` op in one log slot, whatever its size, carrying `id`, `rev`, the owner's
  name and colour, the summary and the element ops.
- When the element ops exceed `CHANGESET_RELAY_MAX_BYTES`, the op carries no element ops and editors re-fetch the
  tab in place, as a resync does ([Resync without reloading the page](../012-collaboration/resync-without-reload.md)).
- Answers the api's internal `GET /selections?tab=<tabId>`: every element each connected person has selected (the
  whole multi-selection) from everyone who may change the content (a Participant or an Editor, never a Viewer), and
  which of those sessions are the agent owner's own (recognised by the [person tag](agent-presence.md)), whatever
  their role.

## Rooms for personal documents

An editor connects to its document's room for every server-stored document it has open, personal ones included.
A document in Offline Mode or This Browser has no room and no agent can reach it. On a personal document that is
neither shared nor in a team the editor sends only its selection and its tab focus; cursors, laser, viewport and
drag previews stay for documents with an audience.

## Whole-tab saves and tab renames

- A tab `PUT` presented with an API token is refused `405 use_changesets`, its message naming the changeset route.
  The CLI and the MCP server never do whole-tab saves.
- So is `POST /api/documents` with a token, an id that exists and a tab the document holds: it would write the tab over
  with no changeset to look back at. A tab the document lacks is added.
- A [workbench session](../013-workspace/workbench-embeds.md) is a person's editor, not a token: its saves are
  whole-tab `PUT`s, it writes no agent changesets, its selection holds as a person's does, and its Undo on a toast
  is a person's revert.
- A tab is renamed with `PUT /api/documents/:id/tabs/:tabId/name { name }`, which advances the tab's `rev` and is
  relayed to the room as the `tab-meta` an editor's own rename sends. (A `document-meta` keeps every open editor's
  tab names, so a peer's stale tab list can never revert a rename.) The CLI's and the MCP's tab renames use it.
- A document renamed with an API token (`PUT /api/documents/:id { name }`) is relayed to the room as the
  `document-meta` an editor's own rename sends, with the tabs in order: open editors show the new name at once, and
  their next tab reorder carries it rather than writing the old name back. An editor's rename is not relayed again;
  the editor sends it to the room itself.

## Conflicts

The api compares the changeset's base with the stored tab:

| Situation                                                                          | Result                                                                     |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| No base                                                                            | Applied; targets must exist; the result carries the warning `no_base`      |
| `rev` unchanged                                                                    | Applied                                                                    |
| `rev` changed, every targeted fingerprint unchanged, every selector resolves alike | Applied on the current tab; the result says `rebased over <n> writes`      |
| A targeted element changed or vanished, or a selector resolves differently         | `409 changeset_conflict`, nothing applied, each element as read and as now |
| `strict: true` and `rev` changed                                                   | `412 stale_tab`, nothing applied                                           |

Elements an operation only shifts to make room are not fingerprinted: a shift commutes with a person's move. When
`rev` changed, a target the base has no fingerprint for (a base carrying only a revision, or a selector now
matching another element) resolves differently. The api never holds what the agent read, so a conflict names each
element by the fingerprint read and the element now; the CLI prints the as-read side from its own cache.

## Held elements

An element a person has selected in an open editor is **held**: every element of their selection, when they may
change the content (a Participant or an Editor). A Viewer's selection holds nothing: they cannot change what an agent
would, so agents are never blocked by people only looking. An agent changeset whose operations target a held element
is refused with `409 elements_held`, naming each held element and who holds it; nothing is applied. The agent resubmits without those operations, or after the
person lets go. The CLI's `--wait-held <seconds>` retries for it.

- The agent's owner never holds against their own agent: their selection is what the `selected` selector reads.
- People outrank agents, not each other: a changeset without a token (a person's revert) is never held.

The room's answer is the source; when the room cannot be reached, nothing counts as held and the api logs it.

## Strict sources

Specified with [Diagram sources](../027-repositories/diagram-sources.md), not built yet: no changeset is checked for
residue today.

A changeset on a tab bound to a source in strict compatibility
([Diagram sources](../027-repositories/diagram-sources.md#strict)) is compiled, then checked against the bridge's
capabilities before the write; a result holding residue is refused `422 not_expressible`, naming each element and
field, and nothing is applied. A relaxed tab is never refused for residue.

## Boards and Sheets only in Plan

A Plan board or a Sheet goes only on a tab in Plan ([Plan tabs](../026-plan/plan-tabs.md#only-in-plan)). A changeset,
operations or replace, whose result holds a board or Sheet the tab did not hold before, on a tab not in Plan, is
refused `422 invalid_value`, naming each such element, with the hint to add a Board or Sheet tab with `add_tab`
instead; nothing is applied. So is a Plan template replaced over an existing tab not in Plan. Boards and Sheets a tab
already holds are left alone, and a replace that makes a new tab from a Plan template passes, the template making it a
Plan tab.

## Revert

- `POST /api/documents/:id/changesets/:changesetId/revert` applies the changeset's inverse as a new changeset by the
  reverter. An element changed since the changeset (its fingerprint differs from the after-image) is left as it is
  and listed as `kept`; the rest are reverted.
- The editor's toast offers **Undo**, which is this revert. Personal Ctrl+Z never reverts an agent's changeset
  ([Realtime conflict resolution](../012-collaboration/realtime-conflict-resolution.md), locked decision 1).
- A changeset can be reverted while its record exists: `CHANGESET_RETENTION_DAYS` after it landed; the room's own
  daily upkeep deletes older ones.
- Anyone with edit access to the tab may revert.
- Reverting a changeset that created a tab empties the tab and keeps it. Reverting one twice keeps every element
  (each changed since) and writes nothing.
- A changeset that changes what the tab is (its kind, its mode, its Dashboard's layout: a spreadsheet template
  landing, [Agents elsewhere](../029-sheets/templates.md#where-they-show)) records those fields as found and as left.
  It is a change even when no element changes; its op carries the tab's non-element fields, which editors take over
  the tab's own. Its revert puts the fields back as found (none, for a tab it created), unless they changed since:
  then they are kept, as a changed element is.
- The history is `GET /api/documents/:id/changesets`, one changeset's `GET`, and the CLI's `changeset ls` and
  `changeset show`; the editor has no history surface.

## In the editor

- The element ops apply as a peer's would and fold into the save baseline, so the next autosave carries them. The
  revision a save sends as `X-Changeset-Seen` is the one its own snapshot holds, never one that arrived after it.
- An editor joining its room reads the document's newest changesets and re-reads, in place, any open tab it is
  behind on: a changeset relayed before it joined (a first join replays no log), or one whose relay never arrived,
  reaches the screen without a reload. What it brings is not outlined or toasted.
- Each element the changeset touched shows an outline in the owner's colour for `CHANGESET_REVEAL_MS`; with reduced
  motion it appears and disappears without animation.
- A toast names the person and the change: "Webber changed 3 elements: add payment service · Show · Undo" (the
  summary of the latest changeset in it, when it has one; adds and removals count as changed). **Show** brings the
  touched elements into view; **Undo** reverts. Changesets from one token within `CHANGESET_TOAST_COALESCE_MS`
  share a toast, and Undo on it reverts each, newest first. After Undo it reads "Undone", or "Undone, 2 kept
  because they changed since".
- The toast stays up for the answer time ([Toasts](../004-interface-design/toasts.md#timing), 10 seconds, paused
  while hovered or focused), or until dismissed; a newer burst from the same token replaces it. It is an information toast, so
  the "Show notifications" preference silences it; the outline still shows.

## The MCP server

`update_document` and `add_tab` submit changesets instead of tab `PUT`s ([MCP server](../015-api/mcp-server.md)).
`update_document` in `ops` mode sends its ops as edit operations with a base, so the read-to-write gap no longer
erases anything:

- It takes an optional `rev`, the revision `read_document` returned; the fingerprints come from the tool's own read
  at call time. A person's change between `read_document` and the call is overwritten only on the fields the ops
  set.
- `remove` is the edit operation `rm`: arrows pinned to the element go with it and are listed.
- Landing event-storming notes on lanes and coercing shapes are the engine's, for every front door.
- `rename_document` with a tab renames through the tab name route.

## A sheet's changesets

A sheet's cells, rows, columns, layout and title are stored apart from its tab
([Sheet store](../029-sheets/sheet-store.md)), so an agent's change to a sheet is a **sheet changeset**: an ordered
list of the sheet's own writes, the editor's unit, applied as one. It holds for a Plan Sheet and a
[spreadsheet](../029-sheets/spreadsheet.md)'s sheet alike.

- **Submit.** `POST /api/documents/:id/sheets/:sheetId/changesets` with `writes` (the sheet writes in order),
  optionally `summary` (as above) and `rev` (the sheet revision read) with `strict`. A Participant's changeset carries
  values only and an Editor's anything, as each write on its own (D262).
- **Atomic.** Each write is checked and applied against the sheet as the writes before it leave it; one refused
  refuses the changeset, nothing written, the answer naming the write by its position. The caps are checked over
  the whole. It is stored in one batch guarded by the sheet's revision, which advances by one per write, and relayed
  to the room as that many sheet writes in order, so editors apply it as a person's writes, live.
- **The base.** Without `strict`, a changeset whose `rev` is behind lands on the current sheet, cells merging one by
  one as people's writes do; with `strict` it is refused `412 stale_sheet`, nothing written (D263).
- **Attributed.** Every cell it writes carries its author, as a person's write does; its record keeps the author, the
  token and the summary.
- **Recorded** in the document's room beside the sheet: the writes as they landed, their inverse, and the state it
  left every cell and every chart, rule and banding it touched in (D265). A changeset that changes nothing is not
  recorded (CS11).
- **A cell** is its input, its format and its note: a changeset that only notes a cell changes it, counted as
  changed, and its revert takes the note back.
- **History.** The document's changesets list holds its sheet changesets among its tab ones, each naming its sheet,
  its counts being cells added, changed and removed; `GET` of one and its revert take either.
- **Revert** applies the inverse as a new sheet changeset by the reverter (D266):
  - a cell changed since it is kept (its input, its format or its note), as is a chart, validation rule, format rule
    or banding changed since, and the sheet's title when renamed since;
  - rows or columns it inserted are deleted only when no cell in them changed since;
  - the rest of its layout (sizes, merges, freezing, the filter, hidden rows and columns) goes back as it was.
- **Not held**: a sheet has no held cells; a person's write and an agent's merge cell by cell (D267).
- **What it leaves out**: the references other sheets' formulas hold into rows or columns it deleted are shrunk after
  it, as a person's delete shrinks them, and are not put back by its revert (D268).

## A text document's changesets

A [text document](../034-text-documents/text-document.md)'s writing is a live CRDT state, not elements, so an agent's
change to it is a **text changeset** of the operations [Agents and sync](../034-text-documents/agents-and-sync.md#writing)
lists, applied by the api to the state as it stands.

- **Submit.** `POST /api/documents/:id/tabs/:tabId/changesets` on a text document's tab, with `ops` (the operations'
  text), optionally `documentTab`, `summary` and `base` (a state vector). `?dryRun=1` answers the result lines and
  writes nothing.
- **A file sent whole** ([Native files](../027-repositories/native-files.md#a-text-document)): `file` (the `.fodt`, `.odt`
  or `.docx` file's bytes, base64) in place of `ops`, optionally `baseRev` (the live revision the file was written
  from), `path` (the file's path, as its replies name it), `take` and `summary`. The api reads it as File › Open does (its rejections answered as an import's, a file of the
  other format `415 package_wrong_type`), and its whole model replaces the state in one transaction, result
  `replaced ¶1..¶<n>`. A thread the state holds that the file lacks is kept, resolved, with a reply by the sender
  naming `path` (else the document's name) (result `resolved <n> comment threads`), unless `take: true` (`livedoc sync --take file`): then the
  file's threads replace them (result `removed <n> comment threads`). A reply the file removed goes, unless the
  file removed every reply of its thread: then they stay, noted. The answer adds `file: { threadsResolved,
threadsRemoved, repliesRemoved: [{ author, words }], conflicts: [{ paragraph, kind }] }`; `take` other than `true`, or `path` past `TEXT_FILE_PATH_MAX`, is `400 invalid_body`. An Editor's alone (a Participant `403 forbidden_operation`); a tab past `baseRev` answers
  `412 stale_tab`; a file that reads as the state already does changes nothing. `file` and `ops` together are
  `400 invalid_body`.
- **A file merged by its text** ([Native files](../027-repositories/native-files.md#a-text-document), both moved):
  `file`, `merge: true`, `path` (the file's path, as its notes name it, at most `TEXT_FILE_PATH_MAX` characters),
  optionally `base` (the file as last written, base64) and `summary`. Both files are read as File › Open reads them,
  their pictures stored nowhere; a `base` that does not read makes the merge baseless, never a refusal. The merge
  goes into the tab as it stands, so it takes no `baseRev`. Results are `merged ¶a..¶b`, `removed <n> paragraphs`,
  `added style "<name>"`, `updated style "<name>"`, `commented ¶n <thread>`, `replied ¶n <thread>`, `resolved ¶n <thread>`, `reopened ¶n <thread>`, `removed <n> replies`, `resolved <n> comment threads` and `noted ¶n <thread>`; the answer adds `merge: { conflicts:
[{ paragraph, kind }], unapplied: [{ kind, paragraph? }], baseless, threadsResolved, repliesRemoved }`, a conflict's `kind` `text`, `formatting`, `table` or `comment`. `merge` other than `true`, `merge` with `baseRev` or `take`, `base` without `merge`, a missing `path` with `merge`, or a
  malformed `path` are `400 invalid_body`; the gate is the whole file's.
- **One transaction.** The api loads the state, applies every operation in one transaction by a client of its own, and
  sends the room the update it made, as an editor's update is sent; the room appends and relays it, so people see the
  writing arrive at once and their typing merges with it.
- **Atomic.** One operation refused refuses the changeset, nothing written, the answer naming the line.
- **Recorded** in the document's room with the other changesets: its operations, results, summary, agent, and its
  undo step (what it wrote and what it deleted, as Yjs counts them). A changeset that changes nothing is not recorded.
- **Revert** (`POST …/changesets/:changesetId/revert`, the toast's Undo) undoes exactly that step as a new change: what
  it wrote is deleted, what it deleted is written again where it stood, and what anyone wrote since stays.
  Reverting twice writes nothing. Comments it made are resolved, never deleted `(default)`.
- **In the editor**: the writing arrives as a peer's; a toast names the agent's owner and the summary, "Webber changed
  the document: tighten the intro · Undo", one toast a burst as for elements. The room relays a `text-changeset`
  notice after the update for it. Undo alone: writing has no outline to show `(default)`; the revert an editor's own
  Undo relays back raises no toast.
- **Not held**: a text document has no held elements; an agent's edit and a person's typing merge character by character.
- **Roles**, as the token's owner holds them on the document: an Editor runs every operation; a Participant only
  `comment` and `suggest …`, any other refused `403 forbidden_operation` naming its line; a Viewer is refused `403`.
  Comments and suggestions carry the owner's key on the document, so the room reads them as theirs.
- **On a [locked tab](../006-document/locked-tabs.md)**: refused `422 element_locked`, a dry run and a revert too, unless
  it only comments; a PDF document's the same.
- **Answers**: `200` with `changeset` (`id` `tc_` and 10 characters, null when nothing changed or on a dry run),
  `results` (one line an operation) and `text`; refusals `400 invalid_operation`, `400 not_a_text_document` (an
  element changeset's body, `operations` or `replace`, sent to a text document, or `ops` sent to another tab),
  `422 text_not_found`, `422 text_ambiguous`, `422 ref_not_found`, `412 stale_tab`, `413 document_too_large`, each
  with `line`, `operation` and `message`.
- **History**: listed with the document's other changesets, for an Editor and a Participant alone
  ([What a Viewer receives](../034-text-documents/review.md#what-a-viewer-receives)); its counts are paragraphs added
  (`added`) and other operations (`changed`). Reverting it twice answers `changeset: null`.

## A PDF document's changesets

A [PDF document](../035-pdf-documents/pdf-document.md)'s changes are its live changes, so an agent's change to it is a
**PDF changeset** of the operations [Agents](../035-pdf-documents/agents.md#changesets) lists, written as
[How a changeset is written](../035-pdf-documents/agents.md#how-a-changeset-is-written) says.

- **Submit.** `POST /api/documents/:id/tabs/:tabId/changesets` on a PDF tab, with `ops` and optionally `summary`;
  `?dryRun=1` answers the result lines and writes nothing.
- **Read, then applied.** The api reads the file in its Worker as a view does, then applies every operation to the
  live changes as they stand in one transaction by a client of its own, and sends the room the update on the stored
  file the tab names; the room judges it as a person's at the owner's level.
- **Atomic**, **recorded** and **reverted** as a text changeset is: beside the document's other changesets (its id
  `pc_` and 10 characters), its undo step undone by `POST …/changesets/:changesetId/revert` (an Editor's), its threads
  resolved, never deleted; reverting twice writes nothing.
- **In the editor**: the change arrives as a peer's; the room relays a `pdf-changeset` notice after the update, and its
  toast names the owner and the summary with Undo, as a text changeset's does.
- **Roles**: a Participant runs every Reviewing operation on what is theirs; an Editor every operation; a Viewer is
  refused `403`. An Editing operation on a file holding a certificate signature is refused
  `409 would_invalidate_signatures` unless the changeset holds the line `allow-invalidating-signatures`.
- **Answers**: `200` with `changeset`, `results` and `text`; refusals with `error`, `line`, `operation` and `message`:
  `400 invalid_operation`, `400 invalid_body`, `403 level_too_low`, `409 stored_file_changed`, `409 pdf_certified`,
  `409 would_invalidate_signatures`, `413 pdf_too_large_for_server`, `422 pdf_asks_too_much`, `422 pdf_stops_reader`, `413 pdf_too_many_marks`, `413 too_many_pages`,
  `413 live_changes_too_large`, and `422` for `last_page`, `bookmark_not_found`, `bookmark_ambiguous`, `bookmark_move_invalid`,
  `text_not_found`, `text_ambiguous` (with `occurrences`), `page_not_found`, `field_not_found`, `field_value_invalid`,
  `field_read_only`, `ref_not_found`, `mark_locked`, `signature_is_a_persons`, `pdf_protected` and `pdf_unreadable`.
- **History**: its counts are marks, pages and bookmarks made (`added`) and other operations that changed something
  (`changed`).

## Limits

| Constant                      | Value      | Why                                                                      |
| ----------------------------- | ---------- | ------------------------------------------------------------------------ |
| `CHANGESET_MAX_OPERATIONS`    | 500        | A full tab rebuild of a large diagram fits; a runaway loop does not      |
| `CHANGESET_RELAY_MAX_BYTES`   | 192 KiB    | Under the room's 256 KiB frame cap with room for metadata                |
| `CHANGESET_MERGE_WINDOW_MS`   | 10 minutes | Covers a pre-spec bundle until the new-version prompt reloads it         |
| `CHANGESET_RETENTION_DAYS`    | 30         | Matches the Trash: an agent's work can be undone as long as a delete can |
| `CHANGESET_REVEAL_MS`         | 2000       | Long enough to notice, short enough not to clutter                       |
| `CHANGESET_TOAST_COALESCE_MS` | 10000      | One toast per burst of work                                              |
| `TEXT_FILE_PATH_MAX`          | 1024       | Past any path a repository holds; bounds the words of a merge's notes    |

A changeset's element ops, inverse and result lines are stored beside its record, one row each in the room, so only the tab
cap bounds a changeset.

A changeset lives in its document's room with the document's other content. Deleting an account purges the rooms of its own
documents and their changesets with them; the changesets the person wrote on other people's documents stay in those
rooms, credited by the name and colour they had, and go with that room's retention within
`CHANGESET_RETENTION_DAYS`. Signing up does not move a guest's changesets: they keep the guest author id
([API app](../015-api/api.md#owner-keyed-data)).

Changesets count against the token's write rate limit ([Public API and API tokens](../015-api/public-api-and-tokens.md) §3.5).

## Observability and telemetry

- Logs: `[changeset] applied`, `[changeset] conflict`, `[changeset] held`, `[changeset] relay-failed`,
  `[changeset] merged-on-save`, `[changeset] superseded-on-save`, `[changeset] reverted`, each with the document,
  tab, changeset id and counts, never content.
- Telemetry: category `Agent`, actions `Applied`, `Conflicted`, `Held`, `Reverted`, type the front door (`Mcp`,
  `Cli`, `Api`, or `Editor` for the toast's Undo) ([Telemetry](../017-telemetry/telemetry.md)). The toast's Show
  tracks `Agent` / `Opened` / `Toast`.

## Invariants and edge cases

The invariants and edge cases the code and its tests cite by id.

- **E21** Id collision on mint: the primary key refuses; one re-mint inside the same attempt (CS7).

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **CS1** Which migration number: 0067 (0066 went to Pages telemetry), which also adds the ws ticket person tag (the
  held check reads it); share roles moves to 0068 (default).
- **CS2** The revision of a tab that existed before revisions: 0 for every existing row; 1 for a tab inserted afterwards
  (seed, copy, first save, created by a changeset) (default).
- **CS3** How the compare-and-swap is made atomic in D1: Trigger `tabs_rev_advances` aborts any `data` update that does
  not advance `rev` by exactly one, rolling back the batch (default).
- **CS4** How "before writing" holds for a save racing a changeset: The tab PUT writes at the revision it read; a lost
  race re-reads and re-merges once, then `409 tab_busy` (the autosave retries) (default).
- **CS5** The ETag's form and conditional requests: Weak `W/"<rev>"` (representations vary by viewer redaction);
  `If-None-Match` is not honoured (default).
- **CS6** The fingerprint's hash: Canonical JSON (sorted keys, `LIVE_ELEMENT_FIELDS` left out) hashed by two 32-bit
  FNV-1a lanes, 16 lowercase hex characters, sync and shared (default).
- **CS7** The base32 alphabet and minting of changeset ids: Crockford base32 lowercase, 50 bits from
  `crypto.getRandomValues`; one re-mint on a primary-key collision (default).
- **CS8** How the line form and the JSON form reach the route: One JSON body; `operations` is an array (JSON form) or a
  string (line form); `base`, `strict`, `summary` beside it (default).
- **CS9** HTTP statuses for the engine's rejection codes: 400 `parse_error`, `unknown_operation`; 413 `too_large`; 422
  every other engine code (default).
- **CS10** How the summary is cleaned and an over-long one handled: Trimmed, control characters removed, empty means
  none; over 80 characters is refused `invalid_value` naming the cap (default).
- **CS11** A changeset or revert that changes nothing: Nothing written, recorded or relayed; 200 with `changeset: null`
  and the results (default).
- **CS12** Whether a dry run emits telemetry: No telemetry; it logs `[changeset] dry-run` (default).
- **CS13** Which error wins when the engine refuses and the base is behind: The base check over the base's own elements
  runs first; a conflict wins (default).
- **CS14** A base revision newer than the tab: `400 invalid_base` (default).
- **CS15** `strict` without a base: `400 strict_needs_base` (default).
- **CS16** The author's name and colour when no participant row exists: Snapshot on the record; fallback name "Someone"
  and the existing fallback colour `#0ea5e9` (default).
- **CS17** How the merge reads before-images cheaply: A `fingerprints` column `{ before, after }` per touched id on the
  record row, and `beforeOrder` (the order found of the elements kept) when the changeset reorders, which the merge and
  the revert compare a reorder against (default).
- **CS18** How many records a save's merge loads at once: Pages of 20 by revision, each with its `ops` part, processed
  in order (default).
- **CS19** An `X-Changeset-Seen` that does not parse: Treated as absent (the window rule) and logged `[changeset] seen-invalid`
  (default).
- **CS20** Room call timeouts: `/selections` 1,500 ms, the relay 2,000 ms, both awaited (default).
- **CS21** How an editor notices a relay it never received: The op carries `prevRev`, the tab's previous changeset
  revision; ahead of the seen revision triggers an in-place refetch; ops at or below seen are skipped (default).
- **CS22** How the toast coalesces by token without putting the token id on the wire: The op carries `agentKey`, the
  first 12 hex of SHA-256 of the token id (default).
- **CS23** How editors learn of a tab a changeset created, or of what a tab is changing: The op carries the tab's
  non-element fields; editors append the tab, or take the fields over the tab's own, then apply the element ops
  (default).
- **CS24** The `changeset` op's class in the room: A system kind (worker-only), sequenced through `/mutation` (default).
- **CS25** How the api knows the front door: Header `X-Livedoc-Client: mcp \| cli \| editor`; absent means `Api`
  (default).
- **CS26** The list route's paging and audit field: `?tab=`, `limit` 20 by default, at most 100, newest first; `tokenId`
  only to the changeset's author (default).
- **CS27** Owner-keyed `author_id` on account deletion and guest migration: Kept in the document's room: on the deleted
  account's own documents they go with the purged rooms, on other people's with the room's changeset retention within 30
  days; a guest's keep the guest author id after sign-up (default).
- **CS28** How the retention purge runs: The room's daily upkeep over `created_at`; parts follow by cascade (default).
- **CS29** Timeline and new-comment email for a changeset: The same as a tab save, with the author as actor (default).
- **CS30** Comment authors inside a changeset's result: `rewriteCommentAuthors` against the stored tab, as a save does
  (default).
- **CS31** A creating changeset naming a tab id this document lacks, or an over-long id: Creates this document's own tab
  (ids are unique per document); ids over 128 characters `422 invalid_value` (default).
- **CS32** Record fields arriving in a tab PUT body: `rev`, `documentId`, `orderIndex`, `updatedAt` are stripped before
  storing (default).
- **CS33** Whether document reads and tab summaries carry `rev`: No; only a tab read does (default).
- **CS34** What Show does exactly: Switches to the tab, then `fitToBounds` over the union of the touched elements'
  bounds, `maxZoom` 1 (default).
- **CS35** Where the shared constants and wire types live: `packages/api-schema/src/changesets.ts` (default).
- **CS36** How the MCP draws the result PNG after a changeset: It reads the tab once more and renders it (default).
- **CS37** The outline's animation: A fade over the short duration of [Motion](../004-interface-design/motion.md); none under reduced motion
  (default).
- **CS38** Where the room keeps selections and how many ids: DO storage `selection:<presenceId>`, at most 500 ids,
  pruned on close and on read, the last one within 400 ms stored (default).
- **CS39** Which identity marks the agent owner's sessions in the room: The agent presence person tag on the session
  attachment (`personTagFor`); `/selections` takes it as `person` (default).
- **CS40** The code of the 409 after a second lost race: `tab_busy` (default).
- **CS41** How the editor receives a tab's revision: `apiLoadTabRevisioned` returns `{ tab, rev }`; `apiLoadTab` maps it
  for callers that need no revision (default).
- **CS42** The tab rename's revision and relay: `renameTab` advances `rev`; the relay is the `tab-meta { name }` an
  editor's own rename sends, through `/mutation` (a `document-meta` keeps every editor's names, so a stale tab list
  cannot revert a rename) (default).
- **CS43** How the parts are stored and bounded: `agent_changeset_parts` rows `ops`, `inverse`, `results`, each at most
  `MAX_TAB_BYTES`; over is `413 too_large` (default).
- **CS44** Live fields when a changeset's version is taken (merge, revert): Grafted from the save or current element
  through `mergeIncomingElement` (default).
- **CS45** The 405 body for a token's tab PUT: `{ error: 'use_changesets', message }`, the message naming `POST /api/documents/:id/tabs/:tabId/changesets`
  (default).
- **CS46** How an editor learns of a changeset relayed before it joined the room: On its first presence list it reads
  the newest `CHANGESET_LIST_DEFAULT` changesets and re-reads every loaded tab it is behind on, in place, without an
  outline or toast (default).
- **CS47** A `select` whose selection has no primary element: The room records `elementIds` whenever it is non-empty;
  `elementId: null` with no ids clears the entry (default).
- **CS48** Whether a token's revert is held: Yes, on every element the reverted changeset touched, as any agent
  changeset; a person's revert never is (default).
- **CS49** A replace scoped to a layer the person locked: refused `element_locked`, naming the layer as locked;
  a hidden layer is replaced (default).
- **CS50** Where a scoped replace's elements go in the tab's array: after every other element (the layer's band
  decides its paint order) (default).
- **D262** A sheet changeset's door and body: `POST /api/documents/:id/sheets/:sheetId/changesets`
  `{ writes, summary?, rev?, strict? }`; a Participant's writes are cut to their values as the write route cuts one,
  and one of formats alone, or of rows, columns, layout or title, is refused `403` (default).
- **D263** A sheet changeset's base: the sheet's revision only, never cell fingerprints; `strict` without `rev` is
  `400 strict_needs_base`, a `rev` newer than the sheet's `400 invalid_base` (default).
- **D264** A sheet changeset's size: at most 200 writes (`SHEET_CHANGESET_WRITES_MAX`), 50,000 cells over them
  (`SHEET_CHANGESET_CELLS_MAX`, a Plan Sheet's whole) and 8 MiB of writes (`SHEET_CHANGESET_BYTES_MAX`); past any,
  `413 too_large`; each write held to the write route's own caps (default).
- **D265** A sheet changeset's record: `sheet_changesets` beside the sheet (its rows go with the sheet), id `sc_` and
  10 base32 characters (CS7), its parts `writes`, `inverse` and `after` in `sheet_changeset_parts`, kept
  `CHANGESET_RETENTION_DAYS` by the room's upkeep; `after` holds a canonical JSON of each touched cell's input and
  format, and of each touched chart, rule and banding (default).
- **D266** What a sheet changeset's revert keeps: what differs from `after` (cells; charts, validation and format
  rules, bandings; the title); inserted rows or columns holding any cell not as `after` left it; the rest of the
  layout is put back whole (default).
- **D267** A sheet changeset in the editor: never held, no toast; its writes show live as a peer's (default).
- **D268** Other sheets' references a sheet changeset's delete shrinks: shrunk after it as their own writes, outside
  the changeset and its revert (default).
- **D269** `change_sheet` and the CLI's sheet verbs: one sheet changeset a call, every change's writes in it; a
  spreadsheet's `move` lands after it through the workbook's door, and a Plan Sheet's chart elements in a tab
  changeset after it (default).
- **D270** A sheet changeset's answer: `{ changeset: { id, sheetId, tabId, rev, previousRev, counts } | null, rev,
applied }`, `applied` being the writes as they landed, for the caller to follow (default).
