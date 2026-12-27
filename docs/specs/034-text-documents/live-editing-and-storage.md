# Live editing and storage

**Status: built but branches.** The live model, presence, undo, storage, offline, copies, versions, search, share roles,
a Viewer's copy, the limits and observability are built; [Branches](#branches) waits on document branches, which are
not built yet.

How a [text document](text-document.md) is edited by people and agents at once, stored in its room, kept offline,
branched, copied, versioned, searched and listed. The research is
[Live model](../../research/docs-open-standard/live-model.md).

## The live model

- The text document is a **sequence CRDT**, Yjs: the body of each document tab a tree of paragraphs and tables holding
  text with formatting attributes; styles, page setups and lists in maps beside it, comment threads in `threads`
  ([Review](review.md#how-a-comment-is-kept)), suggestions in the writing. ProseMirror
  is a view bound to it.
- The first document tab's (`t.0`) body is the root XML fragment `body`, in y-prosemirror's layout (a `paragraph`
  element holding text) (default). A root type exists in every replica, so no two people ever make it twice.
- **The seed**: every state is read as one empty paragraph, written by client 0, merged with what is stored; the seed
  is the same bytes everywhere, so it merges with itself, and a surface binds only after it has loaded the state, so
  no surface ever invents a first paragraph.
- **Concurrent edits merge by character**: two people typing in one paragraph both keep every character; typing inside
  a stretch someone deletes keeps the characters typed.
- **Concurrent formatting** of one stretch resolves per attribute, the later write winning; a person never loses text
  to someone's formatting.
- **Kept content** is an atom in the tree: moved and deleted whole, never merged inside.

### The layout

How [the model](standard-mapping.md#the-model) lies in the live state, so every reader (the editor, the room, the
api, agents) reads and writes one shape (default):

- **Blocks** are the body's elements, each attribute a whole value: `paragraph` (`style`, `props`, `list`, `text`,
  `kept`), `section_break` (the section's setup and its kept region), `kept_block` (its name and kept XML) and
  `table`, holding `table_row`s of `table_cell`s and `table_header`s, each cell holding blocks as the body does
  ([Tables](tables.md#in-the-editor)).
- **Runs** are a paragraph's text, formatted by attributes: one per text property (`bold`, `italic`, `underline`,
  `strike`, `vertical`, `font`, `size`, `color`, `highlight`, `small_caps`, `transform`), each holding `{ value }`, so
  a `false` that overrides a style's `true` is kept; then `link` (`href`), `text_style` (`id`) and `run_kept`
  (`kept`). Two people formatting one stretch differently each win on their own property.
- **A kept inline** is a `kept_inline` atom inside its paragraph: its name, XML, formatting and link.
- **A picture** is a `picture` atom inside its paragraph: its media key, size, alternative text, title, whether it is
  decorative, crop, formatting and link ([Objects](objects.md#in-the-editor)).
- **An equation** is an `equation` atom inside its paragraph: its maths as one whole value, its formatting and link
  ([Objects](objects.md#equations-in-the-editor)).
- **A field** is a `field` atom (what it shows, its text last drawn, formatting and link); **a footnote's mark** is a
  `footnote` atom naming its note by `story`, with the mark's formatting and link; the note's writing is a
  `story:<id>` fragment, as a header's.
- **Headers and footers** are root XML fragments named `story:<id>`, each in the body's layout; a section (the first in
  `document`, a later one in its `section_break`) holds `headers` as a whole value, its slots naming the fragments
  by id. Two people typing in one header merge by character, as in the body. A pasted section break naming a fragment
  shares it until one of them is made its own (default).
- **Beside the body**: the root map `document` holds `metadata`, `defaults`, the first `section` and the `watermark` as
  whole values; `media` is a root map of the pictures' media by key, each `{ mediaType, part, image }` (a gallery
  image) or `{ mediaType, part, bytes }` ([Objects](objects.md#where-the-bytes-live)), written when a file is opened or
  converted and when a picture or a watermark's picture arrives;
  `styles` and `lists` are root maps by id, so two people changing two styles never collide; `source` holds what a
  file brought around the model (`json`) and its package entries by name (`entries`, as bytes), written once when the
  file is opened and replaced only by a conversion; `report` holds the [import report](files-and-print.md#import-report)
  (`imported`, written once when a file is read; `converted`, a list a conversion appends to in its own transaction).
- **Document tabs** ([Text document](text-document.md#what-a-document-tab-is)): the root map `tabs` holds each document
  tab by id as a whole value, `{ name, emoji, depth, order }`, the outline's order by `order` (then id); the tab
  `t.0`'s body is the root fragment `body`, any other's the root fragment `tab:<id>` (default). A map without entries
  is one tab, `t.0`, Tab 1. Two people adding tabs at once both keep theirs; changing one tab at once, the later
  write wins; typing in a tab's body merges by character as in the first. A deleted tab's fragment is emptied.
- **The format is the tab's**, never in the state: reading the state as the model takes the tab's `format`.
- **Both ways**: a model written as a state reads back as the same model. A state without the maps beside the body
  (a new text document's) reads them as a blank text document of the tab's format has them, and a paragraph without a
  style is in Normal text.
- **One closed list** (`LiveShape`) names every element with what stands in it, every attribute and every mark, each
  with the shape of its value. The editor's schema has exactly these: a test walks both, so a node, a mark or an
  attribute added to one of them fails until the other has it.

### What a page cannot draw

A page left open over a release meets what a newer build writes, and a state may hold a broken element. **The page never
sends a deletion that nobody made**: what it cannot draw stays in the live state as it is, and the changes beside it
leave it alone (`patches/y-prosemirror@1.3.7.patch`).

- **An element** the schema has not, one whose content or place the schema refuses, and anything that is no element: a
  grey placeholder stands where it is, "Content this page can't show". It is selected, moved and deleted whole; a
  paragraph split before it takes it along as it was; pasting leaves it out. A broken row or cell shows as its whole
  table does.
- **An element that two people emptied together**: a cell shows an empty paragraph, a table without rows shows nothing.
- **A mark** the schema has not, or one that lacks what it needs: its text is drawn without it, and keeps it through
  typing and other formatting. **An attribute** the schema has not stays on its element.
- **An object in a text** takes one place there, drawn as one replacement character.
- It is drawn as soon as a change makes that possible. Each name is logged once
  (`[text-document] cannot draw`), and where another build is live the [new version
  prompt](../016-platform/new-version-prompt.md) offers a reload.

## Presence

Each person's caret and selection in their colour with their name for a moment after it moves and on hover, travelling
as presence, never stored or replayed; the title row's avatars; a press on an avatar scrolls to their caret. None go out
while a hide-cursors vote is open.

- **On the wire**: `text-document-caret` with the tab and the selection's `anchor` and `head`, each a Yjs relative
  position (base64), never an offset, so a caret stays by its character whatever is typed before it; `anchor: null`
  when the person leaves the writing. Refused when either is not base64 or past `TEXT_DOCUMENT_CARET_MAX_CHARS`.
- **Sent** while the person's writing has focus and they may edit (Editor, or Participant per fork D7), at the
  cursor's rate, the last place always following, and only while the room is open (default).
- **Drawn** as a caret in their colour on the page, the selection behind it tinted in that colour, and their name above
  the caret for `TEXT_DOCUMENT_CARET_FRESH_MS` after it moves (default); a caret that no longer resolves (its
  characters deleted) is not drawn. Someone who leaves the document takes their caret with them.
- **One's own selection** follows others' changes: an object one has selected that someone else's change (or a
  suggestion settled) takes away leaves a caret where it was, never an error (`patches/y-prosemirror@1.3.7.patch`
  restores a node selection only where a selectable node still stands).

## Undo

Undo and redo take back the person's own changes only, newest first (`UndoManager` tracking the local origin), with
the caret put back; typing within `TEXT_DOCUMENT_UNDO_GROUP_MS` (500 ms) is one step, as Google groups it. A change to
the document's styles (update to match, use or reset styles) is on the same timeline, one step with the paragraphs it
changes ([Text and paragraphs](text-and-paragraphs.md#update-to-match)).

- A step of the editor that changes no writing (a highlight, a decoration, a selection) never ends the undo step being
  gathered, though it is kept out of undo: `patches/y-prosemirror@1.3.7.patch` ends it only for a change to the
  writing, so typing stays one step while comments, pages and peers redraw between keys.
- **A step others reached into ends** for somebody who may only suggest, with the steps before it: a change from the
  room took out something the step put in (an Editor accepted or rejected it) or wrote inside it. Undoing it would take
  the others' words along, which the room refuses.
- **A refused change ends undo and redo**: neither brings back what the room refused ([Refused edits](#refused-edits)).

### Kept across tab switches

A text document tab's undo lives as long as the visit to its document, not as long as its surface: switching to
another tab of the document (a canvas tab, another text document, a spreadsheet) and back, or moving it between
split view's panes, finds Undo and Redo where they were, as a word processor's window keeps them.

- **What is held**: for each text document tab shown during the visit, its live state bound to the room (or to This
  Browser) and the body's undo manager, kept after its surface unmounts. A surface mounting again takes the held
  state at once (no second read of the state, so it opens without its loading wait) and binds the editor to it
  with the same undo manager; while hidden, the held state keeps hearing the room, so it is current when shown.
- **The document tab shown** inside it is held too: coming back shows the document tab last shown, unless the address
  names one ([Links and navigation](links-and-navigation.md#document-tabs-in-the-outline)). Showing another document
  tab starts that tab's undo afresh, as now: one undo manager per text document tab, for the body it shows.
- **Released**, closing the binding (an unconfirmed edit kept in the local copy first, as any close), when: the visit
  ends (another document opened, the Explorer, the page left); the tab is deleted; the surface opens it again for a
  reason the held state cannot serve (a Viewer's copy changed, a failed opening tried again, This Browser and the
  room swapped, a different share code or reader; the room refused a change of theirs, [Refused edits](#refused-edits));
  or more than `TEXT_DOCUMENT_HELD_TABS` (4, `(default)`) are held,
  the one hidden longest going first.
- **The undo manager outlives the editor**: y-prosemirror's undo plugin destroys the undo manager it makes when its
  editor goes; one handed to it is the caller's to destroy, and the plugin removes only its own listeners
  (`patches/y-prosemirror@1.3.7.patch`, as y-prosemirror's maintainers proposed in yjs/y-prosemirror#102). A step's
  caret is kept under the body it was made in, so Undo after coming back puts the caret back too.
- **Logs**: `[text-document] held` (tab, reused or opened), `[text-document] released` (tab, why) ([Observability](#observability)).

## Storage

- The **room** holds the text document's CRDT and is the **one writer** of its storage: it applies every edit (a
  person's, an agent's changeset, a sync), relays it, and appends it to the tab's log before it confirms it, what
  arrives within 400 ms as one row ([What a room gathers](../016-platform/written-rows.md#what-a-room-gathers)). An
  edit is on its way until it is confirmed, and its page sends it again; a hibernating room holds no unsaved edit.
  Never through the editor's whole-tab save
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#the-room)); it is the first live tab kind
  ([Live state](../006-document/kinds-outside-the-canvas.md#live-state)).
- **Chunked under the row cap**: the encoded state is split into rows of at most `TEXT_DOCUMENT_CHUNK_BYTES` in a table
  of its own (`text_document_chunks`: tab, revision, index, bytes), with an update log since the last compaction
  (`text_document_updates`: tab, sequence, bytes); both go with their tab. Compaction folds the log into the chunks,
  as one transaction, when a write leaves the log past `TEXT_DOCUMENT_LOG_BYTES` or holding more than
  `TEXT_DOCUMENT_LOG_UPDATES` updates (every read of the state and every digest merges the log, and merging many small
  updates costs more than their count). Nothing compacts a log that is not written to.
- <a id="thinning"></a>**Thinning**: a compaction of a state of `TEXT_DOCUMENT_THIN_FROM_BYTES` or more drops, for good,
  the deleted text nothing can show again, so a much rewritten document stops growing without end.
  It keeps the content of everything a kept version shows, of everything deleted since the compaction before, and of
  everything deleted since an open notification window began; the rest keeps its id and its length alone.
  So an agent's changeset stays revertible for at least one compaction cycle; past that, a revert of a changeset whose
  deleted text is gone changes nothing and says so.
  A smaller state keeps every deleted item. Logged `[text-document] thinned` (bytes before and after).
- <a id="trimming"></a>**Trimming**: a state still past `TEXT_DOCUMENT_TRIM_FROM_BYTES` once thinned, which the text its
  versions show holds there, lets its oldest automatic versions go, and their text with them, so a document rewritten
  all the time stays small enough for its room.
  - As few go as bring it to `TEXT_DOCUMENT_TRIM_TO_BYTES`, oldest first; named versions and the newest always stay.
  - A document heavy by what it holds now is trimmed no lower than that weight and `TEXT_DOCUMENT_TRIM_KEEPS_BYTES` of
    its versions' text, so it does not lose its history to shed a little (default).
  - A version that goes hands its deletions and editors to the next, as [thinning versions](#taking-a-version) does.
  - The versions and the state they free change in one transaction.
  - Logged `[text-document] trimmed` (versions, bytes before and after); a state still past the size with no version
    left to let go logs `[text-document] trim-short` (bytes).
- <a id="what-the-room-loads"></a>**What the room loads**: the stored state keeps every deleted item's content, as
  versions need it, and the room and the api never build a document from it whole.
  They drop the deleted content first, unread, so their memory follows what the document holds, not how often it was
  rewritten (a state of 11.8 MB, 98% of its items deleted, takes 200 MB of heap whole and 64 MB without).
  Every id, the state vector and the delete set stay, so an edit made on what was read applies to the whole state.
  Three keep what was deleted after their own starting point: a version's restore (since the version), a changeset's
  revert (what that changeset deleted) and the edit notification (since its window opened).
  An Editor's browser holds the whole state, since it draws versions.
- **Reading it**: `GET /api/documents/:id/text-documents/:tabId/state` answers the whole state as one Yjs update
  (read access, a tab-scoped link on its own tab); `404 text_document_not_found` when the tab is absent or another kind.
  With `since` (a state vector, base64) it answers only what the state holds beyond it, `400 state_vector_invalid`
  when that is no state vector; either way the state's own vector rides `X-State-Vector`, so a reader learns what
  the room lacks. An Editor alone reads the state whole; a Participant's holds nothing that was deleted
  ([What a reader receives of the past](../006-document/kinds-outside-the-canvas.md#what-a-reader-receives-of-the-past)).
- <a id="sending"></a>**Sending**: an edit goes to the room as one `text-document` op while the room is open and its
  update's base64 is at most `TEXT_DOCUMENT_FRAME_CHARS`; a larger one (a long paste, a catch-up after a long time
  offline) goes by `POST /api/documents/:id/text-documents/:tabId/updates`, the update's bytes as the body.
  - The door asks edit access (a tab-scoped link on its own tab only) and answers `204` once the room has stored it;
    `400 update_invalid` when the bytes are no Yjs update, `413 update_too_large` past
    `TEXT_DOCUMENT_UPDATE_MAX_BYTES`, `409 change_id_taken` for one under
    [a client id that is taken](../006-document/kinds-outside-the-canvas.md#whose-id), `404 text_document_not_found`
    when the tab is absent or another kind.
  - The room applies it on the same write queue as the ops, so compaction never folds the log under it; an update
    past `TEXT_DOCUMENT_CHUNK_BYTES` is folded into the chunks at once, since no row of the log may hold it.
  - Everyone else hears it as a `text-document` op when it fits a frame, else as the tab's `stale` op
    (`{ kind: 'text-document', tabId, stale: true }`), on which a surface re-reads the state as on reconnecting.
- <a id="reconnecting"></a>**Reconnecting**: while the room is closed, a surface sends nothing (the room's outbox is
  left to the canvas, and a long spell offline would overflow it); its edits wait in the document and in the
  [local copy](#the-local-copy).
  - Each time the room opens and the surface may have missed something (it loaded while the room was closed, or the
    room closed since), and when the room tells it to re-hydrate, the surface reads what the state holds beyond its
    own (`since`), merges it, and sends what it holds that the state lacks, and what was written here and never
    confirmed, by op or by the door by size:
    `[text-document] caught-up`.
  - Updates from the room that arrive while the state is being read are held and applied after it, so none fall
    between the read and the binding. Yjs makes all of it harmless to repeat.
- **The file is derived**: the `.odt` or `.docx` bytes are written from the model on download, sync and export; kept
  content and pictures are stored in the room (pictures as R2 objects keyed by hash, as gallery images are).
- **Revision and hash**: each persisted state has a revision, a live tab's
  ([The revision](../006-document/kinds-outside-the-canvas.md#the-revision)), and the file written from it answers
  that revision as its `ETag`; a repository snapshot records the revision and the hash of the file's bytes, so it
  can say how old it is.
- <a id="the-digest"></a>**The digest** is what the room knows of a text document without reading its state: its
  characters, words, pages (estimated without layout: `TEXT_DOCUMENT_WORDS_PER_PAGE` words a page), whether it has
  content (anything but empty paragraphs, as the
  [empty document clean-up](../013-workspace/empty-document-cleanup.md#which-documents) says), its search text (the body's paragraphs, then each header and footer a
  section names, each once, in section order; the counts stay the body's, as Google's word count), and the stored
  state's bytes. It is kept beside the
  tab (`text_document_digest`), rebuilt from the state when the outbox drains the tab, which every stored update
  queues, so it costs nothing per keystroke and lags an edit by one drain (default).
  A text document made with writing (opened from a file, by File > Open or a drop on the Explorer, made from a
  template, or a copy) has its digest built as it is made, so it has content in the summary it is born with and the
  Explorer asks for its preview at once (card 66).
- **The outbox** feeds D1 as for every tab: the content summary (has content when the digest says so), the search text
  (the digest's: the body's plain text, headers, footers, footnotes and comments), and comments and actions for the
  Inbox ([Document storage](../006-document/document-storage.md#the-outbox)).
- **Tab stats**: a text document's characters count where a tab counts its elements, as a spreadsheet's filled cells
  do, and its stored state's bytes join the tab's; words, pages and comments stay in the digest for the Explorer's
  Details.

## Offline

- A new text document goes where any new document goes: This Browser for a guest, LiveDoc for a signed-in person
  ([Save Locations](../006-document/save-locations.md)).
- <a id="this-browser"></a>**A text document in This Browser** holds its state in its document's offline record and
  works fully, with no room ([Offline Mode](../006-document/offline-mode.md)):
  - The record's `textDocuments` holds, per text document tab, its whole state and when it was saved; a tab with
    none reads as the seed.
  - An edit is saved `TEXT_DOCUMENT_LOCAL_SAVE_MS` after it, and at once when the page is hidden or the tab closes;
    each save merges into the stored state in one transaction, so another browser tab's saves are never undone.
  - **A page's last moment**, as a PDF document's
    ([PDF documents](../035-pdf-documents/live-editing-and-storage.md#this-browser)): a browser does not finish a save
    begun as its page goes, so what is not saved yet is first written to `localStorage` as a parting copy, one per
    browser tab on the text document, and removed when its save lands. One left behind joins the record when the
    text document is next opened here, and before Sync Document or Duplicate reads the record; it goes with a record
    that is deleted. Logged under `[text-document]` (`parting-copy written`, `parting-copy skipped`).
  - Browser tabs open on the same text document pass each edit to each other on the `livedoc-text-document`
    BroadcastChannel, so both stay live.
  - **Sync Document** sends each state with the create (`textDocuments: [{ tabId, state }]`), and a save during the
    upload counts as a change, as a tab's does; **Take Offline** reads every text document tab's state into the
    record, all or nothing, before the server copy goes; a **Duplicate** copies the states under the tabs' new ids;
    the local Trash keeps them, and a purge removes them with the record.
  - **Download** writes the file in this browser, from the state, as the room would.
  - In the Explorer's lists it has content once its writing has been saved, told without reading its state (default).
  - Opening a file still makes a LiveDoc document, so the room's guards read it (default).
  - Every offline record is read whole by the Explorer's lists, so a large text document in This Browser costs its
    bytes on each list, as a spreadsheet's sheets do (default).
- <a id="the-local-copy"></a>**The local copy**: a cloud text document edited while the room cannot confirm it (the
  network gone, the room closed, a confirmation late) keeps going, and this browser keeps what the room has not
  confirmed, so closing the tab or a crash loses nothing (default):
  - It is the person's who made the edits: no other account in this browser reads or sends it
    ([What a browser keeps](../014-identity/what-a-browser-keeps.md#unsent-work)).
  - It lives in IndexedDB, in the `livedoc-text-documents` database's `copies` store, one record per person, document
    and tab:
    the update since the state the room last confirmed, the same changes one by one, when it was saved, and what the
    room refused that its author has not put away ([Refused edits](#refused-edits)).
  - It is written `TEXT_DOCUMENT_LOCAL_SAVE_MS` after an edit the room has not confirmed by then, and at once when the
    page is hidden or left with one unconfirmed; an edit confirmed in time writes nothing.
  - It is deleted once the room has confirmed every edit (each op's cursor, or a catch-up that finds nothing
    missing), so a shared browser keeps no copy of a document beyond its unsent edits.
  - Opening the tab again merges a copy left behind into the state read from the room and sends what the room
    lacks: `[text-document] merge-offline` (updates, bytes). Either way the edits merge by character, nothing lost.
  - A browser without IndexedDB, or one that refuses the write, edits as before and logs
    `[text-document] local-copy-failed`; the room still catches up on reconnect while the page stays open.
- **Make available offline is left out** (director, 2026-11-29): Google's keeps a copy that opens with no connection,
  which needs a service worker LiveDoc has not got ([Load recovery](../007-editor/load-recovery.md#out-of-scope)). Take
  Offline is never its stand-in: it deletes the server copy, the opposite of Google's. File has no such item; a cloud
  document still keeps going through a dropped connection ([the local copy](#the-local-copy)), and This Browser holds a
  document wholly here. It is a candidate for its own plan ([Later](../005-project-roadmap/prototype-scope.md#later)).

## Branches

A [document branch](../006-document/document-branches.md) of a text document holds its own CRDT, started from main's
at the branch point; merging applies the branch's updates by character. Where both sides formatted one stretch
differently, main's stands and the branch's is kept as a comment, "Not merged from <branch>: Format: bold".

## Copies, snapshots and versions

- <a id="copies"></a>**A copy** (Make a copy, a tab-scoped visitor's copy, the Explorer's Duplicate) holds each copied
  text document tab's whole state, merged into one, under the tab's new id, so it reads as the source did when copied:
  - the api's copy moves it from room to room with the tabs (the source's room exports it, the copy's imports it);
  - the Explorer's Duplicate of a cloud document reads each state and seeds the new document with it, as the create's
    `textDocuments: [{ tabId, state }]` (base64), beside a file's `{ tabId, file }`
    ([Opening](files-and-print.md#opening)); a state that is no Yjs update is `400 text_document_seed_invalid`.
- <a id="thumbnails"></a>**Thumbnails** draw the first page from the model, without layout (default): a white page
  of the first section's paper, its margins, and the paragraphs from the top, each at its style's size, weight and
  colour, wrapped at an average character width, until the page is full; white in both schemes, as the page is.
  An empty text document has none, as an empty canvas has none (the row shows its icon).
- **Saved**: each rebuild of the digest marks the document saved at that moment, so the Explorer's Modified and the
  thumbnail's freshness follow the writing, an edit late by one drain (default).
- **The Trash**: a text document in the Trash keeps its state; restoring it brings it back whole, and a purge removes
  its state with its tabs ([Trash](../013-workspace/trash.md)).
- **Versions** are kept in the room, beside the state ([Versions](#versions)).

## Versions

<a id="versions"></a>A text document tab's versions ([Review](review.md#version-history)) are kept in its room, beside
its state, and go with the tab: the Trash keeps them, a purge removes them. A copy (Make a copy, Duplicate, a
visitor's copy) and a branch start with none, as Google's copies do (default).

- **A version** is a Yjs snapshot of the tab's state, stored as two parts: its **state vector** (what the state held,
  client by client) and its **deletions**, the delete set it adds over the version before it. A version reads as its
  state vector with the union of its deletions and every earlier kept version's. Garbage collection is off in the room
  and every browser, so every deleted item stays in the state, [thinning](#thinning) aside, and any version is drawn from the state alone, with no
  stored copy of it.
- Each version also holds its kind (automatic or named), its name, when it was taken, who took it (the restorer, the
  namer; none for an automatic one), the version it was restored from, if any, and its **editors**.
- **What it costs**, measured on a seeded document near the character limit (951,238 characters, 18,375
  paragraphs, written in 120 sessions of 1,000 edits, about a third of them deletions): the state is 4.43 MB with
  every deleted item kept and 4.13 MB without, so keeping them costs about 7%; a whole snapshot grows with every
  deletion ever made, to 100 KB (6.1 MB for 120 of them), so a version keeps only the deletions it adds: 1.9 KB on
  average, 2.7 KB at most, 224 KB for all 120. Reading the newest of them whole takes 7 ms, and equals its whole
  snapshot.
- The deletions of all versions together never exceed the state's own delete set, so a tab's versions grow by their
  state vectors (a few bytes per writer each) and stay far under its state; they are rows in the room, not files,
  so they count toward neither the state's limit nor the owner's file allowance
  ([Blob store](../006-document/blob-store.md)); their own caps bound them.

### Taking a version

- An **automatic** version is taken on the room's write queue, right after storing the update that ends a window:
  `TEXT_DOCUMENT_VERSION_EVERY_MS` since the window's first update, or `TEXT_DOCUMENT_VERSION_EVERY_UPDATES` updates
  in it. The window's start is kept in the room's storage, written once a window, so a room that slept or was
  deployed finishes it; the count of its updates stays in memory, so an edit writes nothing more.
  A quiet tab takes no version, and none is ever missing: the history's **Current version** is the state itself.
- A **named** version: naming the current version names the newest version when no update was stored since it, else
  takes a version of now with the name; naming an automatic one makes it named. A named version is kept forever.
- **Thinning**, each time a version is taken: automatic versions older than `TEXT_DOCUMENT_VERSION_KEEP_ALL_DAYS`
  keep the newest of each UTC day; then, while the tab holds more than `TEXT_DOCUMENT_AUTO_VERSIONS_MAX` automatic
  versions or its versions pass `TEXT_DOCUMENT_VERSIONS_MAX_BYTES`, the oldest automatic one goes. Named ones never go.
  A version that goes hands its deletions and editors to the next kept version, so every kept one still reads whole.
  A very large state also lets its oldest automatic versions go, at compaction ([Trimming](#trimming)).
- **Pictures**: a version holds the gallery images it shows, so a restore brings its pictures back whenever they were
  taken out, and lets go of them when it is thinned
  ([What holds an image](../009-elements/images.md#what-holds-an-image)).
- A version whose deletions would pass the room's row (`TEXT_DOCUMENT_CHUNK_BYTES`) is not taken, and one that would
  pass it by taking a thinned version's is kept rather than thinned; each logs `[text-document] version-too-large`.

### Who changed what

- The room records, per tab, each Yjs client id an update writes with, under its sender's adder key and the name and
  colour their session presents, as a comment's author is kept ([How a comment is kept](review.md#how-a-comment-is-kept)):
  the key says whose without saying who, guests and share-link people alike. The first sender of a client id keeps
  it, and the room refuses others a change under it
  ([Whose id a change is under](../006-document/kinds-outside-the-canvas.md#whose-id)); what an Editor hands in for
  somebody who is not here is stored and logged `[text-document] author-conflict`.
- It records the deletions each sender's updates make, per key, until the next version takes them.
- A version's **editors** are the keys whose client ids wrote between it and the version before it, and those whose
  deletions it holds. A sender without an adder key is recorded as none: an unrecorded editor, drawn in the neutral
  grey.
- The tab's **last edit** is kept too: when the newest update was stored and its sender (key, name and colour as
  above; none for a sender without a key), one row per tab, replaced with each update.
- Whose a new client id is, is written before its first update is relayed. Everything else of the record is written
  after the update is stored, outside its transaction: writing it never delays, refuses or fails an edit. A failed write
  is logged `[text-document] author-record-failed` and its edits read as unrecorded.

### Restoring a version

- The room takes an automatic version of now, then applies **one change by the restorer**, as one update on the
  write queue, relayed as any other: content written since the version is deleted, content the version holds that
  was deleted since is written again where it stood, and content unchanged since stays, in the document's content
  (its tabs, stories, styles, lists, pictures and settings), never in its comment threads.
- An update stored after the restore read the state stays on top of it: someone typing during a restore keeps
  their later edits.
- It then takes a version of the result, by the restorer, restored from the chosen one.

### The api

Every route is an edit of the tab, refused as one is (`403`, or `404` for a link confined to another tab), on a
text document tab (`404 text_document_not_found` otherwise), under `/api/documents/:id/text-documents/:tabId/versions`;
the writes run on the room's write queue. A body that names the person (`{ name, color }`, as their presence shows them)
only labels them: whose they are is the key the room makes.

- `GET` lists the versions, newest first, each with its id, kind, name, time, who took it, what it was restored
  from, and its editors (key, name, colour); and the tab's **last edit**, when it was stored and who sent it, or
  none before any edit.
- `GET /:versionId` answers the version's snapshot and the one before it (state vector and whole delete set,
  base64), each Yjs client id's author, and the deletions each of its editors made, so the browser draws the version
  and its changes, in each editor's colour, from the state it holds.
- `POST` names the current version (`{ name }`); `PUT /:versionId` names, renames or (an empty name) unnames one.
  A name past `TEXT_DOCUMENT_VERSION_NAME_MAX_CHARS` is `400 version_name_too_long`; a 41st named version
  `409 named_versions_full`.
- `POST /:versionId` restores it (posting to a version makes it current again) and answers the version of the
  result.
- **Make a copy** reads the version in the browser and creates the copy as a Duplicate does
  ([Copies](#copies)), its state the version's content as a fresh update.
- A version that is not the tab's is `404 version_not_found`.

## Search and the Explorer

- Content search reads the search text the outbox pushes: the writing of every document tab and story, never its
  comments, which a Viewer must not find it by ([What a Viewer receives](review.md#what-a-viewer-receives)) ([Content search](../013-workspace/content-search.md)).
- The Explorer shows a text document with its glyph (a page with lines), the Kind chip **Text document**, its default
  folder key `kind:text-document`, and its first page as the thumbnail
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#the-explorer)).

## Share roles

The room relays a text document's updates from an `edit` session unjudged, and judges a `participate` session's by
what they change (fork D7): only the sender's own comments ([How a comment is kept](review.md#how-a-comment-is-kept))
and the sender's own suggestions ([How a suggestion is kept](review.md#how-a-suggestion-is-kept)). An update from a
level too low is refused whole, as every live tab kind's is
([Live state](../006-document/kinds-outside-the-canvas.md#live-state)): its sender alone hears
`{ kind: 'text-document-refused', tabId, name: 'level_too_low' }`. Tests: the judge refuses each forbidden change, and the
room refuses an update its judge asks Editing for.

## A Viewer's copy

A Viewer receives no comment thread and nothing of who suggested what
([What a Viewer receives](review.md#what-a-viewer-receives)), so the room keeps, per text document tab, a **Viewer's
copy** while it has Viewers (`ViewerCopy` in `@livedoc/text-documents`, `RoomViewerCopies` in the api):

- **What it is**: a Yjs document written only by a client of the room's own, cloned from the real state type by type:
  the writing of every document tab and story, and the document's maps, with the `threads` map left out and every
  suggestion mark's author replaced by `{ key: 'viewer:<suggestion id>', name: 'Someone', colour: '#5f6368' }`
  (default), made from the suggestion's id alone. No item, client id, comment key or author of the real state is in
  it, so nothing of them can be read back from its bytes.
- **What is named now**: of the file's parts, the media and the stories, the copy holds what the document names
  ([What the document no longer names](review.md#no-longer-named)). It is read again only after a change that may name
  something or stop naming it; typing and new paragraphs do neither.
- **Bytes are one value**: a kept part or a picture not yet in the gallery is taken over as it is and compared as
  bytes, never walked or spelt out as text, so the copy weighs what the document weighs. They have a limit of their
  own beside the state's, and an update longer than a row of the log goes on in the next one. The `source` map is read as
  one and copied without its comments and names ([Undrawn content](review.md#undrawn-content)).
- **How it follows**: each update the room stores is applied to a mirror of the real state; the types it changed are
  copied over, and Viewers receive only what the copy gained, as the same `text-document` op with its `viewerCopy`
  id. A Viewer never writes to it. A Viewer's catch-up replay gets the tab's `stale` in place of the real updates.
- **Made** when a Viewer first reads a tab's state (the state door, on the room's write queue, so nothing stored falls
  between the copy and the updates after it), from the stored state; **kept** in the room's SQLite as its own log of
  updates, compacted into one row past `VIEWER_COPY_LOG_UPDATES`, so the room waking from hibernation takes the same
  copy up again, under its own client id, and a Viewer's editor goes on merging with it; **let go** with its rows
  when the room's last Viewer leaves.
- **A copy's lineage**: a Viewer's editor holds the copy it read. A copy let go while Viewers are connected (it failed,
  or it grew past its limits) ends their connections (`4007`, `viewer-copy-changed`); a catch-up whose state vector
  names a client the current copy lacks is refused `409 viewer_copy_changed`, and the editor opens the tab again from
  the new copy. Nothing from two copies ever meets in one editor.
- **Doors**: the state door answers a Viewer from the copy, its id in `X-Viewer-Copy` beside `X-State-Vector`; the
  file door writes a Viewer's file from a copy made for the download; a Viewer's copy of the whole document takes
  each text document tab's state through a copy too. A copy that cannot be made answers `503
viewer_copy_unavailable`, and the Viewer sees the error state, never the real document.
- **What stays** is the stated limit: where suggestions are, their ids and times, and the text a pending one would add.
- Tests: the copy equals the real state redacted after any sequence of edits, suggestions, accepts, rejects and
  threads added and resolved, built at once or followed update by update, before and after it is taken up again; no
  frame or state a Viewer receives holds a comment's text, key or an author's name or key; the stated limit is pinned.

## Limits

| Constant                               | Value     | Why                                                                                                                                   |
| -------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `TEXT_DOCUMENT_CHUNK_BYTES`            | 1,900,000 | Under the room's 2,000,000-byte row cap with room for the row's other columns                                                         |
| `TEXT_DOCUMENT_LOG_BYTES`              | 4,000,000 | (default) Compaction keeps the log to a couple of chunks                                                                              |
| `TEXT_DOCUMENT_THIN_FROM_BYTES`        | 4 MB      | (default) Below it the whole history loads in a fraction of the room's memory; past it compaction thins                               |
| `TEXT_DOCUMENT_TRIM_FROM_BYTES`        | 10 MB     | A room resets near 20 MB of state; past this, versions go                                                                             |
| `TEXT_DOCUMENT_TRIM_TO_BYTES`          | 8 MB      | (default) Room to grow before the next trim                                                                                           |
| `TEXT_DOCUMENT_TRIM_KEEPS_BYTES`       | 2 MB      | (default) What versions' text keeps over a document heavier than that                                                                 |
| `TEXT_DOCUMENT_LOG_UPDATES`            | 500       | (default) A log of keystrokes merges in about 10 ms at 500 updates, 0.3 s at 5,000 and 5 s at 20,000                                  |
| `TEXT_DOCUMENT_MAX_STATE_BYTES`        | 64 MB     | (default) The encoded state with what thinning keeps of the deleted items; past it, edits are refused with `document_too_large`       |
| `TEXT_DOCUMENT_CARET_MAX_CHARS`        | 256       | (default) A relative position's base64 is a few dozen characters; anything longer is no caret                                         |
| `TEXT_DOCUMENT_CARET_FRESH_MS`         | 1,500     | (default) As long as an article's caret shows its name                                                                                |
| `TEXT_DOCUMENT_WORDS_PER_PAGE`         | 500       | (default) A page of 11 pt Arial at single spacing, for counts that need no layout                                                     |
| A frame of edits                       | 256 KB    | The room's message cap                                                                                                                |
| `TEXT_DOCUMENT_FRAME_CHARS`            | 200,000   | The most base64 one `text-document` op carries: inside the room's 256 KB message cap with room for the envelope                       |
| `TEXT_DOCUMENT_UPDATE_MAX_BYTES`       | 8 MB      | The api's body cap; an update sent by the door past it is refused `update_too_large` and stays in the local copy                      |
| `TEXT_DOCUMENT_LOCAL_SAVE_MS`          | 500       | (default) As long as Google groups typing for undo; an edit the room confirms sooner is never written                                 |
| `TEXT_DOCUMENT_UNDO_GROUP_MS`          | 500       | Typing within it is one undo step, as Google groups it                                                                                |
| `TEXT_DOCUMENT_HELD_TABS`              | 4         | (default) Tabs whose state and undo a visit holds while hidden; the largest state takes about 60 MB of heap, so four stay near 250 MB |
| `TEXT_DOCUMENT_VERSION_EVERY_MS`       | 1,800,000 | (default) Google's 30 minutes of edits                                                                                                |
| `TEXT_DOCUMENT_VERSION_EVERY_UPDATES`  | 1,000     | (default) A burst of edits gets a version before its 30 minutes are up                                                                |
| `TEXT_DOCUMENT_VERSION_KEEP_ALL_DAYS`  | 30        | (default) After it, one automatic version a day                                                                                       |
| `TEXT_DOCUMENT_AUTO_VERSIONS_MAX`      | 1,000     | (default) 30 days of non-stop editing takes 1,440; about 2 KB each, 2 MB at the cap                                                   |
| `TEXT_DOCUMENT_VERSIONS_MAX_BYTES`     | 8 MB      | (default) A backstop: a tab's versions measure a few hundred KB near the character limit                                              |
| `TEXT_DOCUMENT_NAMED_VERSIONS_MAX`     | 40        | Google's limit of named versions a document                                                                                           |
| `TEXT_DOCUMENT_VERSION_NAME_MAX_CHARS` | 100       | (default) A name fits the panel's row in two lines                                                                                    |
| `VIEWER_COPY_BUILD_BUDGET_MS`          | 1,000     | CPU to make a copy of the largest state: nine times the 111 ms measured on a 1.2 MB state with 1,600 suggestions                      |
| `VIEWER_COPY_APPLY_BUDGET_MS`          | 25        | CPU to copy one update over: thirty times the slowest measured (0.84 ms)                                                              |
| `VIEWER_COPY_STATE_MAX_BYTES`          | 1,900,000 | A copy whose state, its undrawn bytes aside, passes it is let go: about 60 MB of heap                                                 |
| `VIEWER_COPY_UNDRAWN_MAX_BYTES`        | 6 MB      | (default) The kept parts and pictures not yet in the gallery a copy holds beside it: `KEPT_PARTS_MAX_BYTES`                           |
| `VIEWER_COPY_SOURCE_MAX_BYTES`         | 16 MB     | A stored state past it, history included, is not copied, before any of it is decoded                                                  |
| `VIEWER_COPY_LOG_UPDATES`              | 500       | (default) The copy's log compacts into one row past it, as the state's does                                                           |

A refused edit names its limit; nothing is half applied.

<a id="refused-edits"></a>**Refused edits**:

- The room refuses an update that would take the text document past `TEXT_DOCUMENT_MAX_CHARS` (the digest's characters
  and the characters the update inserts, deletions not counted, so it never lets one through that it should refuse)
  or its stored state past `TEXT_DOCUMENT_MAX_STATE_BYTES`; nothing of it is stored or relayed, and it logs
  `[text-document] edit-refused` with the limit (`characters` or `state`).
- The sender alone hears `{ kind: 'text-document-refused', tabId, limit, ref }`; the door answers
  `413 document_too_large` with the `limit`.
- A Participant's update that asks for more than their level is refused the same way, with `name: 'level_too_low'`
  ([How a suggestion is kept](review.md#how-a-suggestion-is-kept)). The editor lets nobody ask for more, so an honest person meets it only where
  the page wrote something they did not mean.
- **The refused change leaves the page and this browser's copy**, and what was written after it is saved
  ([A change the room refuses](../006-document/kinds-outside-the-canvas.md#a-change-the-room-refuses)). The editor is
  made again on the state as the room holds it, in place and before the next key: the caret stays with its words, the
  page where it was scrolled to, the document tab shown. A page whose every new state is refused in its turn waits
  longer each time: a second after the third within a minute, then twice as long, 30 seconds at most `(default)`.
- **Its author is told once**, above the writing, as a status a screen reader hears, until they dismiss it: "Something
  you wrote couldn't be saved, so it's no longer in the document. Copy it if you want to keep it." with the words under
  it (the writing's, then a comment's) and **Copy**; or, where no words went, "Something you changed couldn't be saved,
  so it's back as it was." A limit's sentence comes first (default copy). Dismiss puts the caret back in the writing.
  Not dismissed, it is there again at the next visit in this browser.
- The editor refuses typing or a paste that would pass `TEXT_DOCUMENT_MAX_CHARS` itself, before anything is sent, and
  says, as a status beside the title: "This text document has reached its limit of 1,020,000 characters." A refusal from
  the room says the same, or "This text document has reached its size limit." for the state's.
- Thinning versions frees their rows, and lets the next [thinning](#thinning) of the state drop what only they showed ([Versions](#versions)).

## Observability

Fingerprints, each with the document and tab ids and never text: `[text-document] persisted` (revision, bytes,
chunks, ms), `[text-document] compacted`, `[text-document] digest` (characters, words, ms), `[text-document] merge-offline` (updates, bytes), `[text-document]
edit-refused` (limit), `[text-document] branch-merged` (unmerged count), `[text-document] version-window` (a window begins), `[text-document] version-taken` (version, kind, trigger, bytes, ms), `[text-document] versions-thinned` (count, bytes), `[text-document] trimmed` (versions, bytes), `[text-document] trim-short` (bytes), `[text-document] version-too-large` (bytes), `[text-document] version-failed` (error: a window not counted or its version not taken), `[text-document] version-named` (version), `[text-document] version-restored` (from, to, bytes, ms), `[text-document] author-conflict` (client), `[text-document] author-record-failed` (error), `[viewer-copy] built` (bytes, ms), `[viewer-copy] restored` (updates, ms), `[viewer-copy] compacted` (bytes), `[viewer-copy] dropped` (reason: idle, failed, too-large), `[viewer-copy] failed` (reason, closed Viewers), `[viewer-copy] refused` (since: another copy); in the browser `[text-document] caught-up`
(bytes sent), `[text-document] change-refused` (refusal, changes), `[text-document] change-dropped` (name, words, as a count), `[text-document] renewed` (whether shown), `[text-document] renewal waits` (ms), `[text-document] sent-by-door` (bytes), `[text-document] local-copy saved|cleared|failed` (bytes), `[text-document] held` (reused or opened, held count), `[text-document] released` (why: visit-ended, tab-deleted, reopened, over-cap), `[text-document] parting-copy written|skipped|joined|unreadable|kept` (chars, reason, count, error).
