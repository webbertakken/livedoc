# Formatting

**Status: built.** Number formats, fonts, colours, borders, alignment, wrapping, rotation, merges, paint format, clear
formatting, themes, conditional formatting and alternating colours are built, each row of the [parity
matrix](parity-matrix.md) naming its test.

How a [spreadsheet](spreadsheet.md)'s cells are drawn: number formats, text, colours, borders, alignment, merges,
themes, conditional formatting and alternating colours, as Google Sheets does. Its rows of the
[parity matrix](parity-matrix.md) name this page. Both file formats keep every rule below
([Standard mapping](standard-mapping.md)).

## Styles in the model

- A cell's format is a **style**: the workbook keeps each distinct style once and a cell holds its style's id, as
  both formats do (ODF's automatic cell styles, XLSX's `cellXfs`). Changing a cell's bold makes or reuses another
  style; nothing is copied per cell.
- A style's id is the workbook's own, made where the workbook is stored, in the order styles first appear
  (`s1`, `s2`, ...); two formats that mean the same, whatever order their parts came in, are one style (default).
- A style holds: number format (a format code), font family and size, bold, italic, underline, strikethrough, text
  colour, fill colour, the four borders (style, width, colour), horizontal and vertical alignment, wrapping,
  rotation, and indent where a file brought one.

## Number formats

- **Format › Number** and the toolbar's **More Formats**: Automatic, Plain Text, Number (`#,##0.00`), Percent
  (`0.00%`), Scientific (`0.00E+00`), Accounting, Financial, Currency, Currency Rounded, Date, Time, Date Time,
  Duration, then the formats recently used, then **Custom Currency**, **Custom Date and Time**, **Custom Number
  Format**. Each shows an example of itself.
- The **recently used** are the Custom codes the open sheet's cells hold, up to five, the most cells first, each item
  its code with its example of 1000.12 beside it; one picked formats the selection with it, ticked while the active
  cell holds it. A sheet with none shows none, and no separator for them (default, D194).
- Each item's example is drawn beside it in the workbook's locale, as the grid would draw 1000.12, 26 September
  2008 15:59:00 or 24:01:00: **Number** 1,000.12, **Financial** (1,000.12), **Currency Rounded** £1,000 (D190).
- **Financial** draws a negative in brackets, `#,##0.00;(#,##0.00)`; **Currency Rounded** is Currency with no
  decimals, and Currency is ticked only while the cell shows decimals.
- **Format as Currency**, **Format as Percent**, **Decrease** and **Increase Decimal Places** on the toolbar.
- **Custom Number Format** dialog: a field for a format code with a live preview and the list of Google's examples;
  codes follow the shared grammar (sections for positive, negative, zero and text; `0`, `#`, `?`, `,`, `%`, `E+`,
  `@`, `[Red]`-style colours, `[h]` durations, conditions such as `[<1000]`).
  - A number section draws as Google Sheets draws it (verified: its answers to Apache POI's NumberFormatTests, in
    the corpus, `format-codes-corpus.test.ts`): placeholders are filled by position, literals between them kept
    where they stand, and where the number has no digit `0` draws a zero, `?` a space and `#` nothing; a comma
    between integer placeholders groups thousands (among `?`'s spaces it is a space), commas straight before the
    decimal point scale by a thousand each, else those after the last placeholder do (`0.0,,`), and a comma before
    every placeholder is drawn as it stands; `%` multiplies by a hundred once, however many the section holds.
  - A `/` between placeholders draws a fraction (`# ?/?`, `?/8`): the nearest with a denominator of at most as many
    digits as its placeholders, or the one written; after a whole number when integer placeholders come first, else
    improper (`15/4`). A whole value draws no fraction, its zero as its units placeholder draws a digit; under one,
    the literals between the whole number and the fraction go as its units placeholder draws nothing.
  - The dialog is the shell's, titled **Custom Number Formats**; the field starts as the active cell's code (its
    format's code when it is not Custom), else `#,##0.00`.
  - The preview draws the active cell's value in the code, its colour included, else 1234.5; a code that cannot be
    read shows why in its place, announced politely, and **Apply** is dimmed.
  - The examples list (D193) shows each code with its preview of 1234.5; a press puts it in the field, never
    applies it.
  - **Apply** formats the selection with the code, one undo step; Cancel, Escape and × change nothing.
- **Custom Date and Time**: building blocks (Day, Month, Year, Hour, Minute, Second, AM/PM) each with its variants,
  arranged by the person.
  - The dialog is the shell's, titled **Custom Date and Time Formats**: the format as a row of parts, each block a
    choice of its variants and each piece of text between them a field; a part goes with its ×, and **Add** puts a
    block at the end.
  - Variants (D197): Day `d` 5, `dd` 05, `ddd` Tue, `dddd` Tuesday; Month `m` 8, `mm` 08, `mmm` Aug, `mmmm` August,
    `mmmmm` A; Year `yy` 30, `yyyy` 1930; Hour `h`, `hh`; Minute `m`, `mm`; Second `s`, `ss`; AM/PM `AM/PM`, `A/P`.
  - It starts from the active cell's format when that draws a date or a time, else from Date's; the presets (D198)
    replace the row with theirs.
  - The preview draws the active cell's value, else 26 September 2008 15:59:00, in the code the row makes. A Minute
    reads as a Month unless it follows an Hour or comes before a Second, as in every format code; the preview shows
    it as it will be drawn.
  - **Apply** formats the selection with the code as Custom, one undo step; an empty row dims it.
- **Custom Currency**: a searchable list of currencies, each with its symbol placements.
  - The dialog is the shell's, titled **Custom Currencies**: a search field, the currencies the browser knows (each
    its name in the workbook's locale, its ISO code and its symbol), sorted by name, matched by any of the three.
  - Picking one shows its formats, each with its preview of 1000.12: the symbol before or after, with two decimals
    or none (`"€"#,##0.00`, `"€"#,##0`, `#,##0.00"€"`, `#,##0"€"`) (default, D195).
  - **Apply** formats the selection with the format's code as Custom, one undo step; nothing is picked as it opens,
    and Apply is dimmed until a currency and a format are (default, D196).
- A code's **sections** are chosen as Google's are: with no condition, the first for a positive number, the second for
  a negative (its minus left to the code), the third for zero, the fourth for text. With a condition (`[<1000]`,
  `[>=0]`, `[=1]`, `[<>0]`), the first section whose condition holds draws the number, a section with none takes
  the rest, and the number keeps its minus; with no section left, it is drawn as Automatic (default, D191).
- A section's **colour** (`[Black]`, `[White]`, `[Red]`, `[Green]`, `[Blue]`, `[Yellow]`, `[Magenta]`, `[Cyan]`, any
  case) draws its text in that colour over the cell's own text colour; a met conditional format's colour draws over
  both (default, D192). `TEXT` takes the section, never the colour.
- A date or time section reads `y` and `yy` as a year of two digits and `yyy` and `yyyy` as one of four, any case;
  `a/p` draws `a` or `p` and `A/P` draws `A` or `P`; a second with decimals is rounded to the digits shown, carried
  into the second, as Google Sheets ([its tokens](https://developers.google.com/workspace/sheets/api/guides/formats)),
  Excel and LibreOffice draw them (D706).
- A code that cannot be read is refused with why: "`[` is not closed", "`"` is not closed", "More than four
  sections", "`[Purple]` is not a colour or a condition", "Longer than 255 characters".
- Format codes map to ODF data styles and to XLSX `numFmts` both ways; this mapping is a shared piece used by
  plan 0019 too ("Charts, number and date formats, formulas in a table").
- Automatic shows a number as typed (`12%` stays a percent), as today ([Formulas](formulas.md#what-a-typed-input-becomes)).

## Text and colour

- **Font**: the toolbar's Font control, the office kinds' ([Fonts](../004-interface-design/fonts.md#the-font-menu)):
  **More Fonts**, the families recently chosen, then My Fonts, each in its own face.
  - A spreadsheet cell's font is a family by name, as files write it (`Roboto Mono`); a Plan Sheet's stays an editor
    font by id ([Sheet](sheet.md#formatting)). One key holds either: a name shaped as an editor font's id (lower case,
    digits and hyphens) is read as one, any other name as a family.
  - A cell with none draws in the spreadsheet's default family, Arial, Google Sheets' own, and the control shows
    "Arial"; choosing Arial stores none (default, D201).
  - A family draws through its stack ([Substitution](../004-interface-design/fonts.md#substitution)): a served family
    in LiveDoc's faces, a named one in itself then its stand-in, any other from Google Fonts where reachable, else as
    Arial.
  - Lines break by the family's own widths, as every cell's do ([Row height](sheet.md#row-height)): a served family
    by its own, a named one by its stand-in's, any other family by Arial's stand-in's, Arimo (default, D202).
  - Choosing one sets the selection's font, one undo step; an Editor's, as every format is.
- **Font Size**: any whole size from 6 to 400 points, 10 by default, Plan Sheets' cells alike (one engine).
  - The toolbar's field shows the active cell's size; a size typed is rounded whole and kept within 6 to 400.
  - Its minus and plus take one point off or on (D128); Format › Font Size lists Google's sizes.
  - A Plan Sheet's stepper steps through its presets, then by ten points from 80 to 400 (default, D200).
- **Bold** (Ctrl+B), **Italic** (Ctrl+I), **Underline** (Ctrl+U), **Strikethrough** (Alt+Shift+5).
- **Text Colour** and **Fill Colour**: the one colour picker, with the theme's colours, the standard grid,
  **Custom** and **Reset**.
  - Each is the toolbar's colour control: its glyph over a bar in the active cell's colour (Text Colour's bar black
    for a cell with none, Fill Colour's empty), opening the picker in its swatch skin; a pick colours the selection,
    one undo step, and **Reset** takes the cell's own colour away. An Editor's, as every format is.
  - Its first row is the [theme](#themes)'s nine colours; then Reset, the standard Light and Dark rows and Custom
    Colours, as the office kinds' is (D199 before Themes).

## Borders

- **Borders**: All, Inner, Horizontal, Vertical, Outer, Left, Top, Right, Bottom, Clear; a colour; a style (thin,
  medium, thick, dashed, dotted, double). Shortcuts Alt+Shift+1 to 7 as the matrix lists.
  - The toolbar's **Borders** opens Google's panel: the ten placements as a grid of two rows (All, Inner, Horizontal,
    Vertical, Outer; Left, Top, Right, Bottom, Clear), then **Border Colour** (the one colour picker, its swatch
    skin) and **Border Style** (the six lines, each drawn), the chosen ones marked.
  - A placement sets those lines of the selection in the chosen colour and style, one undo step: Inner the lines
    between cells, Horizontal those between rows, Vertical those between columns; Clear takes every line away.
  - The colour and style chosen stay for the open spreadsheet until the page closes, as Google's do; they start
    black and thin (default, D209). The shortcuts draw in them too.
  - **Double** is a line of three pixels drawn as two; the others are thin 1 px, medium 2 px, thick 3 px, dashed and
    dotted 1 px.
  - An Editor's, as every format is; the panel is a menu: arrows move through the placements and the two tools.

## Alignment, wrapping, rotation

- Horizontal: Left, Centre, Right (Ctrl+Shift+L, E, R); vertical: Top, Middle, Bottom.
- Wrapping: Overflow, Wrap, Clip.
- Rotation: None, Tilt Up (45°), Tilt Down (−45°), Stack Vertically, Rotate Up (90°), Rotate Down (−90°), and
  **Custom Angle** (−90° to 90°), in Format › Rotation and the toolbar's **Text Rotation**, ticked by the active
  cell's, the toolbar's glyph the one in force. An Editor's, as every format is.
  - An angle turns the text counterclockwise about its centre, a negative one clockwise; **Stack Vertically** sets each
    character upright under the one before, top to bottom, one line each.
  - Turned text is placed in its cell by its alignment as the box it turns to would be; it never wraps, each line break
    typed into it starting a line, and it runs over or is clipped as upright text is, by the width it turns to; borders stay
    square (default, D210).
  - An automatic row grows to the height turned text takes ([Sheet](sheet.md#row-height)).
  - **Custom Angle** opens the shell's dialog, titled **Custom Angle**: a whole number of degrees from −90 to 90,
    starting at the active cell's (0 at none or stacked); **Apply** sets it, 0 clears it, and anything else dims Apply
    and says why, announced politely (default, D211).

## Merges

- **Merge All**, **Merge Vertically**, **Merge Horizontally**, **Unmerge**. Merging cells that hold more than one
  value asks first: "Merging cells will only preserve the top-leftmost value." **OK** or **Cancel**.
  - Merge All makes the selection one cell; Merge Vertically one cell of each column; Merge Horizontally one cell of
    each row. A merge over an existing one replaces it; each keeps its top-left value and the rest are cleared, one
    undo step.
  - Merge All is dimmed for a single cell, Merge Vertically for a single row, Merge Horizontally for a single column,
    and Unmerge unless the selection holds a merge.
  - The ask is the shell's dialog, titled **Merge Cells** (default, D208); OK merges, Cancel, Escape and × change
    nothing.
  - The toolbar's **Merge Cells** merges all, or unmerges a selection holding a merge, pressed while it does; its arrow
    lists the four (default, D208). An Editor's, as every format is.

## Paint format and clearing

- **Paint Format**: a click holds the selection's formats (its last range) for the next range selected, which takes
  them as Paste Format Only does, one undo step; a double-click keeps it on for several. It is the toolbar's, shown
  pressed while it holds them; pressed again, or Escape, lets go without painting. A Plan Sheet's works the same
  ([Sheet](sheet.md#paint-format)). An Editor's, as every format is.
- **Clear Formatting** (Ctrl+\\) resets the selection's style to the workbook's default.

## Themes

**Status: built.** The theme, the Themes panel, Customise, theme colours in cells, the theme's font and the files'
theme part ([Standard mapping](standard-mapping.md#the-theme-in-the-file)).

A spreadsheet's **theme** is the workbook's: a **font** and nine **theme colours**, **Text**, **Background**,
**Accent 1** to **Accent 6** and **Link**. A cell coloured with a theme colour follows the theme: picking another
theme restyles it.

- The theme lives in the workbook's settings ([Sheet store](sheet-store.md)), saved whole through the settings door
  and seen by everyone live; a workbook without one has **Standard**. Themes are LiveDoc's own set
  (`SPREADSHEET_THEMES`, eight, default, D217), never Google's names; Standard is Arial with Google Sheets' colours.
- **Format › Theme** opens the **Themes** side panel (the office shell's right panel), an Editor's alone:
  - The theme in use first, its name and **Customise**; then every theme as a card, its name in its font, Text over
    Background and its six accents as dots; a press applies it at once, the card pressed.
  - **Customise**: **Font** (the Font menu's families) and the nine colours, each a swatch opening the one
    [colour picker](../004-interface-design/colour-picker.md) without a theme row; a change applies at once and
    names the theme **Custom**; **Done** returns to the list.
- **Theme colours in cells**: Text Colour's and Fill Colour's picker gains a **Theme** row before the standard rows
  (retiring D199), its nine colours named as above; a pick stores the colour's name (`theme:accent1`), drawn in
  the workbook's theme wherever the cell draws or leaves: the grid, images, the clipboard and files (XLSX by its
  theme, ODF as the colour it is). A standard or custom pick stores its `#rrggbb`, as before.
- Alternating colours and format rules keep colours of their own (default, D217).
- The theme's **font** is the font of every cell that sets none (Standard's Arial, D201): drawn and measured in it,
  shown by the toolbar's Font, and written as the files' default font; choosing it in Font sets none.
- A theme change in the Themes panel is the workbook's, not a cell's: Undo does not take it back (default, D217).
  File › Settings' **Default Font** sets the theme's font with the other settings, one undo step
  ([Settings](settings.md#spreadsheet-settings), D577).
- Telemetry: `UI · Opened · SpreadsheetPanelThemes`; `Spreadsheet · Changed · Theme` for each pick or customisation.

## Conditional formatting

Iterated from today's spec ([Conditional formatting](conditional-formatting.md)) to Google's panel: **Single
Colour** (every condition of Google's list, including Custom Formula Is) and **Colour Scale** (min, mid, max points by
value, number, percent or percentile), rules in order, the first matching rule drawing a cell. **Format › Conditional
Formatting** opens them in the Conditional Format Rules side panel
([Conditional formatting](conditional-formatting.md#in-a-spreadsheet), D213).

## Alternating colours

**Alternating colours** (a **banding**) shade a range's rows: an optional **header** row, then rows alternating
**colour 1** and **colour 2**, and an optional **footer** row. A banding is the sheet's, seen by everyone, as a format
rule is.

- **Format › Alternating Colours** opens the **Alternating Colours** side panel (the office shell's right panel,
  [Side panels](../004-interface-design/office-shell.md#side-panels)), an Editor's alone:
  - On a selection touching a banding, the panel edits that banding; otherwise it makes one over the selection at
    once, in the first default style with the header on, as Google Sheets does (one change, one undo step).
  - **Apply to Range** (an A1 range field): a range touching another banding is refused, "Alternating colours can't
    overlap"; one off the sheet, "Type a range like A1:D20".
  - **Header** and **Footer** switches.
  - **Default Styles**: eight swatches (`BANDING_STYLES`), each drawing its header, colour 1 and colour 2.
  - **Custom Style**: **Header**, **Colour 1**, **Colour 2** and **Footer**, each a swatch opening the one
    [colour picker](../004-interface-design/colour-picker.md); picking a default style sets all four.
  - **Remove Alternating Colours** removes the banding and closes the panel; **Done** and × close it.
  - Every change writes at once (one change, one undo step each), as the panel's controls change.
- **Drawn**: a cell in a banding takes its row's colour as its fill unless the cell has a fill of its own or a met
  format rule sets one; text is untouched. Rows count by position, hidden rows too, so colours do not shift when
  rows hide (default, D216). Bandings draw wherever the grid draws, the static render too.
- The range grows with insertions inside it, shrinks with deletions and goes when every cell does, as a format
  rule's; a copied sheet keeps its bandings, **Clear Sheet** removes them, Clear Formatting leaves them.
- **Files**: neither format holds a banding: it is written as format rules over its range (the header row, colour
  1 rows by `ISEVEN(ROW()-ROW(<first body row>))`, colour 2 rows by `ISODD(...)`, the footer row), after the sheet's
  own rules, and reads back as those rules (default, D216).
- At most **100** bandings a sheet (`BANDINGS_MAX`).
- Telemetry: a change of kind `Banding` (`Sheet · Changed · Banding`, as a format rule's `ConditionalFormat`); the
  panel opening is `UI · Opened · SpreadsheetPanelAlternatingColours`.
- **Who may do what**: an Editor makes, edits and removes bandings; a Participant and a Viewer see them drawn.

## Tables

Convert to Table is a data tool ([Data tools](data-tools.md#tables)); its look is themed here.

## Who may do what

- **Editor** only: every format change. A Participant's change of formats alone is refused, as today ("Only an
  editor can format a spreadsheet's cells").

## Errors and limits

- Up to 64,000 distinct styles in a workbook (XLSX's practical ceiling, assumed); past it a change reuses the
  nearest style and says so.
- A format code that cannot be read is refused in the dialog with why ([Number formats](#number-formats)).

## Defaults

- **D190** The Number menu's examples: 1000.12, 26 September 2008 15:59:00 and 24:01:00, drawn in the workbook's
  locale as the grid would (default).
- **D191** A code with conditions: The first section whose condition holds, else the first with none; the number
  keeps its minus; none left, Automatic (default).
- **D192** A code's colour: Over the cell's text colour, under a met conditional format's; never in `TEXT` (default).
- **D193** The Custom Number Formats dialog's examples: `0.00`, `#,##0`, `#,##0.00`, `0%`, `0.00%`, `0.00E+00`,
  `£#,##0.00`, `#,##0.00;[Red]-#,##0.00`, `#,##0.00;(#,##0.00)`, `[<1000]0;[<1000000]0.0,"K";0.0,,"M"`,
  `dd/mm/yyyy`, `hh:mm`, `[h]:mm:ss`, `"Total: "@` (default).
- **D194** The Number menu's recently used: The Custom codes the open sheet's cells hold, up to five, the most cells
  first; nothing new is saved for them (default).
- **D195** Custom Currencies' formats: The symbol before or after, with two decimals or none (default).
- **D196** Custom Currencies as it opens: Nothing picked, the first format ready once a currency is; Apply dimmed
  until then (default).
- **D197** Custom Date and Time's blocks: Day, Month, Year, Hour, Minute, Second, AM/PM, with the variants listed
  (default).
- **D198** Custom Date and Time's presets: `dd/mm/yyyy`, `d mmmm yyyy`, `dddd, d mmmm yyyy`, `mmmm yyyy`, `yyyy-mm-dd`,
  `hh:mm`, `hh:mm:ss`, `h:mm AM/PM`, `dd/mm/yyyy hh:mm:ss` (default).
- **D199** Text Colour and Fill Colour before Themes: Reset, the standard Light and Dark rows and Custom Colours, the
  office kinds' picker (default).
- **D200** A Plan Sheet's Font Size stepper past its last preset (72): by ten points, 80, 90, ... 400, as Word's grow
  steps (default).
- **D201** A spreadsheet cell's font when it sets none: Arial, Google Sheets' default and the family its files write
  (default).
- **D202** The widths a family outside the served ones breaks lines by: its stand-in's, else Arimo's, Arial's
  stand-in (default).
- **D208** Merge Cells: the ask titled Merge Cells; the toolbar's button merges all or unmerges a selection holding a
  merge, as Google's does, its arrow listing the four (default).
- **D209** The Borders panel's colour and style: kept for the open spreadsheet until the page closes, black and thin
  to start; the shortcuts draw in them (default).
- **D210** Turned text: placed by its alignment as its turned box, never wrapped, running over or clipped by its turned
  width; borders stay square, where Google slants a tilted cell's (default).
- **D211** Custom Angle: the shell's dialog with a whole number of degrees, where Google's menu holds the field; 0
  clears (default).
- **D213** The Conditional Format Rules panel: the office shell's right panel holding the Plan Sheet popover's list and
  form, following the selection while open; Done keeps it open (default).
- **D214** A format rule's several rectangles: at most 100 (`FORMAT_RULE_RANGES_MAX`), as many as its sheet's rules;
  several ranges and a custom formula reading other sheets and named ranges hold for every sheet (default).
- **D216** Alternating colours: made at once over the selection in the first default style, header on, as Google
  Sheets does; eight default styles, LiveDoc's own; rows counted by position, hidden ones too; fills under a cell's own
  and a met format rule's; written to files as format rules, which read back as rules (default).
- **D217** Themes: eight of LiveDoc's own, Standard first (Arial, Google Sheets' colours); a cell's theme colour stored
  by name and drawn in the theme; alternating colours and format rules keep their own colours; a theme change is not
  undone by Undo (default).
- **D706** A date code's `y`, `yyy` and `a/p`, and decimal seconds: as Google's token table and the cached values of
  LibreOffice's `DateFormatTests.ods` give them (default).

## Telemetry

`Spreadsheet · Changed · <Kind>`: `Format`, `NumberFormat`, `Border`, `Merge`, `Theme`, `ConditionalFormat`,
`Banding`, `ClearFormat`.
