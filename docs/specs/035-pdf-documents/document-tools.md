# Document tools

**Status: built.** Built: [Headers and footers](#headers-and-footers) so far as
[A set](#a-set) says, [Flattening](#flattening), Properties' [Description](#description) with its
[Additional metadata](#additional-metadata) and [Initial view](#initial-view), [Security](#security), [Fonts](#fonts)
and [Size](#size), [Reducing file size](#reducing-file-size) with its Light, Balanced, Smallest and Advanced presets, and
[Changing bookmarks](#changing-bookmarks) and [Making bookmarks from headings](#making-bookmarks-from-headings), and
[Comparing](#comparing) this PDF now with a PDF file, a PDF document, one of its versions or a signed version: pages matched,
word differences, pictures and marks, the summary, the list, Next and Previous, Ignore marks, Ignore headers and
footers, Compare text only, and the report.

Editing's tools that act on a [PDF document](pdf-document.md) as a whole rather than on one object: headers and
footers, page numbers, watermarks, backgrounds, bookmarks, embedded files, properties, flattening, reducing file size
and comparing. Each is an Editor's unless its role line says otherwise ([Editing modes](editing-modes.md)); each is
one undo step, live for everyone. [Building fields](building-fields.md) and
[Redaction and protection](redaction-and-protection.md) have specs of their own.

## Headers and footers

- **Insert > Header and footer ▸ Add…** opens a dialog: six boxes (left, centre, right; header, footer), each taking
  text and tokens from a menu: page number, page count, date (in a format chosen), the document's name, the file's
  title.
- **Look**: font from the document fonts, size, colour, underline; margins from each edge; "Shrink the page to make
  room" scales what is on the page into the room between them
  ([Shrinking the page](#shrinking-the-page-to-make-room)).
- **Pages**: all, a range, odd or even only, "Not on the first page"; different text for odd and even pages.
- **A live preview** on the page in view; presets are named and kept with the account.
- **Page numbers** (Insert > Page numbers) is the same dialog opened on one box with the page number token: its
  style (1, i, a), "Start at", and a pattern ("Page 1 of 14").
- **Update** opens the dialog on what LiveDoc added before; **Remove** takes it out. Several sets may be added, one
  after another.
- A header or footer LiveDoc adds is page content marked as such in the file (as a pagination artifact), so it is
  found again here and by other software, and is not read aloud as body text. One another program added is found by
  the same marking and updated or removed as [Another program's](#another-programs-headers-and-footers) says; text
  that only looks like a header is page text.

- Each of these tools acts on the PDF document that is open. Applying a header, a watermark or a background to
  several files at once, as Acrobat's dialogs offer, is left out: an agent does it, one changeset a document
  ([Agents](agents.md)) `(default)`.

### A set

- **A header and footer set** is what one Add makes: its six boxes' words, one look, its margins and its pages
  `(default)`. Several sets stand on a page at once, each drawn where its own margins put it.
- **A box's words** are text and tokens, at most `PDF_HEADER_MAX_CHARS` characters, a line break starting a new
  line. A token is written in the words as `<<page>>`, `<<pages>>`, `<<date>>`, `<<name>>` or `<<title>>`; the
  dialog's **Insert token** menu puts one at the caret, and a token typed by hand is read the same `(default)`.
- **What each token stands for** `(default)`: `<<page>>` the page's number, its place among the pages standing from
  1, so a page moved, inserted or deleted renumbers every page live; `<<pages>>` how many pages stand; `<<date>>`
  the day the set was added or last updated, in its date format; `<<name>>` the document's name and `<<title>>` the
  file's title (Properties' Title, else the name), each as it stood when the set was added or last updated.
- **Date formats** `(default)`: `20/12/2026`, `20 December 2026`, `2026-12-20`, `12/20/2026`, `December 20, 2026`,
  shown in the menu as the set's own date; the first unless chosen. Month names are English.
- **The look** `(default)`: one font, size, colour and underline for all six boxes. The font is the person's Default
  font until chosen, from the Font control's document fonts; the size from `PDF_HEADER_MIN_SIZE_PT` to
  `PDF_HEADER_MAX_SIZE_PT`, `PDF_HEADER_DEFAULT_SIZE_PT` until chosen; the colour from the one colour picker, black
  until chosen.
- **The margins** `(default)`: top, bottom, left and right, each in millimetres to a tenth, as Crop pages' are
  ([Organising pages](organising-pages.md#rotating-cropping-and-resizing)), from 0 to `PDF_HEADER_MAX_MARGIN_PT`;
  `PDF_HEADER_DEFAULT_TOP_PT` and `PDF_HEADER_DEFAULT_BOTTOM_PT` above and below, `PDF_HEADER_DEFAULT_SIDE_PT` either
  side, until set: Acrobat's own. One that is no number, or past its limit, is said under the fields
  ([Errors](#errors)).
- **The pages** `(default)`: all, or a range from one page number to another; of those all, the odd or the even
  numbers; and "Not on the first page" leaves the first page standing out whatever the range. The pages are judged
  by their numbers as they stand, so a set follows the pages as they move.
- **A set holds at least one box with words**: Add and Update are dimmed while every box is empty `(default)`.
- **At most `PDF_HEADER_SETS_MAX` sets** stand in a document; Add past it is refused, said "This PDF has as many
  headers and footers as it can hold." `(default)`.
- **Page numbers** `(default)`: a set's page number takes a style, `1`, `i`, `I`, `a` or `A`, as a page label's
  ([Organising pages](organising-pages.md#page-labels)), and "Start at", the number the first page takes, from 1 to
  `PDF_PAGE_LABEL_MAX_START`: `<<page>>` is then the page's place plus "Start at" less one, in the style. Figures from
  1 until chosen. `<<pages>>` stays how many pages stand.
- **Different on even pages** `(default)`: a tick; ticked, the set holds a second six boxes, which the pages with even
  numbers take, and the first six the odd. A box empty in the even six draws nothing on an even page.
- **Built so far**: everything above, and [Another program's](#another-programs-headers-and-footers);
  presets as [Presets](#presets) says; and [Shrinking the page](#shrinking-the-page-to-make-room).

### Where a set stands on a page

- **The frame** is the page as shown: its crop box, turned as the page is, so a header sits at the top as the page
  is read, live as the page is turned or cropped `(default)`.
- **The header's** first line's top stands the top margin below the frame's top, and its lines go down; **the
  footer's** last line's bottom stands the bottom margin above the frame's bottom `(default)`. A line is the font's
  ascent above its baseline and its descent below, as a text box's.
- **Each box spans the frame** between the left and right margins: the left box's words start at the left margin, the
  right box's end at the right margin, the centre box's are centred between them `(default)`. Boxes that meet are
  drawn over each other, as Acrobat draws them.
- **A line too long for the frame breaks** as a text box's words do, pushing the lines after it down; a box is placed
  by its own line breaks, so a footer whose line breaks reaches below its margin `(default)`.

### The dialog

- **Add** opens it with every box empty and the defaults above `(default)`. **Update** opens it on a set;
  **Remove** takes one out. With several sets, Update and Remove ask which first, each named by its first words
  ("Footer, centre: Page <<page>> of <<pages>>") in the order added; Remove also
  offers **All** `(default)`.
- **Its parts, top to bottom** `(default)`: Different on even pages, which shows Odd pages and Even pages as two tabs;
  the six boxes as two rows of three, Header then Footer, with Insert token, Insert page number and Date format below
  them; Page number's Style and Start at; Font, Size, Colour and Underline; Margins; Pages; and the preview beside.
- **Insert page number** `(default)` puts a pattern at the caret, as Insert token does: `1`, `Page 1`, `1 of 14`,
  `Page 1 of 14` or `- 1 -`, its numbers the tokens.
- **Insert > Page numbers** opens Add with the footer's centre holding `<<page>>` and its caret after it `(default)`.
- **The preview** is the page in view drawn with the set as it stands in the dialog, beside its text equal
  ("Header, left: Annual report; Footer, centre: Page 3 of 14"); it is drawn again a pause after each change
  (`PDF_HEADER_PREVIEW_MS`) `(default)`. Nothing is written until Add or Update; Cancel and Escape leave the document
  as it was.
- **Add and Update are one step each** of the person's undo, live for everyone; Remove too.

### Shrinking the page to make room

- **"Shrink the page to make room"** is a tick in the dialog, off, under Margins `(default)`: ticked, Add scales what is
  on each page the set stands on, with its marks, fields and links, so that it lies between the header and the footer
  ([Scaling a page's content](organising-pages.md#scaling-a-pages-content)) (Webber, 2026-12-22).
- **Only Add offers it** `(default)`: a set updated would shrink the page a second time. Replacing another program's
  offers it no more than Update does.
- **The room on a page** `(default)` is the page as shown less the header's band and the footer's: from the page's edge
  over the set's margin and its lines, counted by their own line breaks, to `PDF_HEADER_ROOM_GAP_PT` past them. A page
  the set draws no header on keeps its top, one with no footer its bottom.
- **The content** is scaled to the room's height, its proportions kept, and centred across `(default)`. The page stays its
  size, and the set is written at its own size.
- **The set is written with it**, in the same replacement: ⌘Z takes back neither, version history both `(default)`. The
  words under the tick say so: "Everything on the page is made smaller. Undo can't take this back; version history can.",
  its last clause left out in This Browser.
- **The preview** shows the page shrunk, the set at its size `(default)`.
- **A room under `PDF_HEADER_ROOM_MIN_SHARE`** of the page's height is refused: "The header and footer leave too little of
  page 3." `(default)`.
- **A preset does not hold the tick** `(default)`: it is what one Add does, not how a set looks.

### Presets

- **A preset** is a set's settings given a name, to start another set from `(default)`: its six boxes (and the even
  six), page numbers, look, margins, pages and date format. What a set holds of its document (its date, the
  document's name and the file's title, when it was added) is never in a preset: a set made from one takes them as
  any set does.
- **Kept in LiveDoc for their maker, owner-scoped as [custom stamps](custom-stamps.md#where-they-are-kept) are**: a
  guest's under this browser's guest id, taken to the account on sign-up; an account's wherever they sign in;
  deleting the account deletes them. Oldest first. At most `PDF_HEADER_PRESETS_MAX` an owner; a name at most
  `PDF_HEADER_PRESET_NAME_MAX_CHARS` characters, not empty, and unique for its owner, case aside.
- **In the dialog** `(default)`: a **Preset** menu at its top, "None" until one is chosen, then the owner's presets
  by name. Choosing one puts its settings in the dialog, the preview with them; nothing is written until Add or
  Update. Under it, **Save as preset…** opens a name field in place with **Save** (or Enter) and **Cancel** (or
  Escape), dimmed while every box is empty; **Delete preset** deletes the one chosen, asking "Delete the preset
  <name>?" with **Delete** and **Cancel**.
- Said under the Preset menu `(default)`: "Give the preset a name.", "You have a preset with that name.", "You can
  keep at most 50 presets.", "Couldn't read your presets." with **Try again**, "Couldn't save that change. Try
  again."; while they are read the menu says "Reading presets…".
- **Share roles**: presets are the person's own, so whoever may add a header and footer (an Editor) uses them.
- `/api/header-footer-presets`, owner-scoped (`requireOwner`), guests included:

| Request                                 | Body                     | Answer            |
| --------------------------------------- | ------------------------ | ----------------- |
| `GET /api/header-footer-presets`        |                          | `200 { presets }` |
| `POST /api/header-footer-presets`       | `{ id, name, settings }` | `201 { preset }`  |
| `DELETE /api/header-footer-presets/:id` |                          | `204`             |

| Refusal                          | Status | When                                                                            |
| -------------------------------- | ------ | ------------------------------------------------------------------------------- |
| `header_footer_preset_invalid`   | 400    | An id not `preset-<uuid>`, a name empty or too long, settings no set's settings |
| `header_footer_preset_exists`    | 409    | The id is taken (a create sent again), or the owner has a preset of that name   |
| `too_many_header_footer_presets` | 409    | The owner keeps `PDF_HEADER_PRESETS_MAX` presets already                        |
| `header_footer_preset_not_found` | 404    | No preset of that id is the owner's (another's reads as none)                   |

- The api logs `[header-footer-presets] created id=<id>`, `deleted id=<id>` and `refused reason=<name>`, never a
  preset's name nor its words. The browser logs `[pdf] header-presets-read presets=<n>`,
  `[pdf] header-presets-changed how=<saved|deleted>` and `[pdf] header-presets-failed reason=<read|saved|deleted>`.
  Saving one counts `Pdf · Changed · HeaderFooter.PresetSaved`, choosing one `Pdf · Selected · HeaderFooter.Preset`.

### Another program's headers and footers

- **Found by their marking** `(default)`: page content in marked content `/Artifact` of `/Type /Pagination` and
  `/Subtype /Header` or `/Footer` with no `/LiveDocSet`, as Acrobat and other programs write them, its properties
  written in place or named from the page's `/Properties`. Only a page's own content streams are read, not the forms
  they draw. Unmarked text that looks like a header is page text.
- **One entry for all of them** `(default)`: their words and settings are not read, so wherever sets are listed they
  are one more, "Added by another program", after LiveDoc's own. They count toward no limit.
- **Looked for once a file**, when an Editor first enters Editing, and never in Reviewing or Viewing `(default)`.
- **Remove** takes them out of every page, as a set of the file is taken out: the pages are drawn without them at
  once, for everyone, and written without. Remove's **All** takes them out with LiveDoc's own.
- **Update** opens Add's dialog with every box empty, saying "This replaces the header and footer another program
  added." under the title; its button, **Replace**, takes theirs out and adds the set made, one undo step
  `(default)`.
- **Matched by order** `(default)`: the reader draws a page's objects and the scan reads its marked content, so the
  sections of theirs on a page are matched to the objects drawn in them in order; where the two counts differ, a page
  whose sections are all of one kind is still matched by kind, and any other is left as it is, logged.

### In the file

- **Each box is page content**, its words drawn in its font as a text box's are, in LiveDoc's face of it, never a font
  the page already holds (one of them may have come with a set taken out as it is drawn), embedded as a subset, each
  line inside marked content `/Artifact` with `/Type /Pagination`, `/Subtype /Header` or `/Footer`, and
  `/LiveDocSet`, the set's id `(default)`. Readers that read aloud leave artifacts out, as
  [Accessibility](accessibility.md) reads them.
- **The set itself is kept in the file** under the catalog's page-piece dictionary, `/PieceInfo /LiveDoc /Private
/HeaderFooters`: each set's id and its settings, as JSON text, so Update finds it again in the file `(default)`.
  `/LastModified` is the latest date among the sets.
- **Writing a set is a rewrite** ([Saving](saving.md#addition-or-rewrite)): every page it stands on is written
  anew. A file opened again shows its sets as written, from the page-piece dictionary, and Update and Remove act on
  them as on one added live: each draws the page without the set's marked content and writes it so.
- **Before a set is added, updated or removed on a signed file**, the warning of
  [Signing](signing.md#changes-after-a-signature) is shown first.

## Watermarks

- **Insert > Watermark ▸ Add…; Update…; Remove**: text (font, size, colour) or a picture or a PDF page; rotation
  (none, 45° either way, custom), opacity, scale relative to the page, position (centred, or offsets from an edge),
  **behind** or **in front of** the page content, the pages it goes on.
- "Show when printing" and "Show on screen" are separate ticks, as the format allows.
- **Update** and **Remove** as headers and footers; several watermarks may be added.
- A watermark is page content marked as a watermark artifact; one is told from a mark by that.
- **Built**: everything below.

### A watermark

- **A watermark** is what one Add makes: its source, its turn, its opacity, its place, behind or in front, and its
  pages `(default)`. Several stand on a page at once, drawn in the order added.
- **Its source** `(default)`: **Text**, its words in a look; **A picture**, one file; or **A page of a PDF**, one page
  of a PDF file. Text until chosen. A watermark has one source: changing it in Update leaves the other's settings.
- **Its words** are at most `PDF_WATERMARK_MAX_CHARS` characters, a line break starting a new line, each line centred
  on the others `(default)`. A watermark holds words: Add and Update are dimmed while it has none.
- **The look** `(default)`: font from the Font control's document fonts, the person's Default font until chosen; size
  from `PDF_WATERMARK_MIN_SIZE_PT` to `PDF_WATERMARK_MAX_SIZE_PT`, `PDF_WATERMARK_DEFAULT_SIZE_PT` until chosen;
  colour from the one colour picker, black until chosen.
- **A picture and a page of a PDF** are offered where the deployment keeps files, as Insert > Picture is; where it
  keeps none, a watermark is words alone `(default)`.
- **A picture** `(default)` is chosen as Insert > Picture chooses one, a PNG, JPEG, GIF, WebP, AVIF or SVG, and kept
  as an added picture is ([Objects](objects.md#pictures)): a blob of the document, drawn into a PNG where its own
  encoding is not one, one past `PDF_PICTURE_MAX_BYTES` drawn smaller only when asked. It is kept as it is chosen,
  before Add, so the preview draws it.
- **A page of a PDF** `(default)`: a file chosen as Insert pages from a PDF chooses one, its password asked in its row,
  kept as a blob of the document with its protection lifted, as soon as it is read; and its **Page**, a page number
  of it, 1 until chosen. What is drawn is the page as its file shows it: its crop box, turned as the page is, its own
  content only, without its marks, fields and links.
- **Its name** is the file's, as chosen, at most `PDF_WATERMARK_MAX_NAME_CHARS` characters: what names the watermark
  where several are listed ("logo.png", "letterhead.pdf, page 2").
- **The scale** `(default)` of a picture or a page: a whole percentage from `PDF_WATERMARK_MIN_SCALE` to
  `PDF_WATERMARK_MAX_SCALE`, with **Relative to the page** ticked or not. Ticked, the largest size within that share
  of the page's width and height as shown, its proportions kept; unticked, that share of its own size, a picture's
  pixels at 96 to the inch and a page's crop box as it is. Relative to the page, `PDF_WATERMARK_DEFAULT_SCALE` until
  chosen.
- **A text watermark's scale** `(default)`: its words' Size, or, with Relative to the page ticked, the size whose lines
  as laid out fit within the Scale's share of the page's width and height as shown, their proportions kept, held
  within `PDF_WATERMARK_MIN_SIZE_PT` and `PDF_WATERMARK_MAX_FITTED_SIZE_PT`. Unticked until chosen; Size is dimmed
  while it is ticked, and kept for when it is not.
- **The turn** `(default)`: None, 45°, −45°, or Custom, a whole number of degrees from −180 to 180, anticlockwise as
  the page is read; 45° until chosen.
- **The opacity** `(default)`: a whole percentage from 0 to 100, `PDF_WATERMARK_DEFAULT_OPACITY` until chosen.
- **The place** `(default)`: the middle of its words, picture or page stands at the middle of the page as shown (its
  frame, as a
  header's), moved by a horizontal and a vertical offset in millimetres to a tenth, right and up, each at most
  `PDF_WATERMARK_MAX_OFFSET_PT` either way; 0 and 0 until set.
- **Behind or in front** `(default)`: **In front of the page** draws it after the page's own content, **Behind the
  page** before it, so the page's own content covers it; in front until chosen, as Acrobat's.
- **The pages** are chosen as a header and footer set's ([A set](#a-set)) `(default)`.
- **Show when printing** and **Show on screen** `(default)`: two ticks, both ticked until unticked; at least one stays
  ticked, so the other is dimmed while one is not. On screen means LiveDoc's pages, thumbnails and the dialog's preview,
  and every reader's; printing means a print, LiveDoc's included, whether the browser prints the file or LiveDoc draws
  its pages as pictures. The preview's text equal says "(printed only)" or "(on screen only)" after the words.
- **At most `PDF_WATERMARKS_MAX` watermarks** stand in a document; Add past it is refused, said "This PDF has as
  many watermarks as it can hold." `(default)`.
- **The dialog** `(default)`: Source, as three choices; Text with Font, Size and Colour, or Choose a picture… or
  Choose a PDF… with the file's name, its password row and Page; Scale with Relative to the page; Rotation; Opacity;
  Position's two offsets; Behind or in front; Show when printing and Show on screen; Pages; and the preview beside, as headers and footers'
  ([The dialog](#the-dialog)), with Update, Remove, All and the choice among several named by their words ("DRAFT") or
  their file's name. Add and Update are dimmed while a picture or page watermark has no file. Each of Add, Update and
  Remove is one undo step.

### A watermark in the file

- **Its words are page content** drawn as a text box's, each line in marked content `/Artifact` with
  `/Type /Pagination`, `/Subtype /Watermark` and `/LiveDocSet`, its id; its opacity is the graphics state's fill
  opacity `(default)`.
- **A picture or a page is one form** of its own, written once in the file however many pages it stands on, drawn on
  each in the same marked content; inside the form, the picture or the page is drawn at the watermark's opacity, as
  the graphics state's fill opacity `(default)`. A picture is written in its own encoding, as an added picture is; a
  page's content and what it uses are copied from its file.
- **Shown only when printing, or only on screen**, a watermark is drawn inside optional content of its own: marked
  content `/OC` around its artifact, naming an optional content group `/Name (Watermark)` with `/LiveDocSet`, its
  id, and `/Usage` of `/PageElement /Subtype /W`, `/Print /PrintState` and `/View /ViewState` `/ON` or `/OFF`, listed
  in the catalog's `/OCProperties` and in its default configuration's `/AS` for the `/View` and `/Print` events, as
  Acrobat writes a watermark's `(default)`. A file's own layers are kept as they are; a group of LiveDoc's whose
  watermark no longer needs one is taken out.
- **Its file stays a blob of the document** while the watermark stands, held as an added picture's is
  ([Live editing and storage](live-editing-and-storage.md#storage)); one not to hand is not drawn, logged, and stops a
  bake as a missing picture does.
- **Kept with the header and footer sets** under `/PieceInfo /LiveDoc /Private /Watermarks`, each its id and settings
  as JSON text `(default)`; writing one is a rewrite of every page it stands on, as a set's
  ([In the file](#in-the-file)).
- **Another program's watermarks** are found as its headers and footers are
  ([Another program's](#another-programs-headers-and-footers)), by `/Subtype /Watermark`: one more entry, "Added by
  another program", Remove taking them out of every page and Update replacing them with the watermark made.

## Backgrounds

- **Insert > Background ▸ Add…; Update…; Remove**: a colour from the one
  [colour picker](../004-interface-design/colour-picker.md) or a picture or a PDF page, with opacity, scale, position
  and the pages it goes on, drawn behind everything.
- **One background at a time** `(default)`: a document has at most one background LiveDoc manages. Add is offered while
  none stands; once one does, Update changes it and Remove takes it out, so another is never added over it unasked.
- A background is not a person's Dark pages: it is in the file, for everyone.

### A background

- **Its source** `(default)`: **Colour**, the one colour picker's, `PDF_BACKGROUND_DEFAULT_COLOUR` until chosen; **A
  picture**; or **A page of a PDF**, each chosen, kept and named as a watermark's ([A watermark](#a-watermark)). Colour
  until chosen; offered where the deployment keeps files, as a watermark's are.
- **A colour fills the page as shown**: its crop box, whatever its turn; scale, position and rotation are not asked of
  it `(default)`.
- **A picture or a page** takes a scale, relative to the page or not, as a watermark's, relative at 100% until chosen,
  so it covers the page as far as its proportions let it; a rotation and a position as a watermark's, None and the
  middle until chosen `(default)`.
- **The opacity** `(default)`: a whole percentage from 0 to 100, 100 until chosen.
- **The pages** are chosen as a header and footer set's `(default)`.
- **Behind everything** `(default)`: drawn before the page's own content and before every watermark behind it.
- **The dialog** `(default)`: Source; Colour, or the file's fields with Scale and Relative to the page; Rotation;
  Opacity; Position; Pages; and the preview beside, its text equal "Background: <colour, or the file's name>". Add and
  Update are one undo step each, dimmed while a picture or page background has no file; Remove too.

### A background in the file

- **Page content**, as a watermark's: a colour a filled rectangle over the crop box, a picture or a page one form
  written once, each in marked content `/Artifact` with `/Type /Pagination`, `/Subtype /Background` and
  `/LiveDocSet`, its id; its opacity the fill opacity `(default)`.
- **Kept** under `/PieceInfo /LiveDoc /Private /Backgrounds`, its id and settings as JSON text, beside the sets and
  watermarks, and written as theirs are: a rewrite of every page it stands on `(default)`.
- **Another program's background** is found by `/Subtype /Background` as its watermarks are, and listed as one more,
  "Added by another program": Remove takes it out of every page, and Update replaces it with the background made
  `(default)`. While theirs stands, Add is not offered.

## Bookmarks

A **bookmark** is an entry of the PDF's outline: a title and the place it opens. The Outline panel shows them in
every mode; Editing changes them.

- **Add** (Insert > Bookmark, ⌘⇧B `(default)`; Acrobat's ⌘B is bold in a text box here): a bookmark to the page
  and zoom in view, titled by the selected text or "Page 3", under the selected bookmark.
- **Rename** in place; **Set destination** to the view in front; **Delete**, with its children, asked first.
- **Nest and reorder** by dragging, or by ⌥ with the arrow keys; **Expand all**, **Collapse all**.
- **Look**: bold, italic and a colour, as the format allows.
- **Make bookmarks from headings**: in a tagged file, one a heading, nested by level; in an untagged file, from text
  whose size stands out, listed for the person to tick before any is made.
- A bookmark that runs an action other than going to a place is shown, kept untouched and never run
  ([Security](security.md#links-and-actions)).
- A bookmark whose page was deleted reads "Goes nowhere" until retargeted or deleted.
- Bookmarks are in the file's outline, written at a bake as an addition `(default)`.

### Changing bookmarks

- **Where** `(default)`: in Editing, the Bookmarks tab shows **Add bookmark** above the tree, and each bookmark a
  **More** menu (⋯, and the context menu): Rename, Set destination, Set web address…, Look…, Move up, Move down,
  Indent, Outdent and Delete.
  F2 renames the bookmark focused and Delete deletes it; the empty tab's "Add a bookmark" adds the first.
- **Add** puts the new bookmark last under the bookmark focused in the tree, or last at the top level where none is,
  and opens it for renaming; its title is the text selected on the page, its first line cut to `PDF_NAME_MAX_CHARS`,
  else "Page 3" by the page in view's label or number; it leads to the page in view at the view's top and zoom.
- **Rename** turns the title into a field: Enter or leaving it keeps the words, Escape keeps the title as it was; an
  empty title, or one of spaces, keeps it as it was. A title is at most `PDF_NAME_MAX_CHARS`.
- **Set destination** leads the bookmark to the page in view at the view's top and zoom, said politely ("Bookmark
  set to page 3."); a bookmark that runs another action than going to a place or an address is never offered it, and
  keeps its action.
- **Set web address…** `(default)` opens "Bookmark web address" with a **Web address** field, the bookmark's own address
  first where it leads to one, and **Apply** (or Enter): the address is read as the Link tool reads one
  ([Objects](objects.md#links)), a bare domain taking https:// and a bare email address mailto:, and the bookmark
  leads there, said politely ("Bookmark set to https://example.com/terms."). One refused is said under the field and
  the dialog stays open. It is offered where Set destination is.
- **Delete** asks first where the bookmark has bookmarks under it ("Delete "Part A" and the 4 bookmarks under it?"),
  and takes them with it; a bookmark with none under it goes at once. Undo brings either back.
- **Move** `(default)`: Move up (⌥↑) and Move down (⌥↓) swap a bookmark with the one before or after it under the
  same parent; Indent (⌥→) puts it last under the bookmark before it, and unfolds that one; Outdent (⌥←) puts it
  right after its parent, under its parent's parent. Those under a bookmark move with it. Where a move has nowhere to
  go, its menu entry is dimmed and its keys do nothing.
- **Drag** `(default)`: a bookmark dropped on the top quarter of another goes before it, on the bottom quarter after
  it, and on the middle last under it, which unfolds; a line, or a ring round the bookmark, shows where while it is
  dragged. A bookmark is never dropped on itself or on one under it. The menu's moves are the way without dragging.
- **Moves not made** `(default)`: one that would put a bookmark, or the deepest under it, past
  `PDF_BOOKMARK_MAX_DEPTH` levels; one under, before or after a bookmark with no place in the stored file to be named
  by, but at the top level.
- **After a move** focus stays on the bookmark moved, which the tree names with its new level and place.
- **Expand all** and **Collapse all** `(default)`: one button above the tree, in every mode, shown where a bookmark
  has bookmarks under it; it reads Expand all until every one is unfolded, then Collapse all. ⇧\* expands every one.
- **Look** `(default)`: Look… opens a dialog titled "Bookmark look" with **Bold** and **Italic** ticks and a
  **Colour** from the one colour picker, its leading option **Automatic** (no colour of its own); **Apply** makes what
  changed one step. In the tree, in every mode, a bold bookmark's title is bold and an italic one's italic; one with a
  colour shows it as a dot before its title, the title keeping the panel's ink so it reads in both schemes, and the
  dot named by its colour word or hex ("Colour: red") to a screen reader.
- Each is one undo step, live for everyone; a bookmark changed by two people takes each property's later value.
- **Bookmarks under pages inserted** (Include bookmarks) are shown and followed, and are not changed here
  `(default)`: they have no place in the stored file to be named by.
- **The live change**: the `document` root's entry `bookmark:<id>`, `<id>` a bookmark of the stored file's object
  number (`o:12`) or a fresh one (`n:<id>`) for one added: `title`, `parent` (a bookmark's id, or `null` for the top
  level), `rank` (a rank among its parent's bookmarks, as a page's), `to` (`{ page, top, zoom }`, a page by its page
  name, `top` the height in page points or `null`, `zoom` a share of the page's own size or `null`; or `{ address }`, an
  address as a reader opens it, as an added link's), `bold` and
  `italic` (`true` or `false`), `colour` (`#rrggbb`, or `null` for Automatic), and `deleted` `true`. A bookmark of the stored file holds only what changed of it, and stands at its own place among its parent's
  until its `rank` is set; one added holds all but `deleted` `(default)`. An entry naming no bookmark, a parent that
  is none or is under it, or a property out of its limits is read as no change, the property as none.
- **A move** sets the bookmark's `parent` and a `rank` between its new neighbours'; where the two stand at one rank
  (two added at once), every bookmark under that parent that may be named is given a rank anew, in the order shown.
- **In the file**: bookmarks alone are written as an addition ([Saving](saving.md#addition-or-rewrite)): where any
  is changed, the outline is written anew in the order shown; a bookmark of the file keeps its own object, its
  action and every entry the outline does not order, with its title, destination and look as changed (its style
  flags `/F`, bold 2 and italic 1, other bits kept; its colour `/C` as RGB, taken away for Automatic); one added is a new
  object leading by an explicit destination (`/XYZ`); one led to an address leads by a `URI` action in place of its
  destination, and one led to a page again by a destination in place of its action; one deleted leaves the outline.
  A bookmark that leads to a page no longer in the document is written with no destination.

### Making bookmarks from headings

- **Where** `(default)`: Insert > Bookmarks from headings, in Editing, opens a dialog titled "Bookmarks from
  headings" that says "Looking for headings…" while every page is read; headings that cannot be read say "The
  headings couldn't be read." and log `[pdf] headings-failed`.
- **The headings found**: in a tagged file, each heading element (`H1` to `H6`, and `H` as level 1), its words those
  of the text it holds, in the tags' order; in an untagged file, or one whose tags name no heading, each block of
  text whose size stands out: set at least `PDF_HEADING_SIZE_RATIO` times the body size (the size most of the
  document's characters are set at), of at most two lines and `PDF_NAME_MAX_CHARS` characters, its level by its size
  among those found, the largest 1, at most 6 `(default)`. At most `PDF_HEADINGS_MAX` are listed, and the dialog says so where there are more.
- **The list** shows each heading indented by its level with its page ("Page 3"), each with a tick, all ticked; the
  line above it says where they came from: "From this PDF's tags." or "From text set larger than the body. Untick any
  that is not a heading." **Make bookmarks** adds those ticked; none found says "This PDF has no headings LiveDoc can
  find." and offers only Close `(default)`.
- **What is made**: one bookmark a heading ticked, after every bookmark there is, at the top level, nested by level (a
  heading under the last ticked one before it of a smaller level), titled by its words and leading to its page at its
  top; all of them one undo step, live for everyone `(default)`.
- **On the live change**: each an added bookmark's entry, as Add makes one.

## Embedded files

A file the PDF carries inside it. The Embedded files panel lists them in every mode
([Security](security.md#embedded-files)); Editing changes them.

- **Add** (Insert > Embedded file, or a drop on the panel): any file under the blob store's cap; shown with its name,
  size, type and an optional description.
- **Rename**, **edit the description**, **delete**; **Save** and, for a PDF, **Open** are everyone's who may read.
  ([Changing embedded files](#changing-embedded-files))
- A file pinned to a place on a page is a [Pinned file mark](marks.md#kinds), Reviewing's; the panel lists those
  too, with their page.
- An added file is a blob named in the change; the bake embeds it.
- A portfolio (a PDF that is a collection of files) shows its cover page and lists its files here, each saved or, if
  a PDF, opened as a new PDF document; its layout and navigator are not shown, and are kept untouched.

### Changing embedded files

An Editor in Editing changes the list in the Embedded files panel, each act one step of undo, live for everyone
`(default)`:

- **Add file…**, a button at the top of the panel, and Insert > Embedded file both open the browser's file picker; a
  file dropped on the panel is added the same way. Several files chosen or dropped are added together, one step, and
  the panel says "Embedded file added." or "3 embedded files added."; the button reads "Adding…" while they are sent
  `(default)`.
- **An added file** is sent to the blob store as the person's own, as a Pinned file's is
  ([Marks](marks.md#kinds)), at most `PDF_EMBEDDED_FILE_MAX_BYTES`; it holds the file's key, its name as the browser
  gives it, cleaned as an embedded file's is ([Security](security.md#embedded-files)), its size, its type, no
  description, and when it was added. It is listed after the file's own, in the order added, and saved or opened
  from its blob as any is.
- **Edit…** on a row opens a dialog titled "Edit embedded file" with **Name** and **Description** and **Save**: the
  name is cleaned as any is, 1 to `PDF_NAME_MAX_CHARS` characters, and an empty one says "A file needs a name."; the
  description is at most `PDF_PROPERTY_MAX_CHARS`, empty for none. Saving what was there changes nothing; a change
  says "Embedded file changed." `(default)`.
- **Delete** on a row takes the file out at once, one step; undo brings it back. The panel says "Embedded file
  deleted." `(default)`.
- Past `PDF_EMBEDDED_FILES_MAX` files standing, an add is refused: "This PDF has as many embedded files as LiveDoc
  adds (500)."
- Two files may share a name, as a PDF's may; only the key the tree files them under is kept apart.
- A file that is not sent stops the add, and nothing of it is added.
- A certification that forbids changing pages forbids these too ([Signing](signing.md#certified-files)); they are
  an addition, so a signature stays valid ([Saving](saving.md#addition-or-rewrite)).

### An embedded file in the file

- **A file of the stored file is named by its place** among the file's embedded files, counted as the reader counts
  them: the pairs of the `EmbeddedFiles` name tree in order, a node's `Names` read before its `Kids`, to a depth of
  32, each node once (`f:<n>`, from 0) `(default)`. An added file is named by a fresh id (`n:<id>`).
- **Written as an addition** `(default)`: an added file as a file specification (`/F` and `/UF` its name, `/Desc`
  where it has one, `/EF /F` its stream with `/Subtype` its type where it has one and `/Params` its `/Size` and its
  `/CreationDate` and `/ModDate`, when it was added); its key in the tree its name, with " (2)", " (3)" and on before
  the ending where the tree holds that key already.
- **A rename** sets the file specification's `/F` and `/UF` and drops its `/DOS`, `/Mac` and `/Unix`; **a
  description** sets or drops its `/Desc`; the stream is never touched.
- **A deletion** takes its pair out of the tree; the file's bytes stay in the earlier part of the file until a
  rewrite or [removing hidden information](redaction-and-protection.md#removing-hidden-information) drops them.
- Where anything is added or deleted, the tree is written anew as one node of every pair standing, sorted by key, a
  file specification written directly in a node moved to its own object; renames alone change only the file
  specifications.
- A file named that the tree does not hold, or whose place holds no file specification, is passed over and counted
  lost (`[pdf] embedded-files-written added=<n> renamed=<n> removed=<n> lost=<n>`).

## Properties

File > Properties, a dialog with four tabs, readable by everyone who reads the document:

| Tab             | Shows                                                                                                                                                                                  | An Editor changes                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Description** | Title, author, subject, keywords; created and modified; the program that made it; PDF version; page size; pages; size; tagged or not; conformance claims; "Fast web view" (linearised) | Title, author, subject, keywords; custom properties (name and value), added and removed |
| **Security**    | Protection and what the permissions ask; signatures; what the file wanted to do and was not allowed; how many scripts it carries, none run                                             | [Protection](redaction-and-protection.md#protection)                                    |
| **Fonts**       | Every font: its name, type, whether embedded and subset, its encoding                                                                                                                  | Nothing                                                                                 |
| **Size**        | What takes the file's bytes: pictures, fonts, page content, marks, fields, embedded files, structure, and the rest                                                                     | [Reducing file size](#reducing-file-size)                                               |

- **Additional metadata** (under Description): the file's XMP metadata as a read-only tree, for whoever needs to see
  exactly what the file says ([Additional metadata](#additional-metadata)). Importing and exporting XMP files is
  left out.
- **Initial view** (under Description, an Editor's): the page, zoom and page display a reader opens the file with,
  and whether its bookmarks panel shows; LiveDoc honours a file's initial page and zoom on first open and nothing
  more ([Initial view](#initial-view)).
- The file's two metadata homes (its information dictionary and its XMP metadata) are kept in step: a changed value
  is written to both.
- The document's **name** in LiveDoc is the file's name, never its Title property; changing one does not change the
  other.

### Description

- **The fields** `(default)`: Title, Author, Subject and Keywords, each a text field, read only but for an Editor in
  Editing; then, as text, File name (the document's name), Created, Modified, Application (the file's creator),
  PDF producer, PDF version, Page size (the first page's, in millimetres as Resize pages gives them, as
  "210 × 297 mm (A4)"), Pages, File size (the stored file's, as the title row's pill gives it), Tagged PDF (Yes or
  No), Conformance (each claim the metadata makes, as "PDF/A-2b" or "PDF/UA-1", or None) and Fast web view (Yes where
  the file is linearised, else No). A value the file does not give reads "None".
- **While the properties are read** the dialog says "Reading properties…"; ones that cannot be read say "The
  properties couldn't be read." and log `[pdf] properties-failed` `(default)`.
- **A value shown** is the file's information dictionary's, else its XMP metadata's, else nothing, with the live
  change over it where there is one; a date reads in the person's locale, and one that is no date reads as written.
- **Custom properties** `(default)` list under the fields, each a name and its value, read only but for an Editor in
  Editing, who adds one (**Add property**: a name of letters and digits starting with a letter, at most 64, not one
  the standard names, nor one listed), changes a value, and removes one (its **Remove**). A file's own custom
  properties are its information dictionary's entries the standard does not name whose values are text, at most
  `PDF_CUSTOM_PROPERTIES_MAX` listed; others are kept untouched.
- **Apply** makes what changed one undo step, live for everyone; **Cancel**, Escape or the close button changes
  nothing `(default)`. A Participant and a Viewer see the same, every field read only, and no Apply; its × closes it.
- **The live change**: the `document` root's entry `properties`, a key a standard property set (`title`, `author`,
  `subject`, `keywords`, each text of at most `PDF_PROPERTY_MAX_CHARS`, an empty one taking the property away), and
  the entry `custom:<name>` for a custom property, `{ value }`, `value` text of at most `PDF_PROPERTY_MAX_CHARS`, or
  `null` where a file's own is removed; removing one added here removes its entry. Two people setting two properties
  both stand; one property set twice, the later wins `(default)`.
- **In the file**: properties alone are written as an addition ([Saving](saving.md#addition-or-rewrite)): the
  information dictionary's entries set or taken away, and the XMP metadata's in step (`dc:title`, `dc:creator`,
  `dc:description`, `pdf:Keywords` and `dc:subject`, a custom property as `pdfx:<name>`), every other part of either
  kept as it was. A file with no XMP metadata is given one holding them; one whose XMP cannot be read keeps it as it
  is, and logs `[pdf] xmp-unwritable` `(default)`. The dates and the producer are never changed by it.
- On a certified file, Apply is refused as a change to its pages is ([Signing](signing.md#certified-files)).

### Additional metadata

Read only, for everyone who reads the document `(default)`:

- **Where**: a closed disclosure, "Additional metadata", last on Description; the stored file's XMP metadata is read
  as it is first opened, saying "Reading…" meanwhile, and "This couldn't be read." with
  `[pdf] properties-failed part=xmp` where it cannot be.
- **The tree**: a branch a schema, in the order the metadata first uses it, named by its prefix and namespace
  ("dc (http://purl.org/dc/elements/1.1/)"), holding its properties in the order written, each by its prefixed name
  ("dc:title"); every description's properties are read, attributes and elements alike.
- **A property's value**: text reads as written, trimmed; a reference (`rdf:resource`) as its address; an array
  (`rdf:Seq`, `rdf:Bag`, `rdf:Alt`) is a branch of its items, numbered "[1]", "[2]", an `rdf:Alt`'s named by
  language where they have one ("[x-default]"); a structure (`rdf:parseType="Resource"`, or a nested description)
  is a branch of its fields, by prefixed name. A branch with nothing in it reads "(empty)".
- **None**: a file with no XMP metadata says "This PDF has no XMP metadata."; one this cannot read (no XML, no RDF,
  or past `PDF_XMP_MAX_BYTES`) says "Its XMP metadata couldn't be read.".
- **Limits**: at most `PDF_XMP_TREE_NODES_MAX` entries are shown, a schema, a property and an item each one; past it
  the tree says "Only the first 5,000 entries are shown.".
- It is the stored file's: the live changes' properties are Description's fields, and show in the tree once saved.

### Initial view

The page, zoom and page display a reader opens the file with, and whether its bookmarks panel shows:

- **Where** `(default)`: a group "Initial view" on Description, under Custom properties and above Additional
  metadata: **Page** (a number from 1 to the pages), **Zoom** (Default, Fit width, Fit page, then View > Zoom's
  percentages), **Page display** (Default, Single page, Continuous, Two pages, Two pages, continuous, Two pages with
  cover page, Two pages, continuous, with cover page), and **Show the bookmarks panel** (a checkbox). Read only but
  for an Editor in Editing; Apply applies it with the rest of Description, as one undo step.
- **Read from the file**: the page and zoom from its open action where it is a destination, or goes to one
  (`/GoTo`, a named destination looked up): `/XYZ` with a zoom above 0 reads as that percentage, with none or 0 as
  Default; `/Fit`, `/FitB`, `/FitV`, `/FitBV` and `/FitR` as Fit page; `/FitH` and `/FitBH` as Fit width. A file with
  no open action, or another kind, reads as page 1 at Default. A zoom outside 10% to 6400% reads as the nearer end,
  and one that is none of View > Zoom's percentages is listed with them as the file gives it.
- **Page display** reads from `/PageLayout`: `SinglePage`, `OneColumn`, `TwoPageLeft`, `TwoColumnLeft`,
  `TwoPageRight` and `TwoColumnRight` in the list's order; none, or another, as Default.
- **The bookmarks panel** reads ticked where `/PageMode` is `UseOutlines`; any other mode reads unticked and is kept
  as the file wrote it until the box is changed.
- **The live change**: the `document` root's entry `initialView`, a key each part set: `page` (a page's name),
  `zoom` (`default`, `fit-width`, `fit-page`, or a scale from 0.1 to 64), `display` (`default`, `single`,
  `continuous`, `two`, `two-continuous`, `two-cover`, `two-continuous-cover`) and `panel` (true or false). Two
  people setting two parts both stand; a part set twice, the later wins `(default)`. A page no longer in the
  document reads as page 1.
- **In the file**, as an addition: a page or zoom set writes the open action anew as a destination, replacing what was
  there (a script included): `[page /XYZ null null z]` for a percentage and Default (z 0), `[page /Fit]` for Fit
  page, `[page /FitH null]` for Fit width; page 1 at Default takes the open action away. A display set writes
  `/PageLayout`, Default taking it away; the panel ticked writes `/PageMode /UseOutlines`, unticked `/UseNone`.
- **LiveDoc honours** the initial page and zoom, the live changes over the file's, where a PDF opens afresh
  ([The view is the person's](reading-surface.md#the-pages)): it opens at the page's top, at the zoom (Default as Fit
  width); never a tab shown again on its kept view. Page
  display and the panel are the file's for other readers, never applied here.
- On a certified file, Apply is refused as a change to its pages is.

### Tabs

- The dialog's tabs `(default)`: Description, Security, Fonts and Size, in that order, Description chosen as it
  opens. Apply, an Editor's, applies Description whichever tab is chosen.
- Security, Fonts and Size are read when their tab is first chosen, each saying "Reading…" meanwhile, and "This
  couldn't be read." with `[pdf] properties-failed part=<security|fonts|size>` where it cannot be.

### Security

Read only, for everyone who reads the document `(default)`:

- **Protection**: "None", "A password to open it", "A password to change its permissions", or both, as the file is
  encrypted; and its encryption, as "AES 256-bit", "AES 128-bit" or "RC4 128-bit" (or "RC4 40-bit").
- **What its permissions ask**, a line each: Printing (Allowed, Low resolution only, Not allowed), Changing pages,
  Copying text and pictures, Marks and comments, Filling fields and signing, Organising pages (Allowed or Not allowed);
  under them "LiveDoc keeps to what it asks." where any is not allowed.
- **Signatures**: how many the file holds ("2 signatures. The Signatures panel checks them."), or None.
- **Scripts**: how many scripts the file carries, anywhere ("3 scripts, none run."), or None.
- **What the file wanted**: one line for each kind of action the file holds and LiveDoc never performs
  ([Security](security.md#links-and-actions)), with how many, as "This file wanted to start a program (2 times)":
  start a program, send form data, import form data, run a script, play media, change which layers show, show or
  hide fields, run a reader's command, and do something else. Found on opening the document, on a page, in a mark or
  a link, in a field and in a bookmark, each action's next ones too; none found says "Nothing.".
- **Limits**: at most `PDF_ACTIONS_READ_MAX` actions are read; past it the count reads "at least".

### Size

Read only, for everyone who reads the document `(default)`:

- **What takes the stored file's bytes**, a row a part, largest first, each with its size (as the title row's pill
  gives sizes) and its share of the file ("42%"), a part of none left out: Pictures, Fonts, Page content (the pages,
  their drawing and its forms), Marks (and their drawings), Fields (and theirs), Embedded files, Structure (the tags),
  and Other (bookmarks, metadata, and what the file's own layout takes), Other being what is left of the file.
- **Counted** from the file's catalogue: each object once, in the first part to reach it, in that order but Pictures
  and Fonts first: a stream by the bytes it stores, anything else by the bytes it takes written out, so a part reads
  near, not exact; a walk that does not reach an object leaves its bytes to Other.
- It says what the bytes are, and changes nothing; [Reducing file size](#reducing-file-size) acts on it.

### Fonts

Read only, for everyone who reads the document `(default)`:

- **The list**: every font the pages use, each once, by name (the subset's tag taken off, "Arial-BoldMT"), with its
  type (Type 1, TrueType, OpenType, Type 3, CID Type 0, CID TrueType), whether it is embedded (Embedded, Embedded
  subset, Not embedded), and its encoding (its name, "Custom" where the file gives its own, "Built-in" where none);
  sorted by name; a page's forms and its marks' drawings are read too.
- A font not embedded reads "Not embedded: shown with a font like it." `(default)`.
- None says "This PDF uses no fonts."; at most `PDF_FONTS_MAX` are listed, and the tab says so past it.

## Flattening

**Tools > Flatten** writes marks, fields or both into the page content, so they are no longer marks or fields:

- **Marks**: each mark's appearance becomes page content; its thread is kept in LiveDoc as "On flattened content",
  and leaves the file.
- **Fields**: each field's appearance, with its value, becomes page content; the fields are gone, so nothing is
  fillable after.
- A choice of pages, and "Only what prints". Asked first, since only undo and version history bring them back.
- The dialog `(default)` is titled "Flatten marks", "Flatten fields" or "Flatten marks and fields"; Pages: All, Current
  page or a range ("1-3, 8"), as Print asks; an "Only what prints" tick, off; the line "They become part of the pages
  and can't be changed after. Version history brings them back."; and **Flatten**.
- Flattening is an Editor's act and a rewrite that **replaces the stored file**
  ([Saving](saving.md#when-the-stored-file-is-replaced)): everything not yet saved is saved first, the bake is
  flattened, and the room makes it the stored file for everyone. The surface says "Flattening…" until it is done.
- A thread whose mark was flattened is marked so before the file is replaced; the comments panel lists it last
  under "On flattened content" `(default)`, with its comments, replies and state, and the summary does too.
- Nothing to flatten on the pages chosen says "There's nothing to flatten on these pages." and replaces nothing
  `(default)`.
- In This Browser the stored file is replaced in this browser's own store the same way, keeping no previous version
  `(default)` ([Live editing and storage](live-editing-and-storage.md#replacing-here)).
- What is written is what the page shows `(default)`: a hidden mark or field is removed, not written; links stay
  links; a mark's replies and pop-up note leave with it and are never drawn.
- A mark drawn, a field flattened and what they said are
  [taken out of the file](files-print-and-sync.md#taken-out-of-the-file), its tags and actions too.
- A recorded comment (`Sound`) is flattened as any mark: its look is drawn and its recording goes `(default)`.
- A redaction not yet applied stays a redaction, with its replies `(default)`: drawn, it would cover what it was to
  remove. In Download's **PDF, flattened** it loses its comment, as in
  [PDF without comments](files-print-and-sync.md#pdf-without-comments).
- A file's own mark with no drawing of its own, which few files hold, is removed `(default)`.
- A signature field is flattened with the rest `(default)`: its face stays on the page, the signature is gone.
- "Only what prints", ticked, leaves a mark or field set not to print as it is, with its replies `(default)`.
- A field is flattened whole or not at all `(default)`: one that also shows on a page not chosen, or in a place set
  not to print where only what prints is asked, stays a field.
- A flattening that cannot be written says "This PDF couldn't be written. Your changes are safe." and changes
  nothing `(default)`; one the room refuses because the document changed meanwhile says "This PDF changed while it
  was being flattened. Try again." `(default)`.
- **Download > PDF, flattened** flattens a copy, marks and fields on every page without asking `(default)`, and leaves
  the document as it is ([Files, print and sync](files-print-and-sync.md#downloading)).
- PDF layers are merged as shown only by that same download, which asks nothing, so there is no tick `(default)`: the
  layers as this person sees them ([Reading surface](reading-surface.md#layers)), a layer hidden going with what it
  draws and the shown ones becoming the pages' own content, before marks and fields are flattened; no layer is left.
  Tools > Flatten keeps the layers. Authoring layers is left out. Logged `[pdf] layers-merged hidden=<n>`, or
  `[pdf] layers-merge-failed`, when the download then says it could not be written.

## Reducing file size

**Tools > Reduce file size** rewrites the file smaller. A dialog shows what takes the bytes (as Properties > Size)
and three presets, each saying what it does and what it will cost before it runs:

| Preset       | Does                                                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Light**    | Compresses uncompressed streams, removes unused objects and duplicate fonts and pictures. Nothing a person can see changes                            |
| **Balanced** | Light, and downsamples pictures above 150 dpi to 150, recompressing photographs as JPEG at high quality                                               |
| **Smallest** | Balanced at 96 dpi and medium quality, subsets fonts embedded whole, removes thumbnails, private data of other software and unused named destinations |

- **Advanced** opens each choice: picture resolution and quality by kind (colour, grey, black and white), which
  fonts to subset or unembed (only fonts every reader has), and what to discard (bookmarks, embedded files, form
  scripts, the structure tree, each named with what is lost).
- The result is shown before it is kept: "4.2 MB becomes 1.1 MB." with **Keep** and **Cancel**; a result that is not
  smaller is said and not kept.
- Removing the structure tree or anything else accessibility needs is never part of a preset, and warns in Advanced.
- It is a rewrite, breaks certificate signatures, and is asked first on a signed file
  ([Signing](signing.md#changes-after-a-signature)).
- Packing objects into object streams is left out `(default)`: the writer writes none, so a file that arrives packed
  may come out larger, which is said and not kept.

### Reducing's dialog

- **Title** "Reduce file size" `(default)`; first the Size table, read as Properties > Size reads it, then the
  presets as a radio group, each its name with what it does and what it costs on a line under it, the first chosen;
  then **Reduce**, and **Cancel** `(default)`.
- **What each says** `(default)`: Light "Compresses what isn't compressed and removes unused and duplicate parts."
  and "Nothing you can see changes."; Balanced "Light, and makes pictures above 150 dpi 150 dpi, photographs JPEG."
  and "Pictures may look softer close up."; Smallest "Balanced at 96 dpi and lower quality; cuts fonts to the
  letters used, and removes thumbnails, other programs' private data and unused named destinations." and "Pictures
  may look soft. Links from other files to a place in this one may stop working."
- **Reduce** saves everything not yet saved, bakes the file with its live changes, and rewrites the bake with the
  preset; the primary says "Reducing…" and waits meanwhile `(default)`.
- **The result** replaces the dialog's body: "4.2 MB becomes 1.1 MB.", the stored file's size first (as the title
  row's pill gives it) and the rewrite's after, with **Keep** and **Cancel**. Cancel throws the rewrite away and
  changes nothing.
- **Not smaller**: a rewrite of at least the stored file's bytes says "This PDF is already as small as this setting
  makes it." with no Keep, the dialog's × closing it, and is never kept `(default)`.
- **Keep** is a rewrite that **replaces the stored file** ([Saving](saving.md#when-the-stored-file-is-replaced)),
  reason `reduced`, an Editor's, as Flattening's is: the room makes it the stored file for everyone; in This
  Browser it is replaced in this browser's own store ([Live editing and storage](live-editing-and-storage.md#replacing-here)).
  Keep waits, unpressable, until it is stored `(default)`.
- **The live changes the rewrite holds** are those at the bake: a change made by anyone before Keep makes the room
  refuse it, which says "This PDF changed while it was being reduced. Try again." `(default)`.
- **A rewrite that cannot be made or stored** says "This PDF couldn't be written. Your changes are safe." and changes
  nothing `(default)`.

### Advanced

The fourth preset, **Advanced** ("Choose what is made smaller and what is removed." and "What it costs depends on
what you choose."), opens its choices under it when chosen, set as Balanced's until changed `(default)`:

- **Colour pictures** and **Grey pictures**, each: **Downsample** (ticked) to a resolution in dpi, from
  `PDF_REDUCE_MIN_DPI` to `PDF_REDUCE_MAX_DPI`, for pictures above `PDF_REDUCE_DOWNSAMPLE_RATIO` times it; and
  **Quality** for photographs written as JPEG: High (`PDF_REDUCE_JPEG_HIGH`), Medium (`PDF_REDUCE_JPEG_MEDIUM`) or
  Low (`PDF_REDUCE_JPEG_LOW`). Unticked, those pictures are left as they are, photographs too.
- **Black and white pictures**: **Downsample** (unticked) to a resolution, `PDF_REDUCE_MONO_DPI` until changed; each
  new pixel black where the pixels it covers average darker than half, written with Flate at one bit a pixel.
- **Fonts**: **Cut fonts embedded whole to the letters used** (as Smallest does), and **Stop embedding fonts every
  reader has**: a simple font named as one of the standard 14 (Times, Helvetica and Courier in their four styles,
  Symbol and ZapfDingbats), its subset tag aside, keeps its name, widths and encoding and loses its embedded face;
  readers draw their own. Both unticked until ticked.
- **Remove**, each a tick with what it loses on a line under it, unticked until ticked:
  - **Thumbnails**: "Readers draw their own."; **Other programs' private data**: "Other programs lose what they kept to
    edit this PDF again."; **Unused named destinations**: "Links from other files to a place in this one may stop
    working."; each taken away as Smallest takes it.
  - **Bookmarks**: "Readers show no bookmarks."; the outline is taken away.
  - **Embedded files**: "Files carried inside the PDF are gone. Pinned files stay with their marks."; the
    `EmbeddedFiles` tree is taken away.
  - **Form scripts**: "Fields stop calculating, formatting and checking what is typed."; every field's and widget's
    `/AA`, the form's calculation order (`/CO`), and the document's `/JavaScript` names are taken away.
  - **Tags**: "Screen readers lose the reading order, headings and descriptions. Keep them for anyone who reads by
    ear."; ticked, the line shows as a warning. The structure tree, `/MarkInfo` and every page's and object's
    `/StructParents` and `/StructParent` are taken away.
- **Reduce** runs the choices as one preset would; a resolution outside its bounds is said under its field ("Between
  72 and 600 dpi.") and stops Reduce.

### Light, in the file

- **Duplicate pictures and font files** `(default)`: two image streams, or two embedded font programs, whose
  dictionaries (but for `Length`) and stored bytes are the same are one: every reference to the later points at the
  first, which leaves the later unused. A picture whose soft mask is a duplicate is compared after its mask is.
- **Unused objects** are those the catalogue, the information dictionary and the encryption dictionary no longer
  reach: the full rewrite leaves them out, with every earlier revision of the file.
- **Uncompressed streams** are compressed with Flate where that makes them smaller; a stream with a filter of its own
  (a JPEG, a Flate stream) is left as it is.
- **The cross-reference** is written as a stream, itself compressed, where the file's version is 1.5 or later; as a
  table otherwise `(default)`.
- **A protected file** keeps its protection: the rewrite is encrypted as the stored file was.

### Balanced, in the file

Light first, then the pictures the pages draw `(default)`:

- **Which pictures**: every image the pages and their forms draw, each once however often it is drawn; a picture
  only marks or fields draw is left as it is.
- **A picture's resolution** is its pixels over the inches it is drawn across, each way, taken where it is drawn
  largest: a picture drawn at several sizes is made fit for the largest.
- **Downsampled** where that is above `PDF_REDUCE_DOWNSAMPLE_RATIO` times `PDF_REDUCE_BALANCED_DPI`, to
  `PDF_REDUCE_BALANCED_DPI`, each new pixel the average of those it covers, its proportions kept: as Acrobat's
  presets do, a picture just above the resolution is not worth softening.
- **A photograph** (as [Dark pages](dark-pages.md) judges one, by its colours) is written as JPEG at
  `PDF_REDUCE_JPEG_HIGH`; any other picture downsampled is written with Flate, a grey one as grey.
- **Left as they are**: a picture of one bit a pixel (black and white, which Advanced will offer), a stencil mask, a
  soft mask (a picture's transparency, kept at its own resolution), a JPEG not downsampled, a picture past
  `PDF_PICTURE_HANDED_MAX_PIXELS`, one the reader cannot decode, and any whose rewrite is not smaller.
- **A picture rewritten** is written in the colours the page shows, RGB or grey; its own colour space (CMYK, ICC,
  indexed), its decode array and a colour-key mask are given up with it; its soft mask, its stencil mask and its
  other entries are kept.
- **The count**: `[pdf] reduce` adds `pictures=<n>`, the pictures rewritten.

### Smallest, in the file

Balanced at `PDF_REDUCE_SMALLEST_DPI` and JPEG quality `PDF_REDUCE_JPEG_MEDIUM`, then `(default)`:

- **Thumbnails**: every page's `/Thumb` is taken away; readers draw their own.
- **Other programs' private data**: every page-piece dictionary's (`/PieceInfo`, on the catalogue, the pages and
  the forms they draw) entries but LiveDoc's own, which holds the header and footer sets, watermarks and backgrounds;
  a `/PieceInfo` left empty is taken away.
- **Unused named destinations**: a named destination (in the catalogue's `/Dests`, or its `/Names` tree's `/Dests`)
  that no link, bookmark, open action or go-to action of the file names is taken away; the tree is written anew as
  one node of those left, sorted, or taken away where none is. A link from another file to a place in this one by
  name stops working, which the preset says.
- **Fonts embedded whole**: a TrueType face under a Type 0 font of identity encoding (`Identity-H` or `Identity-V`),
  its name carrying no subset tag, is cut to the glyphs the file's text shows in it, each glyph kept at its id so no
  code changes, and its name tagged as a subset's (`ABCDEF+Name`). The text read is every page's content and what its
  resources reach (forms, patterns, Type 3 glyphs) and every mark's drawing. Left whole: a font a field may type in
  (the form's `/DR`), a face another font draws from that cannot be cut, a font named where no text read could set
  it, a CID to glyph map that cannot be read, and any other kind of font (simple TrueType, Type 1, CFF), whose cut
  would change how codes reach glyphs.
- **The count**: `[pdf] reduce` adds `thumbnails=<n> private=<n> destinations=<n> fonts=<n>`, each taken away or
  cut.

## Comparing

**Tools > Compare** shows what differs between two PDFs, changing neither; it is everyone's who may read both.

- **What**: this PDF document now, and one of its versions ([Version history](version-history.md#comparing-with-now)); a
  signed version ([Signing](signing.md#the-signatures-panel)); another PDF document; or a PDF file from this computer
  `(default)`. Two versions are not compared with each other: Show changes says what each changed `(default)`.
- **The view**: the two side by side, pages matched, scrolling together, with differences tinted: text inserted,
  deleted and replaced (by word), pictures changed, marks added and removed, pages added, removed and moved.
- **A summary** at the top counts each kind; a list at the side goes to each difference; Next and Previous step
  through them.
- **Options**: compare text only (for scans, their recognised text); ignore marks; ignore headers and footers.
- Pages are matched by their text, so an inserted page shifts the match and is not reported as every later page
  changed.
- **Download a report** writes the summary and the tinted pages as a new PDF ([The report](#the-report)).

### Choosing what to compare

- **Tools > Compare** opens a dialog, "Compare" `(default)`: "Compare this PDF with", and two choices, **A PDF
  document…** (the documents Insert pages' **From a LiveDoc document…** lists, this one left out, their PDF tabs
  only, "Compare with a PDF document" its title, "This document has no PDF to compare." where it has none `(default)`)
  and **A PDF file…** (the computer's file picker, PDF files, or one dropped on the dialog); its × closes it.
- **A signed version** is compared from its row in the Signatures panel: **Compare with now**, beside View signed
  version, on every row that offers that.
- **A version** is compared from its row's menu in version history: **Compare with now**
  ([Version history](version-history.md#comparing-with-now)).
- **The sides** `(default)`: the other, older one on the left, this PDF now on the right, so what was added reads
  on the right and what was taken away on the left.
- **Each side is read as written** `(default)`: this PDF now is its bake, every live change in it, as Download >
  PDF writes it; another PDF document is its bake, as Combine files writes it; a file and a signed version are their
  bytes as they are. A protected one asks for its password as Combine files asks; one that cannot be read or written
  says "That PDF couldn't be read." and opens nothing.
- **A side past `PDF_COMPARE_MAX_PAGES` pages** is compared up to it, and the summary says "Pages after 2,000 are not
  compared." `(default)`; no page range is offered `(default)`.
- While both are read and compared, the dialog reads "Comparing…" and waits; its × stops it `(default)`.

### The compare view

- **It opens over the whole window** `(default)`, as View signed version does: a bar with "Compare", a line naming
  the two ("Contract.pdf with this PDF now"; "Signed by Ada Lovelace, 21 Nov 2026 with this PDF now"), the summary,
  **Previous**, **Next** and **Close**. It is a modal: Tab stays inside, Escape closes it, focus goes back to where
  it was opened from.
- **The summary** counts each kind found, as "3 replaced · 2 inserted · 1 deleted · 1 page added"; none found:
  "No differences in the text." `(default)`.
- **The list** at the side names every difference in order, by the right side's page then its place on it (a
  removed page's by the left's): "Page 4: 'thirty days' replaced by 'sixty days'", "Page 2: 'net' deleted",
  "Page 5: 'and the buyer' inserted", "Page 3 added", "Page 7 removed", "Page 2 moved to page 5". Words quoted are
  cut at `PDF_COMPARE_QUOTE_MAX_CHARS` with "…".
- **The pages** are rows of matched pairs, left and right, drawn at the column's width, in one scroll, so they scroll
  together. A page added has an empty place on the left reading "Page added"; a page removed, on the right, "Page
  removed"; a moved page is shown in its place on the right beside its match, and its row says "Moved from page 2".
- **The tints** `(default)`: deleted words on the left, tinted red and struck through; inserted words on the right,
  tinted green and underlined; a replacement is both. A page added or removed is outlined in its colour. No
  difference is shown by colour alone.
- **Next and Previous** step through the list, wrapping round; the difference stepped to is selected in the list,
  scrolled into view on its page, and ringed. Choosing a row in the list does the same. Next and Previous are
  unpressable where nothing differs.
- **On a phone** `(default)`: the list is hidden behind **Differences**, which shows it over the pages; the pages
  stay two side by side, each half the width.

### Matching pages

- **A page's words** are its text as the reader orders it, cut into words (runs of letters, marks and digits) and
  single other characters, spacing dropped: a change in spacing alone is no difference `(default)`.
- **How alike two pages are** is the share of their distinct words they hold in common (their words in common over
  their words together), estimated from `PDF_COMPARE_SIGNATURE_HASHES` hashes of each page's words; two pages with
  no words are alike `(default)`.
- **Pages are matched in order**: the pairs, each left page before the next and each right page after the last, that
  are each at least `PDF_COMPARE_PAGE_MATCH` alike and together the most alike; a page matched by none is added or
  removed. A page added on one side and removed from the other that are at least that alike are one page **moved**.
- **Too different**: where fewer than half the pages of the shorter side match, the view does not open; the dialog
  says "These PDFs share too little to compare page by page." `(default)` and offers **Compare text only**, which
  compares the two already read as text only, the Options left as they are.

### Word differences

- **Within a matched pair** the words are compared in order, the fewest words inserted and deleted; a run of words
  deleted beside a run inserted is one **replaced**, any other run **inserted** or **deleted** `(default)`.
- **A pair too changed to compare word by word**, past `PDF_COMPARE_MAX_EDITS` words inserted and deleted, is one
  difference, "Page 4: changed throughout" `(default)`.
- **Each difference's place** is the boxes of its characters on its page: on the left for what was deleted, on the
  right for what was inserted; a replacement has both.
- **Comparing runs in the engine's worker**, never on the page's thread, so the view stays answerable
  `(default)`; `[pdf] compare` logs its pages, differences and time.

### Pictures and marks

- **Pictures** are compared within a matched pair `(default)`: each picture a page draws, by its pixels (a digest of
  its decoded bytes, or its size in pixels where it is too large to hand over) and its box. A picture on one side
  with none of the same pixels on the other differs; one on each side whose boxes overlap is one **picture
  changed**, one alone a **picture added** or **picture removed**. A picture moved or resized with its pixels kept
  is no difference.
- **Marks** are compared within a matched pair `(default)`: each mark of the page as the file holds it (the live marks
  are in each side's bake), but links, popups and fields; the same mark on both sides by its name (`NM`), else by its
  kind and its box within `PDF_COMPARE_MARK_TOLERANCE_PT`. One on the right only is a **mark added**, on the left
  only a **mark removed**; a mark kept whose words, colour or box changed is no difference here.
- **Their tints** are dashed outlines round the box: on the left in red for a removal, on the right in green for an
  addition, so no difference is told by colour alone; a picture changed is outlined on both sides.
- **Their names** in the list: "Page 3: picture changed", "Page 3: picture added", "Page 3: picture removed",
  "Page 2: highlight added", "Page 2: note removed", the mark named by the file's own word for its kind.
- **The summary** counts them as "2 pictures changed", "1 mark added", and so on.

### Options

- **The dialog's Options** `(default)`, under the choices: **Ignore marks**, **Ignore headers and footers** and
  **Compare text only**, each unticked until ticked, remembered in this browser for the next compare. While Compare
  text only is ticked, Ignore marks is unpressable: no marks are compared.
- **Ignore marks** compares no marks.
- **Ignore headers and footers** leaves out of each page's words what the file marks as an artifact (page numbers,
  running headers), and, on a page the file does not tag, every line lying wholly within `PDF_COMPARE_MARGIN_PT` of
  the page's top or bottom.
- **Compare text only** compares the two texts as one, pages not matched, and no pictures or marks: for scans, and
  offered where two PDFs share too little to compare page by page.
- **Its words** are each side's pages' words in order, one list a side. Words found exactly once on each side, in the
  same order on both, are kept as anchors; between two anchors the words are compared as a pair's are, the fewest
  inserted and deleted; a stretch past `PDF_COMPARE_MAX_EDITS` words inserted and deleted is one replaced
  `(default)`. Nothing is changed throughout, moved, added or removed.
- **A run crossing pages** is split at each page it crosses, one difference a page, the pieces of each side paired in
  order; each is named by its right page, an insertion's left page and a deletion's right page where it sits.
- **Its rows** are page 1 beside page 1, page 2 beside page 2, and so on; a page past the other side's last is beside
  an empty place reading "No page" `(default)`.
- **Its summary** begins "Text only · " `(default)`, so the view says how it was compared.

### The report

- **Download report** `(default)` is in the compare view's bar, before Close; it writes the report and downloads it as
  "<this document's name> compared.pdf". While it writes, the button reads "Writing report…" and is unpressable; one
  that cannot be written says "The report couldn't be written." in the bar.
- **Its first pages** `(default)`, A4 portrait in the comments summary's look ([Comments](comments.md#summary)):
  "Compare report", the line naming the two, "Compared <date and time>", the summary as the view shows it, then
  "Differences" and every difference named as the list names it, or "No differences in the text.".
- **Then a sheet a row** `(default)`, A4 landscape, for each row of the view that holds a difference, in order: its
  heading names the right page ("Page 4"; a removed page's "Page 7 removed"), each side's name and page above its
  column, the two pages drawn side by side at `PDF_COMPARE_REPORT_DPI`, fitted to their columns, tinted as the view
  tints them: deleted words red, filled and struck through, inserted words green, filled and underlined, pictures
  and marks outlined dashed, a page added or removed outlined, its empty place reading as the view's does.
- **Rows past `PDF_COMPARE_REPORT_MAX_SHEETS`** are left out of the sheets, and the first page says "The first 200
  pages with differences are drawn; the list names them all." `(default)`.
- **It is tagged** `(default)`: headings as headings and bookmarks, each sheet's heading a bookmark, each page drawn a
  figure named "<side's name>, page <n>"; the tints are artifacts, the list names what they show.
- **It is written in this browser**, the writer loaded only once a report is asked for; it changes neither PDF.
  `[pdf] compare-report sheets=<n> bytes=<n> ms=<n>` logs it, `[pdf] compare-report-failed reason=<refusal>` a failure;
  `Pdf · Exported · CompareReport` counts it.

## Limits

| Constant                            | Value   | Why                                                                                     |
| ----------------------------------- | ------- | --------------------------------------------------------------------------------------- |
| `PDF_HEADER_MAX_CHARS`              | 500     | `(default)` One header or footer box                                                    |
| `PDF_HEADER_SETS_MAX`               | 20      | `(default)` Header and footer sets in a document                                        |
| `PDF_HEADER_PRESETS_MAX`            | 50      | `(default)` Header and footer presets an owner keeps                                    |
| `PDF_HEADER_PRESET_NAME_MAX_CHARS`  | 80      | `(default)` A preset's name                                                             |
| `PDF_HEADER_MIN_SIZE_PT`            | 4       | `(default)` A set's smallest size                                                       |
| `PDF_HEADER_MAX_SIZE_PT`            | 72      | `(default)` A set's largest size                                                        |
| `PDF_HEADER_DEFAULT_SIZE_PT`        | 8       | `(default)` A new set's size, Acrobat's own                                             |
| `PDF_HEADER_MAX_MARGIN_PT`          | 360     | `(default)` A set's largest margin: 5 inches                                            |
| `PDF_HEADER_DEFAULT_TOP_PT`         | 36      | `(default)` A new set's top margin: half an inch, Acrobat's own                         |
| `PDF_HEADER_DEFAULT_BOTTOM_PT`      | 36      | `(default)` A new set's bottom margin: half an inch, Acrobat's own                      |
| `PDF_HEADER_DEFAULT_SIDE_PT`        | 72      | `(default)` A new set's left and right margins: an inch, Acrobat's own                  |
| `PDF_HEADER_ROOM_GAP_PT`            | 6       | `(default)` Between a header or footer and the page shrunk to make room for it          |
| `PDF_HEADER_ROOM_MIN_SHARE`         | 0.25    | `(default)` The least of a page's height a header and footer may leave it               |
| `PDF_HEADER_PREVIEW_MS`             | 300     | `(default)` The pause after a change before the preview is drawn again                  |
| `PDF_ARTIFACT_SECTIONS_MAX`         | 10,000  | `(default)` Another program's artifact sections read from one page                      |
| `PDF_ARTIFACT_PROPERTIES_MAX_DEPTH` | 32      | `(default)` Nesting read in a section's properties                                      |
| `PDF_WATERMARK_MAX_CHARS`           | 500     | `(default)` One watermark's words                                                       |
| `PDF_WATERMARKS_MAX`                | 20      | `(default)` Watermarks in a document                                                    |
| `PDF_WATERMARK_MIN_SIZE_PT`         | 4       | `(default)` A watermark's smallest size                                                 |
| `PDF_WATERMARK_MAX_SIZE_PT`         | 144     | `(default)` A watermark's largest size: a text box's largest                            |
| `PDF_WATERMARK_DEFAULT_SIZE_PT`     | 72      | `(default)` A new watermark's size                                                      |
| `PDF_WATERMARK_DEFAULT_OPACITY`     | 50      | `(default)` A new watermark's opacity, in percent: Acrobat's own                        |
| `PDF_WATERMARK_MAX_OFFSET_PT`       | 1,440   | `(default)` A watermark's offset either way: 20 inches                                  |
| `PDF_WATERMARK_MIN_SCALE`           | 1       | `(default)` A picture or page watermark's smallest scale, in percent                    |
| `PDF_WATERMARK_MAX_SCALE`           | 1,000   | `(default)` Its largest scale, in percent                                               |
| `PDF_WATERMARK_DEFAULT_SCALE`       | 50      | `(default)` A new one's scale, relative to the page                                     |
| `PDF_BACKGROUND_DEFAULT_COLOUR`     | #f2f2f2 | `(default)` A new background's colour: a light grey that shows on white paper           |
| `PDF_WATERMARK_MAX_FITTED_SIZE_PT`  | 720     | `(default)` A text watermark's largest size fitted to the page: 10 inches               |
| `PDF_WATERMARK_MAX_NAME_CHARS`      | 255     | `(default)` The file's name a picture or page watermark keeps                           |
| `PDF_OUTLINE_MAX_ITEMS`             | 20,000  | `(default)` Bookmarks shown and changed; a file arriving with more keeps them all       |
| `PDF_BOOKMARK_MAX_DEPTH`            | 32      | `(default)` Nesting made here; deeper ones a file brings are shown                      |
| `PDF_FONTS_MAX`                     | 1,000   | `(default)` Fonts listed under Properties > Fonts                                       |
| `PDF_ACTIONS_READ_MAX`              | 10,000  | `(default)` Actions read for Properties > Security                                      |
| `PDF_XMP_TREE_NODES_MAX`            | 5,000   | `(default)` Entries shown in Additional metadata's tree                                 |
| `PDF_HEADINGS_MAX`                  | 2,000   | `(default)` Headings listed by Bookmarks from headings                                  |
| `PDF_HEADING_SIZE_RATIO`            | 1.15    | `(default)` How much larger than the body an untagged heading is set                    |
| `PDF_EMBEDDED_FILES_MAX`            | 500     | `(default)` Embedded files listed and added here; a file with more keeps them all       |
| `PDF_CUSTOM_PROPERTIES_MAX`         | 100     | `(default)` Custom properties                                                           |
| `PDF_COMPARE_MAX_PAGES`             | 2,000   | `(default)` Pages a side in one compare; those after are not compared                   |
| `PDF_COMPARE_PAGE_MATCH`            | 0.4     | `(default)` How alike two pages are, at least, to be matched                            |
| `PDF_COMPARE_SIGNATURE_HASHES`      | 64      | `(default)` Hashes a page's words are estimated from: within 0.07 of exact, mostly      |
| `PDF_COMPARE_MAX_EDITS`             | 2,000   | `(default)` Words inserted and deleted in a pair before it is changed throughout        |
| `PDF_COMPARE_QUOTE_MAX_CHARS`       | 40      | `(default)` Characters of a difference's words quoted in the list                       |
| `PDF_COMPARE_MARK_TOLERANCE_PT`     | 2       | `(default)` How far a mark's box may move and be the same mark, in points               |
| `PDF_COMPARE_MARGIN_PT`             | 54      | `(default)` The band at a page's top and bottom where headers and footers are: 3/4 inch |
| `PDF_COMPARE_REPORT_DPI`            | 150     | `(default)` How finely the report's pages are drawn: clear on paper, a sheet ~250 KB    |
| `PDF_COMPARE_REPORT_MAX_SHEETS`     | 200     | `(default)` Sheets of tinted pages in one report: about 50 MB at most                   |
| `PDF_REDUCE_BALANCED_DPI`           | 150     | `(default)` Balanced's picture resolution, as the preset names it                       |
| `PDF_REDUCE_DOWNSAMPLE_RATIO`       | 1.5     | `(default)` How far above the resolution a picture is downsampled, Acrobat's own        |
| `PDF_REDUCE_JPEG_HIGH`              | 85      | `(default)` JPEG quality, of 100, for high quality                                      |
| `PDF_REDUCE_SMALLEST_DPI`           | 96      | `(default)` Smallest's picture resolution, as the preset names it                       |
| `PDF_REDUCE_JPEG_MEDIUM`            | 60      | `(default)` JPEG quality, of 100, for medium quality                                    |
| `PDF_REDUCE_JPEG_LOW`               | 40      | `(default)` JPEG quality, of 100, for low quality                                       |
| `PDF_REDUCE_MONO_DPI`               | 300     | `(default)` Advanced's black and white resolution until changed, Acrobat's own          |
| `PDF_REDUCE_MIN_DPI`                | 72      | `(default)` The least resolution Advanced takes: a page's own                           |
| `PDF_REDUCE_MAX_DPI`                | 600     | `(default)` The most resolution Advanced takes                                          |

## Share roles

| Role            | Document tools                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------- |
| **Editor**      | Everything here                                                                                   |
| **Participant** | Reads bookmarks, embedded files and Properties; saves an embedded file; compares; changes nothing |
| **Viewer**      | The same as a Participant, with saving following the download setting                             |

## Keyboard and accessibility

- Every dialog is the shell's: labelled fields, a preview with a text equal ("Footer, centre: Page 1 of 14"), focus
  trapped while open.
- The Outline and Embedded files panels are trees and lists with full keyboard reach
  ([Keyboard shortcuts](keyboard-shortcuts.md#panels)).
- Compare's differences are a list as well as tints; each is named ("Page 4: 'thirty days' replaced by 'sixty
  days'") and no difference is shown by colour alone: insertions are underlined, deletions struck through.

## Telemetry and observability

- `Pdf · Added · <HeaderFooter|PageNumbers|Watermark|Background|Bookmark|EmbeddedFile>`, `Pdf · Removed · <the same>`,
  `Pdf · Changed · <HeaderFooter|Watermark|Background|EmbeddedFile|Properties|InitialView|BookmarksFromHeadings|Bookmark.Renamed|Bookmark.Retargeted|Bookmark.Moved|Bookmark.Look>`,
  `Pdf · Changed · Flattened.<Marks|Fields|Both>`, `Pdf · Changed · Reduced.<Light|Balanced|Smallest|Advanced>`,
  `Pdf · Opened · Compare.<Version|Signed|Document|File>`, `Pdf · Exported · CompareReport`. Never a title, a keyword, a bookmark's words or a file's name.
- Fingerprints: `[pdf] reduce before=<n> after=<n> preset=<name> duplicates=<n> pictures=<n> thumbnails=<n>
private=<n> destinations=<n> fonts=<n> ms=<n>`, `[pdf] reduce-failed`,
  `[pdf] reduce-refused name=<refusal>`, `[pdf] reduce-kept before=<n> after=<n>`,
  `[pdf] reduce-not-smaller before=<n> after=<n> preset=<name>`, `[pdf] flatten marks=<n> fields=<n>`,
  `[pdf] flatten-failed`, `[pdf] flatten-refused name=<refusal>`, `[pdf] compare pages=<n> differences=<n> ms=<n>`, `[pdf] compare-failed side=<left|right> reason=<refusal>`,
  `[pdf] compare-too-different matched=<n> pages=<n>`, `[pdf] compare-text words=<n> differences=<n> ms=<n>`,
  `[pdf] artifacts-found headers=<n> watermarks=<n> backgrounds=<n> pages=<n> ms=<n>`, `[pdf] artifacts-failed`,
  `[pdf] artifacts-unmatched page=<n> sections=<n> drawn=<n>`,
  `[pdf] header-footer op=<added|updated|removed> sets=<n>`,
  `[pdf] watermark op=<added|updated|removed> count=<n>`, `[pdf] watermark-refused reason=<refusal>`,
  `[pdf] background op=<added|updated|removed> count=<n>`, `[pdf] background-refused reason=<refusal>`,
  `[pdf] backgrounds-read count=<n> unreadable=<n>`, `[pdf] backgrounds-read-failed`,
  `[pdf] backgrounds-written count=<n> pages=<n> removed=<n>`,
  `[pdf] watermarks-read count=<n> unreadable=<n>`, `[pdf] watermark-sources-missing count=<n>`,
  `[pdf] watermark-source-refused reason=<unreadable|no-page>`, `[pdf] watermark-file reason=<refusal>`, `[pdf] watermarks-read-failed`, `[pdf] watermarks-written count=<n> pages=<n> removed=<n> layered=<n>`, `[pdf] header-footer-refused reason=<refusal>`,
  `[pdf] headers-read sets=<n> unreadable=<n>`, `[pdf] headers-read-failed`, `[pdf] headers-written sets=<n> pages=<n> removed=<n>`,
  `[pdf] header-footers-shown sets=<n> watermarks=<n> backgrounds=<n> hidden=<n>`, `[pdf] header-footer-preview-failed`,
  `[pdf] properties custom=<n> xmp=<none|read|unreadable> ms=<n>`, `[pdf] properties-failed`, `[pdf] properties-failed part=<security|fonts|size|xmp>`,
  `[pdf] xmp-read state=<none|read|unreadable> nodes=<n> cut=<bool> ms=<n>`,
  `[pdf] security-read actions=<n> scripts=<n> ms=<n>`, `[pdf] size-read bytes=<n> other=<n> ms=<n>`, `[pdf] fonts-read count=<n> cut=<bool> ms=<n>`,
  `[pdf] properties-set count=<n>`, `[pdf] initial-view page=<n> zoom=<zoom>`, `[pdf] initial-view-failed`,
  `[pdf] initial-view-written open=<set|removed|kept> layout=<set|removed|kept> mode=<set|kept>`, `[pdf] properties-refused reason=<refusal>`,
  `[pdf] properties-written info=<n> xmp=<written|made|unwritable>`, `[pdf] xmp-unwritable`,
  `[pdf] embedded-file op=<added|edited|deleted> count=<n>`, `[pdf] embedded-file-refused reason=<refusal>`,
  `[pdf] embedded-files-written added=<n> renamed=<n> removed=<n> lost=<n>`,
  `[pdf] embedded-file-send-failed`, `[pdf] embedded-blob-read-failed`,
  `[pdf] bookmark-changed op=<added|renamed|retargeted|moved|look|deleted>`, `[pdf] bookmark-refused op=<op> reason=<refusal>`,
  `[pdf] bookmark-ids-unmatched count=<n>`, `[pdf] bookmarks-written count=<n> lost=<n>`,
  `[pdf] headings source=<tags|sizes|none> pages=<n> found=<n> cut=<bool> ms=<n>`, `[pdf] headings-failed`.

## Errors

| When                                   | A person sees                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| Reduce file size makes nothing smaller | "This PDF is already as small as this setting makes it."                         |
| A watermark's picture cannot be read   | Insert > Picture's own sentences                                                 |
| A watermark's PDF cannot be read       | Insert pages from a PDF's own sentences                                          |
| A watermark's page that is none        | "Page is a whole number from 1 to <n>.", or "…, 1 or more." where <n> is unknown |
| A watermark's scale that is none       | "Scale is a whole number from 1 to 1000."                                        |
| A watermark past the limit             | "This PDF has as many watermarks as it can hold."                                |
| A watermark's size outside its limits  | "Sizes are from 4 to 144 points."                                                |
| A watermark's rotation that is none    | "Rotation is a whole number of degrees from -180 to 180."                        |
| A watermark's opacity that is none     | "Opacity is a whole number from 0 to 100."                                       |
| A watermark's offset that is none      | "Offsets are numbers of millimetres, at most 508 either way."                    |
| A header and footer set past the limit | "This PDF has as many headers and footers as it can hold."                       |
| A set's margin that is no number       | "Margins are numbers of millimetres, 0 or more."                                 |
| A set's margin past its limit          | "Margins are at most 127 mm."                                                    |
| A set's size outside its limits        | "Sizes are from 4 to 72 points."                                                 |
| A set's page range that is none        | "Pages are numbers from 1 to <n>, the first no later than the last."             |
| A set's Start at that is none          | "Start at is a whole number from 1 to 99,999."                                   |
| An embedded file is too large          | "Files of up to 100 MB can be embedded."                                         |
| Files are full                         | "Your files are full. Free some space, then try again."                          |
| An embedded file is not sent           | "That file couldn't be added. Check your connection, then try again."            |
| An embedded file past the limit        | "This PDF has as many embedded files as LiveDoc adds (500)."                     |
| An embedded file's name left empty     | "A file needs a name."                                                           |
| Two PDFs are too different to match    | "These PDFs share too little to compare page by page." **Compare text only**     |
| A side that cannot be read             | "That PDF couldn't be read."                                                     |
| A tool would break signatures          | The warning of [Signing](signing.md#changes-after-a-signature), first            |
