# Review

**Status: partly built.** Notes, comments in the grid, in the files and through agents, version history and a cell's
edit history are built.

Notes, comments, version history and a cell's edit history in a [spreadsheet](spreadsheet.md), through the review
surfaces plan 0019 specifies and builds for every document kind outside the canvas (comment threads, version
history, the mode switch). This page names what a spreadsheet adds.

## Notes

**Status: built.** A note is plain text the cell holds, as Google's notes are: no author, no replies, no mentions,
no reactions. It is cell content beside the cell's input and format, never one of them.

- **Where it lives**: the cell's `note` (1 to `SHEET_NOTE_MAX`, 50,000 characters; line breaks kept, control
  characters other than line breaks refused). A cell holding only a note is a cell. It follows its cell through
  inserted, moved and sorted rows and columns, since the cell's ids do; a deleted row or column takes its notes, and
  undo brings them back.
- **Insert › Note**, the cell menu's **Insert Note** (**Edit Note** on a cell with one) and **Shift+F2** open the note
  box on the active cell (a merged cell's is its top-left cell's): a card at the cell's top right, a plain text field
  holding the note, the caret at its end. Clicking away or Shift+F2 again saves it; **Escape** saves it and returns to
  the grid, as Google's does (default, D643). Saving an empty note removes it. A selection of many cells gets the
  note in each, as Google's does.
- **Delete Notes** (the cell menu, when a selected cell holds one) removes every note in the selection.
- **The marker**: a cell with a note shows a black triangle in its top-right corner (6 px; white on a dark fill, as
  any ink is kept readable). Hovering the cell for a moment (400 ms) shows the note in a read-only card at the cell's
  top right; the note box replaces it while open. A cell with both a note and an open comment thread shows the
  comment's triangle (D644).
- **What carries a note**: copy and cut with the cells (Paste carries notes, Paste Values Only and Paste Format Only
  do not, as Google's do); a sheet's copy; Copy To. Clear Formatting, Delete (the key) and typing leave it, as
  Google's do. Fill down and the fill handle do not copy notes (default, D645).
- **Undo**: each save of the note box, and each Delete Notes, is one change (`Note`), undone and redone as any.
- **Live**: a note travels as a cell change (`n`), so two people on different cells never lose one; on the same
  cell the later save wins, as a cell's value does.
- **Agents**: `change_sheet` sets a range's notes (`note`: the text, or null to remove), `read_sheet` gives each
  cell's `note`, and the cells view prints it after the value (`✎ "<note>"`, cut to 60 characters).
- **Find**: Find and Replace does not search notes, as Google's does not (default, D646).
- **In the files**: ODF keeps notes as cell annotations, XLSX as notes (legacy comments) with the drawing Excel shows
  them by ([Notes in the file](standard-mapping.md#notes-in-the-file)).

## Comments

**Status: partly built.** Threads in the sheet store, their write and the grid (marker, hover card, thread card,
Comments panel, keys, the Inbox), in the files and through agents are built. A comment thread is a conversation about a cell or a range, as Google's are: authors, replies,
mentions, assignees, reactions, resolve and reopen, the same thread 0019 specifies for every office kind
([Review surfaces](../012-collaboration/review-surfaces.md#comment-threads)) and a text document builds
([Comments](../034-text-documents/review.md#comments)). This page names what a spreadsheet adds.

### Where a thread lives

- **In the sheet store**, beside the cells and never in them (Webber, 2026-11-28): each sheet's threads by id, in the
  room's `sheet_threads`, read with the workbook and written by a **thread write** on the sheet's threads route. Adding,
  replying to, resolving or deleting a comment never changes a cell, is never an undo step and never merges with
  anyone's typing, as a text document's comments do not.
- **A thread**: its id, its sheet, its **anchor** (a range by row and column ids, `r1`, `c1`, `r2`, `c2`, one cell
  when they meet), resolved or open, and its comments in the order they were made.
- **A comment** is a text document's comment ([How a comment is kept](../034-text-documents/review.md#how-a-comment-is-kept)):
  its id, plain text (1 to `COMMENT_TEXT_MAX`, 2,000 characters), time, edit time, author, mentions, assignee and
  reactions. Its **author** is the writer's adder key on the document with their name and colour as they wrote it,
  stamped by the api from who sends the write, never read from it; a file's comment has the file's name for its
  author, no key, and reads "From the file".
- **The anchor follows its cells** through inserted, moved and sorted rows and columns, since their ids do. Its range
  is drawn while all four of its ids are on the sheet, else only its top-left cell. When its top-left cell's row or
  column is deleted the thread is kept and reads "The cell this comment was on was deleted" in the Comments panel,
  with no marker; undoing the deletion brings the row or column back with its id, and the marker with it (default,
  D653). A merged area's thread is its top-left cell's.
- **Copies**: copying cells, Duplicate, Copy To and Make a Copy of a sheet carry no threads: a thread is a
  conversation about the original's cells, as a pasted element leaves its own behind (default, D654). File › Make a
  Copy of the spreadsheet carries them only when Copy comments is ticked ([Files and print](files-and-print.md), D703).
- **A spreadsheet in This Browser** holds no comments: a comment needs an author on the document, which only a synced
  spreadsheet has; Insert › Comment and its keys are dimmed there, each hint saying to sync (default, D656).
- **Limits**: up to 1,000 threads a sheet (`SHEET_THREADS_MAX`) and 500 comments a thread
  (`SHEET_THREAD_COMMENTS_MAX`), as cell threads today; more are refused (`threads_full`, `thread_full`).

### The thread write

- `POST /api/documents/:id/sheets/:sheetId/threads` with one op: **start** (a new thread: its id, anchor and first comment), **reply**,
  **edit** (a comment's text, its mentions and assignee), **remove** (a comment; the first one takes the thread),
  **resolve** (resolved or reopened) and **react** (an emoji added or taken back by the sender's key).
- **Who may** ([Who may do what](#who-may-do-what)): an Editor and a Participant start, reply, resolve, reopen and
  react; each edits and removes their own comments by their key, and an Editor removes anyone's. A Viewer sends none
  (`forbidden`). A Participant's write is judged by the room as a text document's is (fork D7): their own key only.
- **Answered and relayed** as the thread's whole state after the op (or its id, gone), each with the thread's own
  count of changes, so a session keeps the latest state it has seen whatever order relays arrive in; a session that
  reconnects reads the workbook's threads again. The cells' ordered writes never carry a thread, so a Viewer's
  session, which never receives one, sees no gap. A Viewer's read of the workbook's threads answers none (as [What a Viewer receives](../034-text-documents/review.md#what-a-viewer-receives)).
- Refusals: `thread_invalid` (a malformed op, an anchor off the sheet, a text out of bounds), `thread_gone` (a
  thread or comment no longer there), `threads_full`, `thread_full`, `forbidden`.

### In the grid

- **Insert › Comment**, the toolbar's **Insert Comment**, the cell menu's **Comment** and **Ctrl+Alt+M** (⌘⌥M) open a
  new thread's card on the selection (the selection's last range is its anchor), or the active cell's thread when it
  has an open one. The card sits to the right of the anchor, as Google's: the comment field with `@` and `+` mentions
  and **Assign To**, **Comment** and **Cancel**.
- **Comment** shows the new thread's card the moment it is kept, the room's word or the write's answer, whichever
  comes first, with the keys in it; keys that went elsewhere meanwhile (the name box) stay there.
- **The marker**: the anchor's top-left cell of an open thread shows an orange triangle in its top-right corner
  (`#f59e0b`, the comment colour, 6 px, as a note's), drawn with the cells. A cell with a note and an open thread
  shows the comment's triangle alone; the hover card shows the note first, then the thread (D644). A resolved thread
  shows no marker.
- **Hovering** an anchored cell for a moment (400 ms) shows the thread's card read-only: its first comment, its
  author and "N more"; a press on the cell or Ctrl+Alt+M opens the thread's card, with its replies, Reply, Resolve,
  Edit and Delete on one's own comments (an Editor's on any), and reactions.
- **The Comments panel** ([The comments panel](../012-collaboration/review-surfaces.md#the-comments-panel), the shell's
  `OfficeCommentsPanel`) lists every thread of the spreadsheet: each row labelled by its sheet and range
  (`Budget!B4:C9`), grouped by sheet (the kind's own filter), with All / For you and All / Open / Resolved. A press
  on a row opens its sheet with the anchor selected and its card open. The title row's comment history opens it.
- **Keys**: Ctrl+Alt+Shift+A opens the Comments panel; Ctrl+Alt+N, C and Ctrl+Alt+P, C move to the next and previous
  thread of the sheet in reading order (rows, then columns); on a selected thread R replies, J and K move, E edits
  one's own last comment, U and Escape let it go, as a text document's.
- **Accessibility**: an anchored cell is announced ", has comment" (after ", has note"); the card is a labelled
  region whose comments are a list, its fields labelled; focus returns to the grid when it closes.

- **View › Comments** chooses how the threads show, as Google's three (verified: Google's help, "Use comments"):
  **Minimise Comments** draws them as their markers, a hover previewing the thread, as above; **Hide Comments** draws
  no thread markers and no thread in the hover card (a note's marker and card stay), and closes the Comments panel;
  **Show All Comments** opens the Comments panel. Minimise and Hide are the person's own, kept in their browser, Minimise
  until chosen; Show All Comments is ticked while the panel is open, Minimise while it is closed and the threads show.
  Starting a comment while they are hidden shows them again. Only someone who comments has the three, as the panel
  (D802).

### Mentions, assignees and the Inbox

- Mentions and **Assign To** are a text document's ([Mentions](../034-text-documents/review.md#mentions),
  [Assigning](../034-text-documents/review.md#assigning)): an assigned thread is an action in the assignee's Inbox.
- The room pushes each open thread to the collaboration index (`collab_threads`, anchor `cell`, the sheet's tab), so
  the Inbox lists it with its sheet and range; a Viewer gets no Inbox row of them.

### In the files

- XLSX keeps a thread as Excel does, a threaded comment with its persons and the legacy comment Excel writes beside it,
  and ODF as an annotation on the anchor's top-left cell holding the conversation as text; LiveDoc's record beside
  each keeps what the format cannot (the range, colours, mentions, assignees, reactions, a note on the same cell), so a
  round trip through LiveDoc keeps the thread whole and other applications show it as text
  ([Comments in the file](standard-mapping.md#comments-in-the-file), D657-D660).

### Agents

**Status: built.**

- The comment commands and MCP tools take a spreadsheet's cell or range (`--cell B4`, `--range B4:C9` on the sheet
  the ref names), so an agent starts, replies to, resolves and reopens a thread as on any document; `read_sheet` gives each anchored
  cell its open threads' count (`comments`), and the cells view prints it (`💬 2`), none for a Viewer. `comment add` on
  cells with a thread adds to it (reopening a resolved one); `comment ls` lists each thread by its sheet and range.

### Carried over

- Plan Sheet cell threads ([Sheet](sheet.md#cell-comments)) are moved onto their spreadsheet's sheet by the
  migration (Phase 16), each re-anchored to its cell's ids.

## Version history

**Status: built** (`useSpreadsheetVersionHistory.test.tsx`, `workbook-versions-route.test.ts`,
`workbook-version-restore.test.ts`, `spreadsheet-version-history.spec.ts`).
The shell's mode ([Review surfaces](../012-collaboration/review-surfaces.md#version-history)),
its versions read from the spreadsheet's [history](sheet-store.md#history), its drawing a sheet's read-only picture.

- **File › Version History › See Version History** (Ctrl+Alt+Shift+H) opens the mode: the sheet open in the editor
  drawn read-only at the chosen version by the renderer every read-only sheet uses
  ([Plan links](plan-links.md), D507), the version's sheets as tabs under it to switch between, and the panel of
  versions, grouped by day, Current version first. Every sheet of the version shows, a hidden one too; one that was
  deleted for good since says "This sheet was deleted for good and can't be shown" (default copy, D552).
- A version is drawn from the workbook's sheets read whole as the mode opens, never the live ones, each read again
  when its rev moved since, with what changed since the version put back over a copy of them (default, D561).
- **Show changes** (on by default, as Google's): each cell the chosen version changed since the version before it is
  filled with a tint of its writer's colour and outlined in it, the writer the last to change it in that span; a sheet
  tab holding any is marked with a dot. ⌘⌥ N then R and ⌘⌥ P then R go to the next and previous changed cell, in rows
  then columns, ringed and scrolled to the middle, a screen reader told "Change 2 of 5, B4", or "No changes shown"
  (default copy, D553).
- **File › Version History › Name Current Version** and each row's menu, as a text document's: **Name this version**,
  **Rename**, **Remove name**, **Restore this version**; at most `SHEET_VERSION_NAME_MAX_CHARS` (100) characters a
  name and 40 named versions, the text document's copy (D554). **Make a copy** of a version comes with File › Make a
  Copy ([Files and print](files-and-print.md)) and is not offered before it (D552).
- **Restore this version** asks "Restore this version?" with "Your current spreadsheet will revert to this version.
  You can always restore the current version later.", **Cancel** and **Restore** (default copy, after Google's), then
  restores it as [Restoring a version](sheet-store.md#restoring-a-version) says; the mode closes on the current
  version, which the editor has reloaded, and **Undo** puts it back as it was before (D550). A restore refused for a
  protected range says "You can't restore this version while ranges are protected from you." (default copy, D551).
- **When history was trimmed**: the panel's last line says, under the oldest version, "Older versions were removed to
  keep this spreadsheet's history within its limit." for the cap, or "Versions before <date> were removed: a change
  then was too large to keep." for a write too large (default copy, D555).
- **This Browser**: See Version History and Name Current Version are dimmed with "Sync this spreadsheet to keep its
  version history." (default copy, D558); a spreadsheet's history starts when it is synced.
- **Refusals**, said as the shell says them: the history cannot be read, a version cannot be read, named or restored.

## A cell's edit history

**Status: built** (`useSpreadsheetEditHistory.test.tsx`, `spreadsheet-version-history.spec.ts`).
Read from the spreadsheet's [history](sheet-store.md#history).

- **Show Edit History** (a cell's menu, a single cell, a merged cell's its top-left): a card at the cell, as Google's,
  stepping back through the cell's values newest first, ◀ and ▶ between them: each step its writer's dot and name,
  when, and what the write left: the value as text (a formula as its `=` text, drawn in A1 from the sheet as it is
  now), "Formatting changed" for a style-only write, "Note changed" for a note-only one, "Cleared" for an empty cell
  (default copy, D556). The current value is the first step.
- A cell with no recorded write says "No edit history"; the oldest step of a trimmed history says "Earlier edits
  aren't kept." under it (default copy, D555). Past `SHEET_VERSION_KEEP_ALL_DAYS`, thinning leaves one step a kept
  version, its writer the last to change the cell in that span.
- Its writes are the cell's by its row and column ids: moving, sorting and inserting rows and columns keep its
  history; a cell whose row or column was deleted has none to show. Escape or clicking away closes the card; the
  arrows are buttons, ← and → step too, and each step is announced (D557).

## Who may do what

- **Editor** adds, edits and deletes notes (they are cell content, D647); a Participant and a Viewer read them
  (the marker and the hover card, never the note box).
- **Comments**, as a text document's ([Share roles](../034-text-documents/review.md#share-roles)): an Editor and a
  Participant start, reply, resolve, reopen, react and mention, and edit and delete their own comments, an Editor
  anyone's; a Viewer receives none, as Google's Viewer, and sees no marker, card or panel (default, D655).
- Version history and edit history: Editors see both; Participants and Viewers see neither, as Google's.

## Accessibility

Corner markers are announced with the cell ("has note", "has comment"); Ctrl+Alt+N, C and Ctrl+Alt+P, C move between
comments ([In the grid](#in-the-grid)).

## Limits

Up to 1,000 threads a sheet and 500 comments a thread, as cell threads today; a note up to 50,000 characters
(`SHEET_NOTE_MAX`), longer refused (`note_too_long`).

## Telemetry

`Spreadsheet · Changed · Note`; `Comment · Added · Spreadsheet`, `Comment · Resolved · Spreadsheet`,
`Comment · Added · SpreadsheetReaction`, `UI · Opened · SpreadsheetPanelComments` and the mentions' and actions' own
events, as a text document's; `Spreadsheet · Opened · VersionHistory` and `EditHistory`, and
`Spreadsheet · Changed · VersionNamed` and `VersionRestored`.

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
Notes in the files take three more, D650 to D652, in [Standard mapping](standard-mapping.md#defaults).

- **D558** This Browser and version history: dimmed with a hint to sync; a spreadsheet's history starts when it is
  synced (default; [Sheet store](sheet-store.md#defaults) holds the storage side).
- **D552** A version's sheets: every sheet of the version, hidden ones too; a sheet deleted for good says so; Make a
  copy of a version waits for File › Make a Copy (default).
- **D553** Show changes in a sheet: a tint of the writer's colour and an outline in it, the last writer in the span;
  changed sheets' tabs dotted; next and previous change in rows then columns (default).
- **D554** Version names: at most 100 characters, 40 named versions, the text document's copy (default).
- **D555** The trimmed history's copy in the panel and the edit history card (default).
- **D556** An edit history step's text: the value as text, a formula as its `=` text in A1 from the sheet now,
  "Formatting changed", "Note changed", "Cleared" (default).
- **D561** What a version is drawn from: the sheets read whole as the mode opens, not the editor's loaded rows, so a
  version's formulas read every sheet as they were (default).
- **D557** The edit history card: at most 100 steps, the arrows buttons, ← and → step, each step announced (default).
- **D643** Escape in the note box: saves and returns to the grid, as Google's (default).
- **D644** A cell with a note and an open comment: one triangle, the comment's colour; the hover card shows both,
  the note first (default).
- **D645** Fill down and the fill handle: never copy notes (default).
- **D646** Find and Replace within notes: not offered, as Google's (default).
- **D647** Who writes a note: an Editor alone; a Participant's writes are values (spreadsheet.md "Who may do what")
  (default).
- **D648** A note's text in a file: plain; ODF's paragraphs joined by line breaks, XLSX's runs joined, their
  formatting dropped, each line written back as a paragraph (ODF) or the text of one run (XLSX) (default).
- **D649** An XLSX note's author: not read (Google's notes have none); written as the file's `LiveDoc` author, its
  text without the author's prefix Excel adds by hand (default).
- **D653** A thread whose top-left cell's row or column is deleted: kept, no marker, "The cell this comment was on
  was deleted" in the Comments panel, back with an undone deletion; never resolved by the deletion (default).
- **D654** Copying cells or a sheet (Duplicate, Copy To, Make a Copy) carries no threads (default).
- **D655** A Viewer receives no comment threads of a spreadsheet, as a text document's Viewer (default).
- **D656** A spreadsheet in This Browser holds no comment threads; Insert › Comment is dimmed with a hint to sync
  (default).
- **D802** View › Comments: Minimise and Hide kept in the person's browser, Minimise until chosen; Hide keeps notes;
  a new comment shows the threads again; Show All Comments is the Comments panel open (default).
