# Comments

**Status: built.** Built: how a thread is kept and judged, commenting on selected text, every open
thread's card and the draft's in the margin, stacked, a count on each mark with a thread and a press on it opening
the thread, a thread begun on any mark from its card, the Note (a point's anchor, its glyph), Insert text and Replace text, a group answered as one, the comments panel's
list with its whose and which filters, its search, its filters by author, kind, colour and page range, its sorts and
its Expand all, unread, ticks and marks without comments, its menu's Resolve all and Delete all, the comments summary
downloaded and printed, mentions, assigned actions and the Inbox, and threads written into the file and a file's own
comments read as threads.

A **comment** on a [PDF document](pdf-document.md) is a thread on a [mark](marks.md): the mark says where, the thread
says what. Threads are LiveDoc's own comments, so mentions, reactions, assigned actions and the Inbox work as
everywhere; and they are written into the file as annotations with replies and state, so a thread survives Acrobat
and an Acrobat comment becomes a thread. The thread, composer and comments panel are the shared
[review surfaces](../012-collaboration/review-surfaces.md); this spec says what a PDF puts in them. The research is
[Comments](../../research/pdf-documents/comments.md).

## Anchors

A PDF's range anchor is a mark, of three shapes:

| Anchor                | Is                                                                     | Its label in a thread            |
| --------------------- | ---------------------------------------------------------------------- | -------------------------------- |
| **A stretch of text** | A text mark: highlight, underline, strikethrough, insert, replace      | "on 'quarterly results', page 3" |
| **An area**           | A shape, a drawing, an area highlight, a stamp, a Text mark, a callout | "on an area, page 3"             |
| **A point**           | A note                                                                 | "on page 3"                      |

- **Commenting on selected text** (⌘⌥M, the selection bar's Comment, Insert > Comment, the toolbar's Comment) opens a
  draft card in the margin level with the selection, its field focused, **Comment** and **Cancel**; the selection
  stays tinted while the draft is open. Comment makes a highlight in the comment colour over the selection and
  begins its thread, as one step of the person's undo: Undo takes back both `(default)`. Cancel or Escape drops it.
- **The comment colour** is the highlight's first look, the soft yellow, as Acrobat's comment highlight is
  `(default)`.
- Commenting with no text selected and no mark chosen takes the Note tool; a press places the Note and opens its
  draft ([Marks](marks.md#making-a-mark)) `(default)`.
- **An Insert text's and a Replace text's label** quotes its text: the word before an insert, the text a replace
  strikes; a file's, with no text, reads as a Note's, "on page 3" `(default)`.
- **Any mark may gain a thread**: pressing a mark and typing in its thread's composer starts one.
  - A press on a mark with no thread, by anyone who comments, shows its composer's card in the margin level with the
    mark, its field not focused, so the keys still move and delete the mark `(default)`.
  - Comment with one mark chosen and no text selected opens that card with its field focused `(default)`.
  - Sending begins the thread on the mark as it stands; it is never a step of anyone's undo, the mark being made
    already `(default)`.
  - A press elsewhere drops a card nothing was typed in; one with words stays until sent, cancelled or Escaped
    `(default)`.
  - A mark whose thread is resolved opens no card; its thread is reopened from the panel `(default)`.
  - A mark deleted while its card is open hides the card and nothing is sent; undoing the delete brings it back
    `(default)`.
- A mark with a thread shows a small count beside it; the selected thread's mark is drawn stronger.

## How a thread is kept

- **Beside the marks, never in them**: the live changes' `threads` map holds each thread by its mark's id
  ([The layout](live-editing-and-storage.md#the-layout)); one mark has at most one thread. Replying, editing,
  resolving, reacting and deleting a comment are never a step of anyone's undo, as a text document's are not.
- **A thread** holds whether it is resolved, its first comment's id and its comments by id, each as a text
  document's comment is kept ([How a comment is kept](../034-text-documents/review.md#how-a-comment-is-kept)): its
  text, time, edit time, author (adder key, name, colour), mentions, assignee and reactions. The two kinds read and
  write one shape through one shared module.
- **A thread's states** are a PDF thread's own field beside that shape, as a text document's anchor is its own
  `(default)`: each state the thread was given, in order, with the state (Accepted, Rejected, Cancelled, Completed or
  None), who gave it (adder key and name, or the file's name for one a file gave) and when.
  - Resolving gives a thread Completed and reopening gives it None, so its history holds every resolve and reopen.
  - A state and whether the thread is resolved change in one change: Completed and Accepted resolve it, Rejected,
    Cancelled and None leave it open.
  - A thread keeps its latest `PDF_THREAD_MAX_STATES` states; one more lets the oldest go.
  - A thread resolved before it kept states has none; it stays resolved until a state is given.
- **The first comment** removed removes the thread; a mark deleted leaves its thread
  ([When the mark goes](#when-the-mark-goes)).
- **The room judges a Participant's update** to `threads` as a text document's: comments carrying the sender's own
  key added, edited or deleted (the first deleting its thread), threads begun with only their own comments, open,
  any thread resolved or reopened, states given under their own key on any thread (the oldest let go past the cap,
  none other changed), and their own key added to or taken from a reaction; anything else is refused
  whole with `level_too_low`, as is somebody else's thread or comment taken out and written again with the same words,
  and a thread said to stand on flattened content. A thread past `PDF_THREAD_MAX_COMMENTS` comments, a comment past LiveDoc's comments'
  length, or more threads than `PDF_MAX_MARKS` are refused the same way.

## Threads

As the review surfaces draw them, in the margin beside the page level with their mark, stacked where they would
overlap:

- The first comment and its replies, each with its author, time, **Edit** and **Delete** for its own author.
- **Resolve** (a tick) closes a thread; a resolved thread leaves the margin and can be **Reopened** from the panel.
- **Mentions**: `@` or `+` lists the document's people and the owner's contacts; mentioning someone who cannot open
  the document offers to share it ([Comment mentions](../012-collaboration/comment-mentions.md)).
- **Assigning**: a mention offers **Assign to <name>**; an assigned comment is an action in the assignee's Inbox
  ([Assigned actions](../012-collaboration/assigned-actions.md)).
- **Reactions**: emoji on a comment.
- **Unread**: a thread with comments the person has not seen is marked in the margin and the panel; opening it marks
  it read; **Mark as unread** puts it back. Read state is one person's, never in the file.
  - **Unread** is a thread holding a comment the person did not write and has not seen: a comment of another's or of
    the file's. Their own comments are never unread; a thread they never opened holds every other comment unread.
  - **Seen** is every comment of a thread while its card is the selected one, those arriving while it is selected
    too. Gone to from the panel, or pressed on its mark or its card, the thread is seen.
  - An unread thread's card carries a dot and "Unread" after its label; its panel row the same dot `(default)`.
  - **Mark as unread** is a button on a read thread's card that holds another's comment: it makes every other
    comment unread again, and lets the thread go so it stays unread `(default)`.
- **Where a person's read state and ticks are kept** `(default)`: in their browser, by the document, never in the
  room, the file or the server, so no one else sees them, a Viewer's and a guest's as anyone's. Another browser
  starts with every other comment unread and nothing ticked. A browser keeps them for its `PDF_READING_DOCUMENTS_MAX`
  latest PDFs, and for each only its threads that still are; storage it cannot write keeps them for the visit.
- **Review state**, where a file's reviewers set one (Accepted, Rejected, Cancelled, Completed), is shown as a chip
  on the thread and set from the thread's menu; Completed and Accepted read as resolved.
  - The chip names the thread's latest state, LiveDoc's or the file's, where it is not None `(default)`.
  - **State** is a button on the card's top row, beside Resolve, for whoever comments; its menu offers Accepted,
    Rejected, Cancelled, Completed and None, the latest checked `(default)`. A thread only the file holds offers none.
  - Giving Accepted or Completed resolves the thread, so its card lets go, as Resolve does; giving Rejected, Cancelled
    or None to a resolved thread reopens it `(default)`.
- A thread at the far side of a zoomed page stays reachable: the margin holds it level with its mark, and where the
  margin is off screen the thread opens as a popover on its mark.

## The comments panel

The shell's side panel (⌘⌥⇧A):

- Every thread, by page and place, each with its anchor label, first comment, reply count and state.
- **Filters**: All, For you, Open, Resolved, Unread, Ticked; by author; by kind of mark; by colour; by page range;
  **Clear all** (⌘8). **Search** finds words in comments and shows the count.
  - **Search** is a field under Whose and Which: it keeps the threads where any comment holds the words, case and
    accents aside, each word anywhere in one comment `(default)`.
  - **Filters** is a button beside the search, naming how many filters are in force, that opens the four filters
    under it `(default)`: **Author**, **Kind**, **Colour** and **Pages** (from and to, either left blank).
  - Author keeps the threads where that person wrote any comment `(default)`: a LiveDoc person by their key, under
    their latest name; a file's author by the file's name, "Name (from the file)", never matched to a person.
  - Kind keeps the threads on one kind of mark, by its name (Highlight, Note, Stamp); Colour those on marks of one
    colour, by the colour's name; Pages those whose mark is on the pages from and to. A thread whose mark is gone has
    no kind, colour or page, so any of these leaves it out.
  - Each of Author, Kind and Colour lists only what the threads hold, and shows where it has two choices or more;
    Pages shows on a PDF of more than one page `(default)`.
  - Where the search or a filter narrows the list, it says how many it shows of how many, "3 of 12 comments", with
    a **Clear all** button beside it `(default)`.
  - **Clear all** (⌘8, or its button) puts Whose, Which, the four filters and the search back to all; the sort stays
    `(default)`.
- **Sort**: by page (default), author, date, kind, unread or colour. **Expand all** and **Collapse all** open and
  close every thread's replies.
  - Sort is a list beside the count: **Page** in page and place order; **Author** by the first comment's author,
    A to Z; **Date** by the latest comment, newest first; **Kind** and **Colour** by their names, A to Z `(default)`.
    Threads that tie keep page order; a thread whose mark is gone comes after those with one under Page, Kind and
    Colour.
  - A thread's reply count ("3 replies") opens and closes its replies under its first comment; **Expand all** opens
    every listed thread's and then reads **Collapse all**, shown where a listed thread has a reply `(default)`. What
    is open lasts while the panel is open `(default)`.
  - The filters, the search and the sort last while the panel closes and opens again, as the PDF stays open.
- **A tick** (⇧K): a person's own check mark on a thread, to keep track of what they have dealt with; it is theirs
  alone, never in the file, and is not resolving.
  - ⇧K on a selected card ticks it or takes the tick back; so does **Tick** on the card, a pressed button while
    ticked `(default)`. A ticked thread's panel row carries a tick beside its first comment.
  - A tick stays while the thread is resolved, reopened or replied to; it goes with the thread.
- **Marks without words** are listed under their own filter, so every mark is reachable from the panel.
  - **Which** reads All, Open, Resolved, Unread, Ticked and Marks without comments `(default)`: All, Open and
    Resolved list threads; Unread and Ticked the threads that are; Marks without comments every mark with no thread,
    by page and place, labelled by its anchor, a press going to it and choosing it.
  - **Unread** sorts the unread threads first, each part in page order.
- A press goes to the thread's mark; arrow keys move between threads; the keys of a selected thread are R reply, E
  resolve, J next, K previous, Escape to leave.
- The panel's menu: **Resolve all**, **Delete all** (an Editor's, asked first), **Import comments**, **Export
  comments** (all, or the selected threads), **Print with comments**, **Download a summary**.
  - **Download a summary** is two items, **Download a summary as PDF** and **Download a summary as text**; **Print
    with comments** opens Print with Marks set to "Document, marks and a comments summary" ([Summary](#summary))
    `(default)`.
  - The menu is a ⋮ button, "More comment actions", beside Which; it lists what the person may do, and is not shown
    where they may do none of it `(default)`.
  - **Resolve all** and **Delete all** act on the threads the panel lists, its filters and search applied, so a
    person narrows first to act on a part `(default)`.
  - **Resolve all**, for anyone who may comment, resolves every listed open thread at once, unasked; a thread only
    the file holds stays as the file has it. Offered where a listed thread is open and LiveDoc's `(default)`.
  - **Delete all**, an Editor's, asks first: "Delete 12 comment threads?", "They and their replies are deleted for
    everyone. Comments from the file stay.", **Delete** and **Cancel**. It deletes LiveDoc's part of every listed
    thread: a thread only the file holds stays, and one both hold keeps the file's comments, as the file keeps them
    `(default)`. Offered where a listed thread holds a comment of LiveDoc's.
  - Each is one change for everyone, never a step of anyone's undo, as a thread's every change is.

## Authors

- A comment made in LiveDoc is its account's or guest's: name, colour and picture from the server's own record, never
  from what a client sends.
- **A comment read from a file is never credited to a LiveDoc person.** It shows the name the file gives, a neutral
  avatar and the line "From the file"; it never borrows a person's picture or colour, never matches an account by
  name, and never reaches anyone's Inbox as theirs. A file can say any name wrote a comment.
- A reply made in LiveDoc on a thread that came with the file is a LiveDoc comment in that thread.
- A person's name on the comments they make is their display name; changing it changes later comments, as
  everywhere in LiveDoc.

## In the file

| LiveDoc                                   | Written to the file as                                                                  | Read from a file as                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| The anchor mark                           | The markup annotation itself, `NM` its LiveDoc id                                       | Any markup annotation with words or replies starts a thread               |
| The first comment                         | The mark's `Contents`, `T` (the author's name), `M` and `CreationDate`                  | The same                                                                  |
| A reply                                   | A text annotation with `IRT` to the mark and `RT` `R`                                   | The same; replies are ordered by date                                     |
| Resolved                                  | A state reply: `StateModel` `Review`, `State` `Completed`                               | `Completed` or `Accepted` reads as resolved                               |
| A review state                            | A state reply with that state, one for each state the thread was given                  | The same, each a state of the thread's history                            |
| A mention                                 | Its text, as written (`@Name`)                                                          | Plain text; never resolved to a person                                    |
| Formatting in a comment                   | The plain words in `Contents`, the rich form in the annotation's rich text entry        | Rich text read as LiveDoc's own inline formatting; anything else as plain |
| A reaction, an assignment, edits' history | A private entry of LiveDoc's own in the annotation, which other readers ignore and keep | Read back from that entry; absent in a file from elsewhere                |
| The author                                | A name. The file has no place for an account                                            | A name and no account ([Authors](#authors))                               |

- Threads are written as an addition, with the marks ([Saving](saving.md#addition-or-rewrite)).
- **Where the first comment goes** `(default)`: in the mark's `Contents` where the mark has no words of its own
  there and the same person made the mark and the comment (by key); otherwise, on a Text, a Callout or a stamp
  (whose `Contents` is its words), on a mark someone else made, and on any of the file's own marks (whose
  `Contents` the file wrote), it is written as the first reply. The mark's own `T`, `M` and `CreationDate` stay the
  mark's.
- **A reply** is written as Acrobat writes one `(default)`: a `Text` with `IRT` to the mark, `RT` `R`, `Name`
  `Comment`, flags Print, NoZoom and NoRotate (28), the mark's `Rect` and an empty appearance, so no reader draws it
  on the page; `NM` its comment's id, `Contents` its words, `T` its author's name, `CreationDate` its time and `M`
  its edit time, else its time. Replies are written in their order.
- **A resolved thread** is a state reply as Acrobat writes one `(default)`: a `Text` with `IRT` to the mark,
  `StateModel` `Review`, `State` `Completed`, hidden (flags 30), its `NM` the mark's id with `/resolved`, its `M`
  the thread's latest comment's time. It names no one: LiveDoc keeps no one as who resolved it. An open thread has
  none. It is written only for a thread resolved with no state kept.
- **Each state a thread was given** is a state reply as Acrobat writes one `(default)`: a `Text` with `IRT` to the
  mark, `RT` `R`, `Name` `Comment`, `StateModel` `Review`, `State` the state, hidden (flags 30), `NM` the mark's id
  with `/state/` and the state's id, `T` its giver's name, `CreationDate` and `M` its time; written in order, so a
  reader's latest is LiveDoc's latest.
- A thread whose mark is gone, or whose mark's page the file lacks, is not written; the bake counts it with the
  anchors lost (`[pdf] threads-written count=<n> replies=<n> lost=<n>`).
- A pop-up note other readers show for a mark is the mark's own `Popup`, written closed, for a LiveDoc mark with a
  thread: its `Rect` 180 by 120 points at the mark's top right, held inside the page `(default)`. A mark that has a
  `Popup` keeps it; a second is never written.
- **Each thing LiveDoc writes for a thread carries LiveDoc's private entry** `(default)`: a reply and a mark holding
  the first comment name the comment, a state reply names its thread's resolving or its state.
- **A bake over a file LiveDoc wrote writes each comment once** `(default)`: a file whose marks and threads were
  written by an earlier bake, and then became the stored file, is baked as the threads now are.
  - A reply already in the file, by its `NM`, is written over in place; a new one is added.
  - The first comment already in its mark's `Contents`, by the private entry, stays there, its words updated.
  - The state reply is added when resolved, written over while resolved, and removed when reopened.
  - A state's reply already in the file, by its `NM`, is written over in place; one whose state was let go past the
    cap is removed.
  - What LiveDoc wrote for a comment or a thread no longer there is removed, its words gone from the mark's
    `Contents`; a reply the file's own software wrote, without the private entry, is never removed.
- **A file's own threads are read once the file opens** `(default)`, from every page's annotations, no page drawn:
  - A markup annotation begins a thread where it has words in `Contents` (a Note's, a highlight's, a shape's), or
    where a reply answers it; a Text box's, a Callout's and a stamp's words are their own, never a comment.
  - A `Text` answering it with `RT` `R`, or with no `RT`, is a reply; replies are ordered by `CreationDate`, else `M`.
  - A comment with neither `CreationDate` nor `M` has no time: its card and its panel row show none, and it sorts
    last by date `(default)`.
  - Its latest state reply in the `Review` model resolves it where it says `Completed` or `Accepted`.
  - Each of its state replies in the `Review` model is a state of its history: the state, the file's `T` as its
    giver, its `CreationDate` else `M` as its time; a state no reader names (outside the five) is not read
    `(default)`.
  - Each comment read is "From the file": the file's `T` as its name, no key, never a person ([Authors](#authors)).
  - Counted once a file: `[pdf] threads-read count=<threads> replies=<replies> from-file=<comments>`; a file whose
    threads cannot be read shows none of them, never one made up, and says `[pdf] threads-read failed`.
- **A mark with a thread both in LiveDoc and in the file shows one thread** `(default)`: the file's comments, then
  LiveDoc's; whether it is resolved is LiveDoc's; its states are the file's and LiveDoc's, by time. What a bake wrote,
  with LiveDoc's private entry, is not read again
  while the room holds the thread; with no thread in the room (a downloaded file opened anew) it is the file's.
- **Replying to a thread only the file holds** begins LiveDoc's thread on the mark with the reply `(default)`. A
  file's comment is never edited, deleted or reacted to, and a thread only the file holds is never resolved, in its
  card `(default)`: they are the file's, kept as it wrote them.
- **A file's thread on a page not drawn yet** is listed in the panel by its page, "on page 3", until its page is
  read; a mark LiveDoc does not read as one keeps that label `(default)`.
- **Import comments** reads an FDF or XFDF file's annotations onto this PDF as marks and threads, each "From the
  file"; one whose page is absent is listed and skipped. **Export comments** writes every mark and thread as XFDF
  (or FDF), for another reader ([Importing and exporting](#importing-and-exporting)).
- "Send for review", review trackers and shared review servers are not built: a LiveDoc document is reviewed live,
  by sharing it ([Parity matrix](parity-matrix.md)).

## Importing and exporting

Comments travel between readers as XFDF (XML) and FDF (PDF syntax): the annotations alone, each naming its page, with
no pages of their own.

- The panel's menu holds them: **Import comments…**, an Editor's, and **Export comments as XFDF** and **Export
  comments as FDF**, an Editor's and a Participant's where the document's sharing lets them copy out `(default)`.

### Export comments

- It writes the listed threads, the panel's filters and search applied, as Resolve all acts on them; every mark
  without comments is written too where nothing narrows the list (Which reads All, no search or filter) `(default)`.
- What is written is what the bake writes ([In the file](#in-the-file)): each mark as its annotation, `NM` its id, its
  first comment in `Contents` or as the first reply, each reply with `IRT` to the mark, a resolved thread's state
  reply; the file's own threads as the file has them `(default)`.
- Each annotation names its page from 0, as both formats count; a mark whose page or thread whose mark is gone is
  not written `(default)`.
- The file is named as the document is, with `.xfdf` or `.fdf`, and names the PDF it is for (`f`, `/F`) by the
  document's name with `.pdf` `(default)`.
- Made in the browser that asks for it, from a bake of the open PDF; one that cannot be made says "The comments
  couldn't be exported." and nothing is downloaded `(default)`.

### Import comments

- An Editor chooses a `.xfdf` or `.fdf` file of at most `PDF_IMPORT_COMMENTS_MAX_BYTES`; the file is read in the
  browser, never sent anywhere as it is.
- XFDF is read as XML in its own namespace; FDF as PDF syntax, from its `%FDF-` header, by LiveDoc's own reader of
  that syntax, bounded as the engine bounds a PDF ([Security](security.md)) `(default)`.
- Each annotation is read as a file's mark is read ([Marks](marks.md#in-the-file)): a kind LiveDoc makes becomes a
  LiveDoc mark on that page, its words and replies its thread, every comment "From the file" with the file's `T` as
  its name and no key ([Authors](#authors)); its state replies are its states and resolve it as a file's do `(default)`.
  - Read through the engine itself: the annotations are written onto blank pages the size of this PDF's into a PDF
    held only in memory, which a second engine reads as it reads any file, so an import is bounded and judged as an
    opened file is `(default)`.
- Skipped, and counted: an annotation for a page this PDF does not have; a kind LiveDoc does not make (a
  sound, a file attachment); a mark already here by its `NM`, so importing one file twice adds nothing `(default)`.
  - A mark the file names by its object, or not at all, takes a name made from all the file says of it, the same
    each time `(default)`.
- An import is one change for everyone, as Resolve all is, never a step of anyone's undo `(default)`.
  - Its marks are LiveDoc's from then on: moved, restyled and deleted as any mark.
  - Its threads are the room's: replied to, resolved and reopened as LiveDoc's, deleted by Delete all or with their
    mark; each imported comment is kept as the file wrote it, never edited, deleted or reacted to.
- It says how it went: "12 comments imported.", "12 comments imported. 3 were for pages this PDF doesn't have.";
  one with nothing to import says "That file holds no comments LiveDoc can read." `(default)`.
  - It counts as readers do, every annotation a comment: each mark it adds and each reply in its thread; a state
    reply is none `(default)`.
  - One whose every comment is here already says "Those comments are here already." `(default)`.
  - A file past the cap says "That file is too large: comments files of up to 8 MB can be imported." `(default)`.

## When the mark goes

- Deleting a mark keeps its thread, marked "On deleted content", listed in the panel until resolved or deleted.
- Flattening a mark keeps its thread the same way, marked "On flattened content"
  ([Document tools](document-tools.md#flattening)).
- A thread whose page is deleted is kept with the page and returns if the delete is undone; in the panel it reads
  "On a deleted page".
- A thread whose text was edited in Editing stays on its mark; where the marked text is gone, the mark keeps its
  place on the page and the thread says "The text this was on has changed."
- A stored file replaced from outside carries threads where their anchors hold
  ([Saving](saving.md#when-the-stored-file-is-replaced)).

## Summary

**Download a summary** writes the threads by page, each with its anchor's text, authors, times and state, as a PDF or
`.txt`. **Print with comments** prints the pages with the summary after them
([Files, print and sync](files-print-and-sync.md#printing)).

- Which threads: the panel's menu writes the threads it lists, its filters and search applied, as Resolve all acts on
  them; File > Download and a print write every thread `(default)`. Marks without comments are never in it.
- It opens with the document's name, "Comments on Q3 report", and the count, "12 comment threads" `(default)`.
- Then a heading for each page that has a thread, "Page 3" ("Page 3 (iv)" where the file labels it), in page
  order; threads whose mark is gone come last under "On deleted content" `(default)`.
- Each thread, in the panel's page order: its mark's kind and anchor, "Highlight on 'quarterly results'" with the
  whole text the mark covers, "Rectangle" for an area, "Note" for a point, "Comment" where the mark is gone or not
  read yet; and its state, Open or Resolved `(default)`.
- Under it each comment, oldest first: its author and time, "Kim · 12 Nov 2026, 14:02", then its words.
  - A file's author reads "Kim (from the file)", a nameless one "From the file"; a comment the file gives no date
    shows no time.
  - Times are in the downloader's own language and time zone `(default)`.
- The `.txt` is UTF-8 with Unix line ends: headings on their own lines, a blank line between threads, each comment's
  words indented by four spaces, line for line as written `(default)`.
- The PDF is A4 portrait with margins of 56 points, set in the mark faces at 11 point, headings bold `(default)`.
  - Noto Sans for Latin and each other script in its own face, as a mark's words are
    ([Marks](marks.md#words-in-every-script)).
  - Lines wrap at spaces; a word longer than a line is broken; a page heading never ends a sheet alone.
  - It is tagged, each page heading a bookmark, titled as its first line, and written by LiveDoc's one PDF writer
    ([Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf)).
- It is named as the document is, with " comments" and `.pdf` or `.txt`: "Q3 report comments.pdf" `(default)`.
- It is offered where there is a thread to write: the panel's items are dimmed with none listed, File > Download's
  with none in the PDF `(default)`.
- It is a copy out: offered to every level, and to a Viewer or Participant only where the document's sharing lets
  them copy out ([Copy out](../013-workspace/copy-out.md)).
- Made in the browser that asks for it, from the threads it holds; a summary that cannot be made says "The comments
  summary couldn't be made." and nothing is downloaded `(default)`.

## Notifications

As every kind's: a mention, a reply on a thread a person is in and an assignment reach the Inbox, and email where the
host has it configured and the person asked for it
([Profile and email notifications](../014-identity/profile-and-email-notifications.md)). Nothing is sent to someone
who cannot open the document.

- **Once a comment is added** (a thread begun, a Note's first comment, a reply), the people it mentions are emailed,
  as a text document's are ([Mentions](../034-text-documents/review.md#mentions)); an edit emails nobody.
- **Once a comment assigns its thread**, the assignee is emailed as an assigned action's
  ([Assigning](../034-text-documents/review.md#assigning)).
- **The Inbox**: the room pushes each thread to the collaboration index with anchor `mark`, its assigned comment as
  an action, open while the thread is, done once it is resolved
  ([Inbox §2.7](../013-workspace/inbox.md#27-text-document-and-pdf-threads)). A Viewer gets these rows, as a Viewer
  reads the threads. A PDF in This Browser has no room, so none of its threads reach the Inbox.
- **Opening a row** goes to its thread as a press in the comments panel does; a thread the PDF no longer holds says
  "This comment is gone" ([Inbox §1.8](../013-workspace/inbox.md#18-opening-a-row)). The Inbox offers Open alone:
  a PDF's thread is answered and resolved in the PDF.

## Limits

| Constant                        | Value     | Why                                                                        |
| ------------------------------- | --------- | -------------------------------------------------------------------------- |
| `PDF_THREAD_MAX_COMMENTS`       | 500       | `(default)` Comments in one thread; a longer one is closed for new replies |
| `PDF_THREAD_MAX_STATES`         | 100       | `(default)` States one thread keeps; one more lets the oldest go           |
| `PDF_IMPORT_COMMENTS_MAX_BYTES` | 8,000,000 | `(default)` An FDF or XFDF file; the api's body cap                        |
| `PDF_IMPORT_COMMENTS_MAX`       | 10,000    | `(default)` Annotations one import reads; the rest are counted as skipped  |
| `PDF_FDF_MAX_DEPTH`             | 32        | `(default)` Arrays and dictionaries one inside another in an FDF file      |
| `PDF_FDF_MAX_OBJECTS`           | 30,000    | `(default)` Objects in an FDF file: an annotation and its pop-up each      |
| `PDF_FDF_MAX_STRING_BYTES`      | 1,000,000 | `(default)` One string in an FDF file                                      |
| `PDF_READING_DOCUMENTS_MAX`     | 50        | `(default)` PDFs whose read state and ticks one browser keeps              |

A comment's own length is LiveDoc's comments' limit.

## Share roles

| Role            | Comments                                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Editor**      | All: add, reply, resolve, reopen, give a state, react, mention, assign; delete anyone's; import, export; resolve all |
| **Participant** | Add, reply, resolve, reopen, give a state, react, mention, assign; edit and delete their own; export                 |
| **Viewer**      | Read threads and the panel; no composer                                                                              |

## Keyboard and accessibility

- A thread is a group named by its anchor label; each comment an article with its author and time; the composer a
  labelled text field; new replies are announced politely while the thread is open.
- Everything the margin does, the panel does too, by keyboard.
- "From the file" is text, not only a neutral avatar.

## Telemetry and observability

- `Comment · Added · Pdf`, `Comment · Resolved · Pdf`, `Comment · Unresolved · Pdf`; `Comment · Mentioned` untyped, as
  every kind's mention email counts it; `Action · Created · PdfComment` for a comment that assigns its thread; `Pdf · Imported · Comments`, `Pdf · Exported · <Comments|CommentsSummary>`.
  The panel: `Comment · Searched · Pdf` as a search first holds words, `Comment · Changed ·
PdfFilter.<Author|Kind|Colour|Pages>` as a filter is set, `Comment · Changed · PdfSort.<Page|Author|Date|Kind|Unread|Colour>`
  and `Comment · Cleared · PdfFilters` `(default)`; `Comment · Resolved · PdfAll`, `Comment · Deleted · PdfAll`, `Comment · Toggled · PdfTick.<On|Off>` and
  `Comment · Changed · PdfUnread` (Mark as unread) and `Comment · Changed · PdfState.<Accepted|Rejected|Cancelled|Completed|None>`
  (a state given from the thread's menu) `(default)`.
  Never a comment's words or an author's name.
- Fingerprints: `[pdf] threads-read count=<n> replies=<n> from-file=<n>`, `[pdf] comments-imported count=<n>
skipped=<n>`, `[pdf] comments-import-refused reason=<format|size|empty>`,
  `[pdf] comments-exported as=<xfdf|fdf> count=<n>`, `[pdf] comments-export-failed`, `[pdf] thread-begun`,
  `[pdf] thread-replied`, `[pdf] thread-resolved`, `[pdf] thread-state mark=<id> state=<state> done=<bool>`,
  `[pdf] comment-edited`,
  `[pdf] comment-deleted`, `[pdf] comment-reacted`, `[pdf] thread-refused`, `[pdf] thread-draft-opened`,
  `[pdf] thread-gone-to`, `[pdf] thread-arrived mark=<id> found=<bool>`, `[pdf] threads-resolved-all count=<n>`,
  `[pdf] threads-deleted-all count=<n>`, `[pdf] thread-ticked mark=<id> on=<bool>`,
  `[pdf] thread-marked-unread mark=<id>`, `[pdf] reading-not-kept`.

## Errors

| When                                 | A person sees                                                           |
| ------------------------------------ | ----------------------------------------------------------------------- |
| An import's file is not FDF or XFDF  | "That file holds no comments LiveDoc can read."                         |
| An import names pages this PDF lacks | "12 comments imported. 3 were for pages this PDF doesn't have."         |
| An import's file is past the cap     | "That file is too large: comments files of up to 8 MB can be imported." |
| An import's comments are here        | "Those comments are here already."                                      |
| An export cannot be made             | "The comments couldn't be exported."                                    |
| A thread is full                     | "This thread is full. Start a new comment."                             |
| A comment cannot be sent             | It stays in the composer: "Not sent. Try again."                        |
