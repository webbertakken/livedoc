# Editing text

**Status: built.** Built: entering Editing groups each page's text into text boxes,
outlined over the page, and leaving it shows the page as written; a press in a box places a caret, and typing,
deleting and replacing reflow the box, drawn by the engine; each box's edit is shared live, undone as a step, and
written into every bake, the same bytes in the browser, the room and the command line; a run's size, colour,
underline, strikethrough and script, and a box's alignment, from the toolbar, Format and the keys; its line and
paragraph spacing, character spacing and scale from the Spacing panel; a character the file's font has no glyph for
set in a document font, with its notice, and embedded as a subset; a run set in a document font from the Font
control, and the Default font setting; a run set in another of its page's own fonts; Bold and Italic; licence flags
and Type 3 fonts; a box added with the Text box tool, moved, resized, turned and deleted; a box typed in held for its
typist; Split box and Join boxes; copying a box, the file's own in the nearest LiveDoc font; the guards at a bake; lists; spelling in the file's languages; edited boxes in
version history's Show changes ([Version history](version-history.md#show-changes)); and the limits.

Real editing of a PDF page's own text: the mode Webber asked for beside reading and marking (ruling C2's Editing). A
PDF holds no lines and no paragraphs, only positioned fragments in fonts that are mostly subsets, so this spec says
how fragments become writing a person can edit, and what is written back. Editing is an Editor's
([Editing modes](editing-modes.md)). The research is
[Editing text in place](../../research/pdf-documents/editing-text.md).

## Text boxes

Entering Editing groups each page's text into **text boxes**: lines and paragraphs edited as writing.

- **Where the file's tags cover the page**, its own paragraphs and their order are the boxes.
- **Otherwise by geometry**: fragments on one baseline with word-sized gaps are a line; lines sharing a left edge,
  font and leading are a paragraph; a gutter splits columns; a table's cells are boxes of their own.
- **What is grouped** is the page's own text objects (a **fragment** each), drawn visibly; text the page draws
  through a form object is part of that object ([Objects](objects.md)), and invisible text (a scan's recognised
  words) is the scan's `(default)`.
- **A line** is fragments in one direction whose baselines lie within `PDF_TEXT_BASELINE_EM` of the larger size
  apart and whose gaps are at most `PDF_TEXT_WORD_GAP_EM` of it; a wider gap is a gutter, and starts another line
  `(default)`.
- **A paragraph** is lines below one another in that direction, each line's most-used font and size the same (within
  `PDF_TEXT_SIZE_SLACK_PT`), their left edges within `PDF_TEXT_EDGE_SLACK_EM` (the first line may stand further in, by
  up to `PDF_TEXT_INDENT_MAX_EM`, its first-line indent), each `PDF_TEXT_LEADING_MIN` to `PDF_TEXT_LEADING_MAX` of the
  size below the last and at the paragraph's own leading within `PDF_TEXT_LEADING_SLACK` `(default)`.
- **A line the page draws** between two lines (a table's rule) keeps them apart, so a ruled table's cells are boxes of
  their own; an unruled table's cells are split by hand `(default)`.
- **Text at an angle** is grouped along its own direction, and its box drawn at that angle `(default)`.
- **With tags**, each element that holds the page's text directly (a paragraph, a heading, a list item with its label,
  a table cell) is a box of the fragments drawn in its marked content, its inline elements (a link, a span, a label)
  inside it; artifacts (a page number, a running head) are grouped by geometry; an element whose lines are not one
  paragraph by geometry, as when it runs on into another column, is split there `(default)`.
- **A box's order** is the tags' where they are used, else the order its first fragment is drawn in.
- **A person can always correct the grouping**: **Split box** at the caret, **Join boxes** on a selection of two or
  more. A split or a join changes nothing in the file until text is edited.
- **A split or a join is shared at once** (Webber, 2026-12-17): a live change in a root of its own, seen by everyone
  on the PDF, checked by the room as every change is, and one step of its maker's undo
  ([Split and Join](#split-and-join)).
- Boxes are outlined faintly in Editing, the one under the pointer more strongly, the one holding the caret with
  handles: a faint hairline `PDF_TEXT_BOX_GAP_PT` clear of the text, in the page's own colours (dark ones on Dark
  pages), the one under the pointer at 3:1 against the page `(default)`.
- **A page's boxes are read once a file opened**, after the page is first drawn: a page drawn again in another look
  (Dark pages, a layer, values filled) keeps them, so a caret in one stays; a replaced stored file's are read anew.
  Leaving Editing shows the page as written.
- **Grouping changes no file.** A box nobody edited is written back as the fragments it came from, untouched.
- Text that is a picture (a scanned page) has no boxes ([Scans](scans.md#editing-a-scans-words)); text in a font that
  maps no characters is a box marked "This text can't be edited as text.", moved and deleted as an object; it is a
  box of its own, never joined with text that can be edited `(default)`.

### Split and Join

- **Split box** (Format > Split box) parts the box holding the caret in two: the fragments before the split are one
  box, the rest the other. The split falls before the fragment the caret is in, or where it stands between two; in
  the box's first fragment, after that fragment. A box of one fragment is not split `(default)`.
- **The boxes to join** are the caret's box and every box ⇧-pressed, or given ⇧Enter with the keyboard's focus on it:
  each takes a box in or out, outlined as the caret's box is, while the caret stays where it was. A press without ⇧,
  Escape with no caret, leaving Editing and a join empty them `(default)`.
- **Join boxes** (Format > Join boxes) makes them one box: each one's lines after the last one's, in the page's order
  of boxes. It is offered for two or more boxes of one page, at one angle, each of text that can be edited `(default)`.
- **Only text as the file has it is split or joined** `(default)`: a box holding an edit (typed in, formatted, moved,
  resized, turned or deleted) and an added box are neither split nor joined, since its words are no longer its
  fragments; the items are unavailable for it. Undo takes its edit back, and then it can be.
- **The caret leaves a box split or joined**, as the boxes are read again; the new boxes are outlined, and a polite
  message says "Split into 2 text boxes." or "Joined 3 text boxes." `(default)`.
- **How a page's boxes are made** `(default)`: each edit's box first, its lines as the edit holds them; then each
  box grouped by hand, in the order of its first fragment, unless a box before it holds one of its fragments; then
  the rest of the page's fragments by tags or geometry, as above. A box stands in the page's order where its first
  fragment's box stood as read. So an edit made on a box split by hand keeps its box when the split is undone, and
  two people splitting and joining one box at once end with one grouping, the same for both.
- A grouping naming a fragment the page does not hold, a fragment twice, or text that can and cannot be edited
  together is no box `(default)`.
- Counted `Pdf · Changed · Text.Split` and `Pdf · Changed · Text.Joined`; logged
  `[pdf] text-group page=<n> change=<split|joined> boxes=<n>` `(default)`.

## Typing

- **A press in a box places a caret**; typing, deleting and replacing work as in a text field, with selection by
  drag, double press (word), triple press (paragraph), and the usual keys.
- **Keys typed while a box opens** are kept and land at its caret once it opens; none is lost to its layout.
- **Reflow inside the box**: a line that grows or shrinks re-breaks the box's lines, keeping its width, alignment,
  leading and first-line indent as measured from the fragments; the box grows or shrinks at its bottom edge.
- **What is measured** `(default)`: the width is the box's widest line; the leading is the middle of its lines' steps,
  or 1.2 of the size for one line; the indent is how far the first line stands in from the others.
  The alignment is justified where every line but the last ends at the right edge and starts at the left, right where
  every line ends at the right edge, centred where every line's middle is the box's, else left; edges agree within
  `PDF_TEXT_EDGE_SLACK_EM`, and one line reads as left.
- **Line breaking** `(default)`: as many words as fit on a line, broken at spaces; a word wider than the box breaks
  between characters; spaces at a line's end hang past its edge, never drawn; Enter (⇧Enter alike) breaks the line
  there. A justified line stretches its spaces to the edge, its last line and one Enter ends left.
- **Each character keeps its look**: the box's text is its fragments' characters in reading order, each in the look
  of the fragment it came from, a space between fragments the reader reads one between, and one between lines.
  Typed text takes the look of the character before the caret, or after it at the box's start.
- **Drawn by the engine**: each change shows as the engine draws it, the box's fragments taken out of the engine's
  copy of the page and its new lines put in, one text object a run of one look a line; the stored file is never
  touched by drawing. The page under the caret is drawn again at once, others as they come into view.
- **The caret and the selection** are LiveDoc's own, drawn where the laid-out characters lie, the caret the height of
  its line's size, the selection a tint a line, both at the box's angle, in the page's own colours `(default)`.
- **Leaving a box**: Escape, a press outside it, or ⇥ outside a list item ([Lists](#lists)). A box left empty draws
  nothing: its fragments are taken out `(default)`.
- **Nothing outside the box moves.** A PDF page does not flow: a box that grows over what is below it shows a warning
  edge and the tooltip "This text now overlaps what is below it.", and is left to the person to move or resize.
- **Typed text takes the look at the caret**: font, size, colour, weight, slant, character spacing and horizontal
  scale of the fragment it joins.
- **Paste** takes plain text in the look at the caret; pasting formatted text keeps bold, italic, size and colour
  where the box's font family has those faces `(default)`.
- **Lists**: a paragraph that starts with a bullet or a number is recognised as a list item; Enter continues the
  list and renumbers the items below it in the same box; ⇥ and ⇧⇥ indent and outdent ([Lists](#lists)).
- **Spelling** is the browser's own, on while the caret is in a box, in the language the file gives for the text, or
  the person's; accepted words are the browser's dictionary's.
- **The language the file gives** `(default)`: that of the tagged element drawing the box's first fragment, its own or
  its nearest ancestor's, else the file's own (its catalogue's), else none, and the browser checks in the person's.
  An added box takes the file's own. A document-wide check is left out.
- **Complex scripts**: new text in a script that needs shaping (Arabic, Indic scripts) or runs right to left is laid
  out by the browser's text engine in a whole font and written as positioned glyphs. Vertical text is edited in
  place glyph by glyph, without reflow `(default)`.

### Lists

- **A paragraph** is the box's text between two line breaks; **a list item** is a paragraph whose text, after its
  tabs, starts with a marker and one space `(default)`.
- **A bullet** is one of `•`, `◦`, `▪`, `‣`, `–`, `-` and `*`; **a number** is 1 to 4 digits or one letter, followed by
  `.` or `)`: "1.", "2)", "a.", "B)" `(default)`.
- **Its level** is the number of tabs before its marker, 0 to `PDF_TEXT_LIST_LEVELS` less one `(default)`.
- **A tab** moves the pen to the next tab stop, every `PDF_TEXT_TAB_EM` of the box's size from its left edge, and
  draws nothing; a list item's lines after its first start where its text after the marker starts, a hanging indent
  `(default)`.
- **Enter** in a list item starts the next one: a line break, the item's tabs and its next marker, a bullet the same
  bullet, a number one more in the same form. In an item holding only its marker, Enter ends the list instead: the
  marker and its tabs are taken away. With the caret in an item's tabs or marker, the break falls after the marker.
  ⇧Enter breaks the line without a marker `(default)`.
- **⇥ and ⇧⇥** in a list item, or with a selection touching one, indent and outdent each item the selection
  touches by a tab; an item at the last level is not indented, one at the first not outdented. Outside a list item ⇥
  leaves the box as before `(default)`.
- **Renumbering** `(default)`: a list is the paragraphs around the change that are list items, one after another.
  Its numbered items of one level count on from the first of them, each in that first's form (digits, a lower or
  upper letter, and its `.` or `)`); an item of a shallower level, or a bullet of the same, starts a new count; a
  letter past z counts on in digits. Enter, ⇥, ⇧⇥ and List renumber the list they change, an indented or outdented
  item counting on in its new level or starting at 1; a number typed by hand is kept as typed.
- **Format > List** sets the paragraphs the selection touches, or the caret's `(default)`: **Bulleted** puts `•` in
  place of each one's marker or before its text, **Numbered** a number in the form "1." in place of a bullet or before
  the text, counting on from a numbered item before it, a numbered one kept, and **None** takes the marker and its
  tabs away. It shows checked the choice every touched paragraph holds, None where none is an item, and nothing where
  they mix.
- **Each change is one edit of the box**, its markers in the look of the text they stand before, or of the text before
  them at the box's end, undone as a step.
- Counted `Pdf · Changed · Text.Listed` (Format > List) and logged
  `[pdf] text-list page=<n> change=<continued|ended|indented|outdented|bulleted|numbered|none>` `(default)`.

## Formatting

On the toolbar, the Format menu and the context menu, for the selection or the whole box:

| Control                                     | Does                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Font**                                    | The file's own fonts first (each with how many glyphs it holds), then the document fonts          |
| **Size**                                    | 1 to 400 points, by number or steps                                                               |
| **Bold, italic**                            | The family's own face where the file or the document fonts hold it; never a faked slant or stroke |
| **Underline, strikethrough**                | A line drawn as page content                                                                      |
| **Superscript, subscript**                  | Size and baseline shift                                                                           |
| **Colour**                                  | From the one [colour picker](../004-interface-design/colour-picker.md), `strong` tone             |
| **Alignment**                               | Left, centre, right, justified, within the box                                                    |
| **Line spacing**                            | A multiple of the font's own                                                                      |
| **Paragraph spacing**                       | Space before and after, in points                                                                 |
| **Character spacing**, **horizontal scale** | In thousandths and per cent                                                                       |
| **List**                                    | Bulleted, numbered, none                                                                          |

- **The selection or the whole box**: a character format changes the selected characters, or the whole box with none
  selected; a box format (alignment, line spacing, paragraph spacing) always changes the whole box. The controls show
  the format of the selection, or of the character before the caret, and show nothing where the selection mixes two.
- **Typed text takes the format at the caret**, as it takes the look.
- **Kept with the box's edit**: each run of one look and one format holds the formats it changes, and the box holds
  its own; a format put back to the fragment's own is no format ([Together](#together)).
- **What each is** `(default)`:
  - **Size** scales a run's glyphs from its fragment's own size; its lines' heights follow it.
  - **Colour** fills the run's glyphs; text drawn as an outline is outlined in it too.
  - **Underline and strikethrough** are a filled band in the run's colour, `PDF_TEXT_RULE_EM` of its size thick,
    `PDF_TEXT_UNDERLINE_EM` below its baseline or `PDF_TEXT_STRIKE_EM` above it, as long as its ink.
  - **Superscript and subscript** set a run at `PDF_TEXT_SCRIPT_SIZE` of its size, raised `PDF_TEXT_SUPERSCRIPT_EM`
    or lowered `PDF_TEXT_SUBSCRIPT_EM` of its size from the line's baseline; the line keeps its place.
  - **Character spacing** adds thousandths of an em after each character, `PDF_TEXT_SPACING_MIN` to
    `PDF_TEXT_SPACING_MAX`; **horizontal scale** widens or narrows the glyphs, `PDF_TEXT_SCALE_MIN` to
    `PDF_TEXT_SCALE_MAX` per cent. Characters stand where the layout puts them, so a run with spacing is written a
    character a text object where the reader has no spacing of its own.
  - **Font** sets a run in a family: one of the page's own fonts, or a served family of the document fonts' menu.
    Every character is set in the family's face nearest the run's weight and slant: a page's font draws the
    characters it has a glyph for and is never embedded again; a served family is embedded as a subset as
    [Missing glyphs](#missing-glyphs) writes one. A character the family lacks follows Missing glyphs with the family
    in place of the file's font, and only that character gives the notice, naming the family.
  - **The menu** lists the selection's own font first, as the file names it, then the page's other fonts, a family
    once each, then the document fonts the page does not hold; choosing the own font puts the file's font back.
  - **The file's fonts are the page's** `(default)`: the fonts of the box's page, as reading every page on each
    change would cost a large file seconds; a family the page and the document fonts both hold is the page's.
  - **Each of the file's fonts says how many glyphs it holds** ("38 glyphs", "1 glyph"), read
    from its embedded program (TrueType and OpenType, CFF, Type 1); a family of several faces says its fullest
    face's; a font the file does not embed says nothing, as the reader draws it whole `(default)`.
  - **Bold and italic** set a run in its family's face of that weight and slant, as Font sets a family: the page's
    own face where the page holds it, else the document fonts' face of the family, or of its metric-compatible
    stand-in (Arimo's bold for Helvetica's), with no notice, as a chosen family gives none `(default)`. A run's
    family is its chosen family, or its fragment's font. Bold is weight 700 and regular 400.
  - **Only a face that exists**: Bold and Italic are unavailable where a run of the selection has no face of its family
    in the weight and slant it would take; a run kept bold whose family then has no bold face is drawn in the family's
    nearest face, never made bold by a stroke or a slant `(default)`.
  - **Bold and Italic show checked** where every run read is bold, or italic: its format's weight or slant, else its
    fragment's own; pressing one sets every run of the selection to the other, so a fragment bold of its own is made
    regular by Bold. A run set back to its fragment's own weight or slant holds no format for it.
  - **Alignment** replaces what was measured.
  - **Line spacing** sets each line `PDF_TEXT_SINGLE_LEADING` of the box's largest size times the multiple below the
    last, `PDF_TEXT_LINE_SPACING_MIN` to `PDF_TEXT_LINE_SPACING_MAX`; with none set, the measured leading stays.
  - **Paragraph spacing**: a paragraph is the box's text between two line breaks; space after each but the last and
    before each but the first is added between them, 0 to `PDF_TEXT_PARAGRAPH_SPACING_MAX` points, so the box's first
    line keeps its place.
- **Keys** while the caret is in a box are a text document's, so one habit serves both: ⌘B bold, ⌘I italic, ⌘U underline,
  strikethrough (⌘⇧X on a Mac, Alt+Shift+5 elsewhere), ⌘. superscript, ⌘, subscript, ⌘⇧. and ⌘⇧, a point up and
  down, ⌘⇧L, ⌘⇧E, ⌘⇧R and ⌘⇧J left, centred, right and justified, which a Text mark's alignment shares.
- **Where they are** `(default)`: the Editing toolbar's Text group holds the Font, the size, Bold, Italic, Underline,
  the text colour and the alignment; Format > Text holds Bold, Italic, Underline, Strikethrough, Superscript, Subscript
  and the size steps, and Format > Align text the alignments, and Format > Spacing opens
  [the Spacing panel](#the-spacing-panel).
- **The box stays open** while the toolbar, a menu, a control's popup or the Spacing panel has focus, so a format
  reaches the box the caret was in; a press anywhere else leaves it `(default)`.
- **Default font** (Settings > Appearance > PDF Documents, a list): the font new text boxes start in, and the one
  used when a file's font cannot take a character and no better match exists; Arimo, the document fonts' default
  family, until changed `(default)`. Its choices are Arimo, then the Font control's document fonts; its description
  is "The font for characters a PDF's own font can't draw, in the text boxes you change."
- **The Default font is kept with the box** `(default)`: the first change to a box by a person whose Default font is
  not Arimo holds it as the box's fallback, in its format. The step "The default font" of Missing glyphs takes the
  box's fallback, so every browser, the room and the command line draw and bake the box alike. A box keeps its
  fallback after it is set; another person's Default font does not change it.

### The Spacing panel

Format > Spacing opens the side panel on the right, in Editing: the caret's box's spacing, as fields.

- **It follows the caret** from box to box; with no caret in a box it says "Place the caret in a text box to set its
  spacing." Leaving Editing hides it, and coming back shows it again.
- **Paragraphs**: Line spacing (a multiple of single), Space before and Space after (points), the whole box's.
  **Characters**: Character spacing (thousandths of an em) and Horizontal scale (per cent), under "The selected text,
  or the whole box with none selected."
- **A field shows the format**, its own where none is set: no space, no character spacing, a scale of 100; a line
  spacing never set shows empty, reading "Auto", the leading measured `(default)`. Characters that mix two show
  nothing.
- **A value is taken by Enter or by leaving the field**, brought into its limits and to two decimals, a decimal comma
  read as a point; Escape puts the field back, and on an unchanged field closes the panel. An emptied field takes its
  format away; a value that is no number is put back; passing through a field changes nothing `(default)`.
- **Focus stays in the panel** once a value is taken, so the fields are set one after another; closing it puts the
  caret back in its box `(default)`.
- **One panel on the right**: opening it closes Find's results; Find's results or the comments panel opening close
  it.
- Each field is labelled, its unit and range its description ("points, 0 to 400"); the two groups are fieldsets.

## Missing glyphs

Most fonts in a PDF are subsets holding only the glyphs the page used. Before anything is written, every typed
character is checked against the font's glyphs; a missing one is never handed to the engine, which would drop or
replace it silently.

1. **The same family from the document fonts**, where LiveDoc serves it: the typed words match their neighbours.
2. **A metric-compatible substitute** from the catalogue's substitution table
   ([Fonts](../004-interface-design/fonts.md)), with the notice "Some characters use Arimo, because Helvetica in this
   file has no glyph for them."
3. **The default font**, with the same notice, when neither exists.
4. **The mark faces**, in their order ([Marks](marks.md#words-in-every-script)), for a character in a script no
   document font holds, with the same notice `(default)`.

- **The file's font is known by its name**: the base font's name without its subset tag, read as a family, a weight
  and a slant (`Arial-BoldMT`, `Arial,Bold`, `TimesNewRomanPS-ItalicMT`), and matched to the catalogue ignoring case,
  spaces and the PostScript endings `MT` and `PS`; the font's own weight and italic flag count too `(default)`.
- **A face of the same weight and slant**: each step takes the family's face nearest the fragment's (bold italic,
  then bold, then italic, then regular), Latin and Latin Extended, the files LiveDoc serves; the mark faces take
  their bold for a bold fragment `(default)`.
- **A character no face holds** (a region's characters the mark faces slice, as Chinese) is left out and counted,
  and the notice says "Some characters can't be typed here: no font LiveDoc has draws them." `(default)`.
- The run in the new font is its own fragment; the rest of the line keeps the file's font.
- **The faces are LiveDoc's own files**, the mark faces' table holding them, so the browser, the room and the command
  line draw and bake with the same bytes; the browser fetches a face only when a typed character needs it, and a
  face that does not load is logged `[pdf] faces-failed face=<file>` and its characters are looked for in the faces
  after it; a bake that needs one refuses by name, as a mark's `(default)`.
- **What is added is subset**: only the glyphs used are embedded, and one subset serves the whole document: a bake
  writes each face its boxes use once, holding the glyphs every box uses of it and a character map of them
  `(default)`. A subset past `PDF_FONT_SUBSET_MAX_BYTES` is a face that does not load: the bake refuses by name,
  `faces-unavailable`, and logs `[pdf] font-subset-refused face=<file> bytes=<n>` `(default)`.
- **The notice** is shown once each time a box first needs a face in place of a file's font, as a message, and is
  the box's description while it holds the caret `(default)`.
- **A font whose licence flags forbid editing is never written with**: a box's characters in it, typed or as read,
  are set as a character it lacks is, down the steps above, and the notice says why: "This text uses Arimo, because
  the licence of Helvetica in this file does not allow editing." Bold and Italic never take its face.
- **The licence flags** are the `fsType` of the font's embedded program's OS/2 table, read once a page as its glyph
  count is: Restricted or Preview and Print forbid editing unless Editable is set too, and Bitmap only always;
  Installable, Editable, a program with no OS/2 table (Type 1, bare CFF) and a font the file does not embed allow it
  `(default)`.
- **A Type 3 font** (glyphs as drawings) has no characters to type with, and is never written with either: a box's
  characters in it are set as a locked font's are, the notice saying "This text uses Arimo, because its font in this
  file draws pictures, not letters you can type." It is known by what the reader says of it: embedded, with no
  program `(default)`.
- **A box holding Type 3 text is replaced only when asked first**: opening it asks "Replace this text's font?" with
  "Its font draws each letter as a picture, so it can't be typed in. Replacing sets this text in Arimo; the rest of
  the page stays as it is.", naming the person's Default font; Replace sets all of the box's text in that family, as
  the Font control sets it, and opens the box; Cancel leaves it closed and as written. A box already changed is not
  asked again; an agent's change is never asked, its Type 3 characters set as a locked font's are `(default)`.
- Each answer is logged `[pdf] text-replace page=<n> answer=replace|cancel` `(default)`.

## Boxes as objects

- **Add** a text box: the Text box tool, a drag for its width, then typing in the default font.
- **The Text box tool** `(default)`: the toolbar's Text box and Insert > Text box take it in hand, checked while it is;
  Escape or taking it again puts it down. A drag on a page sets the new box's left side and its width, its first
  line's top where the drag starts, at least `PDF_TEXT_BOX_MIN_WIDTH_PT` wide; a press that never moves past
  `PDF_DRAG_SLOP_PX` makes a box `PDF_TEXT_BOX_NEW_WIDTH_PT` wide. The box opens with the caret in it and the tool is
  put down.
- **A new box's look** `(default)`: the person's Default font, `PDF_TEXT_BOX_NEW_SIZE_PT`, black, left-aligned,
  single-spaced, upright on the page; typed text takes it as it takes a fragment's look, and every format changes it.
  Its words are drawn in the family's face and embedded as a subset, as [Missing glyphs](#missing-glyphs) embeds one.
- **A new box left empty** as the caret leaves it is no box: nothing is written, and it is not outlined `(default)`.
- **A new box is a box like any other**: typed in, formatted, moved, resized, turned and deleted as above, one step of
  undo each; its place in the page's reading order is last. It is counted `Pdf · Added · TextBox` once its first words
  are written, and logged `[pdf] text-added page=<n>`.
- **Move** by its edge; **resize** by its handles, re-breaking its lines; **rotate** by its handle, snapping at 15°;
  **delete** with the box selected.
- **A box's place is part of its format** `(default)`: how far it is moved across and up the page, its width, and how
  far it is turned anticlockwise about its middle as read, each absent where it is the box's own. It is kept with
  the box's edit, so everyone, the room and the command line draw and bake it alike; a box moved, resized or turned
  is written as an edited box is ([In the file](#in-the-file)).
- **The edge** `(default)`: the outer half of a band `PDF_TEXT_BOX_EDGE_PX` wide along a box's outline, its cursor a
  move cursor; inside the outline a press is the box's and places the caret. A drag
  from it moves the box, shown as an outline as it goes, the pointer held on the page, and written once let go
  as one step of undo. A pointer moved less than `PDF_DRAG_SLOP_PX` is a press, which places the caret.
- **The handles** `(default)`: the box holding the caret shows a handle on its left and right sides and a rotate handle
  `PDF_ROTATE_HANDLE_GAP_PX` above its top, as a mark's ([Marks](marks.md)). A side handle moves that side, the
  lines re-broken at the new width, never under `PDF_TEXT_BOX_MIN_WIDTH_PT`; the rotate handle turns the box about its
  middle as read, its angle snapped to `PDF_ROTATE_SNAP_DEGREES`. Each is written once let go, one step of undo; the
  caret stays in the box.
- **Selected** `(default)`: a box with the keyboard's focus and no caret is selected, outlined as the box holding the
  caret is. Arrow keys move it `PDF_MARK_NUDGE_PT` the way they point on screen, ⇧ `PDF_MARK_NUDGE_FAR_PT`; ⌥← and
  ⌥→ narrow and widen it by as much; **Delete** or **Backspace** deletes it. Each press is one step of undo.
- **Format > Rotate** turns the box holding the caret a quarter, clockwise or counterclockwise, as it turns a mark
  `(default)`: the rotate handle's keyboard and single-pointer equal.
- **Deleting** a box takes all of its words away: it draws nothing, is no longer outlined, and Undo brings it back. A
  box typed empty is outlined until the caret leaves it, then likewise `(default)`.
- **A box that can't be edited as text** is never resized or turned, since its words cannot be laid out again; it is
  moved and deleted as an object, with the pictures and shapes of [Objects](objects.md) `(default)`.
- Each is logged `[pdf] text-place page=<n> change=<moved|resized|rotated|deleted>` `(default)`.
- **Copy, cut, paste, duplicate** within and across pages and PDF documents, keeping fonts where the target holds or
  can embed them.
- **Copy** `(default)`: with a box selected, Edit > Copy and ⌘C put it on the clipboard as it stands: its words, their
  format, its look, its format and its place. With the caret in a box, ⌘C copies the words selected, as the field does.
  A box stays selected while focus moves into the menus.
- **Cut** `(default)`: Edit > Cut and ⌘X copy it, then delete it as above, one step of undo.
- **Paste** `(default)`: in Editing, Edit > Paste and ⌘V put the copy's boxes on the page in view, each a new box
  under a fresh name, last in the page's reading order, the first selected, one step of undo. They land as a paste of
  objects lands ([Where a paste lands](objects.md#arranging)), held on the page by the box around each outline as it
  stood when copied, never sized. Pasted outside Editing, it says "Switch to Editing to paste text boxes." and
  writes nothing.
- **Duplicate** `(default)`: Edit > Duplicate copies the selected box onto its own page, a step on, selected, one step
  of undo; the clipboard keeps what it held.
- **What travels** `(default)`: the clipboard's `livedoc.pdf-content` text ([Objects](objects.md#arranging)) holds each
  box under `boxes`, as an added box holds it, with the box around its outline as it stood. Its family is Arimo or a
  served family, which every PDF document draws and embeds, so its font travels with it. A box past an added box's
  limits is left out.
- **A box of the file's own** is copied as an added box (Webber, 2026-12-22), since its font is the file's embedded
  subset, which cannot travel. The copy keeps its words as they stand, each in the size, colour, weight and slant the
  file or a person gave it, and the box's width, direction, place, alignment and line spacing. A first line's indent,
  letters drawn as outlines and the text's transparency are not kept `(default)`.
  - **Its font is the nearest LiveDoc font** (Webber, 2026-12-22): the family itself where LiveDoc serves it, else its
    stand-in ([Missing glyphs](#missing-glyphs)), else by the kind of face the file's font is, Tinos for one with a
    serif, Cousine for one of a fixed pitch, Arimo for any other `(default)`.
  - **A box of one line stays one line**: the copy is wider where its font sets the words longer
    (`PDF_TEXT_BOX_COPY_ROOM_PT` past them). A paragraph's lines break anew at the box's width `(default)`.
  - **It is said once** while the document is open, the first time a copy takes another font: "The copy uses Arimo,
    because a PDF's own fonts can't be copied out of it." `(default)`.
  - **Copy, Cut and Duplicate are dimmed** with a box that can't be edited as text, or where the file asks not to be
    copied from ([Security](security.md)). One that can't be made says "That couldn't be copied. Try again." and, asked
    by Cut, leaves the box where it is `(default)`.
- Copies are counted `Pdf · Copied · TextBoxes`, `Pdf · Added · TextBoxesPasted` and `Pdf · Duplicated · TextBoxes`,
  and logged `[pdf] text-boxes-copied count=<n> from=<added|file>`, `[pdf] text-boxes-pasted page=<n> count=<n>`,
  `[pdf] text-boxes-duplicated page=<n>`, `[pdf] text-boxes-copy-failed` (the clipboard refused the write, or no copy was made) and
  `[pdf] text-boxes-paste-refused reason=<mode|failed>` `(default)`.
- **Arrange, align, distribute** with other objects ([Objects](objects.md#arranging)).
- A box's text is selectable and found by Find as before; its place in the page's reading order is where the box it
  came from was, or last for a new one.

## Find and replace

- Edit > Find and replace opens [Find](reading-surface.md#find) with a second row: **Replace with**, **Replace** and
  **Replace all**; Find alone opens it without that row. It is offered in Editing to whoever may change page text; on
  leaving Editing the row closes and Find goes on as Find `(default)`.
- **With the row open, Find searches the text boxes' words as they stand**: every person's edits, added boxes, and
  words still being typed, box by box in each page's reading order, under **Match case** and **Whole words**; the
  options for marks' text and bookmarks do not apply. It finds only the matches Replace can reach. A match is tinted
  where its box lays it out, the whole box where it can't be laid out; the count, the steps and All results are
  Find's `(default)`.
- **A change to the words** (anyone's) searches again quietly: the current match stays current, or the last one where
  fewer are left, and the view does not move `(default)`.
- **A replacement takes the look and the format of the first character it replaces**, so a word replaced in bold
  stays bold `(default)`.
- **Replace** replaces the current match, one undo step and one live change, and makes the next match current, round
  to the first after the last; a match the replacement itself makes is passed over. Where the box's words no longer
  hold the match where it was found, it replaces nothing and the search that follows shows where the matches now lie;
  where the replacement would take its box past its limit, it says "This text box would be too full. Nothing was
  replaced." `(default)`.
- **Replace all is one undo step** and one live change, across every page; each replacement reflows its box by the
  rules above. It reads every page, never only the matches Find listed; a message then says how many it replaced:
  "Replaced 14 matches.", or "No matches to replace." `(default)`.
- **More than `PDF_REPLACE_ALL_MAX` matches** replace nothing: the reading stops at the first box past it, and it
  says "More than 10,000 matches. Narrow the search to replace them." `(default)`.
- Words being typed are written first, so a replacement never races them. **Words that change while a replacing reads
  them** (another person typing) are never written over: nothing is replaced, and it says "The text changed while it
  was being replaced. Nothing was replaced. Try again." Where the engine fails, it says "The text couldn't be
  replaced. Try again." `(default)`.
- A replacement needing a glyph its font lacks follows [Missing glyphs](#missing-glyphs); the notice counts them
  once, after the replacing: "14 replacements use Arimo." (the faces named once each, joined by "and"), and "Some
  characters can't be typed here: no font LiveDoc has draws them." where a face is wanting. A replacement counts
  where its box needs a face it did not need before `(default)`.
- Text in marks and comments is not replaced; scanned pages are skipped and counted. **A scanned page** is one whose
  words are read but that has no text boxes ([Scans](scans.md#editing-a-scans-words)); it is counted where its words
  hold a match: "2 scanned pages were skipped." `(default)`.
- **Also skipped and counted** `(default)`: a box of Type 3 text not yet changed, which asks before it changes ("1
  text box drawn as pictures was skipped."); a box that can't be edited as text ("1 text box that can't be edited as
  text was skipped."); and a box the replacing would take past `PDF_TEXT_BOX_MAX_CHARS` ("1 text box would be too
  full and was skipped.").
- Logged `[pdf] replace-all count=<n> boxes=<n> scans=<n> skipped=<n> ms=<n>`,
  `[pdf] replace-all-refused reason=too-many count=<n>` (the matches counted when the reading stopped) and
  `[pdf] replace-failed reason=<refusal|moved|changed|engine>` (the live change refused, as `pdf_certified`; the match
  moved; the words changed meanwhile; the engine failed: nothing replaced); counted
  as `Pdf · Changed · ReplaceAll` and `Pdf · Changed · Text.ReplacedOne`, never with the words `(default)`.

## Together

- **A text box someone is typing in is theirs while they type**: others see its text change, outlined in that
  person's colour with their name, and cannot place a caret in it until the caret leaves or
  `PDF_TEXT_BOX_HOLD_MS` passes without a keystroke. Different boxes of one page are edited by different people at
  once.
- **The hold** starts as the caret is placed in a box, and every key pressed or text put in with the caret there
  starts it again `(default)`. It is said as the person's presence: the box's page name and its name on that page, its
  first fragment's `o:<n>` or an added box's own name ([Presence](live-editing-and-storage.md#presence)); it is
  held before a field, a mark or text selected.
- **Drawn for whoever is in Editing**, where boxes show: an outline round the box where its lines now lie, its
  person's name over it for `PDF_PRESENCE_FRESH_MS` after the hold starts and while the pointer is over it, as a
  held mark is. In Viewing and Reviewing the words change as typed, unoutlined, as boxes are not read there
  `(default)`.
- **A held box is not the others' to change**: a press in it, Enter on it, a drag from its edge and the keys that move
  or delete it do nothing; to assistive technology it is a text field unavailable, described "<name> is typing
  here." A press is logged `[pdf] text-box-held page=<n>`.
- A box's edit is one live change per pause in typing (`PDF_UNDO_GROUP_MS` without a keystroke) and as the caret
  leaves it: the box's whole value, put under its first fragment's name, replacing the fragments it came from
  ([Live editing and storage](live-editing-and-storage.md#the-layout)). Everyone draws it as the person typing does,
  in every mode, the thumbnails too; one step of that person's Undo takes it back.
  Two edits to one box, as when a hold lapses, resolve with the later write winning for that box, the other kept in
  its maker's undo.
- Every edit is attributed in version history, where **Show changes** tints edited boxes in their editors' colours.

## In the file

- An edited box is written as fresh text objects, one a run of one look a line, with the old fragments removed, in
  the page's content stream regenerated by the engine: **a rewrite** ([Saving](saving.md#addition-or-rewrite)).
- **The engine writes it everywhere a bake is made** `(default)`: the reader (PDFium) lays each box out against its
  fragments' fonts, puts its runs in and takes its fragments out as it draws them, regenerates each edited page's
  content and writes the file whole; what Reviewing added is then appended. The browser, the room
  ([Signing](signing.md#the-signed-file-is-checked-by-the-room)) and the command line
  ([Repository sync](files-print-and-sync.md#repository-sync)) run the same pinned binary, so one box bakes to the
  same bytes in each. The reader is loaded only by a bake whose changes hold an edited box.
- **An edit the stored file no longer holds the fragments of** is counted, never dropped in silence: the bake writes
  the rest, and logs `[pdf] text-rewrite count=<n> lost=<n> ms=<n>`; a runtime without the reader refuses the bake,
  logged `[pdf] text-rewrite unavailable`.
- Text is written as text, in its font's own encoding, with a character map so other readers select and search it.
- **Another reader draws it as LiveDoc does**: an edited page drawn by PDF.js stands within the second renderer's
  tolerance of the engine's drawing ([Saving](saving.md#the-validators-claim)).
- **A tagged file's structure tree** is kept; an edited box's new text is not linked into it, and a file that claims
  PDF/UA no longer does ([Conformance claims](saving.md#conformance-claims)).
- A file with certificate signatures is edited only after the warning of
  [Signing](signing.md#changes-after-a-signature).

## Guards

- **Before and after**: the page as the engine draws it with its edits, before its regeneration, and the page as
  written, after, each drawn at `PDF_EDIT_GUARD_SCALE`; a pixel differs where a channel differs by more than
  `PDF_EDIT_GUARD_CHANNEL_DELTA`. Pixels within the edited boxes' new lines, their laid-out bounds widened by
  `PDF_EDIT_GUARD_MARGIN_PX`, are not compared: more than `PDF_EDIT_GUARD_TOLERANCE` of the page's pixels differing
  outside them means the regeneration lost something. The old fragments are taken out in both pictures, so one the
  regeneration left in is caught too `(default)`.
- **Colours**: every object the written page draws is in the colours it had, by `PDF_EDIT_GUARD_CHANNEL_DELTA` a
  channel, so a shape whose colour the engine did not write is refused where the pictures are not compared
  `(default)`. A spot, calibrated or Lab colour is written ([A page written anew](saving.md#a-page-written-anew)).
- **Written once more**: a page whose pictures differ is written a second time before it is refused, since an engine just
  started draws a font the file lacks one way in the first file it opens and another in every file after `(default)`.
  Logged `[pdf] edit-guard again page=<n>`.
- **Read back**: the written page's characters whose middles lie within an edited box's new bounds are read again, and
  hold every character the box draws (what was typed, less any left out as no font draws them), whitespace aside and
  in any order, since a shaped script reads back in its own order; text the box now overlaps may lie there too
  `(default)`.
- **All run at a bake**, where the page is regenerated (Webber, 2026-12-17): a page that fails one refuses the
  bake, which names the page: "Page <n> couldn't be written without changing other parts of it." with **Details**.
  The edit is kept in the live changes, so it can be changed or undone and the bake tried again.
- **Details** are the message's second sentence, as the shell's problem line holds no disclosure: "Other parts of the
  page would look different." for the pictures, "Something on it would lose its colour." for the colours, "The edited
  text would read back differently." for the read back; then "Your changes are safe." `(default)`. Each run that
  fails is logged `[pdf] edit-guard failed reason=<name> share=<n>`: which guard, `pixels`, `colours` or `readback`, and
  the share of pixels differing (0 for the other two), never the text.
- **Where a bake is refused so**, Download, Print, sync and the room's own bake say so by the refusal's name,
  `edit-guard`, as they do the bake's other refusals `(default)`.

## Limits

| Constant                                                 | Value       | Why                                                                                                                                               |
| -------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PDF_TEXT_BOX_MAX_CHARS`                                 | 50,000      | `(default)` One box; a page of dense text is about 5,000                                                                                          |
| `PDF_TEXT_BOX_HOLD_MS`                                   | 5,000       | `(default)` A box is held this long after its last keystroke; safe range 2,000 to 30,000                                                          |
| `PDF_EDIT_GUARD_TOLERANCE`                               | 0.00001     | `(default)` Share of pixels outside the new lines that may differ: about 5 on a letter page; a page number is tens; the test files differ by none |
| `PDF_EDIT_GUARD_SCALE`                                   | 1           | `(default)` The guard's pictures, 72 per inch: a letter page is under half a million pixels                                                       |
| `PDF_EDIT_GUARD_CHANNEL_DELTA`                           | 24          | `(default)` How far a colour channel may differ, of 255, before a pixel differs: anti-aliasing                                                    |
| `PDF_EDIT_GUARD_MARGIN_PX`                               | 2           | `(default)` How far past the new lines' bounds is left uncompared, in pixels                                                                      |
| `PDF_REPLACE_ALL_MAX`                                    | 10,000      | `(default)` Replacements in one Replace all; more asks to narrow the search                                                                       |
| `PDF_PAGE_FRAGMENTS_MAX`                                 | 20,000      | `(default)` Fragments read from one page; the rest are left as they are drawn, counted                                                            |
| `PDF_FONT_SUBSET_MAX_BYTES`                              | 2,097,152   | `(default)` One embedded subset; a large CJK subset is under a megabyte                                                                           |
| `PDF_TEXT_RUN_SIZE_MIN_PT`, `PDF_TEXT_RUN_SIZE_MAX_PT`   | 1, 400      | A run's size, in points                                                                                                                           |
| `PDF_TEXT_SCRIPT_SIZE`                                   | 0.65        | `(default)` A superscript's or a subscript's size, as a share of its run's                                                                        |
| `PDF_TEXT_SUPERSCRIPT_EM`, `PDF_TEXT_SUBSCRIPT_EM`       | 0.35, 0.15  | `(default)` How far a script is raised or lowered, in ems of its run's size                                                                       |
| `PDF_TEXT_RULE_EM`                                       | 0.06        | `(default)` An underline's or a strikethrough's thickness, in ems                                                                                 |
| `PDF_TEXT_UNDERLINE_EM`, `PDF_TEXT_STRIKE_EM`            | 0.12, 0.28  | `(default)` Where they lie: below and above the baseline, in ems                                                                                  |
| `PDF_TEXT_SPACING_MIN`, `PDF_TEXT_SPACING_MAX`           | -200, 1,000 | `(default)` Character spacing, in thousandths of an em                                                                                            |
| `PDF_TEXT_SCALE_MIN`, `PDF_TEXT_SCALE_MAX`               | 25, 400     | `(default)` Horizontal scale, per cent                                                                                                            |
| `PDF_TEXT_LINE_SPACING_MIN`, `PDF_TEXT_LINE_SPACING_MAX` | 0.5, 4      | `(default)` Line spacing, a multiple of single                                                                                                    |
| `PDF_TEXT_PARAGRAPH_SPACING_MAX`                         | 400         | `(default)` Space before or after a paragraph, in points                                                                                          |
| `PDF_TEXT_BOX_MIN_WIDTH_PT`                              | 12          | `(default)` A box's narrowest width, about two letters at 10 points                                                                               |
| `PDF_TEXT_BOX_PLACE_MAX_PT`                              | 14,400      | The farthest a box moves and its widest width: the largest page side PDF allows                                                                   |
| `PDF_TEXT_BOX_NEW_WIDTH_PT`                              | 200         | `(default)` A new box's width from a press with no drag, in points                                                                                |
| `PDF_TEXT_BOX_COPY_ROOM_PT`                              | 0.5         | `(default)` Room past its words for a one-line copy whose font sets it longer, in points                                                          |
| `PDF_TEXT_BOX_NEW_SIZE_PT`                               | 12          | `(default)` A new box's size, in points: a document's usual body text                                                                             |
| `PDF_TEXT_TAB_EM`                                        | 1.5         | `(default)` A tab stop's step, in ems of the box's size: 18 points at 12, a usual list indent; safe range 0.5 to 4                                |
| `PDF_TEXT_LIST_LEVELS`                                   | 8           | `(default)` A list's levels; a text document's lists have 9, and few go past 4                                                                    |
| `PDF_TEXT_BOX_EDGE_PX`                                   | 12          | `(default)` The band along a box's outline a drag moves it by, half outside it, in pixels                                                         |

## Share roles

| Role            | Page text                                                         |
| --------------- | ----------------------------------------------------------------- |
| **Editor**      | Everything here                                                   |
| **Participant** | Nothing: proposes a change with Replace text or Insert text marks |
| **Viewer**      | Nothing                                                           |

Gated on the session's `can` (`pdfEdits`), and checked by the room on the roots an update touches.
A Participant and a Viewer never reach Editing, so no box takes their caret.

## Keyboard and accessibility

- ⇥ moves between a page's boxes and objects in reading order; Enter enters a box, Escape leaves it; every format has
  a key or a menu item. In a list item ⇥ and ⇧⇥ indent and outdent, so Escape, then ⇥, moves on from it.
- A box is a text field to assistive technology, named by its first words, with its page; its notices (overlap,
  substitute font) are its description and are announced once.
- The caret's text field holds the box's text, so the browser's own keys, input methods, spelling and undo work in it;
  ↑ and ↓, Home and End move along the box's own lines as drawn `(default)`.
- Split and Join are menu items, not only gestures; ⇧Enter on a focused box takes it in or out of the boxes to join.

## Telemetry and observability

- `Pdf · Changed · Text.<Typed|Formatted|Replaced|ReplacedOne|Moved|Resized|Rotated|Split|Joined|Listed>` (Replaced: a box of Type 3 text; ReplacedOne: Find and replace's Replace), `Pdf · Added · TextBox`,
  `Pdf · Deleted · TextBox`, `Pdf · Copied · TextBoxes`, `Pdf · Added · TextBoxesPasted`,
  `Pdf · Duplicated · TextBoxes`, `Pdf · Changed · ReplaceAll`, `Pdf · Changed · FontSubstituted`, and the shell's
  `UI · Opened · PdfDocumentPanelSpacing` (the Spacing panel opened), and the setting's `Pdf · Changed · DefaultFont`. Never text or a font's name.
- Fingerprints: `[pdf] text-rewrite count=<n> lost=<n> ms=<n>` (the boxes a bake wrote, those it could not place),
  `[pdf] text-rewrite unavailable` (a bake holding an edited box where no reader runs),
  `[pdf] boxes source=<tags|geometry> page=<n> count=<n>`, `[pdf] boxes-failed page=<n>` (the read
  failed: the page shows no boxes), `[pdf] text-edits count=<n> gone=<n> missing=<n>` (the boxes typed in, laid out and
  drawn), `[pdf] text-edit-failed page=<n> reason=<gone|engine|refusal>` (a box not laid out: its page shows as it
  was; or an edit not written, `refusal` the live change's name, as `pdf_certified`),
  `[pdf] text-format page=<n> fields=<names>` (a format applied to the caret's box, the fields it set, never their
  values), `[pdf] edit-guard failed reason=<pixels|readback> share=<n>`,
  `[pdf] glyph-missing count=<n> answered=<family|substitute|default|script|none>` (characters typed that the
  file's font lacks, a line for each answer), `[pdf] font-subset bytes=<n> glyphs=<n>` (a face a bake embeds),
  `[pdf] faces-failed face=<file>` (a face that did not load), `[pdf] font-subset-refused face=<file> bytes=<n>` (a
  subset past its limit), `[pdf] font-notice page=<n>` (a box's notice shown),
  `[pdf] text-place page=<n> change=<moved|resized|rotated|deleted>` (a box moved, resized, turned or deleted),
  `[pdf] text-added page=<n>` (a new box's first words written), `[pdf] text-box-held page=<n>` (a press in a box
  another person holds), `[pdf] text-group page=<n> change=<split|joined> boxes=<n>` (a box split or boxes joined),
  `[pdf] text-list page=<n> change=<...>` (a list continued, ended, indented, outdented or set: [Lists](#lists)),
  `[pdf] text-boxes-copied count=<n>`, `[pdf] text-boxes-pasted page=<n> count=<n>`,
  `[pdf] text-boxes-duplicated page=<n>`, `[pdf] text-boxes-copy-failed`,
  `[pdf] text-boxes-paste-refused reason=<mode|failed>` ([Boxes as objects](#boxes-as-objects): Copy, Paste),
  `[pdf] replace-all ...` and `[pdf] replace-failed ...`
  ([Find and replace](#find-and-replace)).

## Errors

| When                            | A person sees                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| The guard fails                 | "Page <n> couldn't be written without changing other parts of it." with its Details. The edit is kept |
| A font may not be embedded      | "This file's font can't be used for new text. LiveDoc used Arimo instead."                            |
| A box is held by someone else   | "Ada is editing this text."                                                                           |
| Text cannot be edited as text   | "This text can't be edited as text. You can move it, delete it or replace it."                        |
| The box would pass its limit    | "This text box is full. Start another."                                                               |
| A paste of boxes is not written | "Those text boxes couldn't be pasted. Try again." `(default)`                                         |
