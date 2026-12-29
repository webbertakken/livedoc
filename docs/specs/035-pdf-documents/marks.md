# Marks

**Status: built.** Built: the four text marks (Highlight, Underline, Strikethrough,
Squiggly underline), made with the tool in hand by dragging across a line's text or from a text selection; the
Drawing, made by freehand strokes, and Erase; the Line, Arrow, Rectangle and Ellipse, made by a drag; the Polygon,
Cloud and Connected lines, made a corner a press; the Text and Callout,
typed onto the page; the standard and dynamic stamps, placed by a press; and the Note, placed by a press with its
thread's first comment, its glyph chosen in Properties; the Insert text, placed by a press between two characters,
and the Replace text, made on a selection, each with its thread's first comment; the Pinned file, a file chosen then
placed by a press, saved again from it; each live in the document's changes once made, drawn over the page, written into the file as
standard annotations under their own ids and read back by them; each tool's colour, chosen from the one colour picker
and remembered; and the engine reads every mark a file holds, of any kind, as the file says it; a stroke shown to others as it is
drawn and words as they are typed; a face for every script; the room's own-marks check; the fill marks
([Fields](fields.md#placing-a-fill-mark)); and custom stamps and Manage stamps ([Custom stamps](custom-stamps.md)).
Changing a mark is built: selecting, moving, resizing, turning, locking, deleting, arranging, copying and pasting,
grouping and Properties, and restyling its colour, opacity, line width, line style, fill and line end, and a Text's and
a Callout's font, size and alignment, for marks made here and the file's own of the kinds LiveDoc makes.
A tool's whole look is remembered: colour, opacity, width, line style, fill, last end, font and size.
Lines and shapes snap to the page's own lines as they are drawn, and the Highlight tool highlights an area where there is
no text.

A **mark** is something placed on top of a PDF page that leaves the page's own content alone: a highlight, a note, a
piece of text, a drawing, a shape, a stamp. Marks are Reviewing's ([Editing modes](editing-modes.md)); a mark with
words or replies carries a [comment](comments.md) thread. Every mark is live for everyone, undoable by its maker, and
written into the file as a standard annotation, so any reader shows it. The research is
[Comments](../../research/pdf-documents/comments.md) and [The engine](../../research/pdf-documents/engine.md).

## Kinds

| Kind                                               | Made by                                                                                | In the file                                                                                |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Highlight**                                      | Selecting text with the tool in hand, or the tool on a selection                       | `Highlight`                                                                                |
| **Underline**                                      | The same                                                                               | `Underline`                                                                                |
| **Strikethrough**                                  | The same                                                                               | `StrikeOut`                                                                                |
| **Squiggly underline**                             | The same                                                                               | `Squiggly`                                                                                 |
| **Insert text**                                    | A press between two characters; the words to insert are its comment                    | `Caret`                                                                                    |
| **Replace text**                                   | Selecting text; a strikethrough and an insert, grouped as one mark                     | `StrikeOut` grouped with a `Caret`                                                         |
| **Note**                                           | A press on the page; a small glyph with a comment                                      | `Text`                                                                                     |
| **Text**                                           | A press or a drag; words typed straight onto the page                                  | `FreeText`                                                                                 |
| **Callout**                                        | A press on what is meant, then a press for the text; a line joins them                 | `FreeText` with a callout line                                                             |
| **Drawing**                                        | Freehand strokes; strokes made within `PDF_DRAWING_JOIN_MS` are one mark               | `Ink`                                                                                      |
| **Line**, **Arrow**                                | A drag                                                                                 | `Line`                                                                                     |
| **Rectangle**, **Ellipse**                         | A drag; ⇧ keeps it square or round                                                     | `Square`, `Circle`                                                                         |
| **Polygon**, **Connected lines**                   | A press a corner; a double press or Enter ends it                                      | `Polygon`, `PolyLine`                                                                      |
| **Cloud**                                          | As a polygon, with a cloudy edge                                                       | `Polygon` with a cloudy border                                                             |
| **Stamp**                                          | Choosing a stamp, then a press                                                         | `Stamp`                                                                                    |
| **Pinned file**                                    | Choosing a file, then a press; a paperclip glyph that holds the file                   | `FileAttachment`                                                                           |
| **Tick**, **Cross**, **Dot**, **Circle**, **Line** | A press; fill marks for a PDF with no fields ([Fields](fields.md#placing-a-fill-mark)) | A Tick and a Cross `Ink`, a Dot and a Circle `Circle`, a Line `Line`, each named in `Subj` |
| **Area highlight**                                 | The highlight tool dragged where there is no text (a scan, a picture)                  | `Square`, filled                                                                           |

- A [drawn signature](signing.md#drawn-signatures) is placed as a mark and has its own rules. A
  [redaction mark](redaction-and-protection.md#marking) is Editing's. A link is page furniture, added in Editing
  ([Objects](objects.md#links)), though the file holds it among its annotations.
- **A text mark follows its text**: it is stored as the quadrilaterals of the glyphs it covers, in page space, with
  the text it covered, so it is drawn exactly over lines that are slanted or split across columns.
- A text mark across a page break is one mark a page, grouped, with one thread.
- Kinds the file may hold that LiveDoc does not make (sound, movie, screen, 3D, rich media, printer's marks, trap
  networks, measurements) are drawn as the file's own appearance says, never selected or changed, and written back
  untouched.

## Making a mark

- **The tool stays in hand** until Escape, V or another tool, so several highlights are made in a row; a toolbar
  check "Keep tool selected" turned off returns to Select after one mark `(default: on)`.
- **From a text selection**: a small bar by the selection offers Highlight, Underline, Strikethrough, Comment, Copy
  and (Editing) Edit text; the context menu offers the same.
- **The tool's look is remembered** per kind, per person, in this browser: colour, opacity, width, line style, line
  ends, fill, font and size. A new mark takes it.
- **A tool's colour** is chosen from the toolbar's Colour, the one colour picker's swatch button: the soft and strong
  rows for light paper, then the person's own colours. **Reset** returns the kind's first look. Colour shows while a
  mark tool is in hand, its bar that tool's colour, and a pick gives the pages the keys again `(default)`; with Select
  in hand it is the selected marks' ([Changing a mark](#changing-a-mark)).
- **A tool's line** `(default)`: with the Drawing, Line, Arrow, Rectangle or Ellipse tool in hand, the toolbar's
  Line width and Format > Line width and Line style set that tool's width and style, and with the Rectangle or
  Ellipse tool in hand the toolbar's Fill, led by **None**, sets its fill; each is kept for the kind as its colour is,
  the next mark of it takes them, and a mark already made keeps its own. The tool's step is checked, and a pick gives
  the pages the keys again.
- **A tool's other parts** `(default)`, as its line: with any tool whose colour is chosen in hand, Format > Opacity
  sets its opacity; with the Line, Arrow or Connected lines tool in hand, Format > Line ends sets its last end, its
  kind's own checked until another is chosen; with the Text or Callout tool in hand, the toolbar's Font and size set
  its font and size, Helvetica at 12 points until others are, a size held to the range a Text's may be. A box opens
  in its tool's font and size; a fill mark's Text keeps its field's own.
- **A highlight's first look** is the colour picker's soft Yellow for light paper, at full opacity `(default)`. A
  highlight is drawn multiplied onto the page, so the words under it keep their own colour, here as in the file's
  appearance stream.
- **The line marks' first looks** are the colour picker's strong tone for light paper, at full opacity: Underline
  Green, Strikethrough Red, Squiggly underline Blue `(default)`.
- **How a text mark is drawn**, each glyph quadrilateral on its own: a Highlight fills it; an Underline is a
  1-point line along its foot; a Strikethrough a 1-point line through its middle; a Squiggly underline a 1-point
  zigzag along its foot, its teeth `PDF_SQUIGGLE_STEP_PT` apart and as high `(default)`. Slanted text slants them.
- **The text tools** are Highlight, Underline, Strikethrough and Squiggly underline (Insert menu); the toolbar's
  Highlight holds the first three ([Reading surface](reading-surface.md#the-toolbar)); U takes Highlight in hand and
  ⇧U cycles Highlight, Underline, Strikethrough.
- **A text tool chosen with text selected** marks the selection at once and clears it, leaving the tool in hand as
  it was `(default)`; with nothing selected it takes the tool in hand.
- **A Drawing** is made by dragging with the Drawing tool in hand (D), by a mouse, a pen or one finger; each stroke is
  a line through the points it passed, its ends and corners round. A stroke begun within `PDF_DRAWING_JOIN_MS` of the
  last one's end, on the same page, joins that Drawing, as one step of undo of its own; any other starts a new one.
- A point of a stroke within `PDF_DRAWING_STEP_PT` of the one kept before it is not kept `(default)`; a stroke that
  would take a Drawing past `PDF_DRAWING_MAX_POINTS` starts a new one; a stroke of one point is a dot.
- **A Drawing's first look** is the colour picker's strong Red for light paper, 2 points wide, at full opacity
  `(default)`; its colour is chosen as a text tool's is.
- **A Line** or **an Arrow** is made by dragging with its tool in hand, from where the press lands to where it is let
  go. An Arrow's end carries an open arrowhead: two lines at 30° to it, each `PDF_ARROW_HEAD_WIDTHS` times the line's
  width long and `PDF_ARROW_HEAD_MIN_PT` at the least `(default)`.
- **A Rectangle** or **an Ellipse** is the box a drag spans, its line drawn along the box's edge, or the ellipse
  within it; ⇧ held keeps it square or round, its side the longer of the drag's two `(default)`.
- A drag spanning less than `PDF_SHAPE_MIN_PT` both ways, or a Line shorter than it, makes no mark: a press alone
  makes nothing `(default)`. A line or shape shows as it is dragged, in its tool's look.
- **A Polygon, a Cloud and Connected lines** are made a corner a press, with the tool in hand: the shape so far shows
  in the tool's look, with a line on from its last corner to the pointer. A double press or Enter ends it, its last
  press a corner; a press on its first corner closes a Polygon or a Cloud there; Backspace takes the last corner back;
  each press gives the pages the keys, wherever they were before;
  Escape, another tool or a press on another page lets it go, making nothing; the tool stays in hand after Escape,
  and a second Escape takes Select `(default)`.
- A Polygon or a Cloud of fewer than 3 corners, or Connected lines of fewer than 2, makes no mark; a press within
  `PDF_SHAPE_MIN_PT` of the last corner adds none; the `PDF_POLYGON_MAX_CORNERS`th corner ends the shape
  `(default)`. Each is one step of undo, made when it ends.
- **A Cloud's edge** is a run of arcs bulging outward along each side, each about `PDF_CLOUD_ARC_PT` across, a side
  holding whole arcs evenly `(default)`; its corners and fill are a Polygon's.
- **Connected lines** end in their kind's own None at both ends; a line end chosen gives its last end that look, as a
  Line's second end `(default)`.
- **The lines' and shapes' first looks** are the Drawing's: strong Red for light paper, 2 points wide, at full
  opacity, with no fill `(default)`; each kind's colour is chosen and remembered on its own.
- **The shape tools** are Line, Arrow, Rectangle, Ellipse, Polygon, Cloud and Connected lines (Insert > Shape); the toolbar's Shape holds them as
  Highlight holds the text tools ([Reading surface](reading-surface.md#the-toolbar)); ⇧D takes the next of them in
  that order, and from any other tool the one the Shape control shows; Q takes the Cloud `(default)`.
- **A Text** is made with the Text tool in hand: a press opens a box `PDF_TEXT_BOX_WIDTH_PT` wide whose top left is
  the press, narrowed to its longest line once typed; a drag opens a box as wide as the drag and at least as high
  `(default)`. A box opened where the page leaves too little room is moved onto it.
- **A Callout** is made with the Callout tool in hand: a press on what is meant, then a press where its words go; the
  box opens there, its top left at that press, or its top right where what is meant lies to the right `(default)`.
  Escape after the first press, or a press on another page, lets the first go.
- **A Callout's line** runs from what is meant, ending in an open arrowhead there, to a knee `PDF_CALLOUT_KNEE_PT`
  out from the middle of the box's side facing it, then on to that side; the line and the box's border are 1 point
  `(default)`.
- **A Note** is made with the Note tool in hand (S, Insert > Note, or Comment with no text selected and no mark
  chosen): a press places its glyph, `PDF_NOTE_SIZE_PT` square, its top left at the press, moved onto the page where it
  would leave it, and opens its thread's draft card beside it, its field focused `(default)`.
  - Comment makes the Note and begins its thread with the words, one step of undo; Cancel, Escape, a press elsewhere
    or nothing typed but spaces makes nothing. Either way Select is in hand again `(default)`.
  - **Its first look** is the comment colour, the soft yellow, at full opacity, its glyph Comment `(default)`.
  - Its colour, opacity and glyph change (Format, Properties); it is moved, never resized or turned `(default)`.
- **Insert text** is made with the Insert text tool in hand (Insert > Insert text): a press on a page places it at
  the caret place nearest the press, between two characters of the page's text as the text caret would stand, and
  opens its thread's draft card beside it, its field focused, for the words to insert `(default)`.
  - Comment makes the mark and begins its thread with the words, one step of undo; Cancel, Escape, a press elsewhere
    or nothing typed but spaces makes nothing. Either way Select is in hand again, as after a Note `(default)`.
  - **Its glyph** is a caret, ‸, in its colour, at the line's foot: its box half the height of the character beside
    the place, square, its point at the place on the line's foot `(default)`.
  - **Its first look** is the Strikethrough's, the strong red at full opacity, so a Replace text reads as one colour
    `(default)`.
  - **Its text**, for its thread's label, is the word before the place, or the word after it at the start of a line
    `(default)`.
  - A press on a page with no text makes nothing and says why ([Errors](#errors)).
  - Its colour and opacity change (Format, Properties); it is moved, never resized or turned `(default)`.
- **A Pinned file** is made with Insert > Pinned file…: a file of any type is chosen, at most
  `PDF_PINNED_FILE_MAX_BYTES`, and sent to the blob store as the person's own, as a custom stamp's picture is
  ([Custom stamps](custom-stamps.md)); then the Pinned file tool is in hand holding it, and a press places its
  paperclip, `PDF_NOTE_SIZE_PT` square, its top left at the press, held on the page, one step of undo, Select in hand
  again `(default)`.
  - Escape before the press lets the file go and makes nothing; its blob, held by nothing, is swept as any is
    `(default)`.
  - **It holds** the file's key, its name as the browser gives it, cleaned as an embedded file's is
    ([Security](security.md#embedded-files)), its size and its type `(default)`.
  - **Its first look** is the comment colour at full opacity, as a Note's `(default)`. Its colour and opacity change;
    it is moved, never resized or turned. Its thread begins as any mark's does.
  - **Save file** (in Properties) saves its bytes under its name, a file
    that runs on a computer carrying the embedded file's warning line; it is never opened. Anyone who may read the
    document saves it `(default)`.
  - The Embedded files panel lists each Pinned file with its page and Save, below the file's own embedded files: those
    of the document's changes `(default)` ([Document tools](document-tools.md#embedded-files)).
  - A file too large, files full, or a send that fails makes nothing and says why ([Errors](#errors)).
- **Replace text** is made from a text selection (Insert > Replace text, or the context menu's Replace text): its
  draft card opens level with the selection, as Comment on selected text does, for the replacing words
  `(default)`.
  - Comment makes a Strikethrough over the selection and an Insert text at its end, grouped, the Insert text the
    group's head holding the thread, its text the text struck; one step of undo `(default)`.
  - Cancel or Escape makes nothing, and the selection stays `(default)`.
- A new **Text** or **Callout** opens for typing at once. Enter starts a new line; Escape, or a press
  anywhere else, ends the typing, and a press that ends it makes nothing else `(default)`. Ended with nothing typed
  but spaces, it is removed and no mark is made; else the mark is made, one step of undo.
- Its writing direction is taken from what is typed, as a [field](fields.md#filling)'s is: a paragraph whose first
  letter with a direction reads right to left is set against the box's right side `(default)`.
- **The words wrap** at the box's width, a word wider than the box broken where it meets the side, and the box grows
  down to hold them; a box that would grow past the page's foot is moved up onto it `(default)`.
- **Text's and Callout's first look** is the colour picker's strong Red for light paper, Helvetica at 12 points, lines
  1.2 times the size apart, `PDF_TEXT_PADDING_PT` inside the box, with no fill `(default)`.
- **The typing tools** are Text and Callout (Insert menu); the toolbar's Text holds both as Highlight holds the text
  tools; X takes the one the Text control shows, and ⇧X the other `(default)`.
- The words are upright on [the page as it reads](#on-a-page-the-file-turns), so in a person's own turned view they
  are typed turned with the page `(default)`.
- **Snapping**: a line or shape snaps to the page's own lines and edges within `PDF_SNAP_PX`; ⌘ held turns snapping
  off for the drag.
  - **What snaps** `(default)`: where a Line, an Arrow, a Rectangle or an Ellipse is pressed and where its drag goes,
    and each corner of a Polygon, a Cloud or Connected lines; as a mark and as page content in Editing alike. Moving,
    resizing and the arrow keys never snap.
  - **To what** `(default)`: the level and upright lines the page's content draws and its boxes' sides
    ([The page's lines and boxes](fields.md#the-pages-lines-and-boxes)), and the page's edges. Across and up are
    snapped apart, each to the nearest line that runs past the point, so a point by a corner takes the corner.
  - **Each line snapped to shows** as a thin line in the focus colour until the drag ends, as a smart guide does
    `(default)`.
  - ⌘, or Ctrl, turns it off for as long as it is held. A box kept square with ⇧ does not snap its far corner, which
    would leave it square no more; a corner that closes a shape is its first corner, wherever a line runs
    `(default)`.
  - A page whose lines are not read yet, or cannot be, snaps to its edges alone `(default)`.
- **An Area highlight** is made with the Highlight tool dragged where there is no text: on a scan not recognised, a
  picture, a drawing. A drag begun on no text shows the box it spans in the tool's colour; while text lies in that box
  the text is marked instead, as it is where the drag began on text, so a drag begun beside a line still marks the
  line `(default)`. A drag too flat to span a box marks the text it covers, so a level one begun between two words
  marks the line. Underline, Strikethrough and Squiggly underline mark text alone.
  - **Its look** is the Highlight tool's own colour and opacity, with no line. It darkens what is under it, on the page
    and in the file, so a scan's words stay readable `(default)`.
  - It is moved and resized as a Rectangle is, by its handles and the arrow keys; it is never turned, and has no line
    width, style or fill of its own `(default)`. A press anywhere in it reaches it.
  - A press, or a drag under `PDF_SHAPE_MIN_PT` either way, makes nothing.
- A mark may not leave its page: a drag past the edge stops at it, so a line or shape dragged off the page ends on its
  edge.
- A mark is made on [the page as it reads](#on-a-page-the-file-turns), whatever the person's own rotated view or
  Dark pages.

### On a page the file turns

- **The page as it reads** is the page turned as its file turns it (its `Rotate`, a quarter, a half or three
  quarters clockwise), before any person's own [turned view](reading-surface.md#the-pages), which is theirs alone and
  never written. Marks and signatures sit and read upright on the page as it reads (Director, 2026-12-05).
- **A mark made on such a page stands at the page's turn**: drawn upright in its own frame, that frame turned
  anticlockwise by the page's turn, so the file's turn brings it back upright. Where it is placed, how it is sized
  and which way a box grows are reckoned on the page as it reads: a drag's box is the box the person saw, a stamp's
  width runs across the page as it reads, a Text grows down the page as it reads and is moved up onto it from its
  foot as it reads `(default)`.
- **Each kind** `(default)`:
  - A stamp (a custom stamp and a drawn signature among them), a Text, a Rectangle and an Ellipse stand at the
    page's turn, which is their angle ([Rotate](#changing-a-mark)).
  - A Callout's box and words stand at the page's turn; its line keeps the points it joins. It is still not turned
    by a person.
  - A Note's, an Insert text's and a Pinned file's glyph stands at the page's turn, about its box's middle. They are
    still not turned by a person.
  - The text marks follow the page's text; a Drawing, a Line, an Arrow, a Polygon, a Cloud and Connected lines keep
    the points they were drawn through, which read as drawn.
  - The fill marks ([Fields](fields.md#placing-a-fill-mark)) are made as the page reads: a Tick and a Cross upright,
    a Line across the page as it reads, a fill Text standing at the page's turn, each sized to the box it lands in
    as that box reads.
- **A mark's angle as it reads** is its angle less the page's turn, 0 to 359; upright as it reads is none. Properties'
  Angle, the handle and the turned log read and take angles as the page reads `(default)`.
- A mark made before, or by another reader, upright on the page as the file has it, keeps its angle; on a turned page
  it reads turned, and its Angle says so.
- [Rotating a page](organising-pages.md) in the file turns its marks with it: what stood upright reads turned after.

## Changing a mark

- **Select** by a press; a drag from empty space selects every mark it touches; ⇧ adds to the selection.
- **Empty space** `(default)`: where a press reaches no mark and no line of text lies within a line height of it (a
  margin, a gap between columns, a page with no text). A mouse's or a pen's drag from it draws a box, a dashed line in
  the shell's focus colour, and once let go selects every mark of that page whose smallest box it touches, ⇧ adding
  them to the marks selected there, and the keys go to the first of them as a press gives them; a drag from text selects text, as before. A box shorter than `PDF_DRAG_SLOP_PX`
  is a press.
- **A finger's tap** with Select in hand selects the mark it lands on, within `PDF_MARK_TOUCH_REACH_PX` of it, as a
  press does; a tap on nothing lets the marks go and falls to the text. A finger's drag scrolls, so a mark is moved
  by a mouse, a pen or the keys `(default)`.
- A press with Select in hand, in Reviewing, for a session that may review, selects the mark it lands on; where
  marks overlap, the one drawn last, on top.
- **What a press reaches** `(default)`: a text mark's glyphs; a Drawing's, a Line's, an Arrow's, a Rectangle's and
  an Ellipse's line, within `PDF_MARK_REACH_PX` of it, so a box drawn round a paragraph leaves its text to select;
  a Text's, a Callout's and a stamp's box, and a Callout's line as a line's.
- **A press on a text mark** selects it once let go where it was pressed; a drag from it selects text, as a drag from
  anywhere else does `(default)`.
- ⇧ with a press on a selected mark takes it out of the selection `(default)`.
- **A selection holds the marks of one page**: a press on a mark of another page starts a new one there
  `(default)`.
- A press on nothing lets the marks go, ⇧ keeping them; a mark selected lets a text selection go, and text selected lets the marks
  go; Escape lets them go and gives the pages the keys.
- **A selected mark is outlined**: a dashed line in the shell's focus colour round the smallest box holding it,
  `PDF_MARK_OUTLINE_PX` out from it `(default)`.
- **A drag from a selected mark moves every mark selected**, together, held on their page, shown as they go and
  made one step of undo once let go; a pointer moved less than `PDF_DRAG_SLOP_PX` is a press `(default)`.
- **Arrow keys** move the selected marks `PDF_MARK_NUDGE_PT` the way the arrow points on screen, whatever the page's
  turn, ⇧ `PDF_MARK_NUDGE_FAR_PT`, held on their page; each press one step of undo `(default)`.
- **Handles**: one selected mark shows them, a text mark none: a box's eight, its corners and sides, round a
  Rectangle, an Ellipse, an Area highlight, a Text, a Callout's box, a stamp and a Drawing; a Line's and an Arrow's two ends; a Polygon's,
  a Cloud's and Connected lines' corners; and a
  Callout's tip and knee besides its box's; each a small square in the shell's focus colour `(default)`.
- **Dragging a box's handle** moves the sides it sits on, as they show on screen; ⇧ with a corner keeps the box's
  proportions; the box stays at least `PDF_SHAPE_MIN_PT` each way and on its page `(default)`.
- **What a box's new size does** `(default)`: a Rectangle's, an Ellipse's and a Drawing's lines stretch with it, their
  width kept; a Text's and a Callout's words wrap at its new width, and the box is never narrower than one character
  nor lower than its words, growing down to hold them; a stamp's words scale with it, in proportion; a Callout's line
  runs again from its tip, through a knee, to the middle of the side facing it, as when it was made.
- **Dragging a corner** of a Polygon, a Cloud or Connected lines moves that corner alone, held on the page; ⌥ with
  the arrow keys resizes the box round its corners, the corners scaled within it `(default)`.
- **Dragging a line's end** moves that end alone; **a Callout's tip** moves what is meant, its line following; **its
  knee** moves the knee alone; each held on the page `(default)`.
- **⌥ with the arrow keys** resizes the selected mark from its right or foot as it shows: → and ↓ larger, ← and
  ↑ smaller, by `PDF_MARK_NUDGE_PT`, ⇧⌥ by `PDF_MARK_NUDGE_FAR_PT`; for a Line or an Arrow they move its second end
  the way they point `(default)`.
- A resize is shown as it goes and made once let go, one step of undo.
- **Delete** or **Backspace**, or Edit > Delete, deletes every selected mark as one step of undo, and gives the
  pages the keys.
- **Move** by dragging; **resize** by its handles (⇧ keeps proportions); a line by its ends; a polygon by its
  corners; a callout by its text box, its knee and its end separately. A text mark (a highlight) is not moved or
  resized: it is changed by selecting other text.
- **Restyle** from the toolbar or Format menu: colour and fill from the one
  [colour picker](../004-interface-design/colour-picker.md) (the `soft` tone for highlights and fills, `strong` for
  lines and text), opacity 10% to 100%, width 0.5 to 12 points, solid or one of four dashes, line ends (none, arrow,
  open arrow, circle, square, diamond, bar), and for Text and Callout: font, size, colour, alignment.
- **The selected marks' colour** `(default)`: with Select in hand and marks selected, the toolbar's Colour is
  theirs, its bar their colour, blank where they differ; a pick gives every selected mark that colour, and **Reset**
  gives each its kind's first look's colour, a stamp its own; then the pages have the keys.
- **Format > Colour** and **Format > Fill colour** open the toolbar's Colour and Fill, whatever they are offered for
  then, and are dimmed while the toolbar offers none `(default)`.
- **The toolbar's Line width** is the selected marks' with Select in hand, the steps of Format > Line width, as the
  tool in hand's is with a line tool in hand; it is dimmed while neither has a line `(default)`.
- **Format > Opacity** gives every selected mark the opacity chosen; **Format > Line width** gives every selected
  Drawing, Line, Arrow, Rectangle and Ellipse the width chosen, the others keeping theirs `(default)`.
- A step of Opacity or Line width is checked where every selected mark it reaches holds it, and dimmed while no
  selected mark has what it sets `(default)`.
- **Format > Line style** gives every selected Drawing, Line, Arrow, Rectangle and Ellipse the style chosen: Solid,
  Dashed, Dotted, Dash dot or Long dashes; an Arrow's head stays solid `(default)`.
- **A line style's pattern** `(default)`, in lengths of its line's width and never under 1 point each: Dashed 3 drawn,
  2 apart; Dotted 1 and 1; Dash dot 3, 1, 1, 1; Long dashes 6 drawn, 2 apart; each stroke starts it afresh.
- **The selected marks' fill** `(default)`: with Select in hand and a Rectangle or an Ellipse selected, the toolbar's
  Fill is theirs, the one colour picker led by **None**; a pick fills every selected Rectangle and Ellipse inside its
  line, and None takes the fill away. A filled Rectangle or Ellipse is reached by a press anywhere inside it.
- **Format > Line ends** gives every selected Line and Arrow the end chosen at its second end, where an Arrow's head
  is, its first end staying bare; a Line's end is None and an Arrow's Open arrow until changed `(default)`.
- **How a line end is drawn** `(default)`, at the end, as big as an Arrow's head (`PDF_ARROW_HEAD_WIDTHS` widths,
  `PDF_ARROW_HEAD_MIN_PT` at the least), in the line's colour and width, solid: Open arrow its two lines; Arrow the
  same closed and filled; Circle a ring that size across and Square and Diamond its outline, each centred on the end;
  Bar a line that long square across it.
- **The selected Texts' and Callouts' size** `(default)`: with Select in hand and a Text or a Callout selected, the
  toolbar's Font size is theirs, blank where they differ; a size taken gives every selected Text and Callout that
  size, held within `PDF_TEXT_SIZE_MIN_PT` to `PDF_TEXT_SIZE_MAX_PT`, and the pages have the keys.
- **What a new size does** `(default)`: the words wrap again at the box's width, the box keeping its top, left and
  width, never narrower than one character nor lower than its words, growing down to hold them; a box that would grow
  past the page's foot is moved up onto it; a Callout's line runs again to the middle of the side facing its tip.
- **The selected Texts' and Callouts' font** `(default)`: with Select in hand and a Text or a Callout selected, the
  toolbar's Font is theirs, blank where they differ. Its menu is **Helvetica**, a separator, then the served families
  of the document fonts' menu ([Document fonts](../004-interface-design/fonts.md#document-fonts)) in alphabetical
  order, each drawn in its own face; it offers no More fonts and no recent families. A family taken gives every
  selected Text and Callout that font, Helvetica taking a chosen font away, and the pages have the keys.
- **What a new font does** is what a new size does: the words wrap again at the box's width, the box keeping its top,
  left and width and growing down to hold them, moved up onto the page where it would leave its foot, and a Callout's
  line runs again to the middle of the side facing its tip `(default)`.
- **Format > Align text** gives every selected Text and Callout the alignment chosen: Left and Right set every line
  `PDF_TEXT_PADDING_PT` in from that side, Centre midway between the two, and Justified stretches each line but a
  paragraph's last to that padding on both sides by the spaces between its words, alike in either direction
  `(default)`. Its **Comb** combs a Text, its letters spread into a row of boxes
  ([Fields](fields.md#comb-spacing)), and a combed Text has only its right box handle, which sets its comb.
- **A Text's and a Callout's alignment until one is chosen** is its words' own: each paragraph set from its own side.
  Align text's Left is checked for it where every paragraph reads left to right, Right where every one reads right to
  left, and none where they differ `(default)`.
- Each restyle is one step of undo, and leaves the tool's remembered look as it was `(default)`.
- **Rotate**: a mark that turns is turned by its handle, snapping at 15°, by Format > Rotate a quarter at a time, or to
  an angle typed in Properties (Director, 2026-11-26).
  - **Marks that turn**: a stamp, a Text, a Rectangle and an Ellipse turn about their middle, their box and words
    with them; a Line, an Arrow, a Polygon, a Cloud and Connected lines turn by their points turning about the middle
    of their bounds. **Left out, by name**: a Callout, as whether its leader turns with its box or keeps pointing
    where it points is not settled; a Drawing, as the spec's list never held it; the text marks, which follow the
    page's text `(default)`.
  - **A mark's angle** is a whole number of degrees, anticlockwise, 0 to 359; upright reads as none. On a page the
    file turns, a person reads and gives it [as the page reads](#on-a-page-the-file-turns). A file's angle
    that is not whole is read to the nearest degree `(default)`.
  - **The handle**: a selected mark that turns, alone, shows a round handle `PDF_ROTATE_HANDLE_GAP_PX` above the top
    of its box as it shows, joined to it by a line; dragging it turns the mark about its middle to the pointer's
    angle, snapped to the nearest 15°, drawn turned as it goes; letting go is one change, one step of undo, and
    Escape or a cancelled drag puts it back. A mark whose box would leave its page is moved onto it. A finger drags it
    as a pointer does; the handle's target is at least 24 px `(default)`.
  - **Format > Rotate > Clockwise or Counterclockwise** turns every selected mark that turns a quarter about its own
    middle, one step of undo; each is dimmed with none of them selected; a mark that would leave its page is moved
    onto it `(default)`.
  - **Properties' Angle** is a field of degrees for a mark that turns and has a box (a stamp, a Text, a Rectangle, an
    Ellipse): a number typed is taken to the nearest 15° and held within 0 to 359; Enter or leaving it turns the
    mark, one step of undo; Escape puts the field back. It shows a file's angle as the page reads it `(default)`.
  - **A turned mark's box** is the box as it shows; its selection outline, its handles and what a press reaches are
    its box turned with it. Resizing a turned mark resizes it in its own frame, its angle kept. Moving it moves it as
    it shows `(default)`.
  - **A turned Text's words** stand upright in its own frame, turned with it; a Text is typed into as it is made,
    upright, so a turned one is never typed into `(default)`.
  - **In the file** a turned stamp, Text, Rectangle or Ellipse carries `Rotate` its angle (MuPDF's form), its
    appearance drawn upright in `BBox` with the turn as its `Matrix`, and `Rect` the box as it shows (its turned
    box's bounds). It is read back from `Rotate`, else from a turned appearance `Matrix`; a `Matrix` that is no turn
    (skewed, or scaled unevenly) reads as upright. A Line, an Arrow, a Polygon, a Cloud and Connected lines are
    written with their points turned, which every reader reads.
  - **Evidence**: pdf.js writes a stamp's `Rotate` as anticlockwise degrees and draws its appearance by its `Matrix`,
    but reads `Rotate` only as a multiple of 90; MuPDF writes `Rotate` at any angle. How Acrobat writes a stamp turned
    30° is unverified: no Acrobat-made file of one has been read.
- **Arrange**: bring forward, send backward, to front, to back, among the marks of its page.
  - **A mark's rank** `(default)`: one the file draws as it arrived stands at its place among the page's marks
    LiveDoc reads, in the order the file lists them; one LiveDoc draws, made here or taken as LiveDoc's, at
    `PDF_MARK_MADE_RANK` and on, in the order they were made (then by id). A mark given an order holds it as `order`,
    any finite number, kept in the live changes alone. LiveDoc draws its marks from the lowest rank up, above the
    marks the file draws.
  - **The steps** `(default)`: with Select in hand and marks selected, **Format > Arrange**'s Bring to front, Bring
    forward, Send backward and Send to back order them among the page's marks as the same steps order objects
    ([Arranging](objects.md#arranging)), several moving as one, their own order kept, each dimmed where they stand
    there already; each is one step of undo, and the pages have the keys.
  - **Past a mark the file draws** `(default)`: a step that moves a mark past one of the file's own marks the file
    still draws takes that mark as LiveDoc's in the same step, as changing it does, so LiveDoc draws both in order.
  - **Share roles** `(default)`: an Editor arranges any marks; a Participant only their own, among the marks LiveDoc
    draws, the file's own staying beneath, as a Participant changes no other mark. A locked mark selected refuses the
    step whole, as any change.
  - **In the file** `(default)`: the marks LiveDoc writes are written into the page's `Annots` in rank order, after
    the file's own it leaves as they are.
- **Group**: several selected marks become one that moves and is answered as one; **Ungroup** undoes it.
  - Format > Group, with two or more marks selected, gives each the same new **group** (a fresh id), one step of
    undo; a mark already in a group leaves it for the new one. Format > Ungroup, with a selected mark in a group,
    takes every selected mark out of its group, one step. Each is dimmed while it cannot act `(default)`.
  - A group is the marks of one page that share it, as a selection is the marks of one page; a group holding one mark
    acts as none `(default)`.
  - **A press on a grouped mark selects its group**: every mark of it on that page this session may change; ⇧ adds or
    takes out the group whole, and a box from empty space takes the whole group of any mark it takes `(default)`.
  - What a selection does a group does: moved, restyled and deleted together; a group selected shows no handles, as
    any selection of two or more does, so its marks are resized one at a time once ungrouped `(default)`.
  - A Participant groups and ungroups only marks it may change, its own, as any change ([Share roles](#share-roles)).
  - **Answered as one**: a group's **head** is its mark the group is named for, else its first in the order the page
    draws them, as in the file; the group's thread is the head's `(default)`.
  - A press on any mark of a group shows the head's thread, or the pressed mark's own where the head has none, a
    mark keeping a thread it held before it was grouped; where neither has one, the card that begins one opens on the
    head `(default)`.
  - Comment with a group chosen begins its thread on the head; Marks without comments lists a group once, by its head
    `(default)`.
- **Lock**: a locked mark is not moved, changed or deleted until unlocked.
  - Format > Lock, a check, locks every chosen mark, or unlocks them where every one is locked already; one step of
    undo `(default)`. It is dimmed with no mark chosen, and checked where every chosen mark is locked.
  - A locked mark is still chosen, its thread answered and its Properties read, "Locked" among them; a move, a resize,
    a restyle, a turn, a group, a subject, a glyph, an erase, its words or a deletion is refused whole, nothing
    changed, and the title row says why ([Errors](#errors)) `(default)`.
  - Locking is a change to the mark: an Editor locks and unlocks any mark, a Participant their own
    ([Share roles](#share-roles)) `(default)`.
- **Copy, cut, paste, duplicate**: within a page, across pages and across PDF documents; a paste lands where the
  pointer is, or offset from its source.
  - **What a copy takes** `(default)`: with Select in hand and marks selected, Edit > Copy and ⌘C put on the
    clipboard every Drawing, Line, Arrow, Rectangle, Ellipse, Area highlight, Polygon, Cloud, Connected lines, Text, Callout and stamp
    selected, as it stands, and a custom stamp's picture; Edit > Cut and ⌘X copy them, then delete them, one step of
    undo. **Left out, by name**: the text marks, an Insert text and a Replace text, which mark the page's own words; a
    Note, whose words are its thread's; a Pinned file; and a drawn signature or initials, placed only by its signer.
    Copy, Cut and Duplicate are dimmed where every mark selected is left out.
  - **What travels** `(default)`: the marks in the order the page draws them, as the clipboard's
    `livedoc.pdf-content` text holds objects ([Objects](objects.md#arranging)), and each custom stamp's picture
    bytes. Text selected on the pages is copied only while no mark is selected.
  - **A pasted mark** `(default)`: is a new mark of the person who pastes, as one they made now: a fresh id, their name
    and key, no thread, no order, unlocked, its subject kept; marks copied in one group are one new group.
  - **Paste** `(default)`: in Reviewing and Editing, for a session that may review, Edit > Paste and ⌘V put the copy's marks on a
    page, selected, with Select in hand, one step of undo. With the pointer over a page, the box around them is
    centred on the pointer; otherwise on the page in view, as a paste of objects lands: `PDF_PASTE_OFFSET_PT` on from
    its source on its own page, at the same place on any other. Either way they move only as far as keeps them on the
    page, never sized.
  - **Duplicate** `(default)`: Edit > Duplicate makes a copy of the marks selected on their own page, a step on,
    selected in their place, one step of undo; the clipboard keeps what it held.
  - **A copy in another mode** `(default)`: a copy of pictures and shapes pastes only in Editing; pasted in Reviewing,
    it says "Switch to Editing to paste pictures and shapes." and writes nothing.
- **Delete** removes the mark; a mark with a thread asks nothing and takes its thread to "on deleted content" in the
  comments panel ([Comments](comments.md#when-the-mark-goes)).
- **Marks the file arrived with behave the same** as marks made here: selected, moved, restyled, answered, deleted.
  Changing one is a live change naming it; the stored file is untouched until a bake. A mark saved here and opened
  again is one of them.
- **A file's mark as LiveDoc reads it** `(default)`: a mark of a kind LiveDoc makes is read from the standard's own
  entries: a text mark from `QuadPoints` and the text under it; a Drawing from `InkList`; a Line from `L` and `LE`, an
  Arrow where `IT` is `LineArrow`; a Rectangle and an Ellipse from `Rect` less half the line, and `IC`; a Text and a
  Callout from `Contents`, `DA`, `Q`, `DS`, `CL` and `RD`, its font from `DS`'s `font-family` where that names a
  family the Font menu holds, else none `(default)`; a stamp of a name LiveDoc draws from `Name` and `Contents`;
  each with its colour (black where the file names none), opacity, line width and style, author and dates, every
  value held within a mark's own bounds.
- **A file's mark LiveDoc cannot read so** (a kind it does not make yet, a stamp it does not draw, an id of characters
  or a length an id never holds, words that are only spaces) is drawn as the file says, never selected `(default)`.
- **Changing a file's mark** takes it as LiveDoc's, in one step: the mark as LiveDoc reads it, changed, under the
  file's own id, and the file's own named gone; the page then draws it as LiveDoc draws its kind, and a bake writes it
  in place of the file's own `(default)`. **Deleting** one names it gone: the page draws without it, and a bake
  removes it.
- **Properties** (the side panel, for one selected mark): its kind, author, **subject** (a short label of the
  maker's own, the kind's name until changed), when made and changed, its look, its words, Locked, its **history**
  (each state its thread was given, by whom and when), and "Make this look the default" for its kind.
  - Format > Properties opens it on the right, as the shell's side panel; it follows the selection, and with no mark
    or several selected it reads "Select one mark to see its properties." Opening it closes Find's results there
    `(default)`.
  - It reads, in order: Kind, Author, Subject, Made, Changed (the browser's date and 24-hour time, as a dynamic
    stamp's), Colour (its name in the colour picker, else `#rrggbb`), Opacity (a percentage), and where the mark has
    them its Angle (degrees, [Rotate](#changing-a-mark)), Line width (points), Line style, Fill and Words, then
    Locked ("Yes" or "No"), then History `(default)`.
  - **History** lists each state the mark's thread was given ([Comments](comments.md#how-a-thread-is-kept)), oldest
    first, one line each: the state, who gave it and when, "Accepted · Kim · 1 Dec 2026, 21:05", a file's giver as
    "Kim (from the file)"; a mark whose thread was given none reads "No states given." `(default)`.
  - **The subject** is a field of at most `PDF_MARK_SUBJECT_MAX_CHARS` characters, trimmed; Enter or leaving it
    changes the mark, one step of undo; emptied, the mark goes back to its kind's name; Escape puts the field back
    `(default)`. A Viewer, or a Participant on another's mark, never reaches it: only marks this session may change
    are selected.
  - **"Make this look the default"** gives the mark's kind's tool the mark's colour and opacity, and its width, line
    style, fill, last end, font and size where the tool keeps them; offered for every kind but a stamp, whose colour is
    its own `(default)`.
- **A Note's glyph** is one of the standard's: comment (default), note, help, key, insert, paragraph, new paragraph.
- **Erase** (on the Drawing control) rubs out the strokes of a Drawing it passes over, whole strokes at a time; a
  Drawing with no strokes left is deleted.
  - Erase is a tool in hand, dragged by a mouse, a pen or one finger; a stroke is passed over where the drag comes
    within `PDF_ERASER_REACH_PX` of its line, half its width added `(default)`.
  - It reaches only the Drawings this session may change (Share roles); the file's own Drawings are taken as
    LiveDoc's as any change takes them `(default)`.
  - A stroke of LiveDoc's passed over disappears at once, a file's own once let go; letting go rubs them all out as
    one change, one step of undo, and a cancelled drag rubs out none `(default)`.

## Stamps

- **Standard stamps**, drawn by LiveDoc in its own style, in the standard's names so other readers know them:
  Approved, Not approved, Draft, Final, Confidential, For comment, For public release, Not for public release, As is,
  Expired, Experimental, Departmental, Sold, Top secret; and **Sign here**, **Initial here**, **Witness**,
  **Accepted**, **Rejected**.
- **Dynamic stamps** carry the stamper's name and the time, written when placed: "Approved by Ada Lovelace, 21 Nov
  2026, 14:02", **Received**, **Reviewed**, **Revised**. The name is the person's display name, the time their
  browser's, said to be.
- **Stamp identity**: a person's title, organisation, unit and email, each theirs to fill in or leave empty, under
  **Identity** in Manage stamps ([Custom stamps](custom-stamps.md#managing-them)). Kept in their preferences
  ([User preferences](../007-editor/user-preferences.md), `pdfStampIdentity`): an account's wherever they sign in, a
  guest's under this browser's guest id, taken to the account on sign-up, as every preference is. Written only into
  the dynamic stamps that person places, never shown to anyone else.
  - **A dynamic stamp's third line** reads the title and the organisation, those set, joined by ", ": "Chief
    Engineer, Analytical Ltd", in the second line's face and size. With neither set the stamp keeps its two lines.
    Unit and email are kept but never drawn on a stamp.
  - **The third line is never wider than the stamp's widest other line**: longer, it is cut a character at a time and
    ends with "…" `(default)`.
  - **Each field** is trimmed and at most `PDF_STAMP_IDENTITY_FIELD_MAX_CHARS` characters; it is kept once left (Enter,
    Tab, a press elsewhere), Escape puts back what it held, and an emptied field is not set. A field kept longer, by
    an older or a broken client, is refused by name (`stamp_identity_too_long`) and read as not set.
  - A stamp's words are fixed when placed: a changed identity changes only the stamps placed after it.
- **Custom stamps**: made from a picture (PNG, JPEG, SVG drawn as a picture) or a page of a PDF, named, in a
  category; kept in LiveDoc for their maker, owner-scoped as custom themes are: a guest's under this browser's guest
  id, taken to the account on sign-up, an account's wherever they sign in; renamed, deleted and moved between
  categories in **Manage stamps**. A custom stamp's picture is a blob named in the mark
  ([Custom stamps](custom-stamps.md)). Made with **Show who and when**, it is a **custom dynamic stamp**: its picture
  with a dynamic stamp's lines under it.
- The Stamp control shows the last stamp used; its menu shows categories, each a grid of stamps with names.
- A stamp is placed at its natural size, at most a third of the page's width, and resized by its handles.
- **LiveDoc's style** for a standard or dynamic stamp: a box with rounded corners and a 2-point border, the stamp's
  name in capitals in Helvetica Bold at 18 points, and a dynamic stamp's second line in Helvetica at 8 points, each
  line centred, in the stamp's colour `(default)`.
- **A stamp's colour** is its own, the colour picker's strong tone for light paper: Green for Approved, Final, For
  public release, Sold and Accepted; Red for Not approved, Confidential, Not for public release, Expired, Top secret
  and Rejected; Blue for the rest `(default)`. The Colour control is not offered while the Stamp tool is in hand.
- **A dynamic stamp's second line** reads "by Ada Lovelace, 21 Nov 2026, 14:02": the display name, then the
  browser's date and 24-hour time, the month cut to its first three letters in English `(default)`; its third, where
  the person's stamp identity has a title or an organisation, is in the same face and size, below it.
- **Read from a file**, a stamp's lines are its `Contents`' lines, at most three; a file's stamp of more keeps its
  first three `(default)`.
- A stamp's words are fixed when it is placed: a dynamic stamp keeps its name and time however often it is read.
- **A file's own dynamic stamp** (Acrobat's, its name and time reckoned by JavaScript when it is placed) shows its
  stored appearance as the file draws it, and its script is never run, here or anywhere a file is read
  ([Security](security.md)); a person's own custom stamp shows who and when as LiveDoc's words instead
  ([Custom stamps](custom-stamps.md#placing-one)).
- **Placing a stamp**: with the Stamp tool in hand (K), a press places the stamp the Stamp control shows, centred on
  the press; a stamp that would leave its page is moved onto it. The tool stays in hand, as every tool does.
- **The Stamp control** holds the stamps behind its chevron as Highlight holds the text tools: a grid headed Standard
  and a grid headed Dynamic, each stamp drawn as it looks; Approved until another is taken `(default)`.
- **Insert > Stamp > Standard stamps** and **Dynamic stamps** take the Stamp tool in hand with the stamp the control
  shows where it is of that category, else that category's first, Approved `(default)`.
- No stamp carries another company's artwork.

## Words in every script

A Text's, a Callout's and a stamp's words are written into the file in every script a person types, never as a
question mark. The research is [Every script in a mark's words](../../research/pdf-documents/scripts-in-marks.md).

- **A mark is set in Helvetica** where no font is chosen for it and Helvetica writes every character of its words: the
  file names the standard's own face and holds no font, as a mark always was.
- **A mark in a chosen font** ([Changing a mark](#changing-a-mark)) is set in that family first: each character in
  the family's regular face, its Latin and Latin Extended subsets as LiveDoc serves them
  ([Document fonts](../004-interface-design/fonts.md#served-from-livedoc)), where it has it; every other character in
  the mark faces, in their order below. Never in Helvetica.
- **Otherwise the whole mark is set in the mark faces**, so one mark never mixes Helvetica with another face
  `(default)`; a stamp's name in their bold.
- **The mark faces** are Noto's, under the SIL Open Font Licence 1.1, as Fontsource serves them: each family split
  into subsets by script, each subset a WOFF2 file of its own, regular and, for Noto Sans, bold.
- LiveDoc reads a WOFF2 file itself: its Brotli in JavaScript, as not every browser decompresses it, and its
  transformed outlines back to TrueType's.
- A face of another script leaves Latin's block (U+0000 to U+00FF) to the Latin face; an emoji face keeps it but
  its spaces, so a keycap is set whole.
- They are looked through in this order, a character set in the first that has it `(default)`:
  1. **Noto Sans**: Latin, Latin Extended, Vietnamese, Greek, Greek Extended, Cyrillic, Cyrillic Extended and
     Devanagari.
  2. **The Noto Sans family of each further script**: Hebrew and Arabic, then Armenian, Georgian, Thai, Lao, Khmer,
     Myanmar, Ethiopic, Sinhala, Bengali, Gujarati, Gurmukhi, Kannada, Malayalam, Oriya, Tamil and Telugu; regular
     only, a bold line in them set regular.
  3. **Chinese, Japanese and Korean**: Noto Sans SC, JP or KR, by the region the mark's words show: kana Japanese,
     else Hangul Korean, otherwise Simplified Chinese `(default)`; one region a mark, its other two never looked
     through; Fontsource's numbered slices, then its `extra` face of the characters they leave out; regular only `(default)`, a bold line in it set regular.
  4. **Symbols and emoji**: Noto Sans Symbols, Noto Sans Symbols 2 (its symbols and maths subsets `(default)`) and
     Noto Emoji, in one colour, the mark's.
- **A cluster**, the characters read as one (a letter and its accents, an emoji and its modifiers, a flag, a keycap),
  is set whole in the first face that has all of it, so it is shaped as one; one no face has whole is set character
  by character.
- A cluster of no script of its own (a space, a digit, punctuation) stays in the face before it where that face has
  it, so a space does not change the font; a digit, `#` or `*` never stays in the emoji face.
- Words are composed first (Unicode NFC), so a letter typed with its accent apart is one glyph where it can be.
- **A character no mark face has** is set as Noto Sans's missing-glyph box, never as a question mark, and kept whole
  in `Contents`; each bake counts them: `[pdf] glyphs-missing count=<n>`.
- A face that leaves `.notdef` empty is given the box as it is read, within that glyph's advance.

### Laying out

- **A mark's words are measured in the faces that set them**, on the surface and in the bake alike: each face's
  advance for each character it has is a generated table, so lines break the same everywhere, with no font loaded.
- The chosen fonts' families are measured the same, from tables of their own generated alongside.
- The table is generated from the very files LiveDoc serves: `pnpm --filter @livedoc/pdf-documents faces:generate`;
  a test fails while it and the Fontsource packages differ.
- **Chinese, Japanese and Korean are measured as one face a region** `(default)`: the characters its slices hold,
  as ranges, their common advance, and each character set otherwise; which slice holds a character is a table of
  its own a region, loaded only by a bake or a surface that sets that region.
- **The bake sets a region's run slice by slice**: each stretch of it shaped in the slice that holds it, each slice
  embedded as a face of its own.
- **The bake shapes each run** of a line (HarfBuzz): Arabic joins, Indic scripts reorder and combine, accents sit on
  their letters, and each glyph is placed where shaping puts it.
- **A line's direction** is its paragraph's: right to left where its first letter is Hebrew or Arabic, so it is set
  from the box's right side.
- **A line holding right-to-left and left-to-right words is ordered by the Unicode Bidirectional Algorithm** (UAX 9,
  bidi-js), from the line's direction, as the surface's browser orders it: each word sits where it was typed, each run
  is shaped in its own direction, and a bracket in a right-to-left run is mirrored.
- **A line shaped wider than it was measured is narrowed to its measured width**, so it never leaves its box; one
  shaped narrower is set as shaped, from its own side.
- **The surface draws the mark faces too**, as `LiveDoc Noto Sans` and its siblings, from the same files, so it
  shapes as the bake does; a face not yet arrived draws in the browser's own until it lands. A mark in a chosen font
  is drawn in `LiveDoc <family>` first, from the same files the bake embeds, added the first time a mark in it is
  drawn or the Font menu opens.
- A bold line in a family with no bold is drawn regular on the surface as in the bake, never made bold by the
  browser.
- **A mark in Chinese, Japanese or Korean is drawn in its region's family alone** (`LiveDoc Noto Sans JP` for a
  Japanese mark), so a character the three share is drawn as its region writes it; the region's slices are added to
  the page the first time a mark in it is drawn.

### In the file

- **Each face a bake uses is embedded once**, a chosen font's as a mark face's, as a subset of only the glyphs its marks use, glyph ids kept: a
  `Type0` font, `Identity-H`, over a `CIDFontType2` with its `FontFile2`, its `W` the glyphs' advances, and its
  `BaseFont` the face's name behind a six-letter tag made from the face and the glyphs it holds.
- **A face's name** is its family as the file writes it, then its style from its weight and slant
  (`NotoSans-Bold`), since a static face may keep the style words of the variable font it was cut from.
- **Its `ToUnicode` maps each glyph back to the characters it was shaped from**, a ligature to all of them, so
  copying, search and a screen reader read the words.
- A few kilobytes a face: twenty Greek and Cyrillic characters add about 4 KB to the file.

### Loading

- **Nothing loads for a mark Helvetica writes.** The faces, and the shaper, load only when a mark needs them: the
  surface's browser fetches a subset when a line on screen uses its characters; the engine fetches the subsets a
  bake's marks use, and the shaper, as it bakes.
- Every file is a hashed static asset of LiveDoc's own origin, cached for good, there for a self-hosted LiveDoc as
  for docs.nu; each well under Cloudflare Pages' 25 MiB a file. Chinese, Japanese and Korean come in Fontsource's
  numbered slices, so a few words fetch a few slices; Noto Emoji is one file of about 450 KB.
- **A face that does not load stops the bake by name** (`faces-unavailable`), never a silent question mark: "Some of
  this PDF's marks need a font that didn't load. Check your connection, then try again. Your changes are safe."
  with **Try again**.
- Fingerprints: `[pdf] faces-loaded count=<n> bytes=<n> ms=<n>` (once a bake that loads any),
  `[pdf] faces-failed face=<id>` (`shaper` for HarfBuzz or bidi-js; `picture` where a thumbnail draws in the
  browser's own; a region's face where its table of slices does not load), `[pdf] glyphs-missing count=<n>`,
  `[pdf] faces-shown count=<n>` (the surface adds the faces, once a page, and a region's slices, once a region).
- **A slice that does not load** stops the bake as any face does, named by its id (`noto-sans-jp-42-400`); a bake
  shows no progress of its own for them `(default)`: a few words fetch a few slices of about 10 to 60 KB, a rare
  character the region's `extra` face, up to about 2.5 MB.
- **Status**: built, every group above.

## In the file

- **Each mark is one annotation** of the kind above, with: its rectangle and geometry in page space; colour, opacity,
  border and line ends as the standard's own entries; an **appearance stream** drawn by LiveDoc, so every reader
  shows exactly what was made; `NM` its LiveDoc id; `T` its author's display name; `M` and `CreationDate`; `Contents`
  its words; `Subj` its subject where it has one; the print flag set. A file's `Subj` is read as the mark's subject,
  and one that is its kind's name as none `(default)`.
- **A group** is written as the standard's own: the group's first mark, in the order the page draws them, is its head;
  every other mark of it carries `IRT`, the head, and `RT` `Group` `(default)`. A file's marks grouped so are read as
  one group named for the head's id, and behave as one here.
- **Written as an addition** ([Saving](saving.md#addition-or-rewrite)): a highlight on a 1 MB paper adds about half a
  kilobyte, and every earlier signature stays valid.
- A mark changed or deleted in LiveDoc is written as the changed or removed annotation in the same addition; the
  stored file's bytes still hold the original, as an incremental update does. Removing it from the bytes for good is
  [removing hidden information](redaction-and-protection.md#removing-hidden-information).
- **A Line** is written with its two ends as `L` and its second end's look as `LE`: `None`, `ClosedArrow`,
  `OpenArrow`, `Circle`, `Square`, `Diamond` or `Butt`, **an Arrow** the same with `IT` `LineArrow`; **a Rectangle** and
  **an Ellipse** with `Rect` the box grown by half the line's width, so the line falls where it was drawn. Their
  appearance streams are drawn from what the page shows of them, line for line. A line style other than Solid is
  written as `BS` `S` `D` with `D` its pattern, a Drawing's too, and a fill as `IC`.
- **A Polygon** is written as a `Polygon` with its corners as `Vertices` and its fill as `IC`; **a Cloud** the same
  with `BE` `S` `C`, `I` 1, its `Rect` grown to hold the arcs; **Connected lines** as a `PolyLine` with `Vertices`
  and `LE` `[/None <its last end>]`. Their appearance streams are drawn as the page draws them; each is read back from
  the same entries `(default)`.
- **A Text** is written as a `FreeText` with `Contents` its words, `DA` its font, size and colour, `Rect` its
  box, and its alignment once chosen as `Q` (0 Left, 1 Centre, 2 Right), Justified as `Q` 0 with `DS`
  `text-align:justify`; a chosen font as `DS` `font-family:'<family>'`, a comb as `DS` `-livedoc-comb:<n>pt`
  ([Fields](fields.md#comb-spacing)), `DA` naming Helvetica still, the font every
  reader holds `(default)`; **a Callout** as a `FreeText` with `IT` `FreeTextCallout`, `CL` its line's three points,
  `LE` `OpenArrow`, `Rect` the box and the line together and `RD` the box within it. Their appearance streams set the words as the page
  shows them, line for line, in Helvetica, the standard's own face every reader holds, or in the mark faces
  ([Words in every script](#words-in-every-script)).
- **A Note** is written as a `Text` with `Name` its glyph (`Comment`, `Note`, `Help`, `Key`, `Insert`, `Paragraph`,
  `NewParagraph`), `Rect` its box and its appearance drawn by LiveDoc, the glyph on the colour; its words are its
  thread's ([Comments](comments.md#in-the-file)). A file's `Text` is read as a Note, a `Name` of none of these as
  Comment `(default)`.
- **An Insert text** is written as a `Caret` with `Rect` its box, `Sy` `None` and its appearance drawn by LiveDoc, the
  caret in its colour; its words are its thread's. **A Replace text** is its group: the `Caret` its head and the
  `StrikeOut` answering it, grouped, as Acrobat writes one. A file's `Caret` is read as an Insert text, its box its
  `Rect` less its `RD`, its text none `(default)`.
  - **Evidence**: a Replace text grouped as a `Caret` head and a `StrikeOut` answering it is how other readers list it as
    one entry; which of the two Acrobat makes the head is unverified, and either is read as one group.
- **A Pinned file** is written as a `FileAttachment` with `Name` `Paperclip`, `Rect` its box, its appearance
  drawn by LiveDoc, and `FS` a file specification: `F` and `UF` its name, `EF` `F` an embedded file stream of its
  bytes with `Subtype` its type and `Params` `Size`; LiveDoc's private entry names its key. Its words are its
  thread's. A file's `FileAttachment` is read as a Pinned file only where LiveDoc's entry names the key of the bytes
  it embeds; any other is the file's own, drawn as the file says and its file listed in the Embedded files panel
  `(default)`.
- **An Area highlight** is written as a `Square` with `Rect` its box, its colour as `C` and `IC`, no border (`BS` `W` 0)
  and an appearance blended by `Multiply`; LiveDoc's private entry (`LDh`) tells it from a Rectangle when it is read
  back. A `Square` without it is a Rectangle `(default)`.
- **A stamp** is written as a `Stamp` with `Name` the standard's name for it (`Approved`, `NotApproved`, `Draft`,
  `Final`, `Confidential`, `ForComment`, `ForPublicRelease`, `NotForPublicRelease`, `AsIs`, `Expired`,
  `Experimental`, `Departmental`, `Sold`, `TopSecret`), or LiveDoc's own name for the rest (`SignHere`,
  `InitialHere`, `Witness`, `Accepted`, `Rejected`, `Received`, `Reviewed`, `Revised`); `Contents` its words, a
  line each; `Rect` its box grown by its border; and its appearance in Helvetica Bold and Helvetica, or the mark
  faces, as the page shows it.
- **A mark standing at its page's turn** ([On a page the file turns](#on-a-page-the-file-turns)) is written as a
  turned mark is: `Rotate` its angle, its appearance upright in `BBox` with the turn as its `Matrix`, `Rect` the
  box as it shows; a Callout's `CL` the points as they are, `RD` its box as it shows within `Rect`; a Note's, an
  Insert text's and a Pinned file's `Rect` the glyph's box as it shows. Each is read back from `Rotate`, else from
  a turned appearance `Matrix`, as a turned mark is `(default)`.
  - **Evidence**: the standard's NoRotate flag also keeps a glyph upright, but pins it by its box's upper-left corner
    in page space, so on a turned page the glyph is drawn away from where it was placed, and PDFium drew it only from
    October 2022 (its `bce5eb53`); a turned appearance `Matrix` is drawn in place by every reader.
- **Read back the same**: a mark LiveDoc wrote and another reader changed is read by its `NM`; one without `NM` gets
  an id from its object number.
- **What is read of a mark a file holds**: its id, the file's own word for its kind, its rectangle and the
  quadrilaterals of a text mark, its colour and opacity, its author's name, its words, its subject, the dates as the
  file writes them, the mark it answers (as a reply, or grouped with it) and a state reply's state. A pop-up, a link
  and a field's place are not marks. Each is bounded on the way out: a name cut to `PDF_NAME_MAX_CHARS`, words to
  `PDF_MARK_TEXT_MAX_CHARS`, a coordinate held within `PDF_MAX_COORDINATE`, at most `PDF_PAGE_MAX_MARKS` a page.
- **A locked mark** is written with the standard's Locked flag (`F` bit 8 set) and read back from it.
- **What other readers cannot hold** (a mark's group beyond the standard's own, its lock beyond the standard's
  flag) rides a private entry of LiveDoc's own in the annotation, which other readers ignore and
  keep.
- A mark is not added to a tagged file's structure tree; its words are its contents, which other readers announce
  ([Accessibility](accessibility.md#what-a-written-file-keeps)). A file that claims PDF/UA no longer does
  ([Conformance claims](saving.md#conformance-claims)).
- **Flattening** writes marks into the page content and removes them as marks: an Editor's tool, a rewrite
  ([Document tools](document-tools.md#flattening)).

## Together

- A mark appears for everyone as it is made: a drawing as it is drawn, at the cursor's rate
  ([A mark as it is made](live-editing-and-storage.md#a-mark-as-it-is-made)); a Text's and a Callout's words as
  they are typed, keystroke by keystroke, merged by character.
- A mark someone has selected is outlined in their colour with their name, the name shown as a held mark's is
  ([Presence](live-editing-and-storage.md#presence)); two people may style one mark at once,
  the later write winning per property.
- **Who made a mark** is its author: a LiveDoc person for a mark made here (their name, colour and picture), or
  "From the file" with the file's own name for a mark that arrived ([Comments](comments.md#authors)).
- View > Marks hides every mark for one person ([Reading surface](reading-surface.md#view)); a filter in the comments
  panel shows marks by kind, author and page.

## Limits

| Constant                             | Value               | Why                                                                                                |
| ------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------- |
| `PDF_MAX_MARKS`                      | 20,000              | `(default)` Marks in one PDF document ([PDF document](pdf-document.md#limits))                     |
| `PDF_PAGE_MAX_MARKS`                 | 5,000               | `(default)` Marks read on one page; a page past it reads its first, and the rest still draw        |
| `PDF_MARK_MADE_RANK`                 | 1,000,000           | `(default)` The rank the marks LiveDoc draws stand from: above every mark a page can list          |
| `PDF_MARK_TEXT_MAX_CHARS`            | 10,000              | `(default)` A Text mark's or a note's words; longer belongs in a document                          |
| `PDF_MARK_SUBJECT_MAX_CHARS`         | 64                  | `(default)` A mark's subject                                                                       |
| `PDF_DRAWING_MAX_POINTS`             | 20,000              | `(default)` One Drawing; more strokes start a new mark                                             |
| `PDF_DRAWING_JOIN_MS`                | 1,000               | `(default)` Strokes made closer in time are one Drawing; safe range 300 to 3,000                   |
| `PDF_ERASER_REACH_PX`                | 8                   | `(default)` Screen pixels from a stroke's line that Erase still rubs it out; safe range 4 to 16    |
| `PDF_DRAWING_STEP_PT`                | 0.5                 | `(default)` A stroke's points closer than this, in points, are one; safe range 0.25 to 2           |
| `PDF_SHAPE_MIN_PT`                   | 2                   | `(default)` A drag spanning less, in points, makes no line or shape; safe range 1 to 6             |
| `PDF_POLYGON_MAX_CORNERS`            | 1,000               | `(default)` Corners of one Polygon, Cloud or Connected lines; the last press past it ends it       |
| `PDF_CLOUD_ARC_PT`                   | 12                  | `(default)` A Cloud's arc across, in points, as drawn; safe range 6 to 24                          |
| `PDF_ARROW_HEAD_WIDTHS`              | 4                   | `(default)` An arrowhead's side, in line widths; safe range 3 to 6                                 |
| `PDF_ARROW_HEAD_MIN_PT`              | 6                   | `(default)` An arrowhead's side at the least, in points; safe range 4 to 10                        |
| `PDF_NOTE_SIZE_PT`                   | 20                  | `(default)` A Note's glyph, square, in points; safe range 12 to 32                                 |
| `PDF_TEXT_BOX_WIDTH_PT`              | 216                 | `(default)` A Text box opened by a press, in points, before it narrows; safe range 144 to 360      |
| `PDF_TEXT_PADDING_PT`                | 2                   | `(default)` Room between a Text's or a Callout's box and its words, in points; safe 0 to 6         |
| `PDF_TEXT_SIZE_MIN_PT`               | 4                   | `(default)` The smallest size a Text's or a Callout's words are set at, in points                  |
| `PDF_TEXT_SIZE_MAX_PT`               | 144                 | `(default)` The largest size a Text's or a Callout's words are set at, in points                   |
| `PDF_CALLOUT_KNEE_PT`                | 12                  | `(default)` How far a Callout's knee stands out from its box, in points; safe range 6 to 24        |
| `PDF_SNAP_PX`                        | 6                   | `(default)` Screen pixels within which a shape snaps to the page's lines                           |
| `PDF_MARK_REACH_PX`                  | 6                   | `(default)` Screen pixels from a mark's line that a press still selects it; safe range 4 to 12     |
| `PDF_MARK_TOUCH_REACH_PX`            | 22                  | `(default)` Screen pixels from a mark that a finger's tap still selects it: half a 44 px target    |
| `PDF_MARK_OUTLINE_PX`                | 3                   | `(default)` Screen pixels between a selected mark and its outline; safe range 2 to 6               |
| `PDF_DRAG_SLOP_PX`                   | 3                   | `(default)` Screen pixels a pointer moves before a press is a drag; safe range 2 to 6              |
| `PDF_MARK_NUDGE_PT`                  | 1                   | `(default)` Points an arrow key moves a selected mark                                              |
| `PDF_MARK_NUDGE_FAR_PT`              | 10                  | `(default)` Points ⇧ with an arrow key moves it                                                    |
| `PDF_SQUIGGLE_STEP_PT`               | 2                   | `(default)` A squiggly underline's tooth, wide and high, in points; safe range 1 to 4              |
| `PDF_ROTATE_SNAP_DEGREES`            | 15                  | `(default)` The steps the handle and Properties' Angle turn a mark by; safe range 5 to 45          |
| `PDF_ROTATE_HANDLE_GAP_PX`           | 24                  | `(default)` Screen pixels between a mark's box and its rotate handle; safe range 16 to 40          |
| `PDF_STAMP_LINE_MAX_CHARS`           | 300                 | `(default)` A stamp's line as placed: a display name and a time fit; safe range 100 to 1,000       |
| `PDF_STAMP_IDENTITY_FIELD_MAX_CHARS` | 64                  | `(default)` One field of a stamp identity: four fit the 4 KB preferences with room; safe 32 to 128 |
| `PDF_PINNED_FILE_MAX_BYTES`          | 26,214,400 (25 MiB) | `(default)` A pinned file is written into the bake, which must itself fit `FILE_TAB_MAX_BYTES`     |

## Share roles

| Role            | Marks                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Editor**      | Makes any; changes and deletes anyone's, the file's own included; flattens                                                |
| **Participant** | Makes any; changes and deletes their own; answers anyone's; may not delete the file's own or another person's `(default)` |
| **Viewer**      | Sees them, reads their words, hides them for themselves; makes none                                                       |

Gated on the session's `can` (`pdfReviews`), and checked by the room.

- **A person's own mark** carries their key: the adder key their session holds on the document
  ([Share roles](../013-workspace/share-roles.md#integrity)), stamped as `authorKey` where the mark is made, kept
  in the live changes alone and never written into the file. In This Browser it is the person's own participant key.
- **Nobody's own**: a file's own mark, a mark that carries no key, and so every mark once the stored file is
  replaced, its marks the file's own then ([Saving](saving.md#when-the-stored-file-is-replaced)).
- **The room refuses** a Participant's update whole with `not_your_mark` where it adds a mark that does not carry
  their key, changes or deletes a mark that did not, takes their key off one, or changes or deletes a file's own
  mark (an entry of `removed`) ([The room's op kinds](live-editing-and-storage.md#the-rooms-op-kinds)). A session
  with no key owns nothing.
- **Select reaches a Participant's own marks alone**: another's mark is drawn and named as before, but a press on it
  falls to the text beneath and focusing its control selects nothing.

## Keyboard and accessibility

- Every tool has a key ([Keyboard shortcuts](keyboard-shortcuts.md#tools)); text marks act on a selection made with
  the text caret, so highlighting needs no pointer.
- Marks are in the page's tab sequence and the accessible tree
  ([Accessibility](accessibility.md#the-accessible-tree)); a selected mark is moved by arrow keys, resized with ⌥,
  deleted with Delete.
- **Each mark made here is a control** over it, in the page's tab sequence in the order marks are drawn, named for
  its kind and author, "Highlight by Ada Lovelace", then its words and replies as the accessible tree reads them
  ([Accessibility](accessibility.md#the-accessible-tree)), and pressed while selected; Tab to one selects it alone
  `(default)`. A press of the pointer that selects a mark puts the keys on it.
- A mark's colour is never its only sign: its kind is named, and the comments panel lists it by kind.
- Handles are 24 px targets (44 on touch); a drag has a keyboard equal for every change but freehand drawing.

## Telemetry and observability

- `Pdf · Added · Mark.<Kind>`,
  `Pdf · Changed · Mark.<Moved|Resized|Restyled|Grouped|Ungrouped|Locked|Unlocked|Erased|Subject|Turned>`,
  `Pdf · Changed · LookDefault.<Kind>` ("Make this look the default"),
  `UI · Opened · PdfDocumentPanelProperties` (the panel opened),
  `Pdf · Deleted · Mark.<Kind>`, `Pdf · Added · Stamp.<Standard|Dynamic|Custom>`,
  `Pdf · Created · CustomStamp`, `Pdf · Changed · StampIdentity.<Title|Organisation|Unit|Email>` (a field kept, counted
  before it is kept; never its words), `Pdf · Changed · ToolColour` (a tool's colour chosen or reset), `Pdf · Changed · ToolLine` (a tool's line
  width, line style, fill or last end chosen), `Pdf · Changed · ToolLook` (a tool's opacity, font or size chosen). A stamp placed is
  counted as `Stamp.<…>` alone, never also as `Mark.Stamp`; a Pinned file saved as `Pdf · Exported · PinnedFile`; a Replace text once, as `Mark.Replace`, never also as its
  Strikethrough and Insert text; the tool taken in hand is `Tool.Stamp`. Never a mark's
  words, a stamp's name or a file's name.
- A move is counted once a drag or a key press, `Mark.Moved`; a resize the same, `Mark.Resized`; a restyle once a
  pick or a choice, `Mark.Restyled`; an Arrange step once, `Mark.Arranged` `(default)`; a copy once, `Pdf · Copied · Marks`, a paste `Pdf · Added · MarksPasted` and a duplicate `Pdf · Duplicated · Marks` `(default)`; a deletion once a mark, `Mark.<Kind>` of its kind; an erase once a drag that rubs out any stroke, `Mark.Erased`, and
  the tool `Tool.Erase`.
- Fingerprints: `[pdf] mark-added kind=<kind>`, `[pdf] mark-refused name=<name>`,
  `[pdf] marks-moved count=<n>` (a drag or a key press), `[pdf] marks-boxed count=<n>` (a box drawn from empty space), `[pdf] mark-resized kind=<kind>`,
  `[pdf] marks-restyled count=<n> look=<colour|opacity|width|style|fill|end|size|align|comb|font|glyph>` (a pick or a choice),
  `[pdf] marks-deleted count=<n>`, `[pdf] marks-grouped count=<n>`, `[pdf] marks-ungrouped count=<n>`, `[pdf] marks-copied count=<n> left=<n>`, `[pdf] marks-copy-failed`, `[pdf] marks-pasted page=<n> count=<n> at=<pointer|source>`, `[pdf] marks-duplicated page=<n> count=<n>`, `[pdf] marks-paste-refused reason=<mode|pictures|limit|failed>`, `[pdf] marks-arranged count=<n> step=<front|forward|backward|back> taken=<n>`, `[pdf] tool-look kind=<kind> look=<opacity|width|style|fill|end|font|size>` (a part of a tool's look chosen),
  `[pdf] drawing-joined strokes=<n>` (a stroke joined to a
  Drawing), `[pdf] typing-dropped kind=<kind>` (a Note, an Insert text, a Replace text, a Text or a Callout ended with nothing typed),
  `[pdf] insert-refused reason=no_text page=<n>` (an Insert text pressed where the page has no text),
  `[pdf] marks-locked count=<n> locked=<bool>` (Format > Lock), `[pdf] mark-change-refused reason=pdf_mark_locked`,
  `[pdf] pinned-file-chosen bytes=<n>`, `[pdf] pinned-file-let-go` (the tool let go holding a file), `[pdf] pinned-file-refused reason=<too_large|files_full|failed>`,
  `[pdf] pinned-file-saved` (Save file), `[pdf] pinned-file-send-failed` and `[pdf] pinned-file-save-failed` (with the
  error),
  `[pdf] marks-hidden count=<n> every=<yes|no>` (the file's own marks the pages are drawn without, each time they
  change; `every` while View > Marks hides them all), `[pdf] marks-shown on=<yes|no> by=<choice|wake>` (View > Marks),
  `[pdf] marks-hidden-failed reason=<reason>` (the engine was not told), `[pdf] poly-ended kind=<kind> corners=<n>`
  (a Polygon, a Cloud or Connected lines ended, before it is made), `[pdf] poly-let-go kind=<kind>` (one let go by
  Escape), `[pdf] strokes-erased strokes=<n> marks=<n> deleted=<n>` (a drag of Erase let go that rubbed out any),
  `[pdf] mark-subject kind=<kind> cleared=<bool>` (a subject changed), `[pdf] look-defaulted kind=<kind>` (a mark's look
  made its tool's), `[pdf] marks-turned count=<n> way=<clockwise|counterclockwise|handle|angle> degrees=<n>` (degrees the last turn's angle),
  `[pdf] stamp-identity-changed field=<title|organisation|unit|email> set=<bool>`, `[pdf] stamp-identity-not-saved`
  (this browser would not keep it), `[pdf] stamp-identity-refused reason=stamp_identity_too_long field=<field>` (a
  field kept too long, read as not set).

## Errors

| When                                              | A person sees                                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| A text tool is used where the page has no text    | "This page has no text to mark. Drag to highlight an area, or recognise its text."               |
| Insert text is pressed where the page has no text | "This page has no text to insert into."                                                          |
| A file to pin is past `PDF_PINNED_FILE_MAX_BYTES` | "Files of up to 25 MB can be pinned."                                                            |
| A file to pin finds the person's files full       | "Your files are full. Free some space, then try again."                                          |
| A file to pin could not be sent                   | "That file couldn't be pinned. Check your connection, then try again."                           |
| A Pinned file could not be read to save           | "That file couldn't be saved. Check your connection, then try again."                            |
| A change touches a locked mark                    | "This mark is locked. Unlock it to change it."                                                   |
| The mark limit is reached                         | "This PDF holds the most marks LiveDoc keeps for one file (20,000)."                             |
| A Participant changes another person's mark       | The change is dropped: "You can change your own marks."                                          |
| A stamp identity could not be kept                | "Your identity couldn't be saved. It applies until you close this PDF."                          |
| A certified file forbids marks                    | "The person who certified this PDF doesn't allow marks." ([Signing](signing.md#certified-files)) |
| A copy of marks is not made                       | "That couldn't be copied. Try again." `(default)`                                                |
| A paste of marks is not written                   | "Those marks couldn't be pasted. Try again." `(default)`                                         |
