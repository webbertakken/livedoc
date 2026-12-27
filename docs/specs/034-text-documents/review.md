# Review

**Status: built.** Comment threads are kept beside the writing, travel in both formats' files, and the room
judges a Participant's; they are drawn and added in the margin, listed in the comments panel and reached from the
keyboard; people react to them, mention one another and assign a comment, a mention or an assignment emailing whom
it names, and the Inbox lists the threads and assigned comments of those they concern. Suggestions are kept in the
writing, travel in both formats' files as tracked changes and the room judges a Participant's; Editors and
Participants suggest in Suggesting mode, from the writing, the menus and the toolbar; suggestion cards accept and
reject one, the Suggested edits panel all at once, and Tools > Compare documents makes a comparison. The room
sends a Viewer a copy without comments or suggestion authors, and Viewing draws the writing as a Viewer sees it.
Version history names, restores, copies and compares versions and says the last edit; where email is configured,
each person's Notification settings email them a document's new comments and others' changes, batched.

Comments, suggestions, version history, comparing documents and notifications in a [text document](text-document.md).
The panels and threads are the shared [review surfaces](../012-collaboration/review-surfaces.md), built once for the
office kinds; this spec says what a text document puts in them.

## Editing modes

- **Editing** (⌘⌥⇧Z): changes are made. **Suggesting** (⌘⌥⇧X): changes are made as suggestions. **Viewing**
  (⌘⌥⇧C): read only, comments and suggestions hidden: no margin, no cards, no suggestion colours, and every pending
  suggestion drawn as not yet made (its insertion left out, its deletion kept), as Google's Viewing shows the
  original (Google Docs community thread 167976156, 2022: "The View mode will not show suggested edits";
  workspacetips.io: someone who can view sees suggested edits only once they are accepted) (director, 2026-11-27).
  Print draws pending suggestions accepted instead ([Printing](files-and-print.md#printing)).
- **Viewing draws what a Viewer sees**, whoever chooses it (director, 2026-11-27): the body, headers, footers and
  notes read as if every pending suggestion were rejected, followed as others change the document; no comment
  highlights, no margin, no Add comment, and no one's caret or selection, as Google's Viewing draws no cursors
  ([webapps.stackexchange 78284](https://webapps.stackexchange.com/questions/78284)). Comment history, the comments
  panel, Review suggested edits and the Suggested edits panel are not offered in Viewing, as a Viewer has none; a
  panel left open is closed while Viewing and open again on leaving it, and the margin's threads and cards come back
  as they were. A document with no pending suggestion is drawn from the writing itself; one with any, from a copy
  settled that way, made again only when a suggestion is settled or taken back (default).
- An editing mode is one person's, never shared, and starts at the most an access level allows: an Editor in
  Editing, a Participant in Suggesting (fork D7, ruled), a Viewer in Viewing.
- The switch sits at the right of the title row ([Editing surface](editing-surface.md#the-title-row)); these are the
  text document's modes on the office shell's switch ([Office shell](../004-interface-design/office-shell.md#modes)).
- A mode never grants more than the level: Viewing shows the menus and toolbar a Viewer sees, and the writing is read
  only; a mode the level does not allow is not listed. Suggesting shows a Participant an Editor's menus and toolbar,
  its changes being proposals the room judges, with only what can be suggested running
  ([While suggesting](#while-suggesting)).
- The mode is kept while the document is open, never stored: each open starts at the level's mode `(default)`; a
  drawing opened and closed, or another tab shown and back, finds the mode as it was left.
- Telemetry: `UI · Changed · TextDocumentMode` when a person changes it.

## Comments

- **Adding**: select text and ⌘⌥M, the toolbar's Add comment, Insert > Comment or the context menu; a comment button
  appears in the right margin beside a selection. The thread opens in the margin beside its text.
- **A thread**: the first comment and its replies, each with its author, time, and **Edit** and **Delete** for its own
  author; **Resolve** (a tick) closes it; a resolved thread can be **Reopened** from the comments panel.
- **Mentions**: `@` or `+` in a comment lists the document's people, the team's members, as LiveDoc's comments do
  ([Mentions](#mentions)).
- **Assigning**: a mention offers **Assign to <name>**; an assigned comment is an action, as LiveDoc's assigned
  actions are ([Assigned actions](../012-collaboration/assigned-actions.md)) ([Assigning](#assigning)).
- **Reactions**: emoji on a comment, as Google's ([Reactions](#reactions)).
- **Highlight**: the commented text is tinted; the selected thread's text darker.
- **The comments panel** (comment history, ⌘⌥⇧A): every thread, with filters **All**, **For you**, **Open**,
  **Resolved**, and by document tab; a press goes to the text ([The comments panel](#the-comments-panel)).
- **Keys on a selected comment**: R reply, J next, K previous, E resolve, U exit; Ctrl+⌘ (Ctrl+Alt) N then C / P then C
  between comments ([Keys on a selected comment](#keys-on-a-selected-comment)).
- **Deleting the text** a comment is on keeps the thread, marked "Original content deleted", as Google does.

### Threads in the margin

- **Where**: open threads stand in a column to the right of the page, 280 px wide and 16 px from the page's edge
  (default), each level with its stretch's first line, stacked down 8 px apart where they would overlap. While any
  is shown and the window is wide enough, the page moves left to make room, as Google's does; narrower, the column
  lies over the page's right edge. Resolved threads are not drawn; they wait in the comments panel. They are drawn
  at their own size whatever the zoom (default).
- **Selecting**: pressing a thread, or pressing in its highlighted text, selects it: its text is tinted darker, the
  card is raised and moves level with its text, and the cards around it make room. Escape, or pressing elsewhere,
  lets it go.
- **A card**: each comment's author disc, name and time, its text, and for a comment from a file the line "From the
  file"; a thread whose text is gone leads with "Original content deleted" and its quote. The first comment carries
  **Resolve** (a tick) for anyone who may comment. A comment's own author has **Edit** and **Delete** on it; an
  Editor has Delete on every comment. Deleting the first comment deletes the thread, after "Delete this comment
  thread?" (default, as Google asks). A selected thread shows **Reply** below its comments.
- **Adding** (⌘⌥M, Ctrl+Alt+M elsewhere; the toolbar's Add comment; Insert > Comment; the context menu's Comment;
  the margin's Add comment button beside a selection): on the selected stretch of the body, or the word at the
  caret when nothing is selected; a draft card opens level with it, its field focused, **Comment** and **Cancel**.
  The stretch is tinted while the draft is open; Comment begins the thread, Cancel or Escape drops it. With no word
  at the caret, or the caret in a header, footer or note, nothing opens and the status line says "Select some text
  to comment on" (default; Google comments on the body alone).
- **Who**: a session that may comment is an Editor or a Participant holding its adder key; in This Browser, where
  there is no room, the person's participant key signs their comments (default). Anyone else reads the threads and
  sees no Add comment, Reply, Resolve, Edit or Delete. Each comment is signed with its author's name and colour as
  they are when they write it.
- **Phone**: no margin; a thread opens over the page's bottom as a sheet (default), from its highlighted text.
- In the file: comments, replies, resolved state, assignees and reactions as
  [Standard mapping](standard-mapping.md#what-the-model-holds) and its extensions say.

### The comments panel

- **Opening**: the title row's Comment history (a speech bubble with lines, "Open comment history") or ⌘⌥⇧A
  (Ctrl+Alt+Shift+A elsewhere) opens the comments panel on the right, the shell's side panel, as Google's comment
  history; either again closes it. An Editor and a Participant open it; a Viewer has no comments, so no panel and no
  Comment history ([What a Viewer receives](#what-a-viewer-receives)).
- **Its head**: the title **Comments**, then two lists side by side: **All comments** or **For you**, and **All**,
  **Open** or **Resolved** (default: All comments, All; the panel's choices are kept while the document is open).
  A document with more than one document tab adds a third, **All tabs** or each tab by its name (default: All tabs).
- **For you**: the threads where someone else replied after a comment of yours, those with a comment that mentions
  you, and those assigned to you, as Google's.
- **Its list**: every thread the choices let through, by document tab in the outline's order, and within a tab in the
  order the threads were begun (default), each a row: its quote (or "Original content deleted" and the quote, or
  nothing for a point comment), the first comment's author disc, name, time and text (three lines at most), "From
  the file" under a file's author, "1 reply" or "n replies", and for a resolved thread the line **Resolved** with
  **Reopen** for whoever may comment.
  The count of what is listed is said to a screen reader as the choices change ("3 comments").
- **Empty**: "No comments yet" (with "Select some text and press ⌘⌥M to comment." for whoever may comment) when the
  document holds none; "No comments match" when the choices let none through (default copy).
- **A press on a row** goes to its thread: its tab is shown where it is another and its text scrolled into the middle of
  the view; an open thread is selected in the margin, its card focused; a resolved thread's text is selected in the
  writing (default). A thread whose text no longer resolves goes nowhere and says "This comment's text is gone".
- **Reopen** opens a resolved thread again (it returns to the margin); it is the resolve toggle's other half, for an
  Editor or a Participant, never a Viewer.
- **Keys in the panel**: Up and Down move between rows, Home and End to the first and last, Enter goes, as any list.

### Keys on a selected comment

- A thread's card takes the keyboard once it is selected from the keyboard (Move to next or previous comment, Enter
  current comment) or pressed; with the focus on the card itself (never in its fields) the keys are **R** reply (the
  reply field takes the focus), **J** the next thread, **K** the previous one, **E** resolve (then as U),
  **U** exit (the thread let go, the caret back in the writing where it was). Escape lets go too.
- **Move to next comment** (Ctrl+⌘+N then C on a Mac, Ctrl+Alt+N then C elsewhere) and **Move to previous
  comment** (P then C) select the next or previous open thread of the tab shown, after or before the selected thread
  or else the caret, scroll its text into view and focus its card; past the last or before the first nothing moves
  (default).
- **Enter current comment** (Ctrl+⌘+E then C; Ctrl+Alt+E then C elsewhere) selects the open thread whose text holds
  the caret (the shortest where several do) and focuses its card; with none, nothing moves.
- J and K go between the open threads of the tab shown in the writing's order, never wrapping; a session that may not
  comment has J, K, U and Escape, never R or E.

### Reactions

- **Adding**: whoever may comment sees **Add emoji reaction** (a smiley with a plus) on a comment while it is hovered
  or holds the focus; it opens six quick reactions, 👍 ❤️ 😂 😮 😢 🎉, and **More emoji**, which opens the Insert emoji
  dialog and closes it on a pick (default). Picking one already given by oneself takes it back.
- **Drawn** under the comment's text as chips, each its emoji and how many gave it, the quick six first in their order,
  then the others by their characters (default). A chip with one's own reaction is tinted and pressed; a press adds or
  takes back one's own. For a session that may not comment the chips are text, never buttons.
- **Who**: each chip names its people, "You" first for one's own, each other by the name their comments in this
  document carry (the latest), else "Someone" (default): "You and Ada reacted with 👍".
- **Kept** beside the comment's text, one entry per emoji and reactor key, so two people reacting at once never lose
  one; a comment holds at most `TEXT_DOCUMENT_REACTIONS_MAX` (20, default) different emoji, each at most 16 UTF-16
  code units. The room takes a Participant's own key added or taken back alone ([How a comment is kept](#how-a-comment-is-kept)).
- **In the files**: `livedoc:reactions` on the comment (ODF's `office:annotation`, Word's `w:comment`), a JSON object
  of each emoji's reactor keys ([Standard mapping](standard-mapping.md#extensions)); another suite shows the
  comment without them. A reactor key names a person on this document alone, so a file opened as a new document keeps
  the reactions and names their people "Someone".
- Telemetry: `Comment · Added · TextDocumentReaction` when one is added (never the emoji).

### Mentions

- **Writing**: in a draft or a reply, `@` or `+` at the start of the field or after a space lists the document's
  people, as [Comment mentions](../012-collaboration/comment-mentions.md#writing-a-mention) says: the members of the
  team whose library holds the document, joined and invited, except oneself; picking one puts `@handle ` in the
  text. On a personal document, in This Browser and for a guest there is nobody: `@` shows "Mention teammates on a
  team document" and `+` shows nothing.
- **Nobody to share with**: Google also lists the owner's contacts and offers to share the document with someone
  who cannot open it; LiveDoc's people are the team's, who open it already, so there is no share offer
  ([Comment mentions](../012-collaboration/comment-mentions.md#who-can-be-mentioned)).
- **Kept** on the comment as its `mentions`, the shared shape (account id, member id, name, handle), only those whose
  handle is still in the text when it is sent, at most `MENTIONS_MAX` (20); editing a comment keeps those whose handle
  is still in its text, and adds none (default: the edit field lists nobody). The room takes a Participant's own
  comment with mentions in that shape and within the limits, and refuses one past them.
- **Drawn**: an `@handle` that matches one of the comment's mentions is a chip, semibold in the accent on a soft
  tint, in the margin and in the comments panel; an `@word` that matches none is plain text.
- **The email**: once a draft or a reply with mentions is added (never an edit), the editor asks the api to email
  those it names, the way a comment on a canvas does
  ([Comment mentions](../012-collaboration/comment-mentions.md#the-email)): "{author} mentioned you in {document}",
  the comment quoted, **Open the document**; best effort, honouring each person's setting, only where email is
  configured. The [Inbox](../013-workspace/inbox.md#27-text-document-and-pdf-threads) lists the thread for whom it mentions,
  for whom wrote in it and for the document's owner, while it is open; its Open goes to the thread.
- **In the files**: `livedoc:mentions` on the comment (ODF's `office:annotation`, Word's `w:comment`), a JSON array
  of each mention's name and handle, never its account or member id, which say who someone is beyond this document
  (default) ([Standard mapping](standard-mapping.md#extensions)). A file read back draws the chips and reaches nobody.
- Telemetry: `Comment · Mentioned` once for a comment added with mentions (never who), beside
  `Comment · Added · TextDocument`.

### Assigning

- **Offering**: while a draft's or a reply's text names someone it mentions, a checkbox under the field reads
  **Assign to <name>**, for the last of them picked (default), unticked; on a thread already assigned it reads
  **Reassign to <name>**, and is not offered for whom it is assigned to already. Ticking it and sending assigns the
  thread to them.
- **Kept**: the comment that assigns carries its `assignee`, one of its own mentions (the same account id, member id,
  name and handle); the thread is assigned to the assignee of its latest comment that carries one. Editing a comment
  never changes its assignee (default); deleting the comment that assigned takes the assignment back to the one
  before it. The room takes a Participant's own comment only with an assignee that is one of its mentions.
- **Drawn**: an assigned thread's card and its row in the comments panel lead with **Assigned to <name>** ("Assigned
  to you" for the reader), and its Resolve reads **Mark as done** (default, as Google's); marking it done resolves the
  thread, and Reopen opens it again, still assigned.
- **For you** lists the threads assigned to the reader (by account), open or resolved as the second list says.
- **The email**: once a comment that assigns is added, the editor asks the api to email the assignee, as an assigned
  action's ([Assigned actions](../012-collaboration/assigned-actions.md#4-email-notification)): the action's name is
  the comment's first line, cut at a word to 200 characters with an ellipsis, its description the whole comment
  (default); best effort, honouring the assignee's setting, only where email is configured. The
  [Inbox](../013-workspace/inbox.md#27-text-document-and-pdf-threads) lists it as an action under My Actions for the
  assignee and Assigned by Me for whoever assigned it, until it is marked done.
- **In the files**: `livedoc:assignee` on the comment, a JSON object of the assignee's name and handle, never an id
  (default) ([Standard mapping](standard-mapping.md#extensions)); a file read back draws "Assigned to <name>" and
  reaches nobody.
- Telemetry: `Action · Created · TextDocumentComment` when a comment assigns (never who).

### How a comment is kept

- **Beside the writing, never in it**: a document's threads are one map, `threads`, beside the bodies
  ([Live editing and storage](live-editing-and-storage.md#the-live-model)), as a PDF document's are; adding, replying
  to, resolving or deleting a comment never changes the writing, so it is never an undo step of the writing, never
  copied with the text it is on, and never merges with anyone's typing.
- **The anchor** is a stretch of one document tab's writing: its start and end as positions that follow the text
  (a Yjs relative position each), the start kept before text typed at it and the end before text typed after it, so
  typing at either edge of a commented stretch never stretches it, as Google's does not. Threads overlap freely.
- **Original content deleted**: when every character of the stretch is gone the anchor reads as empty and the thread
  is kept, marked so; undoing the delete brings the anchor back with its text. Only a thread whose quote has text is
  ever deleted.
- **A point comment**: a file's comment on no text (ODF's annotation without an end, Word's reference with no range)
  is kept as a thread on the empty stretch at its point, its quote empty, and never reads as deleted.
- **A comment's text is plain**: a file's comment paragraphs are joined by line breaks and their formatting dropped,
  as Google's comments are plain (default); each line is written back as a paragraph of its own.
- **A thread**: its id, its document tab, its anchor, its quoted text (the stretch as it read when the thread began,
  shown once its text is gone), resolved or open, and its comments in the order they were made.
- **A comment**: its id, text, time, author, mentions, assignee and reactions; edited comments keep their first time
  and note the time of the edit.
- **The author** of a comment made here is its author's adder key on the document
  ([Share roles](../013-workspace/share-roles.md#integrity), SR4) with their name and colour as they wrote it: the key
  says whose it is without saying who, the same person on every device, and different on every document. Every
  session with an identity that may comment carries its key on its ticket, an Editor's as a Participant's.
- **A comment from a file** is never credited to a LiveDoc person: it has the file's name for its author, no key, a
  neutral avatar and the line "From the file", never anyone's picture or colour, and it never reaches an Inbox as
  anyone's ([Comments](../035-pdf-documents/comments.md#authors) on a PDF document holds the same rule).
- **In the files**: a thread is written as the standard's comment at its anchor, its replies and resolved state as
  each format keeps them ([Standard mapping](standard-mapping.md)); a comment's author leaves as its name and comes
  back "From the file". A comment in a header, footer or note is not kept (default; Google places none there) and the
  conversion report counts it, as it counts a comment marker without its pair. Reactions and mentions
  are kept as [Reactions](#reactions) and [Mentions](#mentions) say, assignees as [Assigning](#assigning) says.
- **The room judges a Participant's update** (fork D7) by what it touches: only `threads`, and in it only comments
  carrying the sender's own key added, edited or deleted, threads begun with one, resolved or reopened, and the
  sender's own key added to or taken from a reaction; anything else asks for Editing and is refused whole
  ([Share roles](live-editing-and-storage.md#share-roles)). A session with no key may read and never comment.
- **What is somebody else's stays the very one it was**: a thread, a comment or its reactions taken out and written
  again with the same words is another one, and a reply or an edit on its way to the old one would be lost, so that
  asks for Editing too. So does an entry that no reader reads as a thread or a comment. The readers pass over one that
  is there, and read a time that no date can say as none.
- **An Editor's update is not judged** (default): an Editor may rewrite the whole document, comments included, as
  Google's editor may delete any comment; the editor writes only its own key on what it adds, and a key written for
  someone else by a crafted update is an Editor's to make, as any other edit is.
- **Limits**: a comment's text at most `COMMENT_TEXT_MAX` (2,000) characters, as LiveDoc's comments; at most
  `TEXT_DOCUMENT_THREADS_MAX` threads (2,000, (default)) and `TEXT_DOCUMENT_THREAD_COMMENTS_MAX` comments in one
  (500, (default)). The editor never makes more; the room refuses a Participant's update past them as its judge reads
  it, and an Editor's is bounded by the state's size, as all its writing is.

## Suggesting

- In Suggesting mode, typed text is an **insertion** suggestion (in the author's colour, underlined), deleted text a
  **deletion** suggestion (struck through), and a formatting change a **format** suggestion; each opens a card in the
  margin: "Add: …", "Delete: …", "Format: bold", with the author and time, **Accept** (a tick) and **Reject** (×), and
  a reply thread.
- Adjacent changes by one person merge into one suggestion, as Google merges them.
- Suggestions are kept in the file as tracked changes (ODF `text:tracked-changes`, OOXML `w:ins` / `w:del` /
  `w:rPrChange`), so Word and LibreOffice show them as tracked changes and theirs arrive as suggestions.
- A suggestion on a structural change (a table row, a page break, a picture) is shown with its kind's card.

### While suggesting

- **Typing** inserts suggested text, after any text it replaces, which is suggested deleted; the caret follows it.
- **Deleting** one's own suggested text removes it; anyone else's text is marked deleted and stays, the caret moving
  past it: before it for Backspace, after it for Delete. Text already suggested deleted is passed over.
- **Enter** suggests a paragraph break; **Backspace** at a paragraph's start suggests a join, or takes back one's own
  suggested break. A deletion across paragraphs marks the text in each and joins the later ones.
- **Formatting** text suggests a format change that keeps the formatting before; formatting one's own suggested text
  simply formats it; formatting text someone else suggested a format change to says "Someone else has suggested a
  change to this formatting." (default) and changes nothing.
- **A paragraph's** style, alignment, indents, spacing or list suggests a paragraph format change keeping its style,
  formatting and list before; one's own suggested paragraph is simply changed.
- **One suggestion**: a change next to the person's own earlier suggestion (touching it, or replacing text) joins it.
- **Objects in a line**: a picture, an equation or a bookmark put in while suggesting is a suggested insertion, its
  card saying "Add: Picture" ("Add: Equation", "Add: Bookmark"); deleting one suggests its deletion, as text does.
- **Breaks and lines**: a **page break** or a **column break** is a suggested paragraph break, its card saying "Add:
  Page break" ("Add: Column break"); a **horizontal line** is a suggested paragraph, its card saying "Add: Horizontal
  line". Rejecting one takes it away: the paragraph rejoins the one before it, or, at the very start of a document
  tab with nothing of it left, goes.
- **One's own suggested object** is changed as one's own suggested text is: plainly, part of its suggestion and
  settled with it (an equation written in its box), as Google keeps it. Anyone else's object, suggested or not, takes
  only a deletion: changing it says "This can't be suggested yet." and changes nothing, so a change is never folded
  into someone else's suggestion (default).
- **Pictures** uploaded, searched for, chosen from the gallery, pasted or dropped while suggesting are suggested
  insertions, an Editor's and a Participant's alike. A picture's media (its gallery image, or its bytes where the
  gallery is off) is written in the same change as the picture, so no one ever holds a picture without its media.
  A Participant's picture is stored in their own gallery and served to the document while their share link lasts
  ([Images](../009-elements/images.md)), as on a canvas.
- **Drawings** (director, 2026-11-26; Google's help says nothing of a drawing changed while suggesting, so this is
  LiveDoc's own ruling): an Editor's **Insert > Drawing > New** while suggesting places the drawing as their suggested
  insertion of its picture, its card saying "Add: Drawing". Opening a drawing's picture while suggesting first copies
  its drawing tab, as [One drawing, one picture](objects.md#inserting-and-editing) copies one, the picture still naming
  the old tab, and opens the copy, so the drawing stays as it is for everyone else; **Save and close** then suggests
  its replacement: the old picture suggested deleted and the copy's picture, the old one's width, suggested inserted
  after it, one suggestion, its card saying "Replace: Drawing". Save and close with the drawing unchanged suggests
  nothing and removes the copy (default). **Accept** keeps the new picture and its drawing tab and takes away the old
  picture and, where no other picture names it, its drawing tab; **Reject** takes away the new picture and its drawing
  tab with all it holds, so no drawing tab is left behind; its PNG, then named by no picture, is no reference any more
  and goes with the daily [image sweep](../009-elements/images.md#retention-unused-image-cleanup) like any image no document places, a
  gallery's too, while a PNG another picture still shows (the same bytes, stored once) stays (director, 2026-11-27). Two people's replacements of one drawing are two suggestions,
  each on its own copy: the old picture's deletion is the first one's, the other's card saying "Add: Drawing"
  (default). One's own suggested drawing is opened and changed plainly, part of its suggestion. **A Participant's drawing
  suggestions are left out** (director, 2026-11-27), a known gap with its reason: a drawing is a drawing tab and a
  Participant adds no tabs, so Insert's Drawing is dimmed for them with the note "Editing only" and the hint "An Editor
  adds a drawing in Editing.", and a drawing opens for them as it is.
- **Whole blocks**: a **table** (Insert > Table), a **section break** (Insert > Break) or a **table of contents**
  (Insert > Table of contents) put in while suggesting is a suggested insertion of the whole block, its card saying
  "Add: Table" ("Add: Section break", "Add: Table of contents"); a paragraph split to make room for it, and the
  bookmarks a table of contents gives its headings, are part of the same suggestion, and its card names only the
  block (default). What is inside a suggested block is not marked: it is drawn plain, inside the block's outline in
  its author's colour (default). Deleting a selection that holds a whole block suggests its deletion ("Delete:
  Table"), the block drawn struck through in the author's colour; one's own suggested block deleted goes. A deletion
  inside a table's cells marks the text, as anywhere.
- **Inside a suggested block**: one's own suggested table is written in plainly, as one's own suggested text is,
  part of its suggestion and settled with it (its cells' writing, and its rows, columns and cells changed). Anyone
  else typing in it suggests their own insertion, never folded into the block's suggestion: rejecting the block takes
  their writing with it, accepting theirs alone keeps it in the still-suggested block (director, 2026-11-26). Updating
  one's own suggested table of contents changes it plainly.
- **Rows and columns**: Insert row above or below and Insert column left or right in any table suggest the new row's
  or column's insertion, its card saying "Add: Row" ("Add: Column"); Delete row and Delete column suggest its deletion
  ("Delete: Row", "Delete: Column"), the row or column staying, drawn struck through inside a dashed outline in its
  author's colour, the caret where it was (default); one's own suggested row or column deleted goes. Rows or columns
  added one after another are one suggestion. Writing in one's own suggested row or column is plain, part of it;
  anyone else's is their own suggestion. A new column takes its neighbour's width and the others keep theirs, so the
  table grows (it may run past the margin while suggested) and Reject gives back the table as it was; Accept fits a
  table wider than the text back to the text width, as an Editor's plain change (director, 2026-11-26).
- **Across merged cells** (director, 2026-11-26): a row or column put in where a merged cell crosses it grows that
  cell over it as part of the suggestion, as Insert grows it in Editing, a column's width added to the merged cell's
  own; Reject takes the row or column away and the merged cell shrinks back exactly. A row or column a merged cell crosses suggested deleted leaves the merged cell as
  it is until Accept, which takes the row or column away and shrinks the merged cell over the rest; a merged cell
  that starts in a deleted row starts in the next row, keeping its writing. Nothing of the merge is kept beside the
  suggestion: taking a row or column away always shrinks what crosses it by one, as Delete row does in Editing. One's
  own suggested row or column deleted goes at once, shrinking what crosses it; anyone else's column deleted marks its
  cell in one's own suggested row with it. A column partly one's own (one's own
  cells beside cells someone else's suggested row put in) says "This can't be suggested yet." when deleted (default).
- **Merging and splitting cells** of a table not one's own suggested table are suggested: see
  [Merging and splitting cells](#merging-and-splitting-cells) (director, 2026-11-29).
- **Not yet**: moving, sorting and
  distributing the rows and columns of a table not one's own suggested table (default); updating a table of contents
  not one's own suggested one, and what is kept beside the writing (page setup, a header's or footer's
  settings, document tabs, styles, list definitions), say "This can't be suggested yet." (default) and change nothing.
  They are absent or dimmed as the menus draw them.
- **Headers, footers and notes** (director, 2026-11-26): while suggesting, one is opened and written in as in
  Editing, and what is typed, deleted or formatted there is a suggestion, as in the body. Insert > Header (Footer)
  opens the section's header (footer); where it has none, an Editor's puts one in, plain, its writing then suggested,
  and a Participant's is dimmed with the hint "An Editor adds a header in Editing." ("…a footer…") (director,
  2026-11-26). Google's help ([Use headers, footers, page numbers & footnotes](https://support.google.com/docs/answer/86629))
  does not say whether a suggester may add one; LiveDoc keeps it an Editor's because a header is a section's setting,
  kept beside the writing, where no suggestion is. The
  header bar's Different first page, Link to previous, Remove, Options and Page numbers are its settings: dimmed while
  suggesting with the note "Editing only" and the not-yet hint (director, 2026-11-26). Insert > Footnote puts in a footnote whose
  mark is an object's insertion ("Add: Footnote"); what is typed in its note is suggested as in any note, and rejecting
  the mark takes the note away with it, its suggestions too (default).
- **Pasting** inserts as typing does; what is pasted from suggested text arrives plain in Editing.
- **Undo** takes back one's own suggestions step by step, as any edit; for a Participant, not one that others accepted,
  rejected or wrote in meanwhile ([Undo](live-editing-and-storage.md#undo)).
- The refusal lines show for 5 seconds (`SUGGESTING_NOTICE_MS`, (default)) in the status band.
- **A Participant** sees an Editor's menus, toolbar and context menu in Suggesting, as Google's Commenter does
  ([Office shell](../004-interface-design/office-shell.md#modes)). What can be suggested runs: Edit's Undo, Redo, Cut,
  Paste, Paste without formatting and Delete; Insert's Image (Upload from computer, Search the web, LiveDoc gallery, By URL), Link, Special characters, Emoji, Equation (with the equation
  toolbar), Table, Horizontal line, Page break, Column break, Section break (Next page, Continuous), Table of
  contents and Bookmark; Format's Text, Align &
  indent, Line & paragraph spacing, Borders and shading and Clear formatting; and the toolbar's Paint format, font,
  size, text formatting, Align, Line and paragraph spacing, indents and Clear formatting. Everything else is dimmed:
  what cannot yet be suggested, what is kept beside the writing, and paragraph styles and lists, whose definitions
  are kept beside the writing too (default).
- Telemetry: `Element · Added · TextDocumentSuggestion` once per suggestion begun, never per keystroke.

### Merging and splitting cells

While suggesting, Merge cells and Unmerge cells (the Table menu, the context menu) on a table not one's own suggested
table are suggestions (director, 2026-11-29: a snapshot on the merged cell):

- **A suggested merge** merges as Editing does, the cells' writing gathered into the first (an empty cell's left out),
  and the merged cell carries the merge (`cellMerge`): its suggestion's mark and, before, every cell it replaced, in
  the order merging reads them (by row, then column): where it stood from the merged cell (rows down, columns across),
  its attributes (spans, widths, header or not, background, borders), how many of the merged cell's blocks are its
  writing, and, for a cell whose writing was left out as empty, that writing itself.
- **A suggested split** splits as Editing does: the cell takes one place and a new empty cell fills each other place
  it covered, each new cell carrying an insertion of the split's suggestion; the cell carries the split
  (`cellSplit`): its mark and its attributes before.
- **Accept** drops the marks: the merge or split stays, its new cells plain.
- **Reject** of a merge puts the cells back: the merged cell's blocks, read in order, go back to the cells they came
  from by their counts, so writing changed inside the merged cell since (anyone's, as long as no block was added or
  taken away) goes back with its cell; each cell gets its attributes back, and an empty one its own writing. When the
  merged cell now holds a different number of blocks, every block stays in the first cell, the others get their
  writing from before or an empty paragraph, and Reject says "The merged cell changed while suggested: its writing is
  in its first cell." (default). When the table no longer has the places the cells stood in (a row or column taken
  away through it), the merge stays and Reject says "The table changed around this merge: it stays merged."
  (default). Reject of a split takes its new cells away and gives the cell its attributes back. Either is one change
  of the writing, undone with ⌘Z, as is the suggestion itself.
- **Who**: whoever suggests, an Editor or a Participant; a Participant's merge and split read the same rejected, so
  the room takes them ([How a suggestion is kept](#how-a-suggestion-is-kept)).
- **Not yet** (default), saying "This can't be suggested yet." and changing nothing: merging cells any of which holds
  a suggestion on the cell or its row (an inserted or deleted row or cell, a pending merge or split), and splitting a
  cell that carries one (an insertion, a deletion, a pending merge or split) or spans a row that holds a suggestion.
- **Its notices** show in the status band for 5 seconds (`SUGGESTING_NOTICE_MS`), after Reject and after Reject all.
- **In Editing**, a split of a cell carrying a pending merge or split leaves it off the cells the split puts in, as
  what any insertion copies of a suggestion is left out.
- **Its card** says "Merge: Cells" ("Split: Cell"); the merged or split cell is drawn in a dashed outline in its
  author's colour, as a suggested row is.
- **In a file**: a pending merge or split is written as accepted, the merged or split cell plain: neither format has a
  form for it (default, [Standard mapping](standard-mapping.md#suggested-blocks)).

### Suggestion cards

- **Where**: each suggestion of the tab shown has a card in the margin beside its first part, stacked with the
  comment threads' cards as they are ([Threads in the margin](#threads-in-the-margin)), and in the sheet on a phone.
- **In a header, footer or note** (director, 2026-11-26): the card sits beside the story's text as the page draws it.
  The person editing that header, footer or note sees it beside the page they edit on; everyone else sees it beside
  the first page showing it, so a header shown on many pages has one card. Without pages (pageless, a phone, print
  layout off) headers and footers are not drawn and their suggestions have no card, only their rows in the comments
  panel; a note's card sits beside the note under the writing.
- **Order**: the tab's suggestions in the body's order, then its headers' and footers' in the pages' order, then its
  notes', as Accept all settles them.
- **A card**: the author's disc, name and time (the time of its first part), "From the file" under a file's author,
  and what it does, one line per kind, quoted text cut at 60 characters with an ellipsis (default copy):
  - under a comparison's author, "From the comparison" in place of "From the file" ([Compare documents](#compare-documents));
  - **Add: “…”** for inserted text, **Delete: “…”** for deleted text, and **Replace: “…” with “…”** when one
    suggestion deletes text and inserts text;
  - **Format: Bold, Italic** naming what a format suggestion changed (Bold, Italic, Underline, Strikethrough,
    Superscript or subscript, Small caps, Font, Font size, Text colour, Highlight colour, Link, Text style; anything
    else "Text formatting");
  - **Add: Paragraph break** and **Delete: Paragraph break** for a break and a join, **Format: Paragraph** for a
    paragraph format suggestion;
  - **Add: Picture** (or the object's name: Equation, Footnote, Field, Bookmark) for an object in a line, **Add:
    Table** (or Section break, Table of contents) for a block, **Add: Row** and **Add: Column** for a table's row
    and column, one line however many (director, 2026-11-26), and **Delete: …** for any of them deleted.
- **Accept** (a tick, "Accept suggestion") and **Reject** (×, "Reject suggestion") on the card: an Editor has both
  on every suggestion; a Participant has Reject on their own alone, which takes it back; a Viewer has neither. In
  Viewing no one has them (default). Either settles the whole suggestion, all its parts, as one change of the
  writing undone with ⌘Z, and the card goes.
- **Selecting**: pressing a card selects it, raised and moved level with its text, as a thread's; a selected comment
  thread is let go, and the other way round. Escape lets it go.
- **Move to next suggestion** (Ctrl+⌘+N then U on a Mac, Ctrl+Alt+N then U elsewhere) and **Move to previous
  suggestion** (P then U) select the next or previous suggestion of the tab shown, after or before the selected one or
  else the caret, scroll its text into view and focus its card; past the last or before the first nothing moves
  (default, as comments). From the caret in the body, Next after the body's last goes on to the headers' and notes'.
- **Going to a story's suggestion** (a row, Move to next or previous, Previous and Next): whoever may write or suggest
  there has its header, footer or note opened, on the first page showing it, and its card selected and focused;
  anyone else has its text scrolled into view and its card selected. A header's or footer's suggestion where no page
  draws one says "This suggestion is in a header or footer, shown on pages only" (default) in the status line.
- **Replies**: a selected card shows **Reply** to whoever may comment, as a thread's card does; the first reply
  begins a thread tied to the suggestion, on its stretch, quoting the card's first line, and every reply after joins
  it. The card shows the replies under its lines, with Edit, Delete and reactions as a thread's comments have them.
  A thread tied to a suggestion is drawn in its card, never as a card of its own; settling the suggestion resolves
  its thread, which waits in the comments panel; a thread whose suggestion is gone otherwise is drawn as a comment
  thread on its stretch. The room judges a Participant's replies as any comment; the tie is never changed after the
  thread begins.
- **In the comments panel**: each open suggestion of every document tab is a row, after the threads of its tab in
  the order the suggestions were made: the author's disc, name and time, the card's lines as its text, "n replies",
  and "From the file" under a file's author. **Open** lists them, **Resolved** never; **For you** lists those with a
  reply that mentions the reader or a reply from someone else after the reader's own. A press on a row goes to its
  card as a press on a thread's row goes to its thread, showing its document tab first where it is another.
- **In the files**: a suggestion's replies leave as a comment on its stretch and come back as a comment thread; the
  tie to the suggestion is LiveDoc's own and is not kept (default).
- Telemetry: `Element · Changed · TextDocumentSuggestionAccepted` and `…Rejected`, once per suggestion settled;
  a reply counts as `Comment · Added · TextDocument`, as any comment.

### How a suggestion is kept

- **In the writing, where it stands**, never beside it ([Live editing and storage](live-editing-and-storage.md#the-live-model)),
  so it moves, splits and merges with the text as the text does:
  - an **insertion** is text, or an object in a line, carrying its insertion; it reads as written;
  - a **deletion** is text still in the writing carrying its deletion; it reads as struck through until accepted;
  - a **format** suggestion is text already showing its new formatting, carrying the formatting it had before;
  - a **paragraph break** is a paragraph whose start carries an insertion (Enter while suggesting), a **join** one
    whose start carries a deletion (the break before it deleted while suggesting), and a **paragraph format**
    suggestion a paragraph carrying its style, list and paragraph formatting from before;
  - a whole block (a table, a section break, a table of contents), a table's row and a table's cell (a column is
    its cells) carry an insertion or a deletion; what is inside them carries only its own suggestions, never theirs.
    Rejecting an inserted row or cell, or accepting a deleted one, takes it away; a table left with no rows goes,
    as does a row left with no cells. A merged cell crossing a row or column taken away shrinks by one; one starting
    in a row taken away starts in the next.
- **What each part holds**: its suggestion's id, its author (their adder key, name and colour, as a comment's author:
  [How a comment is kept](#how-a-comment-is-kept)) and when it was made. A suggestion is every part with one id,
  across stretches and paragraphs: one person's adjacent changes share an id, so they read and are accepted as one.
- **One of each kind on a stretch**: a character carries at most one insertion, one deletion and one format
  suggestion. Deleting someone else's suggested insertion while suggesting is a deletion over it; formatting text that
  carries someone else's format suggestion is not offered while suggesting (default).
- **Accepting** an insertion or a paragraph break keeps it and drops its mark; a deletion removes its text, a join
  joins its paragraph to the one before, a format drops what was before. **Rejecting** removes an insertion's text,
  joins a paragraph break's paragraph back, drops a deletion's or a join's mark, and puts a format's before back. A
  paragraph joins the paragraph before it past any block the same settling takes away. A rejected paragraph break with
  no paragraph before it (the first of its container, or after a block), or an accepted join after a block, is removed
  with its paragraph when nothing of the paragraph is left and something follows it; otherwise its mark is dropped.
  Either is one change of the writing, undone with ⌘Z.
- **Where**: in the body of each document tab and in its stories, its headers', footers' and notes' writing, kept
  there as in the body (director, 2026-11-26). A story's suggestion belongs to the tab that shows it: a header's or
  footer's, the first tab whose sections name it; a note's, the tab whose body holds its mark. It is read, counted,
  previewed, accepted and rejected with the tab's, by Accept all and Reject all too, after the tab's body, headers
  before notes.
- **The room judges a Participant's update** (fork D7): it is theirs when the writing (each body and each story
  touched, a story judged as a body is; a note new in the update, named only by the sender's own suggested
  footnote marks, is theirs whole: without their suggestions it holds one empty paragraph at most, in whatever
  look, and nobody's suggestion; an object inside their own suggested table, row or cell is their own suggestion
  without a mark of its own, one with somebody else's mark never is), read with the sender's own
  suggestions rejected, is the same before and after, so it adds, changes or withdraws only the sender's own
  suggestions, never anyone's writing or anyone else's suggestion; anything else asks for Editing and is refused
  whole. A picture's media is theirs to add when each entry is new (none already held is changed), reads as media,
  holds no more than an upload may (`MAX_IMAGE_BYTES`, 10 MB) and is named by a picture of the sender's own suggested
  insertion in the writing after the update. The comments' rules stand beside it. An Editor's update is not judged, as with comments.
- **The judge rejects as Reject does**, with the same code, and asks more, since a writing that reads the same may be
  another one:
  - **Only what a Participant may write**: each element, attribute and mark new in the update is on the closed list of
    what the writing may hold (`LiveShape`), in its place and in its shape. A test holds the list and the editor's
    schema to each other, so a new node, mark or attribute is refused until somebody puts it on the list.
  - **What is not theirs is the very one it was**: words and blocks taken out and written again are new ones, and what
    an Editor types in the old ones meanwhile is lost, as are the comments on them. A paragraph in which a suggestion
    of theirs stands (with those their breaks tie to it) and a table whose cells they merge or split may be written
    anew, since the editor splits and merges so; there the words alone are compared.
  - **Everybody else's marks** are as they were, inside the sender's own suggestion too, and no id of theirs is one
    that a suggestion of somebody else's carries.
  - **The key is the room's word, the name the sender's**, as on a comment.
- **Limits**: at most `TEXT_DOCUMENT_SUGGESTIONS_MAX` suggestions (5,000, (default)) in one document; the editor
  makes none past it and the room refuses a Participant's update past it.
- **In the files**: a suggestion leaves as each format's tracked change ([Standard mapping](standard-mapping.md)) and
  a file's tracked change arrives as a suggestion **From the file**: its author the file's name for them, never a
  LiveDoc person, as a file's comment's. Each tracked change is its own suggestion; adjacent ones of one author are not
  merged (default). A Word move arrives as a deletion where it left and an insertion where it landed (default). A
  file's own "track changes" setting is kept as the file has it, never read as anyone's mode (default). A tracked
  change in a header, footer or note arrives as a suggestion there, and leaves as the same format's tracked change in
  that story (director, 2026-11-26). A suggested table, row, column, section break or table of contents leaves and arrives as each suite writes
  one ([Suggested blocks](standard-mapping.md#suggested-blocks)); LibreOffice keeps no tracked section break, so an
  `.odt`'s shows there as a plain break.
- **Search** reads a suggested insertion as the writing it is, and a suggested deletion too, until it is accepted.

## Reviewing suggestions

Tools > Review suggested edits (⌘⌥ O then U on a Mac, Ctrl+Alt+O then U elsewhere) opens the **Suggested edits** panel,
as Google's box in the top right: a floating panel over the page's top right corner, below the toolbar, that leaves
the writing usable beside it (non-modal). Pressing the item again, its × ("Close") or Escape within it closes it.

- **The count**: "3 suggested edits" ("1 suggested edit", "No suggested edits"), of the whole document, every
  document tab's (director, 2026-11-26). In a document of more than one tab, each tab holding any is listed under
  it with its own count ("Tab 2: 1"), so no one accepts in a tab they cannot see without knowing. Google's help
  ([Suggest edits in Google Docs](https://support.google.com/docs/answer/6033474)) does not say whether its Accept
  all reaches every tab; LiveDoc's reaches the whole document (default), until a capture of Google's says otherwise.
- **Previous** and **Next** (arrows, "Previous suggested edit", "Next suggested edit") select the previous or next
  suggestion of the whole document, in the tabs' order and the writing's, showing its tab first where it is another,
  as Move to next suggestion does in one tab; past the last or before the first nothing moves; while previewing they wait (default).
- **Preview**, a choice of three: **Show suggested edits** (the writing with its suggestions, as always), **Preview
  accept all** (the writing as it would read with every suggestion accepted) and **Preview reject all** (with every
  one rejected), each drawn exactly as settling would leave it, on the document as it is now, following others'
  changes. While previewing, the body is read only and the panel says why: "Previewing: the document can't be
  edited until you choose Show suggested edits or close this panel." (default copy); suggestion cards are not drawn; back to the writing, its undo starts again, as after showing another tab (default).
- **Accept all** and **Reject all** settle every suggestion of the whole document at once, as one change of the
  writing undone with one ⌘Z, made by the person who pressed it (director, 2026-11-26); the panel stays, its count
  "No suggested edits".
- **Who may**: an Editor has everything; a Participant has the count, Previous and Next, the previews and **Reject
  all mine**, rejecting only their own suggestions (shown only while they have any), never Accept all (director,
  2026-11-26). A Viewer has no Suggested edits panel and no Review suggested edits: a Viewer sees no suggestions
  (director, 2026-11-27, withdrawing the count and previews of 2026-11-26). In Viewing no one has them, as Viewing
  draws what a Viewer sees ([Editing modes](#editing-modes)).
- Telemetry: `Element · Changed · TextDocumentSuggestionAcceptedAll` and `…RejectedAll`, once per press; a
  Participant's Reject all mine counts as RejectedAll.

## Compare documents

Tools > Compare documents makes a **comparison**: a new text document holding this one (the **primary**) with every
difference from another (the **selected** document) as a suggestion, so accepting them all reads as the selected
document and rejecting them all as the primary, as Google's
([Compare documents in Google Docs](https://support.google.com/docs/answer/18512262)).

### The dialog

- **Who**: Tools > Compare documents is offered to everyone who reads the document, an Editor, a Participant and a
  Viewer alike, as the comparison is a new document of their own and changes nothing here (director, 2026-11-26).
  In This Browser it is dimmed with the hint "Comparing needs a document stored in LiveDoc." (default).
- **Taking a document away**: a comparison takes both documents away as a copy does, so it follows Make a copy's and
  Download's one rule ([Share roles](files-and-print.md#share-roles)) on both: where a share or a setting keeps a
  reader from copying or downloading either, they cannot compare it, so Compare is never a way round it. No setting
  turns copying off yet, so today every reader may; the selected document is read as the person, and one they may
  not read is refused "You can't copy <name>, so it can't be compared." (default copy).
- **The dialog**, titled **Compare documents**: "Compare **<this document>** against", then a search field
  ("Search your text documents") over a list of the person's own text documents but this one, newest first, one to
  be chosen (loading, none, "No text documents match" and a failed list with **Try again** each say so, as Copy To's
  list does); **Attribute differences to**, a field holding the person's name (their commenting name, else empty),
  at most `SUGGESTION_AUTHOR_NAME_MAX` (100) characters; **Include comments from the selected document**, unticked;
  the note "Suggestions in either document are left out."; **Cancel** and **Compare**, which waits for a document
  chosen (default layout). The list knows a text document by its content summary; one unedited since that field
  arrived lists once the [summaries are refreshed](../006-document/document-storage.md#refreshing-the-summaries)
  (director, 2026-11-26).
- **Comparing**: Compare says "Comparing…", reads both documents, makes the comparison and stores it as the person's
  own document, filed beside the primary where they may file there and else at the root of Documents, as a copy
  is ([Default folders](../013-workspace/default-folders.md)); the dialog then says "Comparison ready" with **Open**
  (the comparison in a new browser tab, as Google's) and **Close** (default). A blank attribution field compares as
  "Guest" (default).
- **Named** "Comparison of <primary> and <selected>" (default, Google's), in the primary's format.
- **Refusals**, each said in the dialog, nothing made, the choices kept for another try: the selected document
  cannot be read ("That document couldn't be read. Try again."), or the person may not read it (above); a side too
  long ("These documents are too long to compare."); the two differ in more than `TEXT_DOCUMENT_SUGGESTIONS_MAX`
  places ("These documents differ in too many places to compare."); the comparison cannot be stored ("The comparison
  couldn't be made. Try again.") (default copy).
- **Pictures** come as they are in each document; a drawing comes as its picture, its drawing tab staying with its
  own document (default).
- **Versions** (director, 2026-11-26): an Editor of a document stored in LiveDoc chooses what to compare against,
  **Another document** (first, chosen) or **A version of this document** (default copy and layout), as only an
  Editor sees [Version history](#version-history); the second lists this document's versions newest first, each by
  its name or its day and time, one to be chosen (loading, "This document has no versions yet." and a failed list with
  **Try again** each say so). The selected side is the version as it read, its suggestions left out as either side's;
  a version keeps no comments, so the comments box is not shown; the comparison is named "Comparison of <primary> and
  <the version's name, or its day and time>". A version that cannot be read says "That document couldn't be read.
  Try again." (default copy).
- Telemetry: `Document · Created · TextDocumentCompare` once a comparison is stored; the log line
  `[text-document] compared suggestions=<n> leftOut=<n> ms=<n>`, or `[text-document] compare refused reason=<r>`.

### What is compared

- **Each side as it is written**: a document's own suggestions are read rejected, as though never made (director,
  2026-11-26); the comparison holds only the differences, and the dialog says so.
- **Document tabs** pair in order, the first with the first (default). A tab only the selected document has is added
  at the end, its writing a suggested insertion; a tab only the primary has keeps its writing as a suggested deletion.
  Tabs themselves are never suggested: accepting every suggestion leaves such a tab empty (default).
- **Writing**, word by word: the two bodies are read as words, spaces, punctuation marks and paragraph breaks, and
  their longest common reading is kept; a stretch only the primary has is a suggested deletion, one only the selected
  has a suggested insertion, a paragraph break only the selected has a suggested break, one only the primary has a
  suggested join. One stretch of differences, between two kept stretches, is one suggestion, so a word changed reads
  as "Replace: “…” with “…”".
- **Formatting**: kept text whose text style or formatting differs carries the selected document's, as a format
  suggestion holding the primary's; a kept paragraph whose style, formatting or list differs carries the selected's as
  a paragraph format suggestion. A link added, changed or taken off is a deletion and an insertion (default). Two
  paragraphs are alike enough to pair when at least half of all their words are in both (`COMPARE_SIMILAR_PARAGRAPHS`, 0.5,
  (default)).
- **Objects in a line** (pictures, equations, fields, footnotes, bookmarks) are words of their own, the same when
  they are the same object; a footnote's own writing is not compared inside it (default).
- **Tables** pair in order where both have one at that place in the reading. Two with as many columns compare row by
  row: rows the same in both are kept, rows in a stretch of differences pair in order and their cells compare as
  writing does, and a stretch's rows left over are suggested row insertions or deletions. Two with different column
  counts are the primary's table suggested deleted and the selected's suggested inserted (default). Column widths,
  as Google's, and a table's or a cell's own formatting are not compared: the primary's are kept.
- **Section breaks and tables of contents** are the same or else deleted and inserted, whole.
- **Not compared** (the primary's kept): page setup, headers and footers, styles and list definitions (the
  selected's styles, lists and pictures' media that the comparison uses are added where the primary has none of that
  name), the document's properties, and anything the model keeps without reading: a kept block only the primary has
  stays unmarked, one only the selected has is left out and counted in the log (default).
- **Comments**: the primary's threads are not carried; with Include comments ticked, the selected document's threads
  are, each on its own text, their authors kept by name and none as anyone's own (default).
- **Who it is from**: every suggestion is attributed to the name given, with no LiveDoc person behind it, so no one
  rejects it as their own; its card reads "From the comparison" under the name (default copy).
- **Exact both ways**: rejecting every suggestion reads as the primary; accepting every one reads as the selected
  document but for what is not compared (default).
- **Bounded**: comparing two documents of `TEXT_DOCUMENT_COMPARE_TOKENS_MAX` words, spaces and marks each (300,000,
  about 300 pages, (default)) finishes within `TEXT_DOCUMENT_COMPARE_BUDGET_MS` (2,000 ms, (default)) however much
  they differ: a stretch is searched for at most `TEXT_DOCUMENT_COMPARE_EDITS_MAX` differences (2,000), fewer the
  longer it is so no search takes more than `TEXT_DOCUMENT_COMPARE_WORK_MAX` steps (20,000,000), and past that it
  reads as wholly deleted and inserted (default). A side past the token limit is refused: "These documents are too
  long to compare." (default copy).

## Version history

A text document keeps its versions in its room, as Google's does
([Find what's changed in a file](https://support.google.com/docs/answer/190843)); how they are stored, what they cost and
their limits are in [Live editing and storage](live-editing-and-storage.md#versions).

- **Who**: Editors alone, as Google's version history asks edit access; a Participant and a Viewer see no Version
  history in File, and its key does nothing ([Share roles](#share-roles)). A document in **This Browser** has no
  room and keeps no versions: File > Version history is dimmed with "Version history is kept for documents saved in
  LiveDoc." (default copy).
- **A version** is the whole text document as it stood at one moment: every document tab, its headers, footers,
  notes, styles and suggestions; never its comments, which stay as they are, made since or not (Google's).
- **Taken automatically** after every 30 minutes of edits or 1,000 stored edits, whichever comes first
  (`TEXT_DOCUMENT_VERSION_EVERY_MS`, `TEXT_DOCUMENT_VERSION_EVERY_UPDATES`, (default)); **named** by an Editor.
- **Kept**: named versions for good; automatic ones are thinned with age, and a very large document lets its oldest
  go ([Trimming](live-editing-and-storage.md#trimming)).
- **Opening**: File > Version history > See version history (⌘⌥⇧H), or the save status's "Last edit was …": the
  shell's version-history mode ([Review surfaces](../012-collaboration/review-surfaces.md#version-history)), the
  document drawn read-only at the chosen version, no comments, its suggestions as they stood, and the panel at the right.
- **The panel**, titled **Version history**: **Current version** first, then every version newest first, grouped by
  day ("Today", "Yesterday", then the date), each with its time (or its name above it, bold), and its editors, a
  coloured dot and the name each wrote under; a version from a restore reads "Restored from <its name or time>"
  under its time. **Only show named versions** (a switch) hides the automatic ones (Google's).
- **Show changes** (a check box, on by default as Google's): what the chosen version changed since the version
  before it, each editor's insertions in their colour and deletions struck through in it; a deletion whose deleter
  went unrecorded is drawn in the neutral grey of a file's author (default). ⌘⌥ N then R and ⌘⌥ P then R go to the
  next and previous change (Ctrl+Alt+K and Ctrl+Alt+J too, off a Mac), ringed and scrolled to the middle, a screen
  reader told "Change 2 of 5", or "No changes shown" where none is drawn (default copy).
- **Name current version** (File > Version history): a dialog "Name current version", a field (the time as its
  placeholder), **Cancel** and **Save**, which waits for a name (default); it names the newest version when nothing changed since it, else takes a
  version of now and names it. A refusal is said in the dialog, which stays open (default).
- **A version's menu** (⋮ on its row): **Name this version** (or **Rename**, and **Remove name**, on a named one),
  **Restore this version** and **Make a copy**; Current version has Name this version only (Google's).
  - A name is at most `TEXT_DOCUMENT_VERSION_NAME_MAX_CHARS` characters, typed in place on the row, Enter keeps it,
    and so does pressing elsewhere (default), Escape leaves it; an empty name removes it. A named version is kept forever; one whose name is removed is an
    automatic one again, thinned as they are.
  - At most `TEXT_DOCUMENT_NAMED_VERSIONS_MAX` (40) named versions a text document, as Google's: naming one more is
    refused with "You can name up to 40 versions. Remove a name to name this one." (default copy).
  - **Restore this version** asks "Restore this version?" with "Your current document will revert to this version.
    You can always restore the current version later.", **Cancel** and **Restore** (default copy, after Google's). The room first takes
    an automatic version of now, then makes the document read as the chosen version in **one change by the
    restorer**: what was written since is deleted, what was deleted since is written again, what is unchanged stays,
    so a comment on unchanged text keeps its anchor. Someone typing while it happens keeps their later edits on top
    of it; nothing is lost. The history then shows a version of the result, by the restorer, "Restored from …";
    the mode closes and the restorer is back on the current version.
  - **Make a copy**: a dialog, "Copy document" (default copy, after Google's), a **Name** field ("Copy of <title>"), **Cancel** and
    **Make a copy**: a new text document holding the version as it reads, in this one's format and place, with no
    history, versions or comments (default), opened in a new browser tab; one that cannot be made says "The copy
    couldn't be made. Try again." in the dialog, which stays (default copy).
- **Back** (the arrow at the top left) or Escape leaves the mode, on the current version.
- **Refusals**, said as a status in the panel, nothing changed: the history cannot be read ("Version history
  couldn't be loaded. Try again."), a version cannot be read, named or restored ("That didn't work. Try again.")
  (default copy).

## Notifications

Comments and edits reach people by email, chosen per document per person, as Google Docs' Tools > Notification
settings ([Google Docs Editors Help 91588](https://support.google.com/docs/answer/91588), fetched 2026-11-27;
director, 2026-11-27). Only where the host has email configured
([Transactional email](../014-identity/transactional-email.md)); where it is not, nothing is offered or sent and the
[Inbox](../013-workspace/inbox.md#27-text-document-and-pdf-threads) carries the threads.

### The setting

- **Tools > Notification settings** opens a dialog, **Notification settings**, of two groups, each a radio group:
  - **Comments**: **All comments** (every new comment), **Comments for you** (default; comments in a thread the
    person started, commented in, is mentioned in or is assigned), **None** (no comment email from this document).
  - **Edits**: **Added or removed content** (writing anyone else added or removed), **None** (default).
  - **Cancel** and **OK**; OK saves both and closes; a save that fails says "Your notification settings couldn't be
    saved. Try again." in the dialog, which stays (default copy).
- **Per document, per person**: the setting is the person's for this document alone, kept on the server by account,
  never in the file; a person with no setting has the defaults.
- **Who is offered it**: a signed-in account with an email, at Editor or Participant level, on a host with email
  configured. Elsewhere the menu item is absent: a guest has no address, and a Viewer is never emailed (below).
- **The account-wide switch**: Settings > Notifications > Email gains **Comments and Edits in Text Documents**
  (`notifyTextDocuments`, on by default, [Account settings](../014-identity/profile-and-email-notifications.md#3-email-notification-preferences));
  off, no text document emails this person, whatever each document's setting says.

### Who is emailed

- **Accounts with an email only**, never a guest; never the person whose comment or change it is.
- **Editors and Participants only**: a Viewer is never emailed, whatever their setting; the level is read when the
  email is sent, so a person lowered to Viewer stops at once, with anything held for them dropped.
- **Someone who can no longer open the document** (their link revoked or expired, the document in the Trash, gone
  from the team) is emailed nothing.

### Batches

- **One email per document per person per window**: the first comment or change a person is to hear of opens a
  window of `TEXT_DOCUMENT_NOTICE_WINDOW_MS` (15 minutes, default: the product's other notification throttles' window;
  Google's help names none); everything that follows inside it joins the same email, sent when it ends.
- **What drops out**: a comment deleted, or its thread resolved, before the email is sent is left out; a batch with
  nothing left sends nothing.
- **An hourly cap per person**: at most `TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR` (12, default) of these emails to one
  person in an hour, across documents; an email over the cap is not sent, the log names it, and the Inbox still
  lists its threads (default).
- **Mentions and assignments**: a comment that mentions or assigns someone emails them at once, as
  [Mentions](#mentions) and [Assigning](#assigning) say, and is not repeated in their batch. A person whose
  Comments setting for the document is **None** gets neither (Google's "Never receive emails about comments for that
  file"); their own switches (Someone Mentions Me, Someone Assigns Me an Action) govern them as everywhere
  else.

### The comments email

- **Subject**: "New comments in <document>" (default copy).
- **Each comment**, oldest first: its author's name, the quoted stretch it is on (cut to 120 characters with an
  ellipsis), its text (cut to about 280 characters, as a mention email's), and **Open** to the thread (landing on
  it as the Inbox's Open does); replies are grouped under their thread.
- **Comments for you** carries the comments of the threads that involve the person; **All comments** every new one.

### The edits email

- **What it carries**: only writing applied in the window, direct edits and accepted suggestions; never a pending
  suggestion, comment text or thread data, and never the person's own changes.
- **Each change**: who made it, and the writing added or removed, read as version history reads a version ([Who
  changed what](live-editing-and-storage.md#who-changed-what)): an addition is its writer's (an accepted suggestion its
  suggester's), a removal its remover's (an accepted deletion whoever accepted it), "Someone" where no one was recorded;
  one person's writing runs on across paragraphs as one change, never from one part of the document (the body, a header,
  a note) into the next; a picture or an equation reads "a picture" or "an equation" (default copy); each cut to 200
  characters with an ellipsis (default).
- **An excerpt cap**: at most `TEXT_DOCUMENT_NOTICE_EXCERPTS_MAX` (20, default) changes are shown, then
  "and N more changes" and **Open the document**, as Google's "email notifications may not display all the changes".
- **Comments and edits together**: a person to hear of both gets one email, comments first, subject
  "New comments and changes in <document>" (default copy); edits alone read "Changes in <document>".

### In every email

- **Notification settings**: a signed link that opens this document's two settings for this person, changed with one
  click and saved without signing in; the link is signed for the person and the document alone, so it changes
  nothing else.
- **Turn off all text document emails**: the account-wide switch, at `/explorer?settings=notifications`.
- **One-click unsubscribe**: the `List-Unsubscribe` and `List-Unsubscribe-Post` headers (RFC 8058) set this
  document's two settings to None for this person.
- The footer and the privacy notes the other notification emails carry
  ([Transactional email](../014-identity/transactional-email.md)).

### Telemetry

- `Document · Changed · TextDocumentNotices<Comments><Edits>` when a person saves the dialog, the two choices as
  one type (`TextDocumentNoticesForYouNone`, ...), never who or which document.
- `Email · Sent · TextDocumentComments`, `TextDocumentEdits` or `TextDocumentCommentsAndEdits` per email sent, as
  every email is counted ([Transactional email](../014-identity/transactional-email.md)), and
  `Comment · Notified · One`, `TwoToFive` or `SixPlus`, its count of comments.

## Share roles

| Role            | Comments                            | Suggestions                                                                      | Versions                 |
| --------------- | ----------------------------------- | -------------------------------------------------------------------------------- | ------------------------ |
| **Editor**      | All                                 | Make, accept, reject, review all                                                 | See, name, restore, copy |
| **Participant** | Add, reply, resolve, react, mention | Make (D7), reply, reject own (one or all mine); never accept; review and preview | None, Editors only       |
| **Viewer**      | None, as Google's Viewer            | None: drawn as not yet made, no cards or panels, as Google's Viewer              | None, as Google's Viewer |

Whoever sees no versions receives nothing they are drawn from: a Participant's page holds the document without what was
deleted in it, and an Editor's all that was ever written
([What a reader receives of the past](../006-document/kinds-outside-the-canvas.md#what-a-reader-receives-of-the-past)).

### What a Viewer receives

A Viewer sees no comments and no suggestions, as someone Google lets only view (director, 2026-11-27). Hiding them in
the browser alone would still send every thread, its text and its authors to the Viewer's browser, where developer
tools read them, so the room never sends them:

- **The room keeps a Viewer's copy** of each text document tab a Viewer reads: the writing and the document's maps
  with every comment thread left out and every suggestion's author replaced by an anonymous one made from the
  suggestion's id alone ("Someone", in grey), written by a client of the room's own
  ([A Viewer's copy](live-editing-and-storage.md#a-viewers-copy)). A Viewer's connection, the state door, the file
  door and a copy of the document a Viewer makes all answer from it; an Editor and a Participant get the document
  itself.
- <a id="undrawn-content"></a>**Undrawn content** ([kept content](standard-mapping.md#kept-content): a text box, a
  table's or a page's own formatting, an endnote; and the file's parts LiveDoc does not draw: its theme, settings,
  fonts, a chart's workbook) is in a Viewer's copy as the file brought it, byte for byte, but for its review
  (`UndrawnReview`):
  - A comment goes out whole, with its marks. So does every part that holds comments or lists who commented, with what
    names it: Word's `comments*.xml` and `people.xml`, the versions LibreOffice saves in the file.
    What the file's own list says of such a part goes too: for `people.xml` it holds their names.
  - Another file put in whole (Word's `w:altChunk`) goes out with its part: nothing here reads or draws it (default).
  - A tracked change stays, its writer replaced by "Someone" and its date taken out; an OpenDocument one, which has to
    have a date, reads 1 January 1970, and what its writer said of it goes (default).
  - What may hold a review and cannot be read is left out: XML that names comments or writers and does not parse. A file
    inside the file that may hold one (a workbook with comments, a Word file) is emptied, its place kept (default).
- <a id="no-longer-named"></a>**What the document no longer names** is an Editor's alone, who may undo and restore a
  version. The live state keeps the parts of a deleted object
  ([Gone when its anchor is](standard-mapping.md#gone-when-its-anchor-is)); nobody else receives them:
  - A Viewer's copy holds the parts of the file, the pictures' media and the writing of headers and footnotes that the
    document names now (`NamedParts`). What an Editor deletes leaves the copy, and what they undo comes back to it.
  - A Participant's state has the same parts of the file emptied (`TextDocumentPast`), beside what was deleted from
    the writing ([What a reader receives of the past](../006-document/kinds-outside-the-canvas.md#what-a-reader-receives-of-the-past)).
    Each value keeps its id and none is deleted, so whatever the Participant sends back takes nothing from the room.
  - A copy of a document starts without those parts, whoever makes it: it has no past to undo.
- **Nothing else carries them**: a Viewer gets no Inbox rows and no email for the document's comments, mentions or
  assignments. The [changesets](../024-agents/agent-changesets.md#a-text-documents-changesets) of a text document are
  left out whole for a Viewer, in the document's list, by their id (`404`) and as the room's live notice: each names
  its author, what they said of it and the suggestions and comments it made; the change itself arrives as writing. And a text document's search text holds its writing, never its comments
  ([Content search](../013-workspace/content-search.md#what-is-searched)).
- **The stated limit**: a Viewer's copy still holds where suggestions are, their ids and times, and the text a pending
  one would add; the Viewer's editor draws them as not yet made, but developer tools can read that text. Stripping it
  would need a document of the Viewer's own that no longer merges with the room's; who suggested it, and every
  comment, never reach a Viewer (director, 2026-11-27; reported to Webber, revisable). The share dialog says so where
  a Viewer's pass is made ([Share roles](../013-workspace/share-roles.md#integrity)).
- **Who is present** is shown to a Viewer as to everyone (the people in the document, as Google shows a viewer
  them); it ties no name to anything written. A Viewer receives no one's caret or selection: Google's Viewing mode
  shows no cursors, a viewer's own included ([webapps.stackexchange 78284](https://webapps.stackexchange.com/questions/78284)),
  and a caret beside a suggestion as it appears would say whose it is (director, 2026-11-27). Every anonymous author
  has the same grey (`#5f6368`), outside the presence colours, so no colour matches a person.
- **A role that changes** ends the person's connection ([Access changes](../015-api/api.md)); they come back at the new
  level, reading the copy or the document as it allows.
- **When the copy cannot be made** (the document is past the copy's limits, or making it fails), a Viewer is shown
  "This document can't be shown right now." with **Try Again**, never the document itself (default copy).

## Telemetry

`Comment · Added · TextDocument`, `Comment · Resolved · TextDocument`, `UI · Opened · TextDocumentPanelComments`,
`Comment · Added · TextDocumentReaction`, `Comment · Mentioned`, `Action · Created · TextDocumentComment`, `Element · Added · TextDocumentSuggestion`, `Element · Changed · TextDocumentSuggestion<Accepted|Rejected|AcceptedAll|RejectedAll>`,
`UI · Changed · TextDocumentEditingMode<Mode>`, `Document · Opened · TextDocumentVersionHistory`,
`Document · Changed · TextDocumentVersion<Named|Restored>`, `Document · Duplicated · TextDocumentVersionCopy`, `Document · Created · TextDocumentCompare`. Never text.
