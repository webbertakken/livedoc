# Organising pages

**Status: built.** Built: the page order as a rank a page, shown and baked in it, and moving
pages by a thumbnail's drag and by Pages > Move to…, each one undo step, live for everyone, the view kept on its page;
deleting the page in view by Pages > Delete, ⌘⇧D or Delete on its thumbnail, asked first where bookmarks or links point
to it, its marks and threads kept for an undo, and its content gone from the baked file; rotating the page in view in
the file by Pages > Rotate, shown and baked turned; duplicating the page in view by Pages > Duplicate or a thumbnail's ⌥
drop; inserting a blank page by Pages > Insert ▸ Blank page or ⌘⌥B; inserting pages of a PDF file by Pages > Insert ▸
From a PDF…, and of a PDF document, a canvas tab or a spreadsheet by Insert ▸ From a LiveDoc document…, their bookmarks
a branch under one named for the file where Include bookmarks is ticked; inserting a copied picture or copied text by
Insert ▸ From the clipboard; cutting, copying, pasting and dragging pages on the thumbnails, within a PDF document and
between two in this browser; reversing every page's order by Pages > Reverse order; the organise view, its selection and
its toolbar, the Pages menu taking the selection, and the Thumbnails panel widened into it; cropping by Pages > Crop…
and the organise view's Crop: margins, Remove white margins, Reset and Advanced's boxes, shown and baked; the Crop tool;
Resize, the content kept at its size and centred, or scaled to fit with all that is on it; Extract, as one PDF document or one a page; Split by number of pages,
top-level bookmarks, file size and after pages; Combine files, of this PDF, PDF files from the computer, and other PDF
documents, canvas tabs and spreadsheets added as LiveDoc documents; Page labels, their ranges kept to their places as
pages move, shown in the thumbnails, the page field and Print's Pages, and written in the bake; Replace, by pages of a
PDF file, of a LiveDoc document or a picture, shown and baked. A text document joins Combine files
as the PDF copy kept of it first (Webber, 2026-12-22).

Changing which PDF pages a [PDF document](pdf-document.md) has and how they lie: inserting, deleting, moving,
duplicating, rotating, cropping, resizing, replacing, splitting, extracting, merging and labelling. It is Editing's
([Editing modes](editing-modes.md)), an Editor's. Every page operation is one undo step, live for everyone, and safe
beside someone marking a page that moves. The research is
[The live model](../../research/pdf-documents/live-model.md).

## The organise view

Pages > Organise pages (or the Thumbnails panel widened) fills the pages' place with a grid of thumbnails; Organise
pages in Editing's toolbar is pressed while it is open, and a second press of either leaves it `(default)`:

- Each thumbnail shows its page number and label, its size where sizes differ, and the colours of people on it.
- **The grid** holds every page in the live order, left to right and row by row, each fitted upright into a square
  box of the grid's size and captioned as a thumbnail is ([Reading surface](reading-surface.md#thumbnails)). A page
  of another size than the first page, either way up, adds its size as shown, in whole millimetres ("210 × 297 mm")
  `(default)`.
- **Select** by a press; ⇧ a range, ⌘ another; a drag from empty space a box; ⌘A all. A field takes a range typed
  ("1-3, 8, odd, even, landscape").
- A press selects its page alone; ⇧ and a press selects the run from the page pressed last to it; ⌘ and a press adds
  its page or takes it away. A box selects every page it touches, added to the selection where ⇧ or ⌘ is held.
- **Select pages**, the field, takes numbers and runs ("1-3"), `odd`, `even`, `landscape` and `portrait` (a page
  as shown, square counted portrait), joined by commas; Enter selects those pages and no others `(default)`.
- **The selection** is one person's, held by page name: a selected page stays selected wherever it moves, and a
  page deleted leaves it. Opening the organise view selects the page in view; leaving it lets the selection go
  `(default)`.
- **A toolbar for the selection**: Insert, Delete, Extract, Replace, Duplicate, Rotate left, Rotate right, Crop,
  Resize, More (Split, Page labels, Reverse order).
- The toolbar opens with how many pages are selected ("3 of 14 pages selected", "No pages selected"); an operation
  joins it once it is built, Insert is a menu of Blank page, From a PDF…, From a LiveDoc document… and From the
  clipboard, and More holds Move to… besides `(default)`. Every operation but Insert is dimmed while no page is selected.
- **While the organise view is open, the Pages menu and its keys take the selection**: Delete, Duplicate, Move to…,
  Reverse order and Rotate act on the selected pages, in their order; Insert's Blank page asks beside the last page
  selected `(default)`. Outside it they take the page in view, as each section below says.
- **Drag** a selected page to a gap, shown by a line, to move every selected page there; a page not selected is
  selected alone as its drag starts `(default)`; ⌥ held as it drops duplicates instead.
- **Zoom** of the grid by its own slider; a double press opens the page in the reading view; Escape or **Done**
  leaves the organise view.
- The slider, "Thumbnail size", runs from `PDF_ORGANISE_MIN_BOX_PX` to `PDF_ORGANISE_MAX_BOX_PX` and is kept while
  the tab is open `(default)`. Leaving puts the reading view on the page it was on, or the page opened; leaving
  Editing leaves the organise view too `(default)`.
- The Thumbnails panel does the same on a narrow column: drag to reorder, the page menu for the rest.
- **The Thumbnails panel widened** `(default)`: in Editing, where the organise view is offered, the panel has a
  widening edge ([Office shell](../004-interface-design/office-shell.md#side-panels)), "Widen Thumbnails into Organise
  pages"; dragged right, it opens the organise view as Pages > Organise pages does. The panel stays open beside it, so
  leaving the organise view shows it as it was.

## Moving and duplicating

- **Drag** selected pages to a gap, shown by a line; ⌥ while dropping duplicates instead; ⌘X and ⌘V move, ⌘C and ⌘V
  copy, within a PDF document and between two open in LiveDoc.
- **Duplicate** (Pages > Duplicate) copies the selected pages, or the page in view where none is selected `(default)`,
  and puts the copies straight after the last of them; the view goes to the first copy `(default)`.
- **Cut, copy and paste** on the thumbnails `(default)`: ⌘X or ⌘C on a page's thumbnail holds that page, said
  politely ("Page 3 cut. ⌘V on a page puts it after that page."); ⌘V on a page's thumbnail puts what is held after
  that page: a cut moves it, a copy duplicates it there. What is held stays until the next cut or copy, in any tab of
  this browser, or until the account that holds it leaves the browser `(default)`; a cut is held once, so a second ⌘V says "Cut a page or copy one first." A page held that
  has since been deleted is left out of the paste; where none is left, the paste says so too.
- **Between two PDF documents** `(default)`: ⌘V on a page of another PDF document, in this browser, puts copies of
  the pages held after it, as Insert ▸ From a LiveDoc document… puts a document's pages: read from the document they
  came from as it is stored and changed now, in its order, each with its marks, fields and links. The pages are kept
  as a blob of this document, as an inserted file is, and inserted as one undo step, said as Insert says it ("2 pages
  inserted after page 3."). Another PDF tab of the same LiveDoc document counts as another PDF document.
- **A cut pasted in another PDF document moves the pages** `(default)`: once they are inserted, the document they
  came from deletes them, as Delete deletes them, asked first where Delete asks, one undo step there. It does so where
  it is open in this browser; where it is not, the pages stay there too, and the paste says "Contract isn't open,
  so its pages stay there too.".
- **Dragging between two PDF documents** `(default)`: a thumbnail, or the organise view's selection, dragged from one
  PDF document onto the thumbnails or the grid of another, open in another window of this browser, shows its gap by a
  line there; the drop moves the pages, as a cut pasted there moves them, and ⌥ held as it drops copies them, as
  within a document. A drag from a document that lets nobody copy out is refused as its paste is.
- A paste from another PDF document is refused, and says why `(default)`: where that document lets nobody copy out
  ([Copy out](../013-workspace/copy-out.md)), "Contract's pages can't be copied out of it."; where its stored file asks
  a password, "Contract is protected. Insert its pages from Insert, which asks its password." (Insert ▸ From a LiveDoc
  document… asks it); where it cannot be read, "Contract couldn't be read.". While its pages are read, a second ⌘V
  waits for the first.
- **Reverse order** reverses the selection, or all pages where none is selected `(default)`: Pages > Reverse order.
- A page moved keeps everything on it: its marks, threads, fields, links and the bookmarks that point at it.
- A page duplicated copies its content and marks; its field copies take new names ("name#2"), since two fields of one
  name would be one field; its threads are not copied.
- What a copy holds `(default)`: the page's content, its turn and its boxes, and its marks and links, the file's and those made
  here, each a mark of its own; the edits to its text boxes, pictures and shapes, and the boxes grouped by hand; the
  words recognised on it. It holds none of the comments on its marks and no replies; no field values filled here,
  the field copies holding the file's own; no named place; no signature field, signed or not; and no place in the
  file's structure, so a copy in a tagged file is untagged
  ([Accessibility](accessibility.md#what-a-written-file-keeps)).
- The field copies of one duplicate all take one number, the next not yet taken by a copy in the document: the first
  duplicate's fields read "name#2", the next "name#3" `(default)`. Where a name so made is already a field's, the copy
  reads "name#2-2", and so on.
- Duplicates and pastes that would pass `PDF_MAX_PAGES` are refused whole: "A PDF holds at most 100,000 pages."

## Inserting

| Insert                      | Does                                                                                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Blank page**              | A page of the size of the one before it, as shown, where chosen: before or after the page in view, at the start, at the end; at the start, the first page's size |
| **From a PDF**              | A file chosen or dropped: all its pages or a range, where chosen                                                                                                 |
| **From a LiveDoc document** | Another PDF document's pages; or a spreadsheet or a canvas tab, written as PDF first                                                                             |
| **From the clipboard**      | A copied picture becomes a page fitted to it; copied text becomes pages of that text in the default font                                                         |

- Pages > Insert ▸ Blank page, or ⌘⌥B, asks where `(default)`: "Insert a blank page", with **After page 3**
  (chosen first), **Before page 3**, **At the start** and **At the end**, and **Insert** and **Cancel**. The insert
  is one undo step, said politely ("Blank page inserted after page 3."), and the view goes to the new page.
- Pages > Insert ▸ From a PDF…, or Insert ▸ From a PDF… in the organise view's toolbar, opens "Insert pages from a PDF"
  `(default)`: **Choose a PDF…**, the computer's file chooser for one PDF, and the words "Or drop a PDF here."; a PDF
  dropped on the dialog is taken as one chosen. Once read, the file's row shows its name and its pages ("Scan, 14
  pages"), and the button reads **Choose another PDF…**; **Pages**, a range as Print takes ("1-3, 8"), empty for every
  page and showing "All"; **Where**, as a blank page's, beside the page in view, or the last page selected in the
  organise view; and **Insert** and **Cancel**.
- Insert is dimmed until a file is read, and while it waits for its password `(default)`. A range's pages come in
  their own order, each once; a range that is none is said under its field, as Print says it, and Insert refuses
  until it is put right.
- A protected file asks in its row as Combine files asks `(default)`: "Protected. Enter its password to insert it.",
  a password field and **Unlock**, a wrong one "That password didn't open Scan."; a file that asks not to have its
  pages organised asks its permissions password: "This PDF asks not to have its pages organised. Enter its permissions
  password to insert it.", a wrong one "That password didn't lift Scan's limits.". The file is kept with its
  protection lifted, so the password is used once and kept nowhere.
- While the file is read, Choose a PDF… reads "Reading…"; while it is kept, Insert reads "Inserting…" and the dialog
  waits `(default)`. The insert is one undo step, said politely ("3 pages inserted after page 3.", "14 pages inserted
  at the end."), and the view goes to the first new page.
- The file is a blob of the document, kept once however often it is inserted; each page inserted is an entry naming
  it and the page's place in it ([Live editing and storage](live-editing-and-storage.md#the-layout)). All the pages of
  one insert take one copy number, the next not yet taken, as a duplicate's do `(default)`.
- From a PDF is offered where the deployment keeps files `(default)`: a document in This Browser keeps it there.
- Pages > Insert ▸ From a LiveDoc document… opens "Insert pages from a LiveDoc document" on the person's own
  documents, as Combine files' Add a LiveDoc document… lists them, this one left out, with **Back**, which closes the
  dialog where no document was chosen yet `(default)`. A press on a document reads its tabs and writes the one chosen
  as PDF, as Combine files does: another PDF document as its bake, a canvas tab as Download as PDF writes it, a
  spreadsheet every sheet at once. Where none of its tabs may be inserted: "Nothing in this document can be inserted.". Once written, the dialog shows its row as From a PDF… does, named as Combine files
  names it ("Roadmap, 3 pages"), with **Choose another document…**, Pages, Where, **Insert** and **Cancel**; Insert
  keeps the PDF written as From a PDF… keeps a file, and inserts its pages so.
- A PDF document whose stored file is protected asks its password in the row, and is baked once it is given; one
  that cannot be read or written says so by its name, as Combine files says it `(default)`. While a document is read
  and written, the dialog reads "Reading…" and waits. A text document is
  pointed to its PDF copy, as Combine files points it.
- Pages > Insert ▸ From the clipboard, or Insert ▸ From the clipboard in the organise view's toolbar, asks where as a
  blank page does `(default)`: "Insert from the clipboard", with the same four places, and **Insert** and **Cancel**.
  Insert reads the clipboard then, the browser asking leave where it asks for it.
- **A picture is taken before text** `(default)`: where the clipboard holds both, the picture is inserted.
- **A picture** becomes one page of its own size `(default)`: a pixel is three quarters of a point (96 pixels an inch),
  each side kept within `PDF_MIN_PAGE_POINTS` and `PDF_MAX_PAGE_POINTS`, and the picture fills the page as a
  replaced page's picture fills it. It is read as Add picture reads one ([Objects](objects.md#pictures)) and kept as
  a blob of the document. One past `PDF_PICTURE_MAX_BYTES` is drawn smaller to fit without asking, and the insert
  says so ("Picture inserted after page 3, drawn smaller to fit.") `(default)`.
- **Text** becomes pages of the size a blank page takes there `(default)`, each holding one added text box
  ([Editing text](editing-text.md#boxes-as-objects)) in the person's Default font at `PDF_TEXT_BOX_NEW_SIZE_PT`,
  `PDF_CLIPBOARD_TEXT_MARGIN_PT` in from every side, or an eighth of the page's shorter side where that is less. The
  text is broken into lines as a box lays it out, and into pages of as many lines as fit between the margins, at least
  one a page; each page's box is edited as any added box is.
- **What text keeps** `(default)`: its line endings read as line breaks; tabs stay; other control characters, and the
  blank lines and spaces at its start and end, are left out. A LiveDoc copy of objects, marks or text boxes
  (`livedoc.pdf-content`) is no text to insert. Text past `PDF_CLIPBOARD_TEXT_MAX_CHARS` is refused whole.
- The insert is one undo step, its picture or its boxes with its pages, said politely ("Picture inserted after page
  3.", "4 pages of text inserted at the end."), and the view goes to the first new page.
- Inserted pages bring their own marks, fields (renamed where a name clashes), links, and their bookmarks as a branch
  under a bookmark named for the file, where **Include bookmarks** is ticked.
- **Include bookmarks** `(default)`: a checkbox under Where in Insert pages from a PDF and from a LiveDoc document,
  ticked as the dialog opens. Ticked, one new bookmark is put last among the top-level bookmarks, titled with the
  file's name as its row names it ("Scan"), leading to the first page inserted, open, and holding the file's own
  bookmarks as Combine files holds them: those leading to pages not inserted left out as an extract leaves them. A
  file with no bookmarks brings none, and no bookmark is made for it. Unticked, its bookmarks stay behind.
- The new bookmark is the first inserted page's: undoing the insert takes it away, and deleting that page leaves it
  going nowhere, as any bookmark to a deleted page. Pages pasted or dragged in from another PDF document bring no
  bookmarks `(default)`.
- The pages inserted from another file are a blob named in the change: the other file's bytes are held, and the
  bake copies its pages across ([Live editing and storage](live-editing-and-storage.md#storage)).
- **Combine files** (Pages > Combine files…) takes several PDFs and LiveDoc documents, lets their order and page
  ranges be set in a list, and makes **a new PDF document** of them all, bookmarked by file; the sources are
  unchanged ([Combining files](#combining-files)).
- Inserting a web page by its address is left out ([Parity matrix](parity-matrix.md#left-out)).

## Deleting, extracting and replacing

- **Delete** removes the selected pages, or the page in view where none is selected `(default)`: Pages > Delete,
  ⌘⇧D, or Delete or Backspace on a page's thumbnail in Editing, which deletes that page.
- A delete is asked first when it takes more than `PDF_DELETE_CONFIRM_PAGES` pages, or when bookmarks or links point
  to the pages: "Delete page 3?" or "Delete 12 pages?", with "3 bookmarks and 2 links point to these pages. They
  will go nowhere." where any do, else "Undo brings them back.", and **Delete** and **Cancel** `(default)`. Any other
  delete is made at once.
- The bookmarks counted are the file's; the links are those on the pages that stay, the file's not deleted here and
  those added here, that lead to a deleted page or to a named place on one.
- A PDF keeps at least one page, so deleting all is refused: "A PDF needs at least one page."
- A delete is one undo step, said politely ("Page 3 deleted.", "12 pages deleted."); the view goes to the page that
  followed the first page deleted, or the last page where none did `(default)`.
- A deleted page's marks and threads are kept with it and return if the delete is undone; their threads read "On a
  deleted page" meanwhile ([Comments](comments.md#when-the-mark-goes)). Bookmarks and links that pointed at it go
  nowhere afterwards, marked so: a bookmark says "Goes nowhere" after its title, and a link is named "Link that goes
  nowhere" ([Reading surface](reading-surface.md#following-a-link)).
- **Extract** makes a new PDF document from the selected pages, as one file or one a page; **Delete pages after
  extracting** removes them here.
- Pages > Extract…, and Extract in the organise view's toolbar, open **Extract pages** `(default)` for the selected
  pages, or the page in view where none is selected: "Extract page 3" or "Extract 4 pages"; **Extract as**, a radio
  group of **One PDF document** (chosen first) and **One PDF document a page**; **Delete pages after extracting**, a
  tick, unticked; and **Extract** and **Cancel**.
- Delete pages after extracting is offered to an Editor in Editing alone `(default)`. Where every page is extracted it
  is dimmed, described "A PDF needs at least one page.".
- An extracted document is **the bake of this one with only the pages extracted** `(default)`: every live change in
  it, the pages in the live order, and the other pages gone as a delete takes them ("In the file"). So the marks,
  fields, links, comments and structure of the pages extracted travel with them. A bookmark to another page is left
  out, unless a bookmark under it is kept: then it keeps its title and goes nowhere. A protected file's extracts keep
  its protection, its passwords too.
- Each is named for this document and its pages, as they are numbered here `(default)`: "Contract, page 3",
  "Contract, pages 2-4, 7". It is filed beside this document, as a duplicate is
  ([Default folders](../013-workspace/default-folders.md#duplicate)), and kept where this document is kept: in This
  Browser where this one is.
- While the documents are made, Extract reads "Extracting…" and the dialog waits `(default)`. One document made opens
  it; several are said politely, the view staying here: "4 PDF documents made, beside this one." `(default)`.
- With Delete pages after extracting ticked, the pages are deleted here once every document is made, as Delete
  deletes them: asked first where Delete asks, one undo step `(default)`.
- A bake refused is said as Download says it, and nothing is made. A document refused stops the extract: those
  already made stay, nothing is deleted here, and what refused it is said `(default)`.
- Extracting one a page past `PDF_SPLIT_MAX_PARTS` pages is refused whole: "Extract makes at most 500 PDF documents
  at once." `(default)`
- Extract copies the document out ([Copy out](../013-workspace/copy-out.md)): where the sharing lets nobody copy out,
  it is not offered `(default)`.
- A file that asks not to have its pages organised offers no Extract until its permissions password is given
  ([Opening](opening.md#passwords)) `(default)`.
- **Replace** swaps the selected pages for pages of another PDF, one for one from a page chosen, or for a picture
  fitted to the page: the page content
  changes, and the marks, fields and links on top stay where they were.
- Pages > Replace…, and Replace in the organise view's toolbar, open **Replace pages** `(default)` for the selected
  pages, or the page in view where none is selected: "Replace page 3" or "Replace 4 pages"; **With**, a radio group of
  **Pages of a PDF** (chosen first) and **A picture**; under it what the choice asks; and **Replace** and **Cancel**.
- **Pages of a PDF** asks a file as Insert's From a PDF… does `(default)`: **Choose a PDF…** or a PDF dropped on the
  dialog, its row once read ("Scan, 14 pages"), **Choose another PDF…**, and a protected file's password in its row,
  "Protected. Enter its password to use it.", or "This PDF asks not to have its pages organised. Enter its permissions
  password to use it.", a wrong one said as Insert says it. Then **From page**, a page of that file, 1 first; the
  pages replaced take its pages from there, one for one, in the live order. A line says what it does: "Pages 3 to 6
  take Scan's pages 2 to 5.", "Page 3 takes Scan's page 2.".
- From page that is no page of the file reads "From page is a page of Scan, 1 to 14." under its field; one that
  leaves too few pages reads "From page 12, Scan has 3 pages for 4 pages. Choose an earlier page." `(default)`.
  Replace refuses until it is put right.
- Beside Choose a PDF…, **Choose a LiveDoc document…** lists the person's own documents in the dialog, as Insert's
  From a LiveDoc document… lists them, this one left out, with **Back** to Replace pages, nothing chosen `(default)`.
  A press on a document reads its tabs and writes the one chosen as PDF as Insert does; where none may be used:
  "Nothing in this document can be used.". Once written, its row shows as a file's, named as Combine files names it
  ("Roadmap, 3 pages"), and From page asks a page of it; a PDF document whose stored file is protected asks its
  password in the row, and is baked once it is given. The button reads **Choose another document…** while a document's
  row shows, and Choose a PDF… reads Choose another PDF… only while a file's does. While a document is read and
  written, both buttons read "Reading…" and wait. A text document is
  pointed to its PDF copy, as Combine files points it.
- **A picture** asks one as Add picture takes one ([Objects](objects.md#pictures)) `(default)`: **Choose a picture…**,
  a PNG, JPEG, GIF, WebP, AVIF or SVG, or one dropped on the dialog; its row once read, its name and size ("logo.png,
  1,200 × 800 pixels"), with **Choose another picture…**. Each page replaced takes that one picture. A picture too
  large to keep as it is says "This picture is too large to use as it is." in its row, with **Scale down**, which
  draws it smaller as Add picture does; one that cannot be read says Add picture's words.
- Replace is dimmed until a file or a picture is read and From page fits, and while a file waits for its password.
  While it is kept, Replace reads "Replacing…" and the dialog waits `(default)`.
- **The page keeps its place, its name, its size, its turn and its boxes**, its label, and every mark, thread, field
  and link on it. Only its content changes: the other page as it is shown, within its crop box and at its turn, or the
  picture, is **fitted to the page** as it is shown when replaced, as large as fits whole, centred and upright, its
  shape kept `(default)`. Its words are read, found and copied as any page's are.
- What was on the old content goes with it `(default)`: the edits to its text boxes, pictures and shapes, the text
  boxes, pictures and shapes added to it, the boxes grouped by hand and the deletions of its own objects. All of it
  returns as the replace is undone. Editing the new content is editing any page's.
- A replace is one undo step, said politely ("Page 3 replaced.", "4 pages replaced."), and the view stays on its page
  `(default)`. The file or the picture is a blob of the document, kept once however often it is used, as an inserted
  file is; Replace is offered where the deployment keeps files, an Editor's in Editing, through Editing's question on a
  signed file ([Signing](signing.md#changes-after-a-signature)).
- A duplicate of a replaced page takes its content with it.

## Rotating, cropping and resizing

- **Rotate** turns the selected pages a quarter left or right, or a half, **in the file**: for everyone, in every
  reader. (View > Rotate view turns one person's view only.) Marks turn with their page.
- Pages > Rotate ▸ Clockwise, Counterclockwise and Half turn turn the selected pages, or the page in view where none
  is selected `(default)`. Each turn is one undo step, said politely ("Page 3 turned clockwise.", "4 pages turned a
  half turn."), and the view stays on the page.
- A page's turn is its `rotation`: the turn it stands at now plus the turn made, a whole quarter, put in place of the
  file's own. Two people turning one page at once: the later turn stands `(default)`.
- **Crop** (C): drag a box on a page, or type margins from each edge; apply to this page, the selection, all, odd or
  even pages. It sets the page's crop box: **what is cropped off is hidden, not removed**, and the dialog says so,
  with **Remove hidden information** for removing it
  ([Redaction and protection](redaction-and-protection.md#removing-hidden-information)). **Remove white margins**
  finds each page's content bounds. **Reset** restores the page's own boxes.
- Pages > Crop…, and Crop in the organise view's toolbar, open **Crop pages** `(default)`: **Top**, **Bottom**,
  **Left** and **Right**, each a margin in millimetres from that edge of the page's sheet (its media box) as shown,
  its turn applied, filled with the margins of the first page it acts on as it stands; **Remove white margins**, a
  tick that greys the margins while ticked; **Apply to**: **This page** (or **Selected pages** where the organise
  view has a selection, chosen first), **All pages**, **Odd pages**, **Even pages**; the words "What is cropped off
  is hidden, not removed."; and **Crop**, **Cancel** and, at the footer's start, **Reset**.
- A margin is a number from 0, to a tenth of a millimetre; one that is no number reads "Margins are numbers of
  millimetres, 0 or more." under its field `(default)`. The margins set each page's box from its own sheet, so pages
  of other sizes keep the same margins, not the same box.
- **Remove white margins** crops each page to the bounds of what is drawn on its sheet, the file's own marks
  included: every pixel not white, drawn at one pixel a point `(default)`. A page with nothing drawn keeps its box.
- Crop and Reset are each one undo step, said politely ("Page 3 cropped.", "12 pages cropped.", "Page 3's crop
  reset.", "Crop reset on 12 pages.") `(default)`, and the view stays on its page. Reset gives each page its own
  boxes back, the crop box and those Advanced sets.
- Margins that leave less than `PDF_MIN_PAGE_POINTS` across or down of any page chosen are refused whole: "These
  margins leave too little of page 3." `(default)`.
- **Remove hidden information** joins the dialog once [Redaction and protection](redaction-and-protection.md) is
  built `(default)`.
- **The Crop tool** `(default)`: C, in Editing, takes it in hand: the pages show a crosshair, and a polite status says
  "Drag a box on a page to crop it." A box dragged on a page with it, past the drag slop, opens Crop pages for that
  page, This page chosen, its margins the box's, and puts the tool down; a press alone draws nothing. Escape, C again
  or leaving Editing puts it down. `[pdf] crop-tool in-hand=<bool>` as it is taken or put down.
- A crop is held in the page's entry as its crop box ([Live editing and storage](live-editing-and-storage.md#the-layout)):
  two people cropping one page, the later crop stands `(default)`. Marks, text and objects stand where they were on
  the sheet; those cropped off are hidden with it.
- **Resize** sets the page size (a standard size or a custom one, 3 to `PDF_MAX_PAGE_POINTS` points a side): the
  content is scaled to fit or kept at its size and centred, as chosen.
- Pages > Resize…, and Resize in the organise view's toolbar, open **Resize pages** `(default)`: **Size**, one of A3,
  A4, A5, Letter, Legal, Tabloid and Custom, chosen first as the first page it acts on stands, Custom where it is
  none of them; **Width** and **Height** in millimetres, to a tenth, typed under Custom and shown for the others;
  **Portrait** or **Landscape**, swapping them; **Apply to**, as Crop pages has it; the words "The content keeps its
  size, centred on the page."; and **Resize** and **Cancel**.
- A size is as the page is shown, its turn applied. Resize gives each page a sheet and a crop box of that size,
  centred on the box it was shown within: the content keeps its size and place on the page, cut where the page is
  smaller and white around it where larger. Marks, text and objects stay where they were on the content. Reset in
  Crop pages gives the page its own sheet back too.
- **Content** `(default)`, a choice of two under Apply to: **Keep its size**, chosen first, as said above; or **Scale to
  fit**, which scales the content with its marks, fields and links to the largest size that fits the new page, its
  proportions kept, centred ([Scaling a page's content](#scaling-a-pages-content)). The words under the choice say
  which: "The content keeps its size, centred on the page." or "Everything on the page is scaled with it. Undo can't
  take this back; version history can.", its last clause left out in This Browser, which keeps no version.
- A resize is one undo step, said politely ("Page 3 resized.", "12 pages resized.") `(default)`, the view staying on
  its page. A side outside 1.1 to 5,080 mm (`PDF_MIN_PAGE_POINTS` to `PDF_MAX_PAGE_POINTS`) reads "A page's sides
  are 1.1 to 5,080 mm." under its field; nothing is resized.
- The trim, bleed and art boxes are kept as the file has them and set only under **Advanced** in the Crop dialog.
- **Advanced** `(default)`, a disclosure in Crop pages, holds **Box**: Crop (chosen first), Trim, Bleed or Art. The
  margins then set the box chosen, filled with that box's as it stands, the crop box's where the file has none, and
  Crop reads **Set box**; Remove white margins sets the crop box only. Said as "Trim box set on page 3.", "Trim box
  set on 12 pages.". The trim, bleed and art boxes change nothing shown.

### Scaling a page's content

One mechanism, for Resize pages' **Scale to fit** and for "Shrink the page to make room"
([Document tools](document-tools.md#shrinking-the-page-to-make-room)) (Webber, 2026-12-22).

- **It rewrites the file and replaces the stored file** ([Saving](saving.md#when-the-stored-file-is-replaced)), as
  [Flattening](document-tools.md#flattening) does: everything not yet saved is saved first, the live changes are baked
  in, the pages chosen are scaled in the bake, and the room makes it the stored file for everyone, the old one kept as
  a version, its reason line "Pages scaled". ⌘Z does not reach it; scaling a page back is another resize `(default)`.
- **A page is scaled by one number both ways** and moved, in the page's own space, whatever its turn.
- **What is scaled with the page**:
  - its content, what recognition read and any header, watermark or background on it included, with the page's own
    patterns and gradients;
  - every mark, field and link: where it stands, its points, its line's width and dashes, the size of its words;
  - what leads to a spot on it: bookmarks, links, named places, the open action, an article's beads;
  - its measuring regions, whose scale is corrected so that a distance measured on the drawing reads as before;
  - where the structure says a figure or a table stands.
- **What keeps its size**: a comment's note and any mark the file says does not zoom, its top left corner moved with the
  page `(default)`; a field whose words size themselves.
- **A resized page's boxes**: its sheet and crop box are the new page; its trim, bleed and art boxes are scaled with the
  content and cut to it. A page shrunk for a header keeps its boxes as they are.
- **What was cropped off stays hidden**: where the page shows more than the content now covers, the content is cut to
  the box it was shown within. A mark that lay wholly in what was cropped off may show `(default)`.
- **The page's thumbnail stored in the file** is dropped; a reader makes its own.
- **A page that would come out as it is** is left alone; where every page would, nothing is replaced `(default)`.
- **A change another person made while offline** to a page scaled meanwhile lands where it was made, unscaled
  `(default)`.
- A scaling that cannot be written says "This PDF couldn't be written. Your changes are safe." and changes nothing; one
  the room refuses because the document changed meanwhile says "This PDF changed while its pages were being scaled. Try
  again." `(default)`.
- On a signed file Editing's question is asked first ([Signing](signing.md#changes-after-a-signature)).

## Splitting

Pages > Split makes several new PDF documents from this one, which is unchanged:

- by **number of pages** (every n pages), by **top-level bookmarks** (one file a bookmark, named for it), by
  **file size** (each under n MB), or at **pages chosen** in the grid by split lines;
- each named "<name> part 1" (or its bookmark's title), in the folder of the source;
- marks, fields and links travel with their pages.

Split lines in the grid are the pages selected there `(default)`: Split pages opened from the organise view splits
after each of them.

- Pages > Split…, and Split under More in the organise view's toolbar, open **Split pages** `(default)`: **Split
  by**, a radio group of **Number of pages** (chosen first) with its field **Pages a document**, filled with 2;
  **Top-level bookmarks**, dimmed where the file has none and described "This PDF has no bookmarks."; **File size**
  with its field **Most MB a document**, filled with 10; and **After pages** with its field **Split after pages**, a
  range as Print takes ("3, 7"); then how many documents it makes, "Makes 3 PDF documents.", "How many it makes is
  known once they are made." by file size, or nothing while a field takes no value; the words "This PDF stays as it
  is."; and **Split** and **Cancel**.
- Split always takes every page, in the live order `(default)`. **Number of pages** makes a document of each n
  pages, the last of what is left. **Top-level bookmarks** makes one of each top-level bookmark leading to a page
  here, from its page to the page before the next one's, in page order; the pages before the first join the first,
  and two leading to one page make one document, named for the first. **After pages** ends a document after each page
  named; the last page ends one anyway. **File size** makes each document of the most pages, from where the last
  ended, whose own file is within the size, found by halving; a page larger alone is a document alone.
- Opened from the organise view with pages selected, Split pages opens on **After pages**, filled with them ("2-4, 7")
  `(default)`.
- Each is made as an extracted document is, filed and kept as one is, and named "Contract part 1", "Contract part 2",
  or by bookmarks the bookmark's title, "Contract part 2" where it has none `(default)`.
- Split is offered as Extract is: an Editor's or a Participant's where they may copy out and the file lets its pages
  be organised. While the documents are made, Split reads "Splitting…" and the dialog waits; then what was made is
  said politely, "3 PDF documents made, beside this one.", the view staying here `(default)`.
- A choice that makes one document is refused: "This makes one PDF document. Choose fewer pages a document, or more
  places to split." `(default)`. Pages a document that is no whole number from 1 reads "Pages a document is a whole
  number, 1 or more." under its field; a range that is none, as Print says it.
- A split past `PDF_SPLIT_MAX_PARTS` documents is refused whole: "Split makes at most 500 PDF documents at once.
  Choose more pages a document." `(default)`. Most MB a document that is no number from 0.1 to 100, to a tenth, reads
  "Most MB a document is a number from 0.1 to 100." under its field. By file size, one document is refused once
  weighed. A bake refused, and a document refused part way, as Extract says them.

## Combining files

Pages > Combine files… makes a new PDF document of several files, this PDF first; every file stays as it is.
An office file joins once it is open in LiveDoc.

- Pages > Combine files… opens **Combine files** `(default)`: the list of files, this PDF first with every page;
  **Add PDF files…**, the computer's file chooser for PDFs, several at once; **Add a LiveDoc document…**, another PDF
  document, or a spreadsheet or a canvas tab written as PDF first, as Insert takes them; under the
  list, what it makes, "Makes a PDF document of 23 pages."; the words "These files stay as they are."; and **Combine**
  and **Cancel**. PDF files dropped on the dialog join as Add PDF files… adds them.
- Each file is a row `(default)`: its name, and its pages, "14 pages"; **Pages**, a range as Print takes ("1-3, 8"),
  empty for every page and showing "All"; and **Move up**, **Move down** and **Remove**, each named for its file
  ("Move Scan up"). The first row's Move up and the last row's Move down are dimmed. A file added joins at the end.
- **Add a LiveDoc document…** fills the dialog with the person's own documents `(default)`, as Insert a drawing lists
  them ([Text document objects](../034-text-documents/objects.md#inserting-and-editing)): newest first, searched by
  name, this one left out, since this PDF heads the list already. The dialog reads "Add a LiveDoc document" meanwhile,
  with **Back** to the files and no Combine.
- A press on a document reads its tabs `(default)`. Where one of them may be combined, it joins at once; where
  several may, they are listed in the tab list's order with Back to the documents, and a press on one joins it;
  where none may, "Nothing in this document can be combined.", and for a text document "A text document joins as a PDF
  copy. Open it, choose File > Keep a PDF copy in LiveDoc, then add the copy here." (Webber, 2026-12-22). A list or a document that cannot be read says so,
  with **Try again**. Once a tab joins, the files show again, focus on Add a LiveDoc document….
- **What may be combined** `(default)`: a PDF document's tab; a canvas tab, a Diagram or Event Storming tab, never a
  drawing tab; and a spreadsheet, every sheet of it at once. Never a tab outside the person's
  share, nor one of another kind. A spreadsheet's sheets are one row, and its other tabs none.
- A row joined from a document is named for it, "Roadmap"; one of several tabs of it, for both, "Roadmap, Overview"
  `(default)`.
- **Each is written as PDF as it joins** `(default)`, and counts against `PDF_COMBINE_MAX_FILES` and
  `PDF_COMBINE_MAX_BYTES` as a file does, its size the PDF written. A PDF document is its bake, every live change in
  it, as Download writes it; one nobody changed is its stored file as it came. A canvas tab is as File > Download >
  PDF writes it: one page, its pictures and its tab windows drawn. A spreadsheet is as its Download > PDF writes Print's Workbook: every sheet not hidden, in the sheet bar's
  order, in the first sheet's print settings `(default)`. One with no sheet to print does not join, as one not written.
- A PDF document whose stored file is protected asks in its row as a file does, and is baked once its password is
  given `(default)`; the password is used for this combine only, and kept nowhere. One that cannot be written says
  so by its name, and does not join: "Roadmap couldn't be written as a PDF." `(default)`.
- While a document is read and written, both Add buttons read "Reading…" and wait, as they do while files are read.
- A range's pages come in their own order, each once `(default)`. A range that is none is said under its field, as
  Print says it, and Combine refuses until it is put right.
- Combine is dimmed while the list holds fewer than two files, described "Add another file to combine.", and while a
  file waits for its password `(default)`.
- A file is read as it joins. One refused does not join, and an alert under the list says why, by its name
  `(default)`: "notes.txt is not a PDF.", "scan.pdf is larger than 100 MB, the most LiveDoc holds for one file.",
  "scan.pdf couldn't be read.". Past `PDF_COMBINE_MAX_FILES` files, or `PDF_COMBINE_MAX_BYTES` of files together,
  the files past it do not join: "Combine takes at most 100 files.", "Combine takes at most 500 MB of files at once."
- A protected file asks in its row `(default)`: "Protected. Enter its password to combine it.", a password field and
  **Unlock**; a wrong one reads "That password didn't open Scan.". A file that asks not to have its pages organised
  asks the same way for its permissions password: "This PDF asks not to have its pages organised. Enter its
  permissions password to combine it.", a wrong one "That password didn't lift Scan's limits.". A password given is
  used for this combine only, and kept nowhere.
- **The new document** holds each file's pages chosen, in the list's order. This PDF's are the bake of it, every live
  change in it, as an extracted document is; another file's are as the file has them.
- What each file brings `(default)`: its pages, with their marks, links and fields, as an extracted document keeps
  them. A field whose name a file before it took is renamed "name#2", then "name#3", the first name free. A signature
  field comes empty, since a signature belongs to the file it signed. A link or bookmark to a named place leads to the
  place's page and spot instead; the named places themselves stay behind. The files' PDF layers join. Their
  structure, page labels, open actions, attachments, document scripts and properties stay behind, so the combined
  document is untagged, and it is unprotected; its title is its name.
- **Bookmarked by file** `(default)`: one top-level bookmark a file, titled with its name and leading to its first
  page, open, holding the file's own bookmarks; those leading to pages not combined are left out as an extract leaves
  them.
- It is named for the first file, "Contract combined" `(default)`, filed beside this document and kept where it is,
  as an extracted document is, and opened once made.
- While it is made, Combine reads "Combining…" and the dialog waits `(default)`.
- More than `PDF_MAX_PAGES` pages is refused before anything is made: "A PDF holds at most 100,000 pages.". A file
  larger than `FILE_TAB_MAX_BYTES` is refused before it is stored, with the size it would have. A bake refused, and
  the store's refusal, are said as Extract says them. A file the engine cannot combine is named: "Scan couldn't be
  combined. Remove it, or try again." `(default)`.
- Combine files is offered as Extract is: an Editor's or a Participant's where they may copy out and this file lets
  its pages be organised.
- The list is a list to assistive technology, each row named by its file. A move keeps focus on the button pressed
  where it stays offered, else on the row's other move; a remove moves focus to the next row's Remove, or Add PDF
  files… where none is. Each change is said politely: "2 files added.", "Scan moved up.", "Scan removed." `(default)`.

## Page labels

- A page's **label** is what the file says the page is called ("iv", "12", "A-3"), apart from its place in the file.
  A page with none, or with an empty one, is called by its number `(default)`.
- **Labels come in ranges.** A range starts at a page and runs through the pages after it in the live order, up to
  the next range's first page. It has a **style** (1, 2, 3; i, ii, iii; I, II, III; a, b, c; A, B, C; none), a
  **prefix**, and a **start**, the number its first page takes; each page after takes the next number. A page's label
  is the prefix, then its number in the style; with none, the prefix alone. A page before every range has no label.
- Numbers are written as the PDF reader LiveDoc uses writes them `(default)`: roman numerals repeat M past 3,999, and
  letters double past z ("aa", "bb", then "aaa").
- **The file's own ranges** start at the pages its page labels name, by their places in the stored file, and are
  read once the first page shows `(default)`. Until then the labels shown are the file's by place.
- **Pages > Page labels…**, or the organise toolbar's More > Page labels…, asks "Page labels" `(default)`:
  - **Pages**: **All pages**, or **From** and **to**, two page numbers, filled with the first and last page of the
    organise selection, else the page in view, and chosen first.
  - **Style**, a choice of "1, 2, 3", "i, ii, iii", "I, II, III", "a, b, c", "A, B, C" and "None"; **Prefix**, text of
    at most `PDF_PAGE_LABEL_MAX_PREFIX_CHARS`; **Start at**, a whole number from 1 to `PDF_PAGE_LABEL_MAX_START`, 1
    first. Style and prefix open as the first page's range has them, or 1, 2, 3 and empty where it is in none.
  - A line under the fields shows the labels the pages will take, the first three then "…" ("Labels: A-1, A-2,
    A-3, …"), or "These pages are called by their numbers." where they take none; **Apply** and **Cancel**.
- **Apply** is one change and one undo step `(default)`: a range starts at the first page with the style, prefix and
  start chosen; every range starting on a later page of those chosen goes; and the page after the last keeps its
  label: a range starts there that continues the one it was in, at its number, unless a range starts there already.
  Where that page had no label, the range started there has no style and no prefix, so it is still called by its
  number. All pages takes every other range away. Said politely: "Pages 1 to 4 labelled i to iv."
- **A range keeps to its first page**: a page that starts a range keeps it wherever pages are moved, inserted or
  deleted around it. Where the first page itself is moved or deleted, its range stays at its place: it passes, in
  the same change, to the page that stands there after the operation, and goes where that page starts a range of
  its own that stays, or where no page stands there `(default)`. So the pages keep their numbering where they stand,
  as a book's do, and an undo takes the range back with the operation.
- An inserted page or a duplicate starts no range: it takes the label of where it stands.
- An extracted or split document's pages keep their labels; a combined document's are left behind `(default)`.
- Until the file's own ranges are read, a page operation passes on only the ranges set here `(default)`.
- Labels show in the thumbnails, the organise grid, the page field (Go to page takes a label too), Print's and
  Download's Pages and Link's offers ([Reading surface](reading-surface.md#thumbnails)).
- Numbers printed on the pages themselves are [headers and footers](document-tools.md#headers-and-footers); Bates
  numbering is left out ([Parity matrix](parity-matrix.md#left-out)).

## Together

- A page operation is one live change: each page stands at a **rank** in its own entry, keyed by its **page name**,
  which never changes when a page moves ([Live editing and storage](live-editing-and-storage.md#the-layout)). So a
  highlight being drawn on page 7 stays on its page when someone moves that page to the front.
- Moving pages sets each moved page's rank, between the ranks of the pages either side of where it lands, several in
  their own order `(default)`.
- Two people moving different pages both land; two moving one page, the later wins and the page is shown once; a page
  deleted while someone is on it shows them "Ada deleted this page." and moves their view to the next.
- A deleted page's entry holds who deleted it, so "Ada" is the name they had then; where it names nobody, "This page
  was deleted." `(default)`.
- Where deletes made at once by several people leave no page, the first of the deleted pages in the order stands, as
  if its delete had not been made `(default)`: every reader of the changes reads the same one page.
- Everyone's page field and thumbnails follow at once; each person's reading position stays on the page they were
  reading, wherever it went.
- **An inserted page** has its own entry, keyed by a fresh page name, holding its rank and `from`, where it came from
  ([Live editing and storage](live-editing-and-storage.md#the-layout)). A duplicate's own changes are copied to its
  name in the same change, so two people's later changes to the page and its copy are apart.
- Undoing an insert or a duplicate takes its entry away, and the page with it; a page copied from it stays only while
  its entry stands `(default)`.
- **A replaced page** holds its new content in its entry, `content`, beside its other changes
  ([Live editing and storage](live-editing-and-storage.md#the-layout)). Two people replacing one page: the later
  replace stands `(default)`. An edit to the old content made as it is replaced lands on nothing, and is counted lost.
- Each operation is attributed in version history ("Ada moved 3 pages").

## In the file

- Any page operation makes the bake a **rewrite**: the page tree changes ([Saving](saving.md#addition-or-rewrite)).
  Pages untouched keep their content streams byte for byte within the rewritten file.
- A deleted page's content leaves the baked file; it stays in the stored file and previous versions until those go
  ([Saving](saving.md#previous-versions-and-version-history)).
- With the page go what only it reaches: its fields' widgets leave the form, a field left without one with them; its
  structure elements, and its entries in the structure's parent tree; the named places on it; the links on other
  pages to it or to those places; and an open action to it. A bookmark to it keeps its title and goes nowhere.
- Anything else in the file that still names a deleted page is left naming nothing, so no byte of the page is
  written; each is counted in the bake's fingerprint.
- Pages copied in from another file bring their fonts and pictures, shared where two pages use the same ones.
- **Inserted pages are written first**, at the end of the stored file and then put in the order as any other page:
  a blank page is an empty page of its size; a copy is the page as the file has it, its content streams copied byte
  for byte and its fonts and pictures shared with the page it copies `(default)`. A copy's marks and links are the
  page's, each renamed: `<page name>-<a hash of the mark's own name>`, so the live changes name them alike in every
  reader `(default)`. Its fields are copies of the page's fields, each a field of its own under the same parent,
  renamed as "Moving and duplicating" says, their widgets' appearances copied with them.
- **A page of another file** is copied from the file's blob as Combine files copies a file's pages `(default)`: its
  content, fonts and pictures, shared with the other pages of the same file and copy number; its marks and links,
  each renamed as a copy's are, by its own name or its object number in the file; its fields, a field whose name the
  file it joins holds renamed "name#<copy>" ("name#<copy>-2" where that is taken too), a signature field emptied; a
  link to a named place led to the place's page and spot; its PDF layers joined. Its structure, page labels, open
  action and properties stay behind, and its bookmarks unless the first page inserted asks for them: then they are
  written as "Inserting" says, a branch after the outline's last top-level bookmark. The pages of other files are
  written before the other inserted pages, by copy number and then page name, so every reader names their fields
  alike.
- A page of a file whose bytes are not to hand is counted `lost`: the bake is refused as for a picture missing, and
  the pages shown stay as they were until the file is read.
- **A replaced page** is written after the inserted pages `(default)`: its content becomes one stream drawing the
  other page as a form of its own, that page's content and what it uses copied from the file's blob as a page of
  another file is, shared with the other pages replaced from the same page; or the picture as an image, one a
  picture however many pages take it. Its resources are those alone, its own annotations stay as they are, and its
  place in the structure goes, so a tagged file's replaced page is untagged. The other page's marks, links and
  fields stay behind. A replacement whose file or picture is not to hand is counted `lost`, as a page of a file is.
- A tagged file keeps each page's structure with the page; a deleted page takes its own with it
  ([Accessibility](accessibility.md#what-a-written-file-keeps)).
- **Page labels are written anew** in the live order, each range at its first page's place, where a range was set
  here, or where pages were moved, inserted or deleted in a file with page labels `(default)`; else the file's own stand
  as they are. A range that only continues the one before it is not written; where no range starts at the first page,
  one of style 1, 2, 3 is written there, which calls those pages by their numbers; where no range is left, the file's
  page labels go. Labels alone make the bake an addition ([Saving](saving.md#addition-or-rewrite)).
- A page's boxes set here are written as its `MediaBox`, `CropBox`, `TrimBox`, `BleedBox` and `ArtBox`, each in place of the
  file's own, inherited or not; a box not set here is left as the file has it.
- A file with certificate signatures is changed only after the warning of
  [Signing](signing.md#changes-after-a-signature).

## Limits

| Constant                          | Value     | Why                                                                            |
| --------------------------------- | --------- | ------------------------------------------------------------------------------ |
| `PDF_MAX_PAGES`                   | 100,000   | `(default)` Pages after an insert ([PDF document](pdf-document.md#limits))     |
| `PDF_MIN_PAGE_POINTS`             | 3         | `(default)` The smallest side a blank page or a resize sets                    |
| `PDF_MAX_PAGE_POINTS`             | 14,400    | The format's own largest page side without a unit scale: 200 inches            |
| `PDF_WHITE_LEVEL`                 | 250       | `(default)` Remove white margins counts a pixel drawn where a channel is below |
| `PDF_WHITE_MARGIN_MAX_PIXELS`     | 4,000,000 | `(default)` The most pixels a page is drawn in to find its white margins       |
| `PDF_DELETE_CONFIRM_PAGES`        | 10        | `(default)` Deleting more asks first                                           |
| `PDF_COMBINE_MAX_FILES`           | 100       | `(default)` Files in one Combine                                               |
| `PDF_PAGE_LABEL_MAX_PREFIX_CHARS` | 64        | `(default)` A label range's prefix set here                                    |
| `PDF_PAGE_LABEL_MAX_START`        | 99,999    | `(default)` The largest number a range set here starts from                    |
| `PDF_COMBINE_MAX_BYTES`           | 500 MB    | `(default)` The files of one Combine together, before their pages are chosen   |
| `PDF_SPLIT_MAX_PARTS`             | 500       | `(default)` Documents one Split or Extract makes; more asks for fewer          |
| `PDF_CLIPBOARD_TEXT_MAX_CHARS`    | 200,000   | `(default)` Copied text one insert takes: about 50 pages of A4 at 12 points    |
| `PDF_CLIPBOARD_TEXT_MARGIN_PT`    | 72        | `(default)` A page of copied text's margin, an inch; safe range 18 to 108      |
| `PDF_ORGANISE_MIN_BOX_PX`         | 96        | `(default)` The organise view's smallest thumbnail box, CSS pixels             |
| `PDF_ORGANISE_BOX_PX`             | 160       | `(default)` Its box as it first opens                                          |
| `PDF_ORGANISE_MAX_BOX_PX`         | 320       | `(default)` Its largest box                                                    |

The stored file a combine or an insert would make must fit `FILE_TAB_MAX_BYTES`; one that would not is refused before
any byte is written, with the size it would have.

## Share roles

| Role            | Pages                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Editor**      | Everything here                                                                                                                        |
| **Participant** | Nothing; Extract, Split and Combine files, which make new documents and change nothing here, where they may make documents `(default)` |
| **Viewer**      | Nothing                                                                                                                                |

## Keyboard and accessibility

- The grid is a grid to assistive technology: arrow keys move, Space selects, ⇧ extends; each cell is named "Page 3,
  iv" as its thumbnail is, and marked selected, which assistive technology reads out as "selected".
- The grid's keys `(default)`: a grid of rows, many selectable, one Tab stop on the page focused last; ← and → move a
  page, ↑ and ↓ a row, Home and End to the first and the last page; Space selects or unselects the page focused, and
  ⇧ with an arrow selects the run from the page pressed last; ⌘A selects all, Enter opens the page, Delete or
  Backspace deletes the selection, and ⌘X, ⌘C and ⌘V hold the selection and put what is held after the page focused.
- A move has a keyboard equal: ⌘X and ⌘V, or **Move to…** with a page number; nothing is drag-only.
- An operation's result is announced politely ("3 pages moved to the start").
- Crop pages' margin fields are named by their side and described "In millimetres"; Apply to is a radio group with
  its legend, and a refusal is an alert under the fields `(default)`.
- Page labels' Pages is a radio group with its legend; From and to are named "From page" and "To page"; the labels
  line is read politely as it changes; a refusal is an alert under the fields `(default)`.

## Telemetry and observability

- `Pdf · Changed · Pages.<Moved|Duplicated|Rotated|Cropped|WhiteMarginsRemoved|CropReset|BoxSet|Resized|Scaled|Replaced|
Labelled|Reversed>`,
  `Pdf · Added · Pages.<Blank|Pdf|LiveDoc|Clipboard>`, `Pdf · Deleted · Pages`, a cut and paste is `Pages.Moved` and a
  copy and paste `Pages.Duplicated`,
  `Pdf · Created · <Extract|Split|Combine>`. Never a page's content or a file's name.
- `Pdf · Opened · OrganiseView` as the organise view opens.
- Fingerprints:
  - `[pdf] organise-view shown=<bool> pages=<n>` as the organise view opens and leaves;
  - `[pdf] pages-chosen by=<range|box|all> count=<n>` as the field, a box or ⌘A selects pages;
  - `[pdf] pages-range-refused reason=<not-a-range|no-page>` for a range the field cannot take;
  - `[pdf] pages op=<op> count=<n>`, `op` one of `move`, `delete`, `rotate`, `duplicate`, `insert`, `reverse`, `crop`,
    `crop-white`, `crop-reset`, `box`, `resize`, `label`, `replace`; a
    paste is the move or the duplicate it makes;
  - `[pdf] page-labels ranges=<n> ms=<n>` as the file's own ranges are read, `[pdf] page-labels-failed` where they
    cannot be;
  - `[pdf] page-labels-passed count=<n>` as a page operation passes ranges on, and `[pdf] page-labels-unread op=<op>`
    for one made before the file's own ranges are read;
  - `[pdf] page-labels-refused reason=<not-a-number|no-page|backwards>` for what Page labels cannot take;
  - the engine, as a bake writes them, `[pdf] page-labels-written ranges=<n>`;
  - `[pdf] pages-scaled count=<n> marks=<n> patterns=<n> places=<n> ms=<n>` as the engine scales pages' content, and
    `[pdf] pages-scale-failed` with why where it cannot; `[pdf] pages-scale-refused name=<name>` for the room's refusal;
  - `[pdf] pages-refused reason=<reason>`: `last-page` for deleting every page, `too-many` past `PDF_MAX_PAGES`,
    `nothing-held` for a paste with nothing to put, `not-copied-out`, `protected` and `unread` for a paste from another
    PDF document that may not or cannot be read, `source-closed` for a cut whose document did not answer,
    `too-little` for margins that leave too little of a page;
  - `[pdf] crop-tool in-hand=<bool>` as the Crop tool is taken or put down;
  - `[pdf] white-margins count=<n> blank=<n>` as the engine finds the pages' content bounds, `blank` those with
    nothing drawn;
  - `[pdf] pages-held op=<cut|copy> count=<n>` as a cut or a copy holds pages;
  - `[pdf] pages-pasted from=other count=<n> moved=<bool> ms=<n>` as pages of another PDF document are pasted, and,
    in the document they came from, `[pdf] pages-taken count=<n>` as a cut pasted elsewhere deletes them there;
  - `[pdf] pages-pointing count=<n> bookmarks=<n> links=<n>` as a delete weighs whether to ask;
  - `[pdf] combine files=<n> pages=<n> bytes=<n> ms=<n>` as a combine ends, and
    `[pdf] combine-refused reason=<too-many-pages|too-large|file|bake|<refusal>>` where it stops;
  - `[pdf] combine-file-refused reason=<not-a-pdf|file-too-large|unreadable|too-many|too-much|wrong-password|unwritten>`
    as Combine files leaves a file out, or keeps it waiting;
  - `[pdf] combine-document kind=<pdf|canvas|text-document|spreadsheet> baked=<bool> bytes=<n> ms=<n>` as a LiveDoc
    document's tab is written as PDF to join, and `[pdf] combine-document-unread what=<list|document|tab>` for what
    could not be read, `[pdf] combine-spreadsheet-empty` and `[pdf] combine-spreadsheet-unprinted pages=<n>` for a
    spreadsheet that prints nothing or too many pages;
  - the engine, as it combines files, `[pdf] pdfs-combined files=<n> pages=<n> renamed=<n> bookmarks=<n>`, and
    `[pdf] pdfs-combine-refused file=<n>` naming the file it could not combine by its place in the list;
  - `[pdf] split by=<pages|bookmarks|after> parts=<n> made=<n> ms=<n>` as a split ends, and
    `[pdf] split-refused reason=<one|not-a-number|not-a-size|not-a-range|too-many|bake|cut|<refusal>> made=<n>` where it stops;
  - `[pdf] extract pages=<n> made=<n> deleted=<bool> ms=<n>` as an extract ends, and
    `[pdf] extract-refused reason=<bake|cut|too-many|<refusal>> made=<n>` where it stops, a store's refusal by name;
  - the engine, as it keeps a file's pages for an extract, `[pdf] pages-kept count=<n> of=<n>`;
  - the engine, as it puts its pages in the live order, turns and crops them,
    `[pdf] pages-arranged count=<n> moved=<n> deleted=<n> turned=<n> cropped=<n> inserted=<n>`;
  - as the inserted pages are written into the file the engine shows or a bake writes,
    `[pdf] pages-inserted count=<n> copies=<n> blank=<n> fields=<n> marks=<n> lost=<n>`, `lost` those whose source the
    file lacks;
  - a bake that removes pages,
    `[pdf] pages-removed count=<n> fields=<n> links=<n> bookmarks=<n> places=<n> other=<n>`;
  - another person's delete of the page in view, `[pdf] page-deleted-here`;
  - `[pdf] clipboard-pages kind=<picture|text> pages=<n> chars=<n> smaller=<bool> ms=<n>` as Insert ▸ From the
    clipboard has made its pages, and `[pdf] clipboard-pages-refused reason=<reason>` where it makes none, `reason`
    one of `empty`, `denied`, `too-long`, `unlaid`, `unreadable`, `too_large`, `files_full`, `failed`;
  - `[pdf] insert-file-refused reason=<not-a-pdf|file-too-large|unreadable|unwritten|wrong-password|files-full|failed>`
    as Insert from a PDF or from a LiveDoc document leaves a file out or keeps it waiting, and
    `[pdf] insert-file pages=<n> bytes=<n> ms=<n>` as it is kept; a document written as PDF logs Combine files'
    `combine-document`;
  - the engine, as pages of other files are written in,
    `[pdf] pages-inserted-files files=<n> pages=<n> renamed=<n> bookmarks=<n>`, `bookmarks` those the files' branches
    hold, and the surface, for a file not read, `[pdf] pages-file-unread count=<n>`;
  - the engine, as replaced pages are written into the file shown or a bake,
    `[pdf] pages-replaced count=<n> files=<n> pictures=<n> lost=<n>`;
  - `[pdf] replace-refused reason=<not-a-page|too-few>` for a From page Replace cannot take; a file is read and kept
    as Insert's is, logged as `insert-file-refused` and `insert-file`, and a picture as Add picture's,
    `picture-refused` and `picture-added`.

## Errors

| When                           | A person sees                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Deleting every page            | "A PDF needs at least one page."                                                                                 |
| Someone deletes the page shown | "Ada deleted this page.", the view on the next                                                                   |
| A range that names no page     | "There are no pages 40-50. This PDF has 14 pages."                                                               |
| A range of one page, not there | "There is no page 40. This PDF has 14 pages." `(default)`                                                        |
| Select pages takes no range    | "Pages like 1-3, 8, odd, even or landscape." `(default)`                                                         |
| The inserted file is protected | Its password is asked in its row, as Combine files asks it                                                       |
| The inserted file is too large | "scan.pdf is larger than 100 MB, the most LiveDoc holds for one file." `(default)`                               |
| The inserted file is unread    | "scan.pdf couldn't be read." `(default)`                                                                         |
| The inserted file is not kept  | "Your files are full. Free some space, then try again.", else "The PDF couldn't be kept. Try again." `(default)` |
| The inserted file is not a PDF | "Choose a PDF file, or a LiveDoc document."                                                                      |
| The result would be too large  | "These pages would make a file of 141 MB, more than LiveDoc holds for one file."                                 |
| From page is no page of it     | "From page is a page of Scan, 1 to 14." `(default)`                                                              |
| From page leaves too few pages | "From page 12, Scan has 3 pages for 4 pages. Choose an earlier page." `(default)`                                |
| The clipboard holds neither    | "The clipboard holds no picture or text to insert." `(default)`                                                  |
| The clipboard may not be read  | "LiveDoc couldn't read the clipboard. Allow it in your browser, then try again." `(default)`                     |
| Copied text that is too long   | "That text is too long to insert. Copy at most 200,000 characters." `(default)`                                  |
| A copied picture not kept      | As a picture added says it ([Objects](objects.md#pictures)) `(default)`                                          |
| Move to… names no page         | "There is no page 40. This PDF has 14 pages." `(default)`                                                        |
| Margins leave too little       | "These margins leave too little of page 3." `(default)`                                                          |
| A page side out of bounds      | "A page's sides are 1.1 to 5,080 mm." `(default)`                                                                |
| Start at is no number in range | "Start at a whole number from 1 to 99,999." `(default)`                                                          |
| Page labels names no page      | "There is no page 40. This PDF has 14 pages." `(default)`                                                        |
| Page labels' From after to     | "The first page comes after the last." `(default)`                                                               |
| A margin that is no number     | "Margins are numbers of millimetres, 0 or more." `(default)`                                                     |
| Past the most pages a PDF has  | "A PDF holds at most 100,000 pages." `(default)`                                                                 |
| A paste with nothing held      | "Cut a page or copy one first." `(default)`                                                                      |
| Pasting what may not leave     | "Contract's pages can't be copied out of it." `(default)`                                                        |
| Pasting from a protected one   | "Contract is protected. Insert its pages from Insert, which asks its password." `(default)`                      |
| Pasting from one not read      | "Contract couldn't be read." `(default)`                                                                         |
| A cut from one not open        | "Contract isn't open, so its pages stay there too." `(default)`                                                  |
| Splitting too many documents   | "Split makes at most 500 PDF documents at once. Choose more pages a document." `(default)`                       |
| A split that makes one         | "This makes one PDF document. Choose fewer pages a document, or more places to split." `(default)`               |
| Most MB a document not a size  | "Most MB a document is a number from 0.1 to 100." `(default)`                                                    |
| Pages a document not a number  | "Pages a document is a whole number, 1 or more." `(default)`                                                     |
| Extracting too many documents  | "Extract makes at most 500 PDF documents at once." `(default)`                                                   |
| An extract stopped part way    | "3 of 12 PDF documents were made." and what refused the next `(default)`                                         |
| Combining too many files       | "Combine takes at most 100 files." `(default)`                                                                   |
| Combining too many bytes       | "Combine takes at most 500 MB of files at once." `(default)`                                                     |
| A file to combine is no PDF    | "notes.txt is not a PDF." `(default)`                                                                            |
| A file that cannot be combined | "Scan couldn't be combined. Remove it, or try again." `(default)`                                                |
| A document with nothing to add | "Nothing in this document can be combined." `(default)`                                                          |
| Nothing to replace pages with  | "Nothing in this document can be used." `(default)`                                                              |
| A document that is not written | "Roadmap couldn't be written as a PDF." `(default)`                                                              |
| A document that cannot be read | "This document couldn't be read.", with Try again `(default)`                                                    |
