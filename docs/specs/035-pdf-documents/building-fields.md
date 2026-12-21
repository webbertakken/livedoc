# Building fields

**Status: specified, being built.** The field tools make and delete a field, shown live and fillable, and written into
the file ([In the file](#in-the-file)); a field built here takes its General properties, its Look and its Options;
its Format, Validate and Calculate; it is moved, resized, aligned and centred, alone or with others, copied and
pasted, with smart guides; the tab order and the calculation order are set; Detect fields proposes a flat form's
blanks, radio groups from circles too. A field the file arrived with takes its General properties, its Look and
its Options, its Format, Validate and Calculate, and its custom scripts removed; it is moved, resized, arranged,
deleted and copied ([A field of the file](#a-field-of-the-file)).

Adding and changing a PDF's [fields](fields.md): every field type, its properties, tab order and calculations. It is
Editing's ([Editing modes](editing-modes.md)), an Editor's; filling is Reviewing's. No script is ever written or run:
formats and calculations are the recognised functions of [Fields](fields.md#formats-and-calculations) (fork F11).
The research is [Fields](../../research/pdf-documents/fields.md).

## The field tools

**Tools > Prepare fields** (or Insert > Field) puts the surface in field building: every field shows as a named box,
the toolbar shows the field tools, and the Fields panel lists them in tab order.

| Tool                | Makes                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------- |
| **Text field**      | One line, or multi-line; comb; password                                                  |
| **Date field**      | A text field with a date format                                                          |
| **Tick box**        | A check box with its on value and its glyph (tick, cross, circle, square, diamond, star) |
| **Radio button**    | One button of a group; buttons sharing a group name are one field                        |
| **Dropdown**        | Options, each with a shown name and a stored value; may allow typing                     |
| **List**            | Options; may allow several                                                               |
| **Picture field**   | A button that takes a picture                                                            |
| **Button**          | A push button with a label: **Reset fields** or **Go to a page**; no other action        |
| **Signature field** | An empty place to sign ([Signing](signing.md))                                           |

- **Field building** is on while Prepare fields is checked; Insert > Field ▸ a type turns it on with that tool in
  hand. Prepare fields again, or leaving Editing, turns it off `(default)`.
- The toolbar's **Field** holds the nine tools behind its chevron, as Stamp holds the stamps, remembered apart, Text
  field until another is taken ([The toolbar](reading-surface.md#the-toolbar)) `(default)`; F takes the tool it
  shows and ⇧F the next, each turning field building on.
- With no tool in hand, building selects: Escape puts a tool down, and so does pressing Field while its tool is in
  hand `(default)`.
- While building, every field of the page shows as a dashed box named with its type and name; a field built here
  is pressed to select it, and Delete or ⌫ deletes the selected one, one undo step. A field of the file shows, and
  is changed by [Properties](#properties) and [Arranging fields](#arranging-fields) `(default)`.
- While building, no field of the page is filled: its box takes every press, and filling waits until building is
  off `(default)`.
- A field is drawn by a drag, or placed by a press at its type's size, its top left at the press, kept on the page
  `(default)`:

  | Type            | Size by a press, in points |
  | --------------- | -------------------------- |
  | Text field      | 144 by 22                  |
  | Date field      | 96 by 22                   |
  | Tick box        | 14 by 14                   |
  | Radio button    | 14 by 14                   |
  | Dropdown        | 144 by 22                  |
  | List            | 144 by 66                  |
  | Picture field   | 96 by 96                   |
  | Button          | 96 by 24                   |
  | Signature field | 180 by 48                  |

- A drag narrower or shorter than `PDF_OBJECT_MIN_SIZE_PT` makes none, as the Link tool's.
- Making one is one undo step, and selects it.
- Fields are built on any PDF, a Blank PDF too: a fillable PDF from nothing
  ([Starting and finding](starting-and-finding.md#starting-one)).
- A new field is named by its type and a number ("Text 3") until renamed; a name is unique unless the person means
  two boxes to be one field, asked when a name is reused: "Use the same field in both places?"
- The number is one past the highest any field of that word holds, in the file or built here, from 1 `(default)`.
  The words are Text, Date, Tick box, Radio, Dropdown, List, Picture, Button and Signature `(default)`.
- A new field holds `(default)`: a tick box "Yes"; a radio button, its own group, "Choice 1"; a dropdown and a list
  "Option 1", "Option 2" and "Option 3"; a button, Reset fields. [Properties](#properties) changes each.
- **Shown live**: the fields built are written into the file the pages show, as the bake writes them
  ([In the file](#in-the-file)), so each is drawn, listed in the Fields panel and filled in Reviewing as any field.
- A field past `PDF_MAX_FIELDS` built here is refused: `[pdf] field-refused reason=limit`.
- **Preview** (P) shows the fields as a person filling will meet them, without leaving Editing.
- **Preview** `(default)`: while building, Tools > **Preview fields** and P show the pages as a person filling meets
  them: no dashed box, name or number, every field filled by a press as Editing fills it, a value filled kept as any
  value is. Preview fields again, P, Escape, or building turned off ends it; building stays on.
- Preview fields is checked while previewing; the field tools and the arrange keys wait until it ends, and a press on
  a field fills it. `[pdf] field-preview state=<on|off>`.
- Barcode fields are left out ([Parity matrix](parity-matrix.md#left-out)).

## Detecting fields

**Detect fields** reads a flat form (a page of lines, boxes and labels with no fields) and proposes a field for each
blank it finds: an underline or a box beside a label becomes a text field named for the label, a small square a tick
box, a row of small circles a radio group.

- Proposals are shown, not made: each is ticked, renamed, retyped or dismissed in a list before **Add fields** makes
  them as one undo step.
- It reads the page's own lines and text ([Fields](fields.md#the-pages-lines-and-boxes)); a scanned page needs
  [text recognition](scans.md) first, and says so.
- Nothing is sent anywhere: detection runs in the browser.
- **Where** `(default)`: while building, the Fields panel's **More** ▸ **Detect fields** reads every page, at most
  `PDF_DETECT_PAGES_MAX` of them, and turns the panel to its proposals; **Cancel** turns it back, making nothing.
- **A blank** `(default)`, read from a page's lines and boxes and its text:
  - a level line at least `PDF_DETECT_LINE_MIN_PT` long that is no side of a box, or a run of at least
    `PDF_DETECT_UNDERSCORES_MIN` underscores typed, is a text field standing on it, `PDF_DETECT_TEXT_HEIGHT_PT` high;
  - a box whose sides are each from `PDF_DETECT_TICK_MIN_PT` to `PDF_DETECT_TICK_MAX_PT`, the longer at most
    `PDF_DETECT_SQUARE_SLACK` longer than the shorter, is a tick box filling it;
  - at least `PDF_DETECT_COMB_MIN` such boxes alike side by side, each starting where the last ends, are one text
    field over them, comb, its limit their count;
  - a box from `PDF_DETECT_TEXT_MIN_HEIGHT_PT` to `PDF_DETECT_TEXT_MAX_HEIGHT_PT` high and at least
    `PDF_DETECT_LINE_MIN_PT` wide is a text field filling it;
  - a circle as large as a tick box may be is a radio button filling the box around it; circles alike side by side on
    one line, each at most `PDF_DETECT_RADIO_GAP_PT` from the last, are one radio group, and the circles left alike
    one under another, each at most `PDF_DETECT_RADIO_STEP_PT` below the last, are one too; a circle left alone is a
    group of its own;
  - a line words stand on along most of its length underlines them, and a box holding words frames them: neither is
    a blank; nor is one mostly covered by a field already there, built here or the file's own, or by a blank before
    it.
- **The label** `(default)` is the line of words nearest the blank: words standing on a line at its left end, which
  the field then starts after; else words on its line to its left, at most `PDF_DETECT_LABEL_GAP_PT` away; else words
  just above it, at most `PDF_DETECT_LABEL_ABOVE_PT` above and over it. A tick box looks to its right first, as close.
  Its name is the label's words without a closing colon or underscores, a dot made a space, at most
  `PDF_FIELD_NAME_MAX_CHARS` characters; with no label it is named by its type as a field made with the tools is.
  A radio group is named by the words to the left of its first button, else just above the group; each button stands
  for the words to its right, else "Choice 1", "Choice 2" in turn. Words never run across a circle or a tick box.
  A name taken, by a field there or another proposal, takes the next number ("Name 2").
- **The proposals** list, in page order, each with a tick, its name in a box, its type (Text field, Tick box or Radio
  button) and **Dismiss**; a radio button's row says what it stands for under its name ("Stands for Yes"). Its name
  is its group's: a radio button renamed joins the group of that name, or is a group of its own; every proposal starts ticked. Each shows on its page as a dashed box with its name while the list
  shows; pressing a row goes to it.
- **Add fields**, how many it adds a count badge beside it ("Add 4 fields" to a screen reader), makes the ticked proposals, as the tools make fields, one step of undo, and turns the panel back.
  It is dimmed with none ticked; at most `PDF_DETECT_PROPOSALS_MAX` proposals are read, and the list says when more
  were found.
- A page with no text and no lines or boxes, holding a picture, is a scan: the list says "Page 3 is a scan, so no
  blanks were read on it."; a page that cannot be read, "Page 3 couldn’t be read, so no blanks were read on it.";
  a document past `PDF_DETECT_PAGES_MAX` pages, "Only the first 200 pages were read."
- Radio buttons of one group made standing for the same option take the next number ("Yes 2"); one made a radio
  button from another type stands for the next free "Choice <n>" of its group `(default)`.

## Properties

A selected field's properties show in the side panel, in tabs:

| Tab           | Holds                                                                                                                                                                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **General**   | Name; type (changed to another type that can hold its value, asked first); locked (its properties take no change until unlocked); tooltip (the field's accessible name: asked for, and warned about while empty); visible, hidden, visible but not printed, hidden but printed; read-only; required |
| **Look**      | Border colour, width and style (solid, dashed, bevelled, inset, underline); fill colour; font, size (or auto), text colour; rotation in quarter turns                                                                                                                                               |
| **Options**   | By type: alignment, default value, multi-line, scrolling, comb of n characters, character limit, password; a tick box's glyph and on value, ticked by default; options of a dropdown or list, sorted or not, typing allowed, several allowed                                                        |
| **Format**    | None, Number, Percentage, Date, Time, Special (zip code, phone, an input mask): each with its choices                                                                                                                                                                                               |
| **Validate**  | None, or a value from n to m                                                                                                                                                                                                                                                                        |
| **Calculate** | None; the sum, product, average, minimum or maximum of fields chosen; or a simple formula over field names (`+ - * /` and brackets)                                                                                                                                                                 |

- **Format > Field properties**, or a double-click on a field, opens the side panel **Field**, which follows the field
  selected `(default)`; with none selected it says "Select a field to see its properties." The tabs show as each is built; a field of the file shows those built for it
  ([A field of the file](#a-field-of-the-file)).
- Each property applies at once, one undo step; the name and the tooltip when Enter is pressed or the field is left,
  Escape putting them back.
- **Name**: 1 to `PDF_FIELD_NAME_MAX_CHARS` characters with no empty part between dots, else "Use up to 255 characters,
  with no empty part between dots." The name of a field of another type, in the file or built here, is refused:
  "'Total' is already a tick box. Choose another name." A date field and a text field are other types here.
- The name of another field of the same type asks "Use the same field in both places?": **Use the same field** joins
  them, one field shown in two places (a radio button joins that group); **Keep apart** puts the name back. A picture
  field, a button and a signature field are written one box each, so their names are refused as another type's
  `(default)`.
- A field joining another takes that field's tooltip, read-only and required; these are the field's, so changing one
  on a box changes it on every box built with its name `(default)`. Visibility is each box's own.
- A field renamed keeps its value: a value filled under its old name moves to its new one in the same step, where no
  other field holds the old name and the new one holds no value `(default)`.
- **Type**: a field built here changes type within its family, asked first ("Make ‘Name’ a date field?", **Change
  type** or **Keep**), one undo step `(default)`. The families are Text field, Date field, Dropdown and List; Tick box
  and Radio button. A picture field, a button and a signature field keep theirs.
- A type is offered only where it holds the value filled: a text value is held by a text or a date field, and by a
  dropdown or a list only where one of the options it carries is that value; several options chosen by a list alone.
  A tick box and a radio button carry their option, so each holds the other's value `(default)`.
- A changed field keeps its name, place, box, General properties and Look, and the Options its new type has too; a
  dropdown and a list carry each other's options; a tick box and a radio button their option; any other type takes
  its own defaults ([The field tools](#the-field-tools)) `(default)`.
- A field shown in two places keeps its type: the list says "A field shown in two places keeps its type." `(default)`.
- **Locked**: a check, off `(default)`. A locked field's other properties take no change until it is unlocked; the
  panel dims them, and a change that reaches one anyway is refused (`pdf_field_locked`). It is deleted and moved as
  any field. The lock is LiveDoc's own, kept in the live changes and not written into the file `(default)`.
- **Tooltip**: up to `PDF_NAME_MAX_CHARS` characters; while empty the panel says "Add a tooltip. Screen readers read it
  as the field's name."
- **Visibility**: Visible, Hidden, Visible but not printed, Hidden but printed; Visible `(default)`.
- **Read-only** and **Required**: checks, off `(default)`. A read-only field takes no value in Reviewing; a required one
  is asked for as [Fields](fields.md) says.
- **Look** `(default)`: Border colour, or None; Line width, Thin, Medium or Thick (1, 2 or 3 points); Border style,
  Solid, Dashed, Bevelled, Inset or Underline; Fill colour, or None; Font, one of the twelve standard faces of
  Helvetica, Times and Courier (each upright, bold, italic or oblique, and both); Font size, Auto or 6, 8, 9, 10, 11,
  12, 14, 16, 18, 24, 36, 48 or 72 points; Text colour; Rotation, 0°, 90°, 180° or 270°. A new field's look is a grey
  border (`#999999`), Thin, Solid, no fill, Helvetica, 12 points, black, 0°.
- The border styles are drawn as Acrobat draws them `(default)`: Dashed, 3 points on and 3 off; Bevelled, the border
  with a band inside it as wide, white along the top and left and the fill at half its brightness along the bottom
  and right (grey `#808080` with no fill); Inset, that band grey `#808080` along the top and left and `#bfbfbf` along
  the bottom and right; Underline, the bottom side alone. Words keep clear of a bevelled or inset band.
- The look is the field's: changing it on a box changes it on every box built with its name, as the tooltip does.
  Font, font size and text colour are the words' of a text, date, dropdown or list field and a button; a tick box's
  and a radio button's mark stays black `(default)`. Colours come from the one colour picker.
- **Options of a text field** `(default)`: Alignment, Left, Centre or Right; Default value; Multi-line; Scroll long
  text, on; Character limit, none or 1 to `PDF_FIELD_VALUE_MAX_CHARS`; Password; Comb, one character a box, to the
  limit. A **date field**'s Options are its Alignment and its Default value. A new field's: Left, no default value,
  one line, scrolling, no limit, no password, no comb.
- The Options are the field's, as the look is. Comb is offered only with a limit and with neither Multi-line nor
  Password, and ticking either takes Comb off; a password field holds no default value, since LiveDoc fills none
  ([Fields](fields.md)); a default value is one line unless the field is multi-line, and no longer than the limit
  `(default)`.
- A **default value** is what the field holds while no value is filled, and what Reset fields brings back: shown in
  Editing and Reviewing, and filled over as any value.
- **Options of a tick box** `(default)`: Glyph, Tick, Cross, Circle, Square, Diamond or Star, Tick for a new one; On
  value, what it stands for when ticked, "Yes" for a new one; Ticked by default, off. A **radio button**'s: Glyph,
  Circle for a new one; Option, what it stands for when chosen; Chosen by default, off.
- The glyph is the field's, as the look is; the on value, the option and the default are each box's. A tick box
  shown in two places is ticked by default in both, or in neither. A radio button chosen by default is the group's
  one: choosing it so takes the others' off in the same step `(default)`.
- **Options of a button** `(default)`: Label, the words it shows, "Reset fields" or "Go to page" by its action while
  none is given, up to `PDF_FIELD_NAME_MAX_CHARS` characters; Action, Reset fields or Go to a page, and that page,
  one of the document's, page 1 when first chosen. A picture field and a signature field have no Options, and show
  no Options tab.
- **Options of a dropdown and a list** `(default)`: its options in order, each a shown name and a stored value (the
  shown name where none is given), added, renamed, moved up and down and removed; Sorted, off; Default option, none
  or one of them; a dropdown's Typing allowed, off; a list's Several allowed, off. A new one's: "Option 1",
  "Option 2" and "Option 3", unsorted, no default, no typing, one at a time.
- A dropdown or a list holds 1 to `PDF_FIELD_OPTIONS_MAX` options, each shown name 1 to `PDF_FIELD_NAME_MAX_CHARS`
  characters and its own: "Give each option its own name of 1 to 255 characters." A stored value is up to
  `PDF_FIELD_NAME_MAX_CHARS` characters. Removing the last option is not offered.
- The options, Sorted and the default are the field's, as the look is. Sorted shows and writes them in alphabetical
  order of their shown names; a default option renamed stays the default, and removed leaves none `(default)`.
- An on value or an option is 1 to `PDF_FIELD_NAME_MAX_CHARS` characters and never "Off", the state of a box not on:
  "Use 1 to 255 characters, other than Off." It is taken by Enter or by leaving it, as the name is.
- **Format of a text field** `(default)`: None; **Number**, its decimals (0 to 10, 2 for a new one), its separator
  style (`1,234.56`, `1234.56`, `1.234,56`, `1234,56` or `1'234.56`), its negatives (`-1,234.01` or `(1,234.01)`)
  and its currency (None, `€`, `$`, `£`, `¥`, `CHF` or `kr`, before or after the number); **Percentage**, its
  decimals and separator style; **Time**, `HH:MM`, `h:MM tt`, `HH:MM:ss` or `h:MM:ss tt`; **Special**, Zip code, Zip+4,
  Phone number, Social security number, or an **Input mask** of 1 to `PDF_FIELD_NAME_MAX_CHARS` characters (`9`
  a digit, `A` a letter, `O` a letter or digit, `X` any character, as Acrobat's). A date is a date field's, so a text
  field's Format offers no Date; Date is its Type.
- **Format of a date field** `(default)`: its pattern, `yyyy-mm-dd`, `dd/mm/yyyy`, `mm/dd/yyyy`, `d mmmm yyyy`,
  `mmmm d, yyyy`, `dd-mmm-yyyy` or `dd.mm.yyyy`; `yyyy-mm-dd` for a new one.
- The Format is the field's, as the look is; a value filled is kept as it was typed, and shown in the format, as
  [Fields](fields.md#formats-and-calculations) says. A Format tab shows for a text and a date field alone.
- **Validate** of a text field formatted as a Number or a Percentage `(default)`: None, or a value at least n, at most
  m, or both, n no more than m; refused as [Fields](fields.md#formats-and-calculations) says. Other fields show no
  Validate tab.
- **Calculate** of a text field `(default)`: None; the **sum**, **product**, **average**, **minimum** or **maximum** of
  the fields ticked among the document's other text fields; or a **simple formula** of up to `PDF_FORMULA_MAX_CHARS`
  characters over field names and numbers, `+ - * /` and brackets, a name holding a space or an operator written
  with `\` before it, as Acrobat's simplified field notation. A formula is checked when Enter is pressed or it is
  left, and refused with the reasons of [Errors](#errors); a sum of no field is not offered.
- Validate and Calculate are the field's, as the look is. A field calculated is computed in every reader as a file's
  is ([Fields](fields.md#formats-and-calculations)), in the form's calculation order, a field calculated here joining
  its end `(default)`.
- Each choice is written into the file as the standard function call Acrobat's own dialogs write, so Acrobat and
  other readers run it as theirs, and LiveDoc recognises it again
  ([Fields](fields.md#formats-and-calculations)).
- **A field that arrived with a custom script** shows its script as read-only text under "Custom script (not run by
  LiveDoc)" with **Remove script**; it is never edited as code here ([A field of the file](#a-field-of-the-file)).
- Several fields selected share the properties they have in common.
- Colours come from the one [colour picker](../004-interface-design/colour-picker.md).

## A field of the file

- **A field the file arrived with** takes changes as a field built here does `(default)`: while building, a press on
  its box selects it, a double-click opens Field on it, and each property applies at once, one step of undo.
- Its **name** and **type** stay the file's: General shows them as text, with "A field of the file keeps its name and
  type." `(default)`.
- **General**: Locked, Tooltip, Visibility, Read-only and Required, as a field built here's, read from the file first.
  The tooltip, read-only and required are the field's, reaching every place it shows; visibility and the lock are each
  place's.
- **Look** of a text field, a dropdown, a list, a tick box and a radio button of the file, as a field built here's,
  read from the file first: its border colour, fill and rotation from its widget's `MK` `BC`, `BG` and `R`; its line
  width and border style from its `BS` (or its `Border`); its font, size and text colour from its `DA`, its own or its
  field's or the form's (ISO 32000-2, 12.5.6.19, 12.7.4.3).
- A grey or CMYK colour shows as the RGB colour it draws; an empty `BC` or `BG` is None; a width of 0 is a border of
  None `(default)`.
- A font, a size or a line width the panel does not offer shows as one more choice, "Calibri (the file's)", "10.5 pt
  (the file's)", kept as the file has it until another is chosen `(default)`. A font is one of the twelve where its
  `DR` font's base name is, Arial taken as Helvetica, as readers take it.
- A button, a picture field and a signature field of the file keep the look the file drew them with, its icons and
  words: their Look tab does not show `(default)`.
- The look is the field's: a change is written to every place's entry, as the tooltip is.
- **Written onto its own keys** `(default)`: each place's widget's `MK` `BC`, `BG` and `R` (a colour None takes its key
  away), its `BS` `W` and `S`, a dashed border's `D` 3 on and 3 off, its `Border` taken away once its `BS` is written;
  the font, size and colour into the field's `DA`, and its widget's where the widget holds its own, the rest of the
  `DA` kept; a face the form's `DR` lacks added under its standard name.
- A place whose look changed is drawn again in it, as a field built here is drawn, holding the value it holds; a tick
  box's and a radio button's states keep their names. A read-only field is drawn again too `(default)`.
- **Options** of a text field, a tick box, a radio button, a dropdown and a list of the file, as a field built here's,
  read from the file first: a text field's alignment (`Q`), default value (`DV`), Multi-line, Scroll long text,
  Password and Comb (its `Ff` flags) and character limit (`MaxLen`); a tick box's and a radio button's glyph (its
  widget's `MK` `CA`, a tick for a tick box and a circle for a radio button where it has none) and whether it is on by
  default (`DV`); a dropdown's and a list's options with their stored values (`Opt`), Sorted, Typing allowed and Several
  allowed (`Ff`) and default option (`DV`); each read as the field's, its own or the nearest above (ISO 32000-2, 12.7.4).
- A glyph the panel does not offer shows as one more choice, "Mark (the file's)", as a font does `(default)`.
- A tick box's on value and a radio button's option stay the file's, shown as text: the names of its states are what
  its value and its scripts read `(default)`.
- A button of the file keeps its words and its action, so it shows no Options tab `(default)`.
- The Options are the field's, as the look is, written to every place's entry; whether a tick box or a radio button is
  on by default is each place's, a radio button chosen so taking the others of its group off in the same step.
- **Written onto its own keys** `(default)`: the alignment, default value, flags, limit and options into the field's
  `Q`, `DV`, `Ff`, `MaxLen` and `Opt`, its other flags kept, a limit of none taking `MaxLen` away; a default option of
  none, or a tick box not ticked by default, taking `DV` away; a radio button chosen by default its state's name as
  the group's `DV`; the glyph into each place's `MK` `CA`. A value held that no option holds any more stays as it
  was filled. A place whose Options changed is drawn again, as one whose look changed is.
- **Held live** `(default)`: each place of a file's field is the `fields` root's entry by its widget's object name,
  `o:<object number>` in the stored file, as a mark the file came with is named; it holds only what was changed
  there, each property a whole value, the file's own default too (a tooltip emptied is `''`, never absent).
- The field's own properties are written to every place's entry, as a field built here's reach every box built with
  its name.
- **Written onto its own keys** `(default)`: a bake, and the file shown, write each change into the field and the
  widget the file holds, in place, never as a new field: the tooltip its `TU`, taken away where emptied; read-only
  and required its `Ff` flags 1 and 2, its other flags kept; the visibility its widget's `F` flags Hidden, Print and
  NoView, its other flags kept (ISO 32000-2, 12.5.3).
- Everything else of the field stays as the file wrote it: its value, its scripts and actions, its appearance, its
  parents in the field tree and its place in the structure tree.
- A place moved or resized is its widget's `Rect`; its appearance is kept, fitted to the new box as every reader fits
  it, until its value is drawn again `(default)`.
- **A place deleted** is named in `removed` by its place's name, kind `field`, its own entry kept, so taking the
  deletion back shows it as it was `(default)`. The file shown and a bake take its widget off its page and out of its
  field; a field with no place left leaves the form, and a value filled in it is not written.
- **Format**, **Validate** and **Calculate** of a text field of the file, as a field built here's, read from its own
  scripts, its field's `AA` `F` and `K`, `V` and `C`, as [Fields](fields.md#formats-and-calculations) recognises them.
- A text field of the file whose format is a date is a date field: its Format is its pattern, and offers no other
  kind. Any other text field of the file offers no Date, as a field built here. Its type stays the file's `(default)`.
- A format the panel's choices cannot show, a currency or pattern not offered, more than 10 decimals, a percentage sign
  before the number, or a keystroke check with no format, shows as one more choice, "Number (the file's)" or
  "mmm d, yyyy (the file's)", kept as the file has it until another is chosen. A red negative style shows as its
  minus or brackets, as LiveDoc draws it `(default)`.
- A formula shows as the file wrote it between its markers; a sum's fields as the file names them, each ticked.
- Validate and Calculate show as a field built here's do; Validate also for a text field of the file holding a range,
  or a number or percentage format kept as the file's `(default)`.
- **A custom script**, one of the field's that is not understood, shows on its tab, read-only, under "Custom script (not
  run by LiveDoc)", with **Remove script**: the format and keystroke scripts on Format, the validation on Validate, the
  calculation on Calculate. The tab's choices show once it is removed. A field of the file of another type shows a
  tab only where it holds a custom script of that tab `(default)`.
- **Remove script** takes the tab's scripts away in one step of undo, the tab then None: Format's format and keystroke
  scripts together, Validate's validation, Calculate's calculation. A script is the field's, so every place of it
  loses it `(default)`.
- Format, Validate and Calculate are the field's, as the look is, written to every place's entry.
- **Written onto its own keys** `(default)`: a Format, Validate or Calculate chosen goes into the field's `AA` `F` and
  `K`, `V` or `C`, as a field built here's calls are written, in place of the file's; None takes those keys away,
  and `AA` where nothing is left in it; its other actions are kept. A field calculated now joins the end of the form's
  `CO`; one calculated no more leaves it.
- A place whose Format changed is drawn again, as one whose look changed is, its value shown in the new format and
  held as typed; every text field of the file drawn again shows its value in its format `(default)`.
- A place whose object the file written no longer holds as a widget is passed over and counted lost
  (`[pdf] file-fields-written count=<n> removed=<n> lost=<n> drawn=<n>`, `drawn` the places drawn again).

## Arranging fields

- **Move, resize, delete, duplicate, copy and paste** as objects; arrow keys nudge.
- **Moving and resizing** `(default)`: a field built here, selected, shows four corner and four side handles, as a
  link's ([Objects](objects.md#links)). A drag of a field built here past `PDF_DRAG_SLOP_PX` moves it and selects it,
  whatever tool is in hand; a handle's drag moves its side or corner, the opposite one staying. Each is shown as an
  outline as it goes and written once let go, one step of undo, the box held on its page and no side nearer its
  opposite than `PDF_OBJECT_MIN_SIZE_PT`. Escape during a drag puts it back.
- **The keys** `(default)`: a field built here is focused once a press or a drag selects it, or once made. Focused,
  an arrow moves it `PDF_MARK_NUDGE_PT` the way it points on screen, ⇧ `PDF_MARK_NUDGE_FAR_PT`; ⌥ with an arrow
  resizes it by as much, the right side and the bottom moving as the page shows (→ and ↓ grow it). Each press is one
  step of undo.
- **A locked field** is neither moved nor resized: it shows no handles, and a drag of it only selects it
  ([Properties](#properties): Locked).
- **A field of the file** is moved, resized and arranged as one built here `(default)`, each place on its own, alone
  or with fields built here ([A field of the file](#a-field-of-the-file)), and deleted by Delete or ⌫.
- **A field of the file copied** `(default)`: Duplicate, Create multiple copies, Duplicate across pages, Copy and Cut
  take it as they take a field built here, and each copy is a field built here. A copy holds the properties the Field
  panel shows for its source; what the panel keeps as the file's takes the panel's own (a format kept as the file's
  is None, a font its nearest), and a custom script is not copied.
- Joined across pages, a copy keeps its source's name: one more place of the file's field, its value the field's.
- Cut deletes the place copied, as Delete does. A button of the file keeps its words and action alone, so it is not
  copied: those pass it by.
- A field moved or resized is drawn again in its new box, as when built: its box is its widget's `Rect`.
- **Several selected** `(default)`: as objects are ([Objects](objects.md#selecting)). ⇧ with a press on a field built
  here adds it, or takes it out where it is selected; with no tool in hand, a drag from where no field is draws a
  rectangle, and every field built here it touches is selected, with ⇧ added; a press there selects none. What is
  selected is on one page: a press or a rectangle on another page selects there alone. The field selected first is
  the **key field**; the Field panel shows the key field's properties.
- **With several selected** `(default)`: each shows its outline and none its handles; a drag of any of them moves them
  all, the arrow keys move them all and Delete deletes them all, each one step of undo; ⌥ with an arrow resizes none.
  What moves together stops where the box around them meets the page's edge.
- **Align** (left L, right R, top T, bottom B), **centre** (⇧H, ⇧V), **distribute**, **match size** (width, height,
  both), on a selection.
- **Aligning** `(default)`: Format > Align objects, Distribute and Match size reach the fields built here selected
  while building, as they reach objects ([Objects](objects.md#arranging)): **Align** several to the box around theirs
  and one to the page's box, by Left, Centre, Right, Top, Middle or Bottom; **Distribute** three or more, the two
  outermost staying; **Match size** two or more to the key field, each about its own middle. A field's box is its
  rectangle in page space, as the page reads upright.
- **Centring on the page** `(default)`: Format > Centre on page ▸ **Across**, **Up** or **Both** moves what is selected
  as one, so the box around it stands at the page's middle across, up, or both. Objects selected with the Object tool
  are centred the same way.
- **The align keys** `(default)`: while building, with fields built here selected and no side panel focused, L, R, T
  and B align them left, right, top and bottom, ⇧H centres them across the page and ⇧V up it; they shadow the
  single-key tools only then.
- Each of these is one step of undo, dimmed where nothing would change; a locked field among them is left where it
  stands.
- **Duplicate** `(default)`: while building, with fields built here selected, Edit > Duplicate copies them on their
  page, each `PDF_PASTE_OFFSET_PT` right of its source and as far down in page space, what is copied moved only as far
  as keeps the box around it on the page. Each copy is its own field, named by its word and the next number, with
  every other property of its source, a lock too; the copies are selected in place of their sources, one step of undo.
  Copies past `PDF_MAX_FIELDS` are refused whole: `[pdf] field-refused reason=limit`.
- **Create multiple copies**: a grid of n by m copies of the selected fields with set gaps, each renamed in sequence;
  for a table of fields.
- **The copies' grid** `(default)`: while building, with fields built here selected, Format > Create multiple
  copies… asks **Across** and **Down**, how many the grid holds each way, the selection one of them (1 to 20, Across
  1 and Down 2 at first), and **Gap across** and **Gap down** between them, in millimetres (0 to 100, 2 at first).
  The box around the selection is the grid's top left cell; each further cell holds a copy of every field selected,
  that box's width and the gap across to the right and its height and the gap down lower in page space.
- Each copy is its own field, named by its word and the next number, the cells taken row by row, every other
  property its source's; **Make copies** makes them all, one step of undo, the selection and every copy selected.
  Across and Down both 1 makes none and dims Make copies.
- A grid any cell of which leaves the page is refused: "The copies don't fit on the page. Use fewer copies or
  smaller gaps." One past `PDF_FIELD_COPIES_MAX` copies, or past `PDF_MAX_FIELDS` fields, is refused: "That is
  more copies than a page can hold. Use fewer." A count or a gap that is no number in its range is refused: "Use a
  whole number from 1 to 20." or "Use a gap from 0 to 100 mm."
- **Duplicate across pages**: the same field on a page range; each copy the same field (one value everywhere) or its
  own, as chosen.
- **Across pages** `(default)`: while building, with fields built here selected, Format > Duplicate across pages…
  asks **Pages**, All or a range typed ("1-3, 8") as Print asks, All at first, and **Same field on every page**,
  ticked at first.
- Each page chosen other than the selection's own takes a copy of every field selected, in its source's box, moved
  only as far as keeps the box around them on that page where the page has been drawn.
- Ticked, each copy keeps its source's name, joined to it: one field shown on every page, one value everywhere. A
  picture field, a button and a signature field are written one box each, so their copies are their own either way.
- Unticked, or for those three, each copy is its own field, named by its word and the next number, the pages taken in
  order; every other property is its source's.
- The item is dimmed in a file of one page.
- **Duplicate** makes them all, one step of undo, the selection staying selected.
- Pages that are only the selection's own make none: "Choose pages other than this one."
- A range that is none is refused as Print refuses it: "Pages like 1-3, 8, from 1 to 12."
- Copies past `PDF_FIELD_COPIES_MAX`, or past `PDF_MAX_FIELDS` fields, are refused: "That is more copies than
  the file can hold. Use fewer pages."
- **Copy and paste** `(default)`: while building, with fields built here selected, Edit > Copy and ⌘C put them on
  the clipboard as they stand, every property with them; Edit > Cut and ⌘X copy them, then delete them, one step of
  undo; a field of the file is copied as [Arranging fields](#arranging-fields) says.
- They travel under `fields` of `livedoc.pdf-content` ([Objects](objects.md#arranging): What travels), within and
  across PDF documents.
- In Editing, Edit > Paste and ⌘V put them on the page in view, where objects land
  ([Objects](objects.md#arranging): Where a paste lands), one step of undo; building turns on, the tool put down, and
  the fields pasted are selected.
- Each field pasted is its own field, named by its word and the next number, every other property its source's. A
  button that goes to a page the document does not hold goes to its first page.
- Fields pasted outside Editing, alone on the clipboard, are said: "Switch to Editing to paste fields." A paste past
  `PDF_MAX_FIELDS` fields is refused whole: "Those fields couldn't be pasted. The file may hold too many fields."
- Guides and snapping to the page's own lines and to other fields, as [Marks](marks.md#making-a-mark).
- **Guides** `(default)`: while fields built here are moved by a drag, the box around those moved snaps as objects'
  smart guides snap ([Objects](objects.md#arranging): Smart guides): its sides and middles to the same lines of the
  page's other fields, built here or the file's own, of the page's box and of its margins.
- Every line the box then meets is drawn across the page as a thin line in the focus colour, gone once let go.
- ⌘, or Ctrl, held turns snapping and the guides off for as long as it is held; a handle's drag and the arrow keys
  never snap.

## Tab order and calculation order

- **Tab order**: the Fields panel lists fields in order; move a row up or down to reorder, or choose **Order by
  rows**, **Order by columns** or **Order by structure** for the page. ⇧N shows each field's number on the page.
- **Calculation order**: Fields panel > More > Calculation order lists calculated fields; move a row up or down to
  reorder. A calculation that reads a field calculated later in the order is flagged.
- Both are the file's own entries, read and written.
- **Order by** `(default)`: while building, Format > Tab order ▸ **Order by rows**, **Order by columns** or **Order
  by structure** sets the tab order of the page the selection is on, else of the page in view, one step of undo.
- The item checked is the order the page was set to here; a page set to none is ordered as the file says
  ([Fields](fields.md#filling): Tab order), and no item is checked.
- The order set is the page's entry `tabs`, a live change every reader reads at once: the Fields panel, ⇥ and the
  numbers follow it. A bake writes it as the page's `Tabs`, `R`, `C` or `S`. Order by structure reads as the page
  declares its fields, as a page whose `Tabs` says `S` reads.
- **By hand** `(default)`: while building, each row of the Fields panel's All list shows **Move up** and **Move
  down**, and ⌥↑ and ⌥↓ on a focused row do the same: the field's places on its first page move before the places
  of the field above it on that page, or after those of the field below. Each is one step of undo, dimmed at its
  page's first or last field; a field never moves to another page.
- An order by hand is the page's entry `tabs`, `hand`, with `order`: each place by its field's full name and its
  number among that name's places on the page (`Total#0`). A place the order does not name follows those it names,
  in the order the page declares them; a field renamed is such a place. No Order by item is checked.
- A bake writes an order by hand as the page's widgets in its order, every other annotation where it stood, and
  takes the page's `Tabs` away, so every reader reads them in the order declared.
- **The calculation order's list** `(default)`: while building, the Fields panel's head shows **More** ▸
  **Calculation order**, which turns the panel to every calculated field, the file's and those built here, in the
  order they calculate, each row its field's name; **All fields** turns it back. With none calculated it says
  "No field is calculated yet. Give a text field a calculation in its properties."
- Each row shows **Move up** and **Move down**, and ⌥↑ and ⌥↓ on a focused row do the same: each is one step of
  undo, dimmed at the first or last row.
- A row whose calculation reads a field calculated later in the order, or under such a field's name, says "Reads
  'Subtotal', calculated later.", naming the first such field; the reader still runs it, from the value that field
  then holds.
- **The order set** `(default)` is the `document` root's entry `calculationOrder`, `order`, every calculated field's
  full name in the order the list shows once moved: a live change every reader reads at once, the values shown
  reckoned again in it.
- A field calculated that the order set does not name, built or renamed since, follows those it names, in the order
  it would otherwise take: the file's own order, then the fields built here as they were built; where the file gives
  no order, the form's order, the fields built among it. A name the order holds that is no field calculated now is
  passed over.
- A bake writes the order set as the form's `CO`, in the order the list shows, so every reader calculates in it.
- **Show tab order** `(default)`: Format > Tab order ▸ Show tab order, and ⇧N, show each place's number in its page's
  tab order at its box's top right while building, from 1 on each page; again hides them. They are the eye's: the
  Fields panel says the order to a screen reader.

## Together and in the file

- A built or changed field is a live change by the field's id
  ([Live editing and storage](live-editing-and-storage.md#the-layout)); two people changing one field, the later
  write wins per property.
- Someone filling a field while it is renamed keeps their value: a value follows its field's id, not its name.
- A deleted field's value is kept in history; deleting a field someone is in tells them "Ada removed this field."
- Built fields are written at a bake as an addition `(default)`, as [In the file](#in-the-file) says; each field gets
  its appearance for its empty and filled states, so every reader draws it.
- A file with certificate signatures is changed only after the warning of
  [Signing](signing.md#changes-after-a-signature).
- "Enable filling and saving rights for Reader users" is left out: it needs Adobe's own signing key
  ([Parity matrix](parity-matrix.md#left-out)).

### In the file

- **A field built here** is a live change by a fresh id, its page and its box, as
  [Live editing and storage](live-editing-and-storage.md#the-layout) lays it out; a field standing on a deleted page
  leaves with it.
- **Written as an addition** `(default)`, before the values are filled, so a value filled in a built field is
  written as any field's: the form is made where the file has none; each field is made by its type with one widget,
  its box, on its page, Helvetica 12 its words, a thin grey border and no fill `(default)`, then its appearance.
- A field's General properties are written as the standard keys: its tooltip the field's `TU`, read-only and required
  its field flags 1 and 2; its visibility its widget's flags, Visible Print, Hidden Hidden, Visible but not printed
  none, Hidden but printed NoView and Print (ISO 32000-2, 12.5.3). The field's own are written only where the field is
  made here, never onto a field of the file a box joins `(default)`.
- Its Look is written as the standard keys of each box: the border colour and the fill its widget's `MK` `BC` and `BG`
  (no border, no `BC` and a width of 0), the rotation its `MK` `R`, the line width and the border style its `BS` `W`
  and `S` (`S`, `D` with the dash `D` `[3]`, `B`, `I` or `U`); the font, the font size and the text colour the
  field's `DA`, the font named by its standard name (`/Helv`, `/HeBo`, `/HeOb`, `/HeBi`, `/TiRo`, `/TiBo`, `/TiIt`,
  `/TiBi`, `/Cour`, `/CoBo`, `/CoOb`, `/CoBi`) in the form's `DR`, added where the form lacks it; and every
  appearance drawn with them, again whenever a value is filled. Only where the field is made here, as General.
- Nothing but the standard keys is left in the file: a writer's working keys are taken away once the fields are
  written.
- Its Options are written as the standard keys of the field: the alignment its `Q` (0, 1, 2), the default value its
  `DV` and its `V` (a value filled replaces the `V`), the limit its `MaxLen`; Multi-line, Password, Scroll long text
  off and Comb its field flags 13, 14, 24 and 25 (ISO 32000-2, 12.7.5.3); every appearance drawn with them. Only where
  the field is made here, as General.
- A tick box's and a radio button's glyph is its widget's `MK` `CA`, the ZapfDingbats character Acrobat writes for it
  (Tick `4`, Cross `8`, Circle `l`, Square `n`, Diamond `u`, Star `H`), and its on appearance is drawn with it; ticked
  or chosen by default is the field's `DV` and, while no value is filled, its `V` and the box's `AS`.
- A dropdown's and a list's options are its `Opt`, a pair of stored value and shown name where the two differ; Sorted,
  Typing allowed and Several allowed its field flags 20, 19 and 22 (ISO 32000-2, 12.7.5.4); its default option's
  stored value its `DV` and, while no value is filled, its `V`.
- A **date field** is a text field whose format is the standard `AFDate_FormatEx("<pattern>")` and its keystroke
  `AFDate_KeystrokeEx("<pattern>")` `(default)`, as [Fields](fields.md#formats-and-calculations) recognises them.
- A text field's Format is its additional actions' format and keystroke, the pair Acrobat's dialog writes:
  `AFNumber_Format(<decimals>, <separator>, <negatives>, 0, "<currency>", <before>)` and `AFNumber_Keystroke` with
  the same; `AFPercent_Format(<decimals>, <separator>)` and `AFPercent_Keystroke`; `AFTime_FormatEx("<pattern>")` and
  `AFTime_KeystrokeEx`; `AFSpecial_Format(<0 to 3>)` and `AFSpecial_Keystroke`; an input mask
  `AFSpecial_KeystrokeEx("<mask>")` for both. The separators are Acrobat's 0 to 4 in the order above, the negatives
  0 and 2.
- Validate is the additional actions' validation `AFRange_Validate(<true or false>, <n>, <true or false>, <m>)`, a
  bound absent written `false, 0`; Calculate their calculation, `AFSimple_Calculate("<SUM, PRD, AVG, MIN or MAX>",
new Array("<name>", …))`, or a formula as Acrobat writes one: `/** BVCALC <formula> EVCALC **/` and the script that
  computes it, `event.value = ` with each name read as `AFMakeNumber(getField("<name>").value)`. A field calculated
  is added at the end of the form's `CO` (ISO 32000-2, 12.7.3).
- **Radio buttons** sharing a name are one field, made with every button's option, each button a widget; a **tick
  box** stands for its option, "Yes" where it gives none `(default)`; a **dropdown** and a **list** hold their
  options in the order given.
- A **picture field** and a **button** are written as push buttons, a picture field taking its picture as a picture
  field of the file does ([Fields](fields.md)) and a button resetting the form or going to its page; a button's label
  is its widget's `MK` `CA` and its appearance's words. A button going to a page that is no longer in the document
  goes nowhere, and its panel names no page `(default)`.
- A built field whose name the file already gives a field of another type, or whose page the bake does not hold, is
  passed over and counted lost (`[pdf] built-fields-written count=<n> lost=<n>`). One of the same type adds a
  widget to that field: one field shown in two places.
- A certification refuses a field built, as it refuses a change to the pages ([Signing](signing.md#certified-files)).
- **The file the pages show** is written with the fields built the same way, after its inserted and replaced pages
  ([Organising pages](organising-pages.md#in-the-file)), and written again each time a field is built or deleted;
  the stored file is never touched.

## Limits

| Constant                        | Value  | Why                                                                     |
| ------------------------------- | ------ | ----------------------------------------------------------------------- |
| `PDF_MAX_FIELDS`                | 10,000 | `(default)` Fields in one PDF ([Fields](fields.md#limits))              |
| `PDF_FIELD_NAME_MAX_CHARS`      | 255    | `(default)` A field's full name                                         |
| `PDF_FIELD_OPTIONS_MAX`         | 5,000  | `(default)` Options of one dropdown or list                             |
| `PDF_FORMULA_MAX_CHARS`         | 2,000  | `(default)` A simple formula                                            |
| `PDF_FIELD_COPIES_MAX`          | 1,000  | `(default)` Copies one Create multiple copies makes                     |
| `PDF_DETECT_PAGES_MAX`          | 200    | `(default)` Pages one Detect fields reads                               |
| `PDF_DETECT_PROPOSALS_MAX`      | 500    | `(default)` Proposals one Detect fields lists                           |
| `PDF_DETECT_LINE_MIN_PT`        | 36     | `(default)` A line or box wide enough to write on                       |
| `PDF_DETECT_UNDERSCORES_MIN`    | 4      | `(default)` Underscores typed that make a blank                         |
| `PDF_DETECT_TEXT_HEIGHT_PT`     | 18     | `(default)` A text field standing on a line                             |
| `PDF_DETECT_TICK_MIN_PT`        | 6      | `(default)` A tick box's shortest side                                  |
| `PDF_DETECT_TICK_MAX_PT`        | 20     | `(default)` A tick box's longest side                                   |
| `PDF_DETECT_SQUARE_SLACK`       | 25%    | `(default)` How far from square a tick box may be                       |
| `PDF_DETECT_COMB_MIN`           | 3      | `(default)` Boxes side by side that make a comb                         |
| `PDF_DETECT_TEXT_MIN_HEIGHT_PT` | 10     | `(default)` A text box's lowest height                                  |
| `PDF_DETECT_TEXT_MAX_HEIGHT_PT` | 40     | `(default)` A text box's highest height                                 |
| `PDF_DETECT_LABEL_GAP_PT`       | 72     | `(default)` How far beside a blank its label may stand                  |
| `PDF_DETECT_LABEL_ABOVE_PT`     | 24     | `(default)` How far above a blank its label may stand                   |
| `PDF_DETECT_RADIO_GAP_PT`       | 144    | `(default)` How far from the last a radio button of a row may stand     |
| `PDF_DETECT_RADIO_STEP_PT`      | 24     | `(default)` How far below the last a radio button of a column may stand |

## Share roles

| Role            | Building fields                      |
| --------------- | ------------------------------------ |
| **Editor**      | Everything here                      |
| **Participant** | Nothing; fills ([Fields](fields.md)) |
| **Viewer**      | Nothing                              |

## Keyboard and accessibility

- Fields are reached by ⇥ in tab order while building; arrow keys move one, ⌥ with arrows resizes; the align keys
  apply while building only ([Keyboard shortcuts](keyboard-shortcuts.md#building-fields)).
- The builder asks for each field's tooltip, since it becomes the field's accessible name for everyone who fills it
  after; "12 fields have no tooltip" stands in the Fields panel until answered.
- A field's box, in building, is named with its type and name; reorder in the panel is **Move up** and **Move
  down**, ⌥↑ and ⌥↓ on a focused row.

## Telemetry and observability

- `Pdf · Added · Field.<Type>`, `Pdf · Changed · FieldProperty.<General|Look|Options|Format|Validate|Calculate>`,
  `Pdf · Changed · Field.<Moved|Resized|Aligned|Distributed|Matched|Centred>`, `Pdf · Duplicated · <Fields|FieldGrid|FieldsAcrossPages>`, `Pdf · Copied · Fields`, `Pdf · Reordered · TabOrder` for an order set, `Pdf · Added · FieldsPasted`,
  `Pdf · Deleted · Field`, `Pdf · Reordered · <TabOrder|CalculationOrder>`, `Pdf · Used · DetectFields`,
  `Pdf · Removed · FieldScript`. Never a field's name, an option or a formula.
- Fingerprints: `[pdf] fields-detected proposed=<n> added=<n>` once Add fields or Cancel ends a Detect fields
  (`[pdf] built-field-failed page=<n> reason=detect` where the fields could not be made, the list kept), `[pdf] field-refused reason=<name|on-value|choices|limit|formula>`,
  `[pdf] field-script-removed tab=<format|validate|calculate> page=<n>` for a custom script removed.
- `[pdf] built-field-added type=<type> page=<n>`, `[pdf] built-field-deleted page=<n>`,
  `[pdf] field-building state=<on|off>`, `[pdf] built-field-failed page=<n> reason=<refusal>`, and the engine's
  `[pdf] built-fields-shown count=<n> lost=<n>` each time the file shown is written with them;
  `[pdf] file-fields-shown count=<n> removed=<n> lost=<n> drawn=<n>` with a file's fields changed or deleted, and the
  bake's `[pdf] file-fields-written count=<n> removed=<n> lost=<n> drawn=<n>`.
- `[pdf] file-field-properties count=<n> ms=<n>` each time the look and Options of the file's fields are asked for
  while building, read once a file, and `[pdf] file-field-properties-failed` where the asking failed, the Look and
  Options tabs then showing a new field's.
- `[pdf] built-field-changed tab=<tab> property=<property> page=<n>` for each property changed, and
  `[pdf] built-field-joined page=<n>` for a name joining another field, and
  `[pdf] built-field-placed how=<moved|resized|aligned|distributed|matched|centred> count=<n> page=<n>` for fields
  moved, resized or arranged, `[pdf] built-fields-duplicated count=<n> page=<n>` for fields duplicated, and
  `[pdf] built-fields-copied across=<n> down=<n> count=<n> page=<n>` for a grid of copies, and
  `[pdf] built-fields-spread pages=<n> count=<n> joined=<yes|no> page=<n>` for copies across pages,
  `[pdf] built-fields-clipped count=<n> cut=<yes|no>` for fields copied or cut, `[pdf] built-fields-copy-failed` where the clipboard
  refuses them, and
  `[pdf] built-fields-pasted page=<n> count=<n>` or `[pdf] built-fields-paste-refused reason=<mode|failed>` for a
  paste, `[pdf] tab-order-set by=<rows|columns|structure> page=<n>` and `[pdf] tab-order-shown state=<on|off>`,
  `[pdf] calculation-order-set count=<n>` for an order moved, the engine's
  `[pdf] calculation-order count=<n> set=<yes|no>` each time the list is read (`[pdf] calculation-order-failed`
  where it cannot be), and the bake's
  `[pdf] calculation-order-written count=<n>`. The
  properties by tab:
  - `general`: `name`, `type`, `locked`, `tooltip`, `visibility`, `read-only`, `required`;
  - `look`: `border`, `line-width`, `border-style`, `fill`, `font`, `font-size`, `text-colour`, `rotation`;
  - `options`: `alignment`, `default-value`, `multi-line`, `scrolling`, `limit`, `password`, `comb`, `glyph`,
    `on-value`, `ticked`, `choices`, `sorted`, `default-option`, `typing`, `several`, `label`, `action`;
  - `format`: `format`, `date-pattern`;
  - `validate`: `range`; `calculate`: `calculation`.

## Errors

| When                                   | A person sees                                                           |
| -------------------------------------- | ----------------------------------------------------------------------- |
| A formula names a field that is absent | "There is no field called 'totl'." beside the formula                   |
| A formula cannot be read               | "Use field names, numbers and + - * / ( )."                             |
| A calculation reads itself             | "This calculation uses its own field."                                  |
| A name is already used by another type | "'Total' is already a tick box. Choose another name."                   |
| A name is empty, too long or malformed | "Use up to 255 characters, with no empty part between dots."            |
| An on value or option is empty or Off  | "Use 1 to 255 characters, other than Off."                              |
| An option's name is empty or twice     | "Give each option its own name of 1 to 255 characters."                 |
| Detect fields finds nothing            | "No blanks were found on these pages. Add fields with the tools above." |
| A page is a scan                       | "Page 3 is a scan, so no blanks were read on it."                       |
| A page cannot be read                  | "Page 3 couldn’t be read, so no blanks were read on it."                |
