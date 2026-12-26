# Kinds outside the canvas

**Status: built**, but for the gaps named under "Not yet".

How the editor, the tab strip, split view and the Explorer host a tab kind that is not a canvas: the
[text document](../034-text-documents/text-document.md), the [spreadsheet](../029-sheets/spreadsheet.md), the
[PDF document](../035-pdf-documents/pdf-document.md), the [markdown tab](../031-markdown/markdown-tab.md) and the
[file tab](file-tab.md). Built once, for every such kind.

## The surface

- Each kind outside the canvas has a **surface**: one component that fills the editor's area below the editor's lines
  and owns everything drawn there.
- Which surface a tab has is one question, `surfaceOf(tab, inSpreadsheet)` in `@livedoc/document`: `text-document`
  for a text document tab, `spreadsheet` for a sheet tab of a spreadsheet, `pdf` for a PDF tab,
  and none for a canvas tab. A sheet tab in
  a document without a workbook is a Plan Sheet, drawn on the canvas, where the migration's way back puts one
  ([Sheet migration](../029-sheets/migration.md), until 30 December 2026).
- A document's outline names each tab's kind (`TabSummary.kind`, absent for a general tab), so the editor knows a
  tab's surface before its body loads: the room keeps it in the tab row's `kind` column, written from the body by
  the row's own triggers on every write, so no writer can leave it behind.
- A surface is loaded on demand (its own chunk), so a canvas document's first load carries none of it.
  A PDF's loads in two parts, the pages before all that works them
  ([The first pages](../035-pdf-documents/performance.md#the-first-pages)).
- Its code is asked for **at the open** too, when the tab opened first has a surface: as soon as the open read names
  the tab, alongside the editor's own code, as a canvas tab's asks for the canvas's code
  ([Web performance](../016-platform/web-performance.md) "At the open"). Both ask through one loader per surface
  (`apps/live/lib/surface-code.ts`), so the chunk asked early is the one the surface mounts. Before, a surface's code
  was first asked once the editor had hydrated: on a slow device (4x CPU, 4 Mbit/s, 100 ms) a text document then
  opened about a second after a canvas document did.
- Logs: `[surface-code] load surface=<surface> reason=open`.
- While a surface tab is selected, the canvas and its chrome are **not mounted**.

## The canvas's code

- The **canvas's code** is one chunk loaded on demand: the canvas with its palette, toolbars, minimap and zoom, and
  the chrome only a canvas uses (the quick style panel, the modifier hint, the start panels, the photo import, the
  board scene notice, the arrow-connect hint, the element dialogs, the element context menus, the anchored popovers
  and the presentation host).
- It is asked for, never for a document whose tabs all have a surface:
  - **at the open**, when the tab opened first is a canvas tab, alongside its element kind families
    ([Web performance](../016-platform/web-performance.md) "At the open"); the board's first frame waits for it as it
    waits for them, so a board never draws a placeholder where its canvas belongs;
  - **once the document has settled**, on idle, when any of its tabs is a canvas tab, so switching to one is instant;
  - **when a canvas tab is selected** (a tab added, or chosen) and it is not in yet.
- The content a board may draw on open (pages, the Draw dock, tables, sequence diagrams, the Map) and the canvas's
  panels are fetched ahead with it, never for a document without a canvas tab.
- So are the icon and sticker catalogues and the element tours: a document without a canvas tab asks for neither. The
  catalogues are asked once the document has settled with a canvas tab (anything that draws an icon still asks them
  itself); the element tours mount the first time a canvas tab shows. A text document's open fetched them beside its
  own code: 56 KiB gzip of the link, about 110 ms on the slow profile (plan 0027, 2026-12-03).
- It is asked for only once the page's own scripts are in ([Web performance](../016-platform/web-performance.md)
  "After the page's own scripts"), as a surface's code and an element kind family are.
- While it loads, the canvas's place holds the tab's paper, so nothing shifts when it arrives.
- A needed load that fails shows, in the canvas's place, **"This tab couldn't load."** with **Try Again**; a newer
  build being live recovers as any other chunk does ([Stale builds](../016-platform/stale-builds.md)).
- Logs: `[canvas-code] load reason=<open|tab|idle|retry>`, `[canvas-code] in ms=<n>`,
  `[canvas-code] failed reason=<reason>`.

## Switching tabs

- Switching between a canvas tab and a surface tab unmounts one and mounts the other.
- Each restores its own view: a canvas its viewport, as before; a surface its **scroll position** and, for a text
  document, its **selection**, clamped to the text there now, with the caret in the writing again for whoever may
  edit it (default).
- A surface's view is remembered per document and tab in this browser (`localStorage`), the
  `SURFACE_VIEW_MAX_ENTRIES` most recent (200, default), the oldest forgotten first; a remembered view that no longer
  parses is forgotten, never applied.
- A surface writes its view as the person scrolls or moves the selection, at most every
  `SURFACE_VIEW_WRITE_MS` (250 ms, default), and once more as it unmounts.

## The tab strip

- In the editor's two lines ([Toolbar layout](../007-editor/toolbar-layout.md) "The bottom line"), the tab strip is the
  document group's **active tab** segment with its tab stack.
- Over a text document's surface the document group floats at the bottom right, as it does over a canvas (default),
  without the people here: the surface's title row shows them
  ([Editing surface](../034-text-documents/editing-surface.md#the-title-row)).
- A document whose **one tab is outside the canvas** hides that segment and the document's name, which the surface's
  own title row shows, leaving Add tab. A text document's
  [drawing tabs](../034-text-documents/objects.md#a-drawing-tab) are never listed, so they never count as a second tab.
  A document of one canvas tab keeps both, as it always has.
- With **two or more tabs**, the segment shows as for any document, over the surface.
- **Add tab** stays for whoever may add tabs, and its add menu offers **Text document** after the Plan rows (the tab
  list's footer: **New Text Document**): it adds a text document tab after the others, born ODF
  ([Text document](../034-text-documents/text-document.md)), named **Text document**, selected once its row is
  stored: its surface reads the tab's state at once, and the room holds no state for a tab it does not know. A store
  that fails adds nothing and says "This text document tab couldn’t be added. Try again." (`[tabs] text document tab
not stored`). A document not stored yet (still being made) takes it at once: its creation stores every tab.
  It is offered only in a document stored on LiveDoc: This Browser does not hold a text document yet
  ([Live editing and storage](../034-text-documents/live-editing-and-storage.md) "Offline").
- The add menu offers **PDF from a file** after Text document (the tab list's footer: **New PDF From a File**): it
  opens the file chooser, which takes one `.pdf`, and adds the chosen PDF as a PDF tab after the others, named as the
  file is without its extension, selected once its file and its row are stored
  ([PDF document](../035-pdf-documents/pdf-document.md#a-pdf-tab-from-a-file)).
  It is offered only in a document stored on LiveDoc, on a host that stores files `(default)`
  ([Blob store](blob-store.md#without-object-storage)).
- A spreadsheet is never a tab of another document: a spreadsheet's tabs are its sheet bar
  ([Spreadsheet](../029-sheets/spreadsheet.md)).

## Side by side

- [Side by side tabs](../007-editor/split-view.md) hold a surface tab in either pane.
- In the editor's pane it is its surface, as anywhere.
- In the other pane, a text document tab shows its surface **live and read-only**; a press or a rest of the pointer
  there moves the editor across, as for a canvas tab. A surface with no read-only view yet (the spreadsheet) shows its
  tab's name and "Click to edit." in that pane.
- A PDF tab in the other pane shows its pages live and read-only, in Viewing, with no toolbar.
- Two surfaces of one tab side by side share one live model.

## The room

- A surface joins the document's room as the canvas does, with the same ticket, presence and catch-up.
- A kind outside the canvas carries its edits on its own op kinds, declared in `MUTATION_OP_KINDS` (and presence in
  `PRESENCE_OP_KINDS`), and its content is stored by the room, never by the editor's whole-tab save
  ([Per-tab storage](per-tab-storage.md)). The whole-tab save writes only the tab row (its name, kind and format).

### Live state

A kind whose content is a live state of merged updates (a text document's Yjs document; a PDF's) is a **live tab
kind**. The room stores each one the same way, the kind declaring only what is its own
([Live editing and storage](../034-text-documents/live-editing-and-storage.md#storage) is the text document's).

- **The kind declares**: its tab kind, its frame's op kind (its refusal is `<op kind>-refused`), its log tag, its
  tables (updates, chunks, digest, and the one keeping [whose each client id is](#whose-id)), how its updates merge and
  decode and how many characters one inserts, its sizes (a chunk's bytes, the log's bytes and updates before compaction,
  a frame's characters) and limits (characters, stored bytes), its digest (characters, words, pages, has content, search
  text, the gallery images it places) read from its state, and, where a Participant may change some of it, the level an
  update asks.
- **Its schema step**: its three tables and their outbox triggers, made by one shared step builder and appended to the
  room's schema as any step is; a shipped step is never edited, so the text document's own steps stay as written.
- **Storing**: a frame from an Editor is checked (the tab is of the kind, in this document; the update decodes; no
  limit passed), relayed at once and gathered for a moment with the others, appended to the updates log as one row on
  the room's write queue, and only then confirmed to its sender, who sends again what is not confirmed
  ([What a room gathers](../016-platform/written-rows.md#what-a-room-gathers)). The door's posted update is appended
  and then relayed, folded straight into chunks when no log row could hold it. Past the log's bytes or updates, compaction
  folds the log into chunks under the row cap, in one batch. Each is logged with the kind's tag and a fingerprint:
  `persisted`, `compacted`, `update-refused reason=`, `edit-refused limit=`.
- <a id="the-revision"></a>**The revision** of a live tab moves with every change to its content and never goes back:
  its row's revision (a rename, a replacement) plus the number of updates the room has stored for it. Compaction
  and replacement add the updates they take out of the log to the tab's **folded count** (`live_tab_revisions`:
  tab, folded; one row a tab, going with it), so the count is the folded count plus the log's updates and costs no
  write per update; a copy's tab starts with none folded. The
  overview's `rev`, every view's `ETag` and the `ETag` of a file written from the state all answer it, read with
  the state they describe, so a [repository snapshot](../027-repositories/native-files.md#the-sync-record) names
  exactly the state it was written from. An update the room stores twice (a reconnecting surface's resend) counts
  twice: a revision may move with no visible change, never stay put across one.
- <a id="whose-id"></a>**Whose id a change is under**: Yjs knows a change by the id of the client that made it and
  that client's clock, and passes over one it holds already without a word, whatever it says.
  Every page on a tab learns every other's id and clock.
  - **An id belongs to whoever brought it.** The first update under a client id gives it to its sender: the
    [adder key](../013-workspace/share-roles.md#integrity) of their verified session, never what the update says.
    It is written before anybody hears of the update, one row an id, going with its tab, so it outlives the room's
    sleep and a lost update alike. Two pages of one person, a reconnect and an offline copy sent back later are all
    that person's.
  - **A new change under it is its owner's to make.** Anybody else's is refused whole, and so is a deletion under
    it of what is not written yet, which Yjs would carry out on whatever is written there next.
  - **A Participant** writes under their own ids and new ones, never under another's.
  - **An Editor** may hand in what the room lacks of somebody who is not here. A room can stop between relaying a
    change and storing it, and another page may then hold the only copy. Whoever wrote under the id since the room
    woke, on a connection still open, is here, and nobody writes under it beside them. The cost: an Editor can
    write under the id of somebody who is away. It makes the Editor no owner of the id, is recorded as the Editor's,
    and is never silent, by the next rule.
  - **An id the state holds and nobody is known to own** (one the room itself wrote under, a copied state's, one of a
    session without an identity) is nobody's: a Participant never writes under it, and an Editor's change is taken
    as for somebody who is not here. A session without an identity goes on under its id while its connection lasts.
  - **Nothing is passed over in silence.** An update that writes over clocks the room holds is read beside the state,
    change by change: content, place and parent. What says the same is confirmed. One change that says something
    else refuses the whole update, whoever sent it, and nothing more is taken from them under that id while the
    room is awake. An update that only adds is told by its clocks alone and costs no read of the state.
    A kind that [thins](../034-text-documents/live-editing-and-storage.md#thinning) its state no longer holds every
    deleted change's content, so such a change is read by its place and parent alone, and one collected with what it
    stood in by its clocks alone.
  - **Told** to the sender alone as `<op kind>-refused` with `name: change_id_taken`, the `client` id and the op's
    `ref`, before the update's level is judged; the door answers `409 change_id_taken`. Logged `change-id-taken` with
    the level, the client id and the reason: `another-writer`, `held-otherwise` or `refused-before`.
- **The level an update asks**: an Editor's update is stored as it is. Anyone else's is judged by what it changes,
  never by what its sender claims: the kind reads the stored state and the update and answers the least level the
  update needs (`participate` or `edit`), that it changes what is another person's (`not_your_mark`, a PDF's mark), or
  that it cannot be read yet, because it stands on changes the room lacks. A kind that declares no such reading asks
  `edit` for every update. A Viewer's update is
  never read.
- **Reading the same is not being the same**: a kind compares what is not the sender's by Yjs' own identity as well as
  by its words or values, since what is taken out and written again loses the changes on their way to it; and it takes
  nothing from a Participant that its own readers do not read.
- **A refusal reaches its sender alone**, as `<op kind>-refused` naming the tab and why: `limit` (the limit
  passed) or `name` (`level_too_low`, `not_your_mark`), and which op it answers (`ref`, the op's own).
  Nothing of a refused update is stored or relayed. An update that cannot be
  read yet is refused untold: it follows one the room refused, whose sender has been told already. The door answers
  a level too low `403 level_too_low`, another's mark `403 not_your_mark`. Logged `level-refused level=<level> asks=<level>`.
- **What a state stands on**: a kind whose state is changes to something its tab's row names (a PDF's stored file)
  says what that is. Every frame then names what it was made on (`on`), and so does a posted update; one made on
  anything else is refused whole, told to its sender as `stored_file_changed` (the door: `409`), since its items
  follow others the state no longer holds.
- **A locked tab** takes an update that lands in the kind's comment threads alone, from anyone; the kind says so of an
  update (`threadsAlone`). Any other is refused whole, told as `tab_locked`, and so is a replacement
  ([Locked tabs](locked-tabs.md)).
- **Replacing a state with its row**: such a kind may declare an op that replaces both in one step. The room, on its
  write queue, has the kind judge the op against the stored tab, the stored state and the sender's level; then, in
  one transaction, writes the tab's row at the revision it read, removes the state's log and chunks, writes the
  state that stands on the new row and whatever rows the kind keeps of the old one. Only then is everyone told, the
  sender too, in order: the row's change as a `tab-meta`, then the kind's own op. A refusal reaches the sender
  alone, as `<op kind>-refused` with its `name` and `replacement: true`, and nothing is written. Logged
  `state-replaced` and `replacement-refused name=`.
- **The digest and summary**: every stored update queues the tab in the outbox; its drain rebuilds the kind's digest
  from the state, saving the document, and gives the search text to D1; in the same batch it replaces the tab's rows
  in the [reference index](../009-elements/images.md#reference-index) with the images the digest names, so the
  index trails a live tab by one drain. A tab holds content when its digest says so,
  and its characters and stored bytes join the content summary. Logged `digest` with every count the kind's digest
  holds (a text document's characters, words and pages; a PDF's pages and marks too), how many images it names,
  its bytes and how long it took.
- <a id="what-a-reader-receives-of-the-past"></a>**What a reader receives of the past**: the stored state keeps
  every word, comment, mark and value that was ever deleted, since the versions are drawn from it.
  Nobody receives what was deleted unless they may see the version history.
  - The kind declares who sees its versions, and which of its roots no version shows (a PDF document's comment
    threads). The version doors and every state and update sent to a reader ask that one declaration
    (`apps/api/src/live-tabs/live-tab-past.ts`); a kind that declares none does not compile.
  - **An Editor** receives the whole state, everything ever written in the document included: a link that lets
    someone edit gives them its past too. A document whose past must not go along is shared as a copy.
  - **A reader who sees the versions and is no Editor** (a PDF document's Participant) receives the state without what
    was deleted in the roots no version shows; an earlier term's version comes without those roots.
  - **Everybody else** receives the state with nothing deleted in it, nor the parts of a text document's file that only
    something deleted named ([What the document no longer names](../034-text-documents/review.md#no-longer-named)).
  - Every id stays, so the state vector is the room's own, a catch-up by `since` reads the same state, and what such a
    reader writes, undoes or receives merges with the whole state the room keeps.
  - **A relayed update** reaches everybody but an Editor without what it deletes of its own writing: one made offline
    holds what was typed and taken back. Where the update alone cannot tell, they are told the tab's `stale`.
  - **A replayed update** reaches everybody but an Editor as the tab's `stale`, once a tab: words typed and deleted
    while they were away would come one after the other.
  - The room keeps each state it cleared as long as the tab's revision stands, up to `CLEARED_STATES_MAX_BYTES` for
    all its tabs. Clearing drops the deleted content unread first, so its memory follows what stands: a state of
    12.5 MB, 98% of its 480,000 items deleted, is cleared within 12 MB of heap to 0.5 MB. Logged `past-cleared`.
- **Copies**: a copied document's live tabs carry their state, stored as chunks under the new tab ids. A copy has no
  versions, so it starts with nothing deleted in it, whoever makes it and however it is made: the room clears every
  state a new document starts from.
- Kinds: the text document (`text-document`, tables `text_document_*`) and the PDF document (`pdf`, tables `pdf_*`).

**In the editor**, a live tab kind's surface is bound to the room the same way too (`apps/live/lib/live-tab/`), the
kind again declaring only what is its own
([Sending, reconnecting and the local copy](../034-text-documents/live-editing-and-storage.md#storage) are specified
with the text document):

- **The kind declares**: its frame's op kind, its log tag, a frame's characters, how long an unconfirmed change waits
  before this browser keeps it, how its state loads and reads a state vector, its bus, and the database its local
  copies are kept in.
- **A bus per kind** takes that kind's ops from the room connection (an update, a stale tab) to the open
  surface of the tab they name; a surface opened later reads the stored state, which holds them all.
- **One connection state** for every kind: the room opening and closing is told once, and a re-hydrate asks every
  kind's open surfaces to catch up.
- **The binding**: the room's updates are heard from before the state is read; each local change goes out as one frame
  while the room is open, or by the door when too large for one; a catch-up reads what the room holds beyond this
  browser and sends what the room lacks; a change the room has not confirmed is kept in this browser's local copy and
  dropped once the room holds it; the save status reads the binding's facts (a change pending, saving failed).
- A surface that read its state before it could bind (a PDF document opens its stored file in between) says so, and
  the binding catches up at once, so nothing relayed in between is lost.
- **A binding can be discarded**: it stops for good, keeps nothing in this browser's local copy and removes the copy
  it kept. A binding that was closed or discarded never sends.
- <a id="a-change-the-room-refuses"></a>**A change the room refuses** leaves the page of whoever made it, alone:
  - Yjs counts a page's changes on one clock without gaps, so once one is kept out, none after it can be read. From a
    refusal on, a binding sends nothing. Its author goes on in it while the surface binds the state again, read from
    the room, and the new binding settles every change made in the old one before the surface shows it.
  - **What is not confirmed is kept change by change**, in the page and in the local copy, in the order it was made: at
    most `UNCONFIRMED_STEPS_MAX` (1,024, `(default)`) apart, neighbours joined past it.
  - **Settling**: a change refused by itself is dropped. The rest is written again on the state as the room holds it,
    under a new client, and offered at once; where that is refused, by halves, until the refused changes stand alone.
    Past `SETTLING_OFFERS_MAX` (512, `(default)`) offers, what is still refused goes together. When the room says
    nothing, each change waits in the new state, as one made while the room is closed.
  - **What a change stood on**: beside something dropped, it stands beside what stood there; written inside something
    dropped, it has no place and is dropped with it. A comment's anchor follows the words it was made on.
  - **A copy that two browser tabs find** is carried under the same client by both, so its changes are there once.
  - **What was dropped is given back**: a kind may declare how it reads the words that went. They stay in the local
    copy, sent to no one, until their author has put them away.
  - An op refused by the door goes the same way. A door that fails for another reason is no refusal.
  - **What a lock kept out may wait instead** ([Locked tabs](locked-tabs.md#somebody-who-is-typing)): a kind says so
    (`waitsForUnlock`; a text document does, a PDF does not). Nothing is dropped or bound again: the changes stay in the
    page and its local copy, their author is told, and they go out with the catch-up after the unlock.
    Logged `change-waits`.
  - Logged `change-refused` (refusal, changes) and `change-dropped` (name, words).
- **A change refused for its client id is made again** ([Whose id a change is under](#whose-id)), the same way: nothing
  is dropped, so what was written here and the room lacks, or holds otherwise, comes back under a fresh id, every word,
  its place, its formatting, and the comments anchored on it. The person is told nothing: nothing of theirs is lost.
  - **What the room holds of it** is read beside the state, change by change, never told by the clocks alone.
  - What somebody else wrote is left to them, so nothing arrives twice; what stands on it waits until they bring it.
  - A catch-up sends, beside what the room lacks, what was made here and never confirmed, so the room can tell whether
    it holds just that. A local copy is read beside the state before it is merged, and made again too where the state
    holds something else under its ids.
  - A page may hold the state [without what was deleted](#what-a-reader-receives-of-the-past). What is gone from it is
    taken for the page's own until the room refuses the id, so a copy never brings back what somebody deleted.
  - A fresh id the room refuses too gives way to another, `FRESH_IDS_MAX` (3, `(default)`) times; then the changes wait
    in the page.
- **What lies beyond the room**: a kind whose state stands on something its tab's row names may declare how it reads,
  in its own terms, what this browser holds beyond what the room is known to hold. The binding then keeps what the
  room is known to hold (the state read, every update the room relayed, every update of this browser's the room
  confirmed), answers that reading when asked, and keeps it in the local copy, beside what the copy was made on.
- **A local copy made on something else** than the state now stands on is never merged: its updates follow others
  the state no longer holds. The binding hands the kind the copy's reading, and removes the copy.

## The Explorer

- A document's **kind** is its first tab's kind ([Explorer filters](../013-workspace/explorer-filters.md)); each kind
  outside the canvas has a glyph, a name for the Kind chip, a default folder key and a thumbnail drawn from its content,
  specified with its kind ([Starting and finding](../034-text-documents/starting-and-finding.md)).
- Opening a document whose first tab is outside the canvas opens straight onto its surface, with no canvas code.

## Share roles

- Hosting changes no role: each surface gates its own edits on the session's `can`.
- **Add tab**'s Text document and PDF from a file rows are an Editor's, as every Add tab row; a Participant and a
  Viewer never see Add tab.
- The other pane's read-only view is everyone's who may read the tab.

## Telemetry

- `Tab · Created · TextDocument` when the add menu adds a text document tab.
- `Tab · Created · Pdf` and `Pdf · Imported · Tab` when the add menu adds a PDF tab.

## The editor's state

**Status: specified.** The editor's shared state is two parts: what every kind reads, and what only the canvas does.

- **The document core** every kind reads: who is here and what they may do (`selfParticipant`, `can`, the share
  code, the account), the room and its live state, the tab list and the selected tab, history (undo, redo), the
  document's name and the Explorer's lists and moves, comment mentions and thread arrivals, and the stored kinds'
  own setters (a text document's format, a spreadsheet's workbook record). It loads with the document route, as now.
  The surfaces read nothing else: a text document, a spreadsheet and a PDF document each read about 25 fields of the
  shared state (2026-11-30), none of them the canvas's.
- **The canvas state**: the canvas's hooks (drawing, selection, dragging, arrows, the palette's actions, mind maps,
  slides, pages), the Plan board's, the Sheet's and the Form's on a canvas tab, and the element kinds' code they
  reach. It loads with the canvas's code ([The canvas's code](#the-canvass-code)) and mounts with the canvas, so a
  document whose tabs all have a surface never loads or runs it. Measured on `0b098f60bb` it is 339.5 KiB of the
  route's 1,530 KiB first load (compressed, the analyser's), 22%.
- **The seam** is one provider: the canvas state's provider sits inside the canvas's own chunk and reads the core;
  the core never imports a canvas hook. A static import check holds it (as the canvas's code is held now).
  - It mounts around the editor's pane at the first canvas tab shown in a visit to the document, once the canvas's
    code is in, and stays mounted for the rest of the visit, whichever tab shows (never unmounted on leaving the
    canvas, nor when the last canvas tab goes); another document starts afresh. A document opened on a canvas tab
    waits for the canvas's code at the open, as before, so the provider is there from the first frame; one opened on
    a surface tab waits for nothing (director, 2026-11-30: a text document with a canvas tab after it opened 2.9 s
    slower when it waited for the canvas's code).
  - Mounting at that switch rebuilds the editor's pane, which the switch changes anyway. Split view's other pane sits
    outside the provider and stays as it is; a surface still keeps its view by restoring it on mount.
  - Until it mounts, nothing it holds runs. So nothing that writes the document, or that other people's view relies
    on, lives in it: such a part stays in the core. Each part moved into it is listed, with why waiting for the
    first canvas tab is safe.
  - What it holds is of two sorts. **Acts** run only when something on the canvas starts them (a tool, a menu, a
    press on an element, a drag): they may write the document or tell the room, because before a canvas tab shows
    nothing can start them. **Upkeep** runs by itself (an effect): only upkeep of this person's own canvas view and
    selection lives here, never a write or a message to the room. Upkeep that writes (a Plan sweep, a board settled
    onto lanes, an old Plan tab converted) or that the room relies on (presence, a published view) stays in the core.
  - A part read outside the canvas stays in the core whatever its sort: the colour picker's custom colours serve
    every picker, the spreadsheet's too.
  - Nothing outside the provider can name an act (the keyboard shortcuts, search and the command palette, a
    surface's menus and panels, split view's other pane, the handlers of what the room sends). Two checks hold it:
    the canvas state shares no field with the core, so a reader of the core cannot name an act; and no module the
    page reaches, at the open or on demand, other than through the canvas's code, imports a module the canvas state
    holds. What an act sends the room, a peer applies in its own core, whichever tab it shows.
  - Search and the command palette reach the canvas only through what the canvas state registers with the core
    (director, 2026-12-01): its commands and its "Add to canvas" results, as plain data and one typed callback,
    registered on mount and taken away on unmount. As the canvas state stays mounted once shown, the entry also says
    whether it applies: only while a canvas tab shows. On a surface tab the panel lists none of it and the callback
    runs nothing. The document's commands (undo, redo, Zen, export, collaborators, tabs, rename, delete, share,
    import, settings, shortcuts) are the core's, on every tab, and both owners' commands merge into one
    keyboard-navigable list in the catalogue's order. Before, a text document tab's search offered the canvas's
    results: Square armed a draw that the diagram tab later dropped, and Hand Tool changed the diagram tab's tool
    (2026-12-01).
  - The keyboard is two listeners. **The document's keys** are the core's and work on every tab: undo, redo,
    search (`⌘K`, `⌘.`), Zen (`Z`, and `Escape` out of it) and the mode switch (`⇧D`), the keys that also work while
    a Plan board covers the canvas. **The canvas's keys** (tools, element adds, delete, nudge, the selection's
    chords, zoom, fit, flip, mind map growth, Space to edit, `Escape`'s tool and selection layers) are the canvas
    state's and listen only while a canvas tab shows. While they listen they take the document's keys too, in the
    canvas's order (type-to-edit before `Z`, a tool or a selection before `Escape` out of Zen), and the core's
    listener stands aside for them. So on a surface tab no canvas key acts: before, `R` pressed with the focus
    outside a text document's editor armed a draw that the next press on a canvas tab dropped (2026-12-01).
  - The canvas tool in hand is the core's: the search panel, the command palette, the tours and the presentation
    read it on any tab. What keeps it right is the canvas state's upkeep: the tool a mode starts with, Slide Deck put
    down on a phone, and the Format tool's boundary and Done. Each only sets this person's own tool, and before a
    canvas tab shows no tool has anything to act on.
  - Drawing is the canvas state's: the armed draw and its commits, the pens, the palette's adds, the whiteboard dock
    (its pens, Snap Colours) and Convert to Text. Each is an act; the one upkeep, the dock's pen picked up on entering
    an empty Draw tab, only arms this person's own draw, and before a canvas tab shows there is no Draw tab to enter.
    Choosing a template, the core's, puts an armed draw down with the tool through a put-down the canvas state
    registers with the core while mounted; before it mounts there is no draw to put down.
  - The selection's acts are the canvas state's: the drag in all its forms, click-to-connect (armed by the Arrow and
    Line, completed by the next element pressed), the entity's verbs, and delete, duplicate, lock, stacking and the
    marquee. The selection itself is the core's. A delete still asks the core's delete guards first (a Sheet's cells,
    a board's cards), which also guard deleting a tab.
  - The clipboard is the canvas state's: copy, cut and paste of elements, images, photos and other tools' board
    scenes. Its paste listens only while a canvas tab shows, so a paste on a surface tab is never the canvas's: before,
    a paste on a text document tab with the focus outside its editor was claimed by the canvas (2026-12-01). The
    tab strip's canvas menu (right-clicking the empty canvas) is the core's and reaches Paste only through what the
    canvas state registers while mounted: whether the in-app copy holds anything, and one callback to paste it at the
    point.
  - Editing is the canvas state's: a label's edit, type-to-edit, click and shift-click select, the element menu's
    portal and session setters, an element's note (its popover drawn by the canvas, closed once its element is gone),
    and the canvas's accessibility upkeep (Tab between elements while the canvas has the
    focus, the selection announced), which listens only while a canvas tab shows. Which menu is open is the core's:
    the tab strip draws the canvas menu from it, and the canvas opens it.
  - Styling is the canvas state's: the selection's look and layering, a mind map's arrange, the flowchart's setters and
    the style presets' hover preview. So is style memory: what this person last chose per element kind, kept in their
    own browser, which every commit of a style records into and drawing reads to dress the next element. It loads at
    the first canvas tab shown and writes what is pending when the canvas state unmounts; before it mounts no style is
    committed and nothing is drawn.
  - Growth is the canvas state's: a mind map's or a flowchart's next element grown by Tab, Enter or the "+" ring, Add
    Parent, an empty grown element taken back by Escape, and Edit Outline. So is laying a flowchart out again when a
    commit changes its structure ([Flowchart](../009-elements/flowchart.md#the-layout)): the canvas state registers
    that settle with the core while mounted, and the core's commit runs it. Before it mounts nothing on a canvas can
    change a chart, and whatever else commits one (a template, an import) brings it laid out; a commit that changes a
    tab holding a chart while no settle is registered keeps the chart as it came and logs
    `[canvas-state] chart settle absent tab=<id>`. The auto layout they need leaves the first load with them.
  - What the canvas's elements do is the canvas state's: an element's and a table cell's link, picked and followed; the
    Behaviour elements' session acts (a session button pressed, a reveal uncovered for this person, a picker rolled),
    which send what the core's session sends; and a vote's results walked through. So are this person's pinch to zoom
    and the eraser's settings.
  - Applying what the AI panel returns (a generated diagram, a clean-up) is the canvas state's act: the panel shows
    only over a canvas, and its elements are merged into the tab as one undo step.
  - An event-storming board's acts are the canvas state's: its notes, contexts and structure, suggestions and suggested
    changes, lane plans and arranging, asks, and the Review panel's writes. The board's menus, panels and popovers start
    them.
  - Add from Photo's entry points are the canvas state's: the palette row and the command palette's entry that open
    the photo picker, and a photo dropped or pasted on the board. The draft they start is the core's: while one is
    open it owns the history (the core's commit, checkpoint and cancel read it), so its reading, review and draft stay
    where the history is.
  - What the canvas reads that the core keeps, each read outside the canvas, relied on by the room or upkeep that
    writes: the tool (above); the view (split view, the tours and the editor's pane read it; following someone, the
    presentation and arriving at a link move it); images (the image picker, which split view and a text document's
    drawings open too); the tab's canvas (theme and background, which the theme dialog sets); an older board settled
    onto its lanes (upkeep that writes); the format painter's settings (the core's selection applies the painter with them); the Q&A
    board and reaction bursts (the room's messages apply them); and the photo draft. Their hooks are the core's
    (`hooks/editor`); the core runs no hook of the canvas's (`hooks/canvas`), and a static check holds it.
  - The canvas reads the core and its own state together through `useCanvasEditor()`, which throws
    `[canvas-state] read outside the canvas` outside the provider; everything else reads the core through
    `useEditorContext()`. The canvas draws only inside the provider; before it mounts its place holds the tab's paper.
  - It logs `[canvas-state] mounted ms=<since the page started>` and `[canvas-state] unmounted`.
- **The Plan part** (director, 2026-12-01): Plan's state is a part of its own, loaded on demand and mounted beside
  the core, not inside the canvas state: the document's items and item types with their writes and undo, statuses,
  card types, linked action cards, the team's people, the Plan slice the boards read, the forms' acts, Plan tab
  import and conversion, the board's delete guard and whose hands are on which card. A document without Plan never
  loads it.
  - It loads from the document's data, whichever tab shows: as soon as the document has a Plan tab or Plan items (a
    Plan board, card, view or Sheet on the open tab, a tab opening in Plan, an Actions board, a card slide), so it is
    in before any upkeep that writes could need it.
  - Upkeep that writes (the Plan tab sweep, status merging, an old Plan tab converted, the Plan tour's leftovers) runs
    only in the part, once it has loaded, and is never skipped because it was late: each runs on the document as it
    is when the part mounts, as it would have on the first render.
  - Adding a Plan tab, choosing a Plan template or opening the palette's Cards loads the part first: the act waits for
    it, what was pressed shows it is pending (the add button, the starts, the Cards category's "Loading cards…"), and
    the act runs once the part is in. No click is lost, and a second press while pending starts nothing more. A part
    that fails to load ends the wait with "Couldn’t load Plan. Try again.", and the press can be made again.
  - The room's Plan ops reach the part once it is in. While it is out, an item write is dropped (the part fetches the
    items as it mounts), and the newest card types and each peer's hold on a card are kept for it to take as it mounts.
    A write to items or card types made meanwhile waits for the part and runs there.
  - A delete guard that needs Plan (a tab or an element holding cards) waits for the part when the document has Plan
    content and it is not in yet; without Plan content there are no cards to guard.
  - Everything else reads it as a value that is absent until it loads (the editor's view, split view, the tours, the
    tab dialogs, a Form's popovers, the canvas state) and draws nothing of Plan meanwhile. The core reads none of
    its values while rendering, so a change in the part never re-renders the core: an act of the part the core starts
    (open a card, an Editor's first action making the Actions board, a delete's question, a tab import's cards, a
    vote's tally) reaches it when it runs, waiting for it when it is not in. Placing elements with no board or Gantt
    chart never loads it.
  - The editor's own code takes only small leaves of the items and forms packages (bounds and id patterns, the one-way
    person id, a slug, the default card types, whether there is an Actions board, a form's reader for a Form tab's
    heading). A document's card types are read in the part; a This Browser document, a copy, Sync and Take Offline load
    what they carry of Plan when they run. Three modules of the document package still bring a Plan board's set-up
    into the first load (its element validator, its shape factory, a board's patch as an element delta applies it):
    they leave with the document package's canvas-only modules.
  - It logs `[plan-part] loaded ms=<since the page started> why=<trigger>` and
    `[plan-part] waited act=<act> ms=<wait>`.
- **The target**: on a slow device (4x CPU, 4 Mbit/s, 100 ms) a text document opens in at most 85% of a canvas
  document's time, opened the same way (Webber, 2026-12-03; it was 80% `(default)`, which only every first use
  deferred could reach), judged on pull request previews ([Text documents' performance](../034-text-documents/performance.md)
  "Judging a change to the open"). `document-open.perf.ts` runs every night on CI (`document-open-perf.yml`) and
  turns `main` red, with an issue, when a text document opens in more than 95% of a canvas document's time on the
  same runner (its guard until the target holds); the route's first-load
  budget drops by what leaves it. A spreadsheet and a PDF document gain the same and are measured beside it.
  No kind's own open may get slower beyond noise: each cut is measured twice with every kind's absolute median
  beside the share and the code an open loads twice (`duplicateKiB`), with the machine's load beside each run
  (director, 2026-12-03).
  It is measured on production-like transfer: the e2e stack compresses every response as docs.nu does
  ([E2E smoke](../003-system-architecture/e2e-smoke.md)). Before 2026-12-03 the stack sent files uncompressed, about
  2.7 times the bytes, so shares and costs measured before then over-weigh bytes.
  The stack still answers over HTTP/1.1 (six connections a host), where docs.nu answers over HTTP/2 or 3, so the
  order in which an open's requests leave and land differs from production's.
  The base for the target and the nightly probe, 2026-12-03 on `main` at `f7674df822` with the stack compressing,
  medians of five interleaved cold opens, two runs (machine load 10 to 12):

  | Kind          | Open, run 1 | Open, run 2 | Transferred | Script (decoded) | LCP    |
  | ------------- | ----------- | ----------- | ----------- | ---------------- | ------ |
  | Canvas        | 4,734 ms    | 4,744 ms    | 1,731 KiB   | 4,505 KiB        | 636 ms |
  | Text document | 4,384 ms    | 4,364 ms    | 1,455 KiB   | 3,764 KiB        | 620 ms |
  | Spreadsheet   | 5,454 ms    | 5,556 ms    | 1,976 KiB   | 5,142 KiB        | 636 ms |
  | PDF document  | 4,110 ms    | 4,151 ms    | 1,398 KiB   | 3,622 KiB        | 624 ms |
  | Mixed         | 4,285 ms    | 4,379 ms    | 1,455 KiB   | 3,764 KiB        | 628 ms |

  A text document opens in 92.6% and 92.0% of a canvas document's time on it (the same code sent
  uncompressed in the same runs: 87.6% and 90.2%).

- The editor's shared state (`useEditorState`) still holds the canvas's state and loads with every document: about
  1.3 MB of the document route's first load before compression is shared code a surface does not use.
  Every kind opened on a slow device (4x CPU, 4 Mbit/s, 100 ms; `apps/live/e2e/perf/document-open.perf.ts`, medians
  of three cold opens, load under 5, 2026-11-30 on `main` at `49730c98a5`), the before of the split:

  | Kind          | Open      | LCP      | First interaction | Script (uncompressed) |
  | ------------- | --------- | -------- | ----------------- | --------------------- |
  | Canvas        | 11,884 ms | 2,136 ms | 64 ms             | 5,270 KiB             |
  | Text document | 11,089 ms | 2,144 ms | 32 ms             | 4,531 KiB             |
  | Spreadsheet   | 13,271 ms | 2,132 ms | 48 ms             | 5,627 KiB             |
  | PDF document  | 9,907 ms  | 2,132 ms | 40 ms             | 4,219 KiB             |

  LCP is the shell's and the same for every kind; the open is the content drawn, and the script each kind runs differs
  by what its surface adds to the shared state every kind carries.

- The spreadsheet's read-only view for the other pane.
- **PDF from a file** in a This Browser document, which holds a PDF document but takes no PDF tab from the add menu.

## Tests

- `surfaceOf` names each kind's surface, and none for a canvas tab or a Plan Sheet.
- The open path asks for the opened tab's surface code when it has one, and for the canvas's code when it has none.
- The canvas's code is reachable from the document route only through its loader (a static import check), and the
  loader asks for it never for a document whose tabs all have a surface.
- Switching between a canvas tab and a surface tab restores each one's view.
- The canvas's state mounts only with the canvas's code at the first canvas tab shown, around the editor's pane, and
  stays for the visit; another document starts afresh; `useCanvasEditor()` throws outside it; nothing that loads with the page reads it (a static
  check). Adding the first canvas tab beside a read-only text document in split view leaves that pane where it was
  scrolled, and the writing keeps its words and caret across the add and back; a document opened on its writing mounts
  it only at the switch to its canvas tab (e2e).
- A one-tab surface document hides the active tab segment; a two-tab one and a one-tab canvas document show it.
- The add menu's Text document row stores a text document tab, then adds it and selects it, its surface opening ready; a
  store that fails adds nothing and says so.
- The add menu's PDF from a file row is offered only where the document is stored on LiveDoc and the host stores
  files; a chosen PDF is sent for the document's owner, its tab stored, added after the others and selected; a
  refusal adds nothing and is said; a chooser left adds nothing.
- A Participant's update to a live tab is stored when its kind says it asks no more than `participate`, refused and
  told to its sender alone when it asks `edit`, and refused untold when it cannot be read yet; a Viewer's and
  every non-Editor's update to a kind that reads no level are refused and told the same way.
- A frame made on anything but what the tab's row names is refused and told; a replacement writes the row, the
  state and the kind's rows together or not at all, tells everyone in order, and a refused one writes nothing.
- A discarded binding leaves no local copy, and neither it nor a closed one sends when a late answer arrives.
- After a refusal: the refused change is in neither the page nor its copy, the next one is stored, those made before the
  page heard of it are stored too, one refused among forty made offline is found by halves, and a copy left by an
  earlier visit is settled the same way.
- A live tab kind's bus delivers only its own tab's updates, every bus hears the one connection and the
  re-hydrate, and a binding given a state read earlier catches up at once.
