# Explorer designs

An **Explorer design** is a complete way to draw the Explorer page: its frame, its landing, how it lists documents and
how it moves.
There are five: **Split**, which everyone gets, **Classic** ([Explorer structure](explorer-structure.md)),
**Daybook**, **Index** and **Lightbox**.
They share one state, one set of routes and one set of actions; only the drawing differs.

## Why four

A person who looks for a document remembers one of four things about it.
Each design makes one of them the fastest way in, and keeps the other three one step away.

| Design   | What is remembered  | How it is found                                                       |
| -------- | ------------------- | --------------------------------------------------------------------- |
| Daybook  | When it was touched | One stream of days, and a ribbon of the year to jump along            |
| Split    | Where it was put    | The folders in a menu, one list, and the chosen document large beside |
| Index    | What it is called   | A field that always listens, over one dense table that answers        |
| Lightbox | What it looked like | A wall of pictures, one slider for their size, one line that names it |

## Choosing one

- **Split** is the design until a person picks another (Webber, 2026-12-25: Split for everyone, Classic stays a choice).
- A person who picked a design keeps it: the default only draws for a browser that never picked.
- `?design=<name>` on any Explorer address picks a design for this browser and leaves the address.
- The choice is kept in this browser (`livedoc:v2:explorer-design`), never in the synced preferences (default).
- Every design offers all five, so nobody is stuck in one; the pick redraws the page in place.
  - Under **Design** in a drawn design's More menu.
  - Behind the **Design** button in Classic's bottom bar (default).
  - The list opens with Split, then Classic, then the others.
- **Split's code comes with the page.** Every other design's loads for the person who uses it, asked for as the page
  starts.
- A workspace frame ([Workbench embeds](workbench-embeds.md)) always draws Classic (default), and offers no designs.
- A page that sends its visitor on does so in every design: `/explorer` itself, a retired address
  ([Explorer filters](explorer-filters.md)), and Invites for someone signed out.

## Shared rules

These hold in Daybook, Split, Index and Lightbox alike.

### Whose work it is

- **What an agent does for a person is that person's work.**
  An edit through the MCP server, the CLI or a token moves the document to the top of the person's lists as their own
  edit does, reads **You**, and carries no mark.
- **A document a tool made for a person is marked Generated**: the AI assistant, the MCP server or the CLI
  (`source` of `ai`, `mcp` or `cli`) (default for the CLI).
- A file the CLI only mirrors from a linked folder, or a notebook it imports, is the person's own and is not Generated.
- The mark is a sparkle, with the word **Generated** wherever there is room for words.
- The mark says who made it, for good: editing it by hand never takes the mark away.
- **The origin switch** splits every list of documents in one press: **All**, **By You**, **Generated**, **Others**.
  Each names its count, and an origin with nothing in it is dimmed, never hidden.
- By You is a document the person owns, in Documents, a team or this browser, that no tool made.
- Generated is a document the person owns that a tool made.
- Others is a document someone else owns, shared or in a team, whether or not a tool made it.
- The switch is a view of the list, so it never leaves the place; it stays as the person moves between places.

### One list, not three

- A design has no separate Jump Back In, Recent and Recent Activity.
  Its landing is every document the person can open, newest change first, whoever or whatever changed it.
- What other people did in the last 14 days is said on the document's own row, under its name.
- The documents used most sit first where a design has room for them, under **At Hand**.

### The bar

- Report a Bug stands beside the account in every design's bar, never in More
  ([Report a Bug entries](../004-interface-design/report-a-bug-entries.md#beside-the-account)).
- On a phone the logo is the mark alone, so the bar's controls keep to one line at 390 px.

### Marks

- A row says only what differs from the usual.
  A private document in Documents says nothing about its access; a shared one, a team's and one in This Browser do.
- A document's kind shows as its picture.
- Every row carries the document menu (`⋯`, right-click, Shift+F10), the star and the tags as in Classic.
- A right-click beside the rows opens the place's own menu, with New Folder ([Folders](folders.md)).

### Peek

- **Space** on a document opens a large picture of it with its facts, without leaving the list.
- Arrows move to the next document while it is open, Enter opens the document, Escape or Space closes it.
- Peek is a dialog named by the document; focus returns to the document it came from, or the one arrowed to.
- Every move of the focus lands on a document's name, never on its picture, which assistive technology is not told of.

### Selecting, dragging, dropping

- Selection, its bar and its keys are the Explorer's ([Selection](explorer-selection.md)), except that Space peeks and
  **X** selects.
- In Split a press shows a document and ticks nothing. The first check box pressed is ticked at once, and one ticked
  while another document is shown takes that one along.
- The bar docks over the list, so nothing moves for it.
- On a phone no check box waits on a row: **Select** in the document's menu begins a selection.
- In a design with no places on screen, picking up a document raises the **drop shelf** from the bottom edge:
  Documents, the folders and teams, and the Trash.
- Files from the computer drop as in Classic ([File drop](explorer-file-drop.md)).

### Moving

- Going to a place inside a design never waits for the network: the page changes in the same frame as the press.
  Once a newer build is live it loads the page instead ([Stale builds](../016-platform/stale-builds.md)).
- The address, Back, Forward and the title follow ([Folders: routes](folders.md#explorer-routes)).
- Motion shows where something went, inside the budget ([Motion](../004-interface-design/motion.md)).
  Each design has one move of its own; everything else is a short fade.
- Reduced motion keeps every state change and drops every movement.

### A team

A team opens on its folders and documents, listed as the design lists any place.
**Members and Settings** opens the team's own page, and **Documents** leads back.

### Pages with no list of documents

Inbox, Timeline, Tags, Image Gallery, Themes, Shape Libraries, Trash, Invites and a team's own page are Classic's panes,
drawn in the design's frame and palette.

### Palettes

A design may retarget the neutral and accent ramps, never single colours in a component.
The ramp lives on the document root while the design is drawn, so menus and dialogs wear it, and leaves with it.
Every ramp keeps the theme's rules ([Theme](../004-interface-design/color-scheme.md)): text at 4.5:1, solid fills under
white text at 4.5:1, marks at 3:1, in light and dark.

| Design   | Ground            | Accent                                  |
| -------- | ----------------- | --------------------------------------- |
| Daybook  | Sage paper        | Pine, with a marigold mark for today    |
| Split    | LiveDoc's slate   | LiveDoc's sky, Steel in dark            |
| Index    | White paper       | Ink, with a marker's yellow for matches |
| Lightbox | Photographic grey | Grease-pencil orange                    |

### Text size

- A row, a caption and the room kept for rows not drawn yet grow with the reader's text: nothing overlaps at 200 %.

### Everyone else

- The Explorer is the person's own page: no share role reaches it.
  What a row offers follows the person's role on that document, as in Classic ([Share roles](share-roles.md)).
  An Editor, Participant or Viewer of a shared document gets no New Folder from it: Shared With Me is no place.
- A person with nothing yet sees the welcome ([Explorer Home](explorer-home.md#first-run)) in the design's frame.
- A failed read says so and offers **Try Again**; it never reads as an empty workspace.

## Daybook

One stream of days.

- **Frame.** A top bar: the mark, Daybook, Folders, Shared, Inbox with its count, Library, then search, New, More and
  the account. On a phone the places sit in a bar along the bottom edge.
- **Landing.** The date as the title, the origin switch at its end, At Hand (six pictures), then the stream.
- **The margin** names each group beside its rows: a day for the last two weeks, then a week, then a month.
- **A row** is a picture, the name, one quiet line (where it lives, who else did what) and the time.
- **The year ribbon** stands at the right on a wide screen: one bar a week for a year, longer for more documents, solid
  for work by hand and pale for generated.
  Pressing a week goes to it; a bracket follows the part of the stream on screen.
- **Folders** is a contents page: each space, its folders and their subfolders with their counts, then the documents
  not in a folder.
- Words in the search order the list by match, so it stands under **Best matches** and not under days.
- **Its move**: the bracket glides along the ribbon as the days pass.

## Split

One list that stays put, and the chosen document large beside it; nothing scrolls but the list and the preview.

- **Frame.** A bar across the top with the mark, search, New Diagram, More and the account; the menu at the left;
  then the list; then the preview (Webber, 2026-12-25).
- **The menu** is short, so the person's own folders have the room (Webber, 2026-12-24).
  - At its top: Home, Inbox with its count, Shared With Me.
  - In the middle, scrolling by itself: **Documents** and each team, collapsed until opened, their folders under them.
  - At its foot: Library and Trash.
  - Invites shows while one is pending, New Team while there is no team (after that it is in More), and This Browser
    while it holds a document.
  - A chevron stands at the end of its row, so every icon starts at one edge.
- **Nothing opens beside what is there.** A folder, in the menu or in the list, takes the list's place (Webber,
  2026-12-25: "not the way more columns open from folders").
  - The path stands at the head of the list, each step a way back.
  - A folder lists its folders first, each with how much it holds and its latest change; then its documents,
    newest first.
- **Library** opens on Favourites, with its places on one line over the page: Favourites, Tags, Timeline, Image Gallery,
  Themes and Shape Libraries.
- **Home** is the quick view: the documents used most on one line of pictures, over the ones touched last.
  - Touched last counts a change by anyone, an agent among them, and the person's own opens.
  - Most used is the use days of [Jump Back In](explorer-home.md#jump-back-in).
  - A picture there opens its document: it is the preview already.
- **A press selects** a document and shows it in the preview; a double press, Enter or the picture opens it.
  On touch a press opens it.
- **A place opens on its first document**, so the preview is never empty while there is one to show.
  A place that holds only folders says there what it holds.
- **The preview shows a document in the frame it is chosen**: its small picture from the list first, then the large one
  ([Pictures](../006-document/document-snapshots.md#pictures)). Choosing one redraws two rows, never the list.
- **The preview** holds the picture, the name, where it is, when it changed and by whom, when it was made and how, what
  is in it, its tags and what happened lately.
- **The origin switch** stands over every list.
- **Keys**: up and down in the list, right into a folder or to the preview, left to the folder above, a letter to the
  next name that starts with it.
  - The focus follows: to the first row of a folder opened, and back to the folder that was left.
  - From the top of a space, left goes to the menu.
- On a phone there is the list alone, and the menu is a drawer.
- Without room for the preview (under 1024 px) a press opens the document.
- **Its move**: the selection glides from row to row.

## Index

A field that always listens.

- **Frame.** The field across the top, larger than anything else; the origin switch under it; places and filters with
  counts at the left; the table; and, on a wide screen, the preview.
- **Typing goes to the field from anywhere on the page.** The field keeps the caret while arrows move the active row.
- Enter opens the active row, Shift+Enter peeks it, Escape clears the field.
- **The table** holds the picture, the name, the place, who made it and when it changed; each column sorts.
- **Filters** show only values the list holds, each with its count; pressing one writes its token
  ([Explorer filters](explorer-filters.md)).
- **Nothing found** offers a new document with the typed name, and the way to clear what narrows the list.
- **Its move**: a matched word is swept with a marker, and rows that stay glide to their new place.

## Lightbox

A wall of pictures.

- **Frame.** One toolbar: the mark, the place, the origin switch, search, New, More and the account.
  The place opens the list of places.
- **The wall** runs edge to edge and unbroken, newest first; the day, week or month is written over the first picture it
  holds, as on the edge of a contact sheet.
- **The size slider** stands at the end of the readout, on a phone in the toolbar.
  It has five steps, from a contact sheet with no names to two pictures across.
  Ctrl or Cmd with the wheel, and `+` and `-`, move it; the step is kept in this browser.
- **The readout** is one line at the bottom edge: how many documents there are, and the name, place, change and maker of
  the one under the pointer or the focus.
- **A folder** is a stack of its latest pictures at the head of the wall; it fans under the pointer.
- **A selected picture** wears a grease-pencil ring.
- **Its move**: one slider resizes the whole wall, each picture gliding to its new place.

## Telemetry

- `Explorer / Selected / Design.<Name>` when a design is picked.
- `Explorer / Selected / Origin.<Name>` when the origin switch moves.
- `Explorer / Opened / Peek` when a document is peeked.
- `Explorer / Used / PlaceMenuNewFolder` when the place's own menu makes a folder, beside the folder's `Folder / Created`.
- `Explorer / Selected / RibbonWeek`, `Explorer / Changed / WallSize` and `Explorer / Used / DropShelf` for the moves
  only one design has.

## Constants

The code holds each number beside its use: the groups' reach, the ribbon's weeks, the wall's steps, the columns' widths.
