# Fields

**Status: built.** Built: the engine reads a page's fields as the file holds them: each
place a field shows, with its full name, type, value, options, label, its length and comb and what the file says of
it (read-only, required, hidden, multi-line, password, several choices, a value of one's own); a page drawn with its
fields as the file drew them, and with every value filled in LiveDoc drawn into its field by the file's own form; a
field value held in the live changes; a bake that writes each value into its field with its appearance, as an
addition; and filling text, multi-line, comb, tick box, radio, dropdown and list fields on the surface, in Reviewing
and Editing, each value sent as it is left; and a field's scripts read as LiveDoc's own format, check and calculation
functions (F11): values drawn in their formats, checked as they are left, calculated in the file's order in every
reader and at the bake, a date field's picker, a script not run marked; picture fields, tab order, Highlight fields,
remembered entries, the Fields panel, Clear all fields, filling a file with no fields, field data imported and
exported, flattening, and a print with its fields blank. Signing a signature field is
[Signing](signing.md)'s; making and changing fields is Editing's ([Building fields](building-fields.md)).

A PDF's **fields** are the inputs it carries: text fields, tick boxes, radio groups, dropdowns, lists, buttons and
signature fields. Filling them is Reviewing's ([Editing modes](editing-modes.md)); adding and changing them is
Editing's ([Building fields](building-fields.md)). "Form" in LiveDoc is a Form tab ([Forms](../030-forms/forms.md)),
so a PDF's are always its fields. The research is [Fields](../../research/pdf-documents/fields.md).

## What a file's fields are

| Field type          | Filled by                                                                                                    | In the file                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| **Text**            | Typing one line; a **multi-line** one wraps and takes Enter                                                  | A text field                        |
| **Comb**            | Typing one character a box, to its length                                                                    | A text field with the comb flag     |
| **Password**        | Nothing: shown as the file drew it `(default)`, see below                                                    | A text field with the password flag |
| **Date**            | Typing, or a date picker where its format is a date                                                          | A text field with a date format     |
| **Tick box**        | Pressing; on or off                                                                                          | A button field, check box           |
| **Radio group**     | Pressing one of its buttons; one at most is on                                                               | A button field, radio               |
| **Dropdown**        | Choosing one option; typing a value of one's own where the field allows                                      | A choice field, combo               |
| **List**            | Choosing one option, or several where the field allows                                                       | A choice field, list                |
| **Picture**         | Choosing a picture, placed in the field's box ([Picture fields](#picture-fields))                            | A push button that asks for an icon |
| **Button**          | Nothing: its action is listed, never run, but a reset or a go-to ([Security](security.md#links-and-actions)) | A push button                       |
| **Signature field** | Signing ([Signing](signing.md))                                                                              | A signature field                   |

- A field may show in several places (its **widgets**); filling one fills them all.
- A field is named by its **full name** in the file's field tree ("applicant.address.city"); two fields with one
  full name are one field.
- **A field is drawn on its page as the file drew it**: its value, its border, its tick and a button's face show
  wherever the page shows, in every mode and before anyone fills it.
- Read-only and hidden fields are as the file says: a read-only field shows its value and takes none; a hidden one
  is not shown.
- A dropdown's and a list's options are shown by their shown names, and a value filled is held by the shown name of
  its option; the file keeps each option's stored value where it gives one, and a value is written as it.
- A text field takes at most its **limit** (`MaxLen`) of characters, read where the file keeps it: on the field's
  widget, on the field, or on a field above it, as the key is inherited.
- **A read-only field** is still a control a screen reader finds, named and said read-only, but it takes no value,
  no press and no place in the tab order `(default)`, as Acrobat skips it.
- **A password field's value is never read out of the file** `(default)`: the engine answers it empty, so it reaches
  no screen, history, search text or log; a file that stores one keeps it untouched.
- **A password field takes no value in LiveDoc** `(default)`: a value filled is a live change every reader receives
  and the history keeps, which a password must never be; the field shows as the file drew it and is not a control.
- A field of a type LiveDoc does not know is shown as the file drew it, takes no value and is not listed.
- A barcode field is shown as the file drew it and takes no value ([Parity matrix](parity-matrix.md#left-out)).

## Filling

- **In Reviewing a field is a real control** over its place on the page, with the file's own font, size, colour and
  alignment as far as the browser can match them; leaving it draws the value into the page as the file's appearance
  will have it. The control shows its value only while it holds the keys; otherwise the page's drawing shows through.
- **A value filled shows on the page for everyone**, in every mode, drawn by the file's own form: the engine sets each
  value into its field, and the pages, tiles and thumbnails are drawn again. A value taken back shows the stored
  file's again. A value the file's field does not take (read-only, none of its options) is not shown, as the bake does
  not write it.
- **A list given none or several options** is shown by LiveDoc's own list over the field, in every mode `(default)`:
  the reader draws a list with one option chosen; the bake writes every option chosen.
- Setting a value performs nothing of the file: no focus, keystroke, format or action of the field is asked for
  ([Security](security.md#links-and-actions)).
- **A value is held as text**: a tick box's is its on value, or `Off`; a radio group's, the on value of the button
  chosen; a dropdown's and a list's, the option's label; a list that takes several, the labels chosen, in its order.
- **A comb field** shows one character a box: the control spaces its letters to the field's length.
- **Writing direction** is taken from what is typed: a value whose first strong character is of a right-to-left
  script is laid out right to left, and digits are written as typed `(default)`; there is no direction or digit
  setting.
- **Highlight fields** (on by default in Reviewing) tints every fillable field and outlines required ones; a required
  field left empty is listed in the Fields panel under "Still to fill".
- Highlight fields is **a person's setting**, kept with their preferences as Dark pages is, on until they turn it off
  `(default)`: Tools > Fill in > Highlight fields, ⇧L on the pages, or Settings. It shows wherever fields take values.
- **The tint** is a light fill that lets the page's words read, edged by a line at 3:1 against the page; a required
  field's edge is twice as wide and of its own colour `(default)`.
- **Tab order** is the file's: its declared order, else row order, else column order, as the page says; ⇥ and ⇧⇥ move
  through it across pages, scrolling to each.
- A page says its order by its `Tabs`: rows, columns, or its structure, which LiveDoc takes as the declared order
  `(default)`; a page that says none keeps its declared order, the order of its annotations.
- **Row order** reads top to bottom, then left to right; places whose tops lie within `PDF_FIELD_ROW_SLACK_PT` of each
  other are one row `(default)`. **Column order** reads left to right, then top to bottom, by the same slack.
- Pages follow one another; a radio group is one stop, its chosen button else its first, its arrows moving within it.
- ⇥ on the last field and ⇧⇥ on the first leave the fields as the page's own keys do `(default)`: never a trap.
- **Next field** (Tools > Fill in) puts the keys in the field after the one that has them, else in the first field from
  the page in view on; after the last field, the first `(default)`.
- **A value is checked as it is left**: its length, its options, its format and its validation
  ([Formats and calculations](#formats-and-calculations)); a value refused stays in the field, outlined, with the
  reason beside it, and is not sent.
- **A value is sent when the field is left**, or after `PDF_FIELD_IDLE_MS` without typing, as one undo step; others
  see it then, and see who is in the field meanwhile by their colour on its outline.
- **Clear all fields** (Tools > Fill in) empties every field the person may fill, as one undo step, asked first.
- An Editor's empties every fillable field that holds a value; a Participant's empties the values they filled, those
  carrying their key `(default)`, as a Participant's marks are theirs ([Marks](marks.md#share-roles)).
- Emptied is a text field's and a dropdown's empty text, a tick box's and a radio group's `Off`, a list's no option,
  a picture field's no picture; the item is dimmed where nothing is left to empty.
- **Remembered entries**: off until a person turns it on in Settings, as Acrobat's is. On, what that person types
  into text fields is kept in this browser only and offered on a field of the same name later; numbers are kept only
  where they also tick "Remember numbers"; **Forget all entries** empties it. Nothing is offered from another
  person's values, and a password field is never remembered.
  - <a id="remembered-entries"></a>The switches are a person's settings, kept with their preferences as Highlight
    fields is, in Settings > PDF Documents: **Remember PDF Form Entries**, off, and beneath it, while it is on,
    **Remember Numbers**, off, and **Forget All Entries**, dimmed while nothing is kept `(default)`.
  - What is kept stays in this browser, under the person's own key (their account, or this browser's guest), so
    another person here, or the same person in another browser, is offered nothing `(default)`. An account's go when it
    leaves this browser ([What a browser keeps](../014-identity/what-a-browser-keeps.md)).
  - Kept is a value the person typed into a single-line text field and left it with, taken by the field: neither a
    value sent while typing rests, nor an empty one, nor one longer than `PDF_REMEMBERED_VALUE_MAX_CHARS`
    `(default)`. A number is a value with a digit and no letter `(default)`.
  - Offered is what was kept for a field of the same full name, the latest first, at most
    `PDF_REMEMBERED_VALUES_PER_NAME` a name, as the browser's own list under the field as it is typed in; a
    multi-line field is neither kept nor offered `(default)`.
  - At most `PDF_REMEMBERED_NAMES_MAX` names are kept; the one used longest ago goes first `(default)`.
  - Turning it off keeps what is kept and offers nothing; turning Remember Numbers off forgets no number already kept
    `(default)`. A store that cannot be read is emptied and logged.
- A field a certificate signature locked takes no value: "This field was locked when the PDF was signed."
  ([Signing](signing.md#changes-after-a-signature))

## Picture fields

- **A picture field** is a push button whose layout shows its icon (`MK` `TP` 1 to 6) and whose press asks for one: its
  action (`A`, or its mouse-up `AA` `U`) is a script that calls `buttonImportIcon`, as Acrobat's Image field is made
  `(default)`. The script is read as text, never run ([Formats and calculations](#formats-and-calculations)); any other
  push button is a Button.
- **Choosing a picture**: while fields take values, the field is a button over its box, named by the field and said
  "Choose a picture"; a press, Enter or Space asks for a file. A PNG, a JPEG, an SVG or a PDF's first page is kept as a
  custom stamp's picture is ([Custom stamps](custom-stamps.md#making-one)): held to `PDF_CUSTOM_STAMP_MAX_SIDE_PX` on
  its longer side and to `PDF_STAMP_MAX_BYTES` `(default)`, and held for the document as a custom stamp's picture is,
  before the value names it.
- **The picture is placed in the field's box**: drawn whole, as large as the box allows, its shape kept and centred,
  as Acrobat's own icon fit is by default `(default)`. It is the button's face in each of its places, in every mode.
- **A picture field's value** is the picture (its blob, its form and its size in pixels) with empty text; emptied, it
  holds no picture, and the field shows no face `(default)`. A picture the stored file draws is never read out as a
  value: an unfilled picture field reads as empty.
- **Delete** or ⌫ in a picture field that holds the keys empties it, one undo step `(default)`; choosing again replaces
  the picture.
- Where the deployment stores no files, a picture field is shown as the file drew it and takes no picture: it is said
  read-only "Pictures can't be added here." `(default)`.
- **How every reader draws it**: the engine writes each picture field's value into a copy of the stored file with its
  appearance, as the bake will write it, and draws the pages, tiles and thumbnails from that copy; the stored file is
  never touched. A picture not yet read leaves its field as the file drew it, and is logged.

## Together

- A field value is a live change by the field's full name: two people filling two fields both land; two filling one,
  the later write wins, as a spreadsheet's cell.
- **Who filled what** is the change's author, kept in LiveDoc's history and shown in the Fields panel ("Filled by
  Ada, 14:02"); the file has no place for it.
- A value filled also carries **the filler's key**, the adder key their session holds, as a mark does
  ([Marks](marks.md#share-roles)), kept in the live changes alone `(default)`: what makes the value theirs to clear.
  A value with none is nobody's own. The room does not check it: anyone who fills may write over any value, and an
  undo gives a field its last value back under the key of who filled it.

## The Fields panel

The left panel's **Fields** ([Reading surface](reading-surface.md#the-left-panel)), in every mode:

- **Every field once**, at its first place, in the tab order: its name (its label, else its full name), its type, and
  whether it is filled. Each row's words are its state `(default)`: "Empty", "Filled", "Filled by Ada, 14:02" for a
  value filled in LiveDoc (its date as "2 Dec" where not today), "Read-only", with "Required" after a required one;
  a password field, a button and a signature field say none.
- The types say **Text**, **Multi-line**, **Comb**, **Password**, **Tick box**, **Radio group**, **Dropdown**,
  **List**, **Picture**, **Button** and **Signature**; a date field (a date format with no time, as its picker's)
  says **Date** `(default)`.
- **Still to fill** heads the panel while a required field a person may fill is empty, its count a badge, listing
  those fields; it goes once each is filled `(default)`.
- A count of fields whose script is not understood stands at the top while there are any: "2 fields have a custom
  script, which LiveDoc doesn't run." ("1 field has …").
- **A press goes to the field**: its page is shown, and a field the person may fill takes the keys while fields take
  values.
- While its fields are read it says "Reading fields…"; a PDF with none says "This PDF has no fields."; fields that
  could not be read say "The fields couldn't be read." `(default)`.
- Calculated fields are recalculated by each client from the same values with the same functions, so everyone shows
  the same total; the calculated value is written at the bake.

## Formats and calculations

Fork F11 (Webber, 2026-12-23): **no script from a file ever runs.** A form's behaviour is usually written by
Acrobat's own dialogs as calls to named functions with literal arguments. LiveDoc recognises those calls **as text**
and answers them with its own functions of the same names:

| Recognised                                                         | Does                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `AFNumber_Format`, `AFNumber_Keystroke`                            | Number: decimals, separator style, negative style, currency symbol and its side |
| `AFPercent_Format`, `AFPercent_Keystroke`                          | Percentage                                                                      |
| `AFDate_FormatEx`, `AFDate_KeystrokeEx`                            | Date in the pattern given (`dd/mm/yyyy`, `mmm d, yyyy`, …)                      |
| `AFTime_Format`, `AFTime_FormatEx`, `AFTime_Keystroke`             | Time                                                                            |
| `AFSpecial_Format`, `AFSpecial_Keystroke`, `AFSpecial_KeystrokeEx` | Zip code, Zip+4, phone number, social security number, an input mask            |
| `AFRange_Validate`                                                 | A value at least and at most the numbers given                                  |
| `AFSimple_Calculate`                                               | Sum, product, average, minimum or maximum of the named fields                   |
| A simplified field notation calculation                            | `+`, `-`, `*`, `/` and brackets over field names and numbers                    |

- The call and its arguments are **parsed, never evaluated**: a script is matched against these shapes exactly, with
  literal arguments only. Anything else is not understood.
- **A field whose script is not understood** is fillable and unformatted, with a small mark and the tooltip "This
  field has a custom script, which LiveDoc doesn't run."; the Fields panel counts them, and File > Properties >
  Security lists them.
- **Calculation order** is the file's own, or the one set while building
  ([Building fields](building-fields.md#tab-order-and-calculation-order)); a calculation naming a field that is absent yields nothing and is logged.
- LiveDoc's functions follow Acrobat's results for the same arguments, proven by a table of cases per function;
  dates and numbers are formatted as the format says, never by the person's locale.
- Scripts stay in the file as text, written back untouched, unless one is removed or replaced while building
  ([Building fields](building-fields.md#a-field-of-the-file)).
- **Literal arguments** are numbers, strings in single or double quotes, `true` and `false`, and a list of strings
  (`new Array("a", "b")` or `["a", "b"]`); one call, an optional `;`, nothing else. A simplified field notation
  calculation is read from between Acrobat's `BVCALC` and `EVCALC` markers; the script around it is ignored.
- **The value held is what was typed** `(default)`, as Acrobat holds it: a format shapes only how it shows, on the
  page and in a bake's appearance; the control shows the value held while it holds the keys.
- **A value is checked as it is left**, by its keystroke function as Acrobat checks a committed value, then by its
  validation; a value refused is not sent. The reasons:

| Function                                       | Refused when the value left                    | Reason beside the field                                                            |
| ---------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `AFNumber_Keystroke`, `AFPercent_Keystroke`    | Is not a number in the field's separator style | "Enter a number."                                                                  |
| `AFDate_Keystroke`, `AFDate_KeystrokeEx`       | Reads as no date in the format                 | "Enter a date like 21/11/2026." (`(default)` 21 November 2026, in the format)      |
| `AFTime_Keystroke`, `AFTime_KeystrokeEx`       | Reads as no time in the format                 | "Enter a time like 14:02." (14:02:00, in the format)                               |
| `AFSpecial_Keystroke`, `AFSpecial_KeystrokeEx` | Does not fill the mask                         | "Enter a value like 12345." (the mask filled with 1 to 9, 0, A to Z in turn)       |
| `AFRange_Validate`                             | Is a number outside the range                  | "Enter a number from 1 to 100.", "Enter a number of at least 1.", "… at most 100." |

- A red negative style is written with its minus or brackets `(default)`: LiveDoc draws no colour into a value.
- Dates are read by the format, and as Acrobat reads one that does not match it: its numbers in the format's order of
  day, month and year; a two-digit year is 2000 and later; a day past its month runs into the next, as Acrobat's does.
  Nothing is read by the person's locale or the browser's date parser.
- **A date field** (a format holding a day, a month and a year and no time) also offers the browser's own date picker
  `(default)`, as the shell's other date questions do; a date chosen is sent written in the field's format.
- A calculation runs in every reader from the values shown, in the calculation order, each result written into its
  field as a number Acrobat would write (`AFSimple_Calculate` rounds to six decimals); a result that is no finite number
  leaves its field as it was and is logged.

## XFA

- A file may carry an XFA form beside an AcroForm, or instead of one. LiveDoc **shows its static pages**, with the
  notice "This form was made with XFA, an older form technology. LiveDoc shows its static pages."
- Fields of an AcroForm beside the XFA are filled as any other. The XFA data is kept untouched, and removed only
  when it would contradict a changed field value, said before the first such change: "Filling this form removes its
  XFA data, so other readers show what you filled in."
- It is said as a repaired file's copy is: the notice's second sentence, where the person's mode can change the PDF
  and the file has a field they may fill `(default)`.
- The XFA data is taken to hold the fields' own values; it is not read field by field `(default)`.
- So a bake contradicts it where it writes a field a value other than the file's own, or a picture into a picture
  field; that bake removes the AcroForm's `XFA` entry, and logs it `(default)`.
- A bake that writes no such value keeps the XFA entry as it came, whatever else it writes.
- **Learn more** opens the dialog "XFA forms" `(default)`: what XFA is, that LiveDoc shows the static pages the file
  carries, and, where the person may fill, what filling does to the XFA data.
- A file that is only XFA, whose pages say to open it elsewhere, shows those pages and the same notice; it is not
  refused. It has no fields to fill, so its notice is the first sentence alone.

## A PDF with no fields

A scanned or flat form has nothing to fill. Reviewing offers the **fill marks** instead:

- **Text** typed where a press lands, in a face and size that match the nearest text on the page, snapped to the
  page's own lines and boxes; **comb spacing**, letters falling into a row of boxes, set by the row pressed in or by
  dragging the text's right handle ([Comb spacing](#comb-spacing)).
- **Tick**, **Cross**, **Dot**, **Circle** and **Line**, placed by a press, sized to the box they land in.
- Each is a mark ([Marks](marks.md#kinds)): live, undoable, written as an addition, and changeable until flattened.
- The notice "This PDF has no fields. Use Text and Tick to fill it in." shows once per document, in this browser,
  the first time a fill mark's tool is taken on such a file; its action **Text** takes the fill marks' Text `(default)`.

### Placing a fill mark

- **The tools** `(default)`: the toolbar's **Fill mark** ("Fill mark: Tick") holds Tick, Cross, Dot, Circle, Line and Text behind its chevron,
  remembered as Shape's is, Tick until another is taken; Insert > Fill marks holds the same. They are offered on any
  PDF, with fields or none, and stay in hand as every mark tool does.
- **On a page the file turns** each is placed as the page reads, its lines and boxes read so
  ([Marks](marks.md#on-a-page-the-file-turns)).
- **The box a press lands in** is the smallest of the page's boxes holding the press whose sides are each at most
  `PDF_FILL_BOX_MAX_PT`; a press in none of them lands in no box `(default)`.
- **In a box** `(default)`: a Tick and a Cross fill the square centred in it, its side the box's shorter side less
  `PDF_FILL_MARK_INSET` of it at each side; a Dot is half that square across; a Circle is the ellipse around the box,
  `PDF_FILL_CIRCLE_OUTSET_PT` outside it; a Line crosses the box from side to side through its middle.
- **In no box** `(default)`: each is centred on the press: a Tick and a Cross `PDF_FILL_MARK_PT` across, a Dot half
  that, a Circle `PDF_FILL_CIRCLE_PT` wide and half as tall, a Line `PDF_FILL_LINE_PT` long and level.
- **Their look** `(default)`: `PDF_FILL_MARK_COLOUR` at full opacity; a Tick's and a Cross's line
  `PDF_FILL_MARK_LINE_SHARE` of their side, held between `PDF_MARK_WIDTH_MIN_PT` and `PDF_FILL_MARK_LINE_MAX_PT`; a
  Dot's, a Circle's and a Line's `PDF_FILL_LINE_WIDTH_PT`. The toolbar's Colour is not offered for them, as for a stamp; a
  fill mark is restyled once placed, as any mark is.
- **As marks** `(default)`: a Tick is a Drawing of one stroke through three points, a Cross a Drawing of two strokes, a
  Dot an Ellipse filled in its own colour, a Circle an Ellipse, a Line a Line; each but the Line carries its name as
  its subject (Tick, Cross, Dot, Circle), which Properties shows and the file keeps as `Subj`. Once placed, each is
  changed as its kind is ([Changing a mark](marks.md#changing-a-mark)).
- **A press is one mark**, one step of undo; a press on a page whose lines and boxes could not be read places the
  mark as in no box.

### Text

- **A press opens a Text for typing** `(default)`, as the Text tool's does ([Marks](marks.md#making-a-mark)), placed
  and set to fill in what the press landed on:
  - **its face and size** are those of the page's own text nearest the press, by the distance to each character's box:
    Roboto Mono for a fixed-pitch font, Roboto Serif for a serif one, Helvetica otherwise; on a page with no text,
    Helvetica at `PDF_FILL_TEXT_SIZE_PT`.
  - **in a box**, the smallest of the page's boxes holding the press whose height is at most `PDF_FILL_BOX_MAX_PT`:
    one line as wide as the box, centred in its height, its size made smaller where the box is too low for it;
  - **on a line**, the nearest level line under the press by at most `PDF_FILL_SNAP_PT`, or over it by at most
    `PDF_FILL_TEXT_PADDING_PT`, whose ends lie either side of it: set on the line from the press, as wide as the line
    is to its end or `PDF_TEXT_BOX_WIDTH_PT` where that is wider (so words run on past a short line rather than wrap
    across it), held to the page, narrowed to what is typed;
  - **anywhere else**, at the press, as a Text is.
- **It is a Text** in `PDF_FILL_MARK_COLOUR` at full opacity, its font the face above where it is not Helvetica; once
  placed it is changed as any Text is. Typed nothing, it makes nothing.
- **Comb spacing** `(default)`: a Text may be **combed**, its letters spread into a row of boxes as a comb field's
  are ([Comb spacing](#comb-spacing)).

### Comb spacing

- **A combed Text** sets each letter centred in a cell of the same width, its **comb**, the cells side by side from
  the box's left side, so the letters fall into a form's row of boxes `(default)`:
  - a letter is a character of its words as composed (Unicode NFC), a space a cell of its own;
  - each paragraph is one line, never wrapped, its cells from the side it reads from;
  - its box is as wide as its longest paragraph's cells, one cell at the least, and as high as its lines;
  - its alignment is not used while it is combed. Only a Text is combed; a Callout never is.
- **A press in a row of boxes** opens the fill Text combed `(default)`: its box from the left of the box pressed, its
  comb the row's pitch, its size as in a box. A row is either
  - the box pressed, at most `PDF_FILL_BOX_MAX_PT` each way, and the nearest box beside it, left or right, alike in
    width and in height and level at their feet within `PDF_FILL_COMB_SLACK_PT`, the gap between them at most half a
    box's width; its pitch the distance between their lefts, at most `PDF_FILL_BOX_MAX_PT`; or
  - one box no higher than `PDF_FILL_BOX_MAX_PT` parted by upright lines inside it, each at least half its height,
    into at least two cells alike in width within `PDF_FILL_COMB_SLACK_PT`, each at most `PDF_FILL_BOX_MAX_PT` wide,
    its pitch a cell's width.
- **Format > Align text > Comb** combs every selected Text, its comb its box's width shared among its longest
  paragraph's letters; Left, Centre, Right or Justified takes the comb away, the box keeping its width and the words
  wrapping again `(default)`. Comb is checked where every selected Text and Callout is a combed Text, and is not
  offered where none is a Text.
- **Dragging a combed Text's right handle** sets its comb: the width from the box's left to the handle shared among
  its longest paragraph's letters; the box keeps its left, top and height. A combed Text has only that box handle;
  ⌥ with the arrow keys resizes it from its right as the handle does `(default)`.
- **A comb is held** between the widest of its letters, so no two letters meet, and `PDF_FILL_BOX_MAX_PT`; a new
  size or font keeps the comb, held so, the box following `(default)`.
- **While typed in**, a combed Text's letters are spaced to its comb on average, and the box grows a cell a letter;
  once made, each letter sits centred in its own cell `(default)`.
- **In the file** a combed Text's appearance sets each letter in its cell, and its `DS` carries
  `-livedoc-comb:<comb>pt` beside its font; a file's `FreeText` whose `DS` names a positive comb is read back as a
  combed Text, a Callout's not `(default)`.

### The page's lines and boxes

Read by the engine from the page's content, its forms' too, once a page as first needed, and never sent anywhere
`(default)`:

- Every path the page draws, stroked or filled, is read as its straight segments, carried onto the page; curves,
  slanted segments, clipping paths, text and pictures are not read, so a scanned page has none, but for circles.
- **A line** is a level or upright segment at least `PDF_RULE_MIN_PT` long; a filled rectangle no thicker than
  `PDF_RULE_THICK_PT` and at least `PDF_RULE_MIN_PT` long is a line along its middle.
- **A box** is a level rectangle drawn as one: a rectangle path (`re`), or four sides closed back to their start,
  each side thicker than `PDF_RULE_THICK_PT`. A box's sides are not also read as lines.
- **A circle** `(default)` is a closed run of curves alone, the box around the ends of its curves as wide as it is
  high and each end as far from its middle as half its width, within `PDF_RULE_CIRCLE_SLACK` of it.
- At most `PDF_PAGE_RULES_MAX` lines, boxes and circles are read a page; the rest are cut and the page says so.
- **Detecting fields** on a flat form and turning them into real fields is Editing's
  ([Building fields](building-fields.md#detecting-fields)).

## Field data

- **Export field data** (Tools > Fill in, File > Download > Field data) writes every field's name and value as FDF
  or XFDF; **Import field data** reads one onto this PDF: values for fields this PDF has are set as one undo step,
  the rest are listed and skipped.
- Both formats are small text formats LiveDoc reads and writes itself; an imported file is untrusted input, parsed
  as data and never as script.
- **Submitting** a form to an address a file names is never performed ([Security](security.md#links-and-actions));
  field data leaves by export, by sharing the document, or by downloading the filled PDF.
- Collecting many people's answers is a Form tab's work ([Forms](../030-forms/forms.md)), not a PDF's.

### Exporting field data

- Both entries open the dialog "Export field data": the format, **XFDF** (chosen) or **FDF**, and **Export**
  `(default)`.
- The file holds every field once, by its full name, but buttons, signature fields and picture fields, each with
  its value as shown now: the value filled in LiveDoc, else the file's own; an empty field is written empty
  `(default)`.
- It is named as the document is, with `.xfdf` or `.fdf`, and names the PDF it belongs to as `<name>.pdf`
  `(default)`.
- A PDF with no field to write says "This PDF has no fields to export."; one whose fields could not be read says
  "LiveDoc couldn't export the field data. Try again." `(default)`.

### Importing field data

- Tools > Fill in > **Import field data** takes a `.xfdf`, `.fdf` or `.xml` file, told apart by its `%FDF-` header,
  as comments files are `(default)`.
- A nested field is named by its parts joined with dots, in both formats.
- A value is set where the field is one the person may fill and it takes the value: one of its options, or any text
  where it takes its own; a tick box's on value or `Off`; one of a radio group's buttons or `Off`; text its own
  checks and maximum length take, held as a value typed is `(default)`.
- A value the field shows already is not sent; the values set are written by the person who imported them, as
  their own fill, in one undo step.
- What the import did is said in a toast `(default)`: "3 values imported.", then, where any were skipped,
  "Skipped: name, email and 2 more." naming at most three.
- A file with nothing to read says "That file holds no field data LiveDoc can read."; one past
  `PDF_FIELD_DATA_MAX_BYTES` says "That file is too large: field data files of up to 8 MB can be imported."
  `(default)`. At most `PDF_MAX_FIELDS` values are read from one file.

### Flattening fields

- **Flatten fields** writes each field's appearance into the page content and removes the fields: an Editor's tool,
  a rewrite ([Document tools](document-tools.md#flattening)).

## In the file

- A bake writes each changed value into its field and **regenerates its appearance** in the field's own font, as an
  addition: a filled text field adds under a kilobyte ([Saving](saving.md#addition-or-rewrite)).
- A value the field's font has no glyph for is drawn with a substitute and said so
  ([Editing text](editing-text.md#missing-glyphs)).
- **A picture field's value** is written as its face: each place's normal appearance draws the picture in the box as
  the reader drew it, and its `MK` `I` names the same picture as the button's icon, so a reader that draws the button
  again keeps it; the picture an image, a JPEG's bytes as they are, a PNG's colours with its see-through as a soft
  mask, as a custom stamp's is. An emptied one is written as an empty face and no icon.
- **A value the file's field does not take is not written**: the field is not in the stored file, is read-only, is a
  signature field or a button other than a picture field, a picture is given a field that is no picture field, or
  the value is none of its options. It is counted in the bake's answer and stays in the live changes.
- A tick box is turned off by the value `Off` and on by any other; a list that takes several is given the options
  chosen.
- The form's "need appearances" flag is never relied on: every value LiveDoc writes has its appearance, so every
  reader shows it.

## Limits

| Constant                         | Value     | Why                                                                                               |
| -------------------------------- | --------- | ------------------------------------------------------------------------------------------------- |
| `PDF_FIELD_VALUE_MAX_CHARS`      | 100,000   | `(default)` One value, unless the field's own maximum is smaller                                  |
| `PDF_FIELD_IDLE_MS`              | 1,000     | `(default)` Typing rests this long before a value is sent; safe range 300 to 3,000                |
| `PDF_FIELD_ROW_SLACK_PT`         | 2         | `(default)` Tops this close are one row of the tab order; safe range 0 to 6                       |
| `PDF_REMEMBERED_VALUE_MAX_CHARS` | 200       | `(default)` A remembered entry, at most; a longer value is not kept; safe range 50 to 1,000       |
| `PDF_REMEMBERED_VALUES_PER_NAME` | 8         | `(default)` Remembered entries offered for one field name; safe range 1 to 20                     |
| `PDF_REMEMBERED_NAMES_MAX`       | 500       | `(default)` Field names remembered in one browser for one person; safe range 50 to 2,000          |
| `PDF_MAX_FIELDS`                 | 10,000    | `(default)` Fields read from one file, and places read on one page; more are shown and not listed |
| `PDF_FIELD_DATA_MAX_BYTES`       | 8,000,000 | `(default)` An imported FDF or XFDF file; the api's body cap                                      |
| `PDF_FILL_BOX_MAX_PT`            | 72        | `(default)` A box a fill mark is sized to, each side at most; safe range 24 to 144                |
| `PDF_FILL_MARK_INSET`            | 0.15      | `(default)` A Tick's and a Cross's margin in a box, a share of its side; safe range 0 to 0.3      |
| `PDF_FILL_MARK_PT`               | 10        | `(default)` A Tick and a Cross across, in no box; safe range 6 to 24                              |
| `PDF_FILL_MARK_LINE_SHARE`       | 0.125     | `(default)` A Tick's and a Cross's line, a share of its side; safe range 0.05 to 0.2              |
| `PDF_FILL_MARK_LINE_MAX_PT`      | 3         | `(default)` A Tick's and a Cross's line at the most; safe range 1 to 6                            |
| `PDF_FILL_MARK_COLOUR`           | `#000000` | `(default)` A fill mark's colour as placed: a written form's ink                                  |
| `PDF_FILL_CIRCLE_PT`             | 36        | `(default)` A Circle's width in no box, half as tall; safe range 12 to 96                         |
| `PDF_FILL_CIRCLE_OUTSET_PT`      | 3         | `(default)` A Circle's room around the box it rings; safe range 0 to 12                           |
| `PDF_FILL_LINE_PT`               | 36        | `(default)` A Line's length in no box; safe range 12 to 144                                       |
| `PDF_FILL_SNAP_PT`               | 24        | `(default)` A fill Text sits on a line this far under the press, or less; safe range 6 to 48      |
| `PDF_FILL_TEXT_PADDING_PT`       | 4         | `(default)` A fill Text sits on a line this far over the press, or less; safe range 0 to 12       |
| `PDF_FILL_TEXT_SIZE_PT`          | 12        | `(default)` A fill Text's size on a page with no text; safe range 6 to 24                         |
| `PDF_FILL_LINE_WIDTH_PT`         | 1.5       | `(default)` A Circle's and a Line's line; safe range 0.5 to 4                                     |
| `PDF_FILL_COMB_SLACK_PT`         | 1         | `(default)` Boxes and cells this close in size and place are one row; safe range 0.25 to 3        |
| `PDF_RULE_MIN_PT`                | 6         | `(default)` A segment this long or longer is a line; safe range 2 to 24                           |
| `PDF_RULE_THICK_PT`              | 2         | `(default)` A filled rectangle this thin or thinner is a line; safe range 0.5 to 4                |
| `PDF_RULE_CIRCLE_SLACK`          | 8%        | `(default)` How far from round a circle may be, of its half width; safe range 2% to 20%           |
| `PDF_PAGE_RULES_MAX`             | 5,000     | `(default)` Lines and boxes read on one page; more are cut                                        |

## Share roles

| Role            | Fields                                                                          |
| --------------- | ------------------------------------------------------------------------------- |
| **Editor**      | Fills, clears, imports and exports field data; builds and flattens fields       |
| **Participant** | Fills, clears their own values, imports and exports field data (F7, ruled)      |
| **Viewer**      | Sees values; fills nothing; exports field data unless downloading is turned off |

## Keyboard and accessibility

- Fields are real controls with the field's name, its tooltip as description, and its required, read-only and
  invalid states; a radio group is a group; a refused value's reason is tied to its field and announced.
- The keys are [Keyboard shortcuts](keyboard-shortcuts.md#fields); a date picker is the shell's, operable by keys.
- Highlight fields' tint meets 3:1 against the page in both paper and Dark pages; required is said, not only
  outlined.

## Telemetry and observability

- `Pdf · Changed · Field.<Text|MultiLine|Comb|TickBox|Radio|Dropdown|List|Date|Picture>` when a value is sent,
  `Pdf · Cleared · Fields`, `Pdf · Imported · FieldData`,
  `Pdf · Exported · FieldData`, `Pdf · Toggled · <FieldHighlightOn|FieldHighlightOff>`,
  `Pdf · Toggled · <RememberEntriesOn|RememberEntriesOff|RememberNumbersOn|RememberNumbersOff>`,
  `Pdf · Cleared · RememberedEntries`,
  `Pdf · Opened · Fields.<AcroForm|Xfa|None>` once per open. Never a field's name or value.
- `Pdf · Selected · Tool.<Tick|Cross|Dot|Circle|FillLine|FillText>` as a fill mark's tool is taken, and
  `Pdf · Added · FillMark.<Tick|Cross|Dot|Circle|Line|Text>` as one is placed, never also as `Mark.<Kind>`.
- `UI · Opened · PdfDocumentPanelFields` counts the Fields panel opened, as the shell counts every panel.
- Fingerprints: `[pdf] fields-read count=<n> scripted=<n> understood=<n> xfa=<bool>` once per open, as the form is
  first read (its fields counted, those with a script not understood, those with one understood),
  `[pdf] field-refused reason=<format|validate|length|option|locked|read-only>`,
  `[pdf] entries-forgotten names=<n>`, `[pdf] entries-unreadable` (emptied), `[pdf] entries-unkept` (the browser
  refused the write),
  `[pdf] calculation-skipped reason=<absent-field|not-a-number>`, `[pdf] xfa-removed` as a bake removes XFA data,
  `[pdf] field-data-exported as=<xfdf|fdf> count=<n>`, `[pdf] field-data-imported count=<n> skipped=<n>`,
  `[pdf] field-data-import-refused reason=<format|empty|size>`, `[pdf] field-data-export-failed reason=<reason>`,
  `[pdf] field-filled type=<type>` as a value is sent,
  `[pdf] field-values-shown count=<n> refused=<n>` as the engine draws the values filled, and
  `[pdf] field-values-failed reason=<reason>` where it could not be told them,
  `[pdf] field-tab-orders declared=<n> rows=<n> columns=<n> structure=<n>` once per open, as the pages' orders are
  first read, `[pdf] fields-highlight on=<yes|no>` as a person turns Highlight fields on or off,
  `[pdf] fields-cleared count=<n> role=<edit|participate>` as Clear all fields empties values,
  `[pdf] form-fields-failed reason=<reason>` where every page's fields could not be read for the tab order, and
  `[pdf] field-unreached page=<n>` where a field scrolled to was not laid within `PDF_FIELD_REACH_MS`,
  `[pdf] field-picture-refused reason=<unreadable|too_large|files_full|failed>` where a picture chosen is not kept,
  `[pdf] field-pictures-drawn count=<n> missing=<n>` as the engine writes the copy it draws picture fields from, and
  `[pdf] field-pictures-failed` where it could not write it,
  `[pdf] fill-mark-added kind=<tick|cross|dot|circle|line> boxed=<bool>` as a fill mark is placed, `[pdf] fill-mark-failed kind=<kind>` where placing one threw, `[pdf] fill-text-opened at=<comb|box|line|press>
face=<mono|serif|sans|none> size=<n>` as a fill Text opens, `[pdf] text-look-failed page=<n>` where the look of
  the page's text could not be read,
  `[pdf] mark-refused name=<name>` where one is not, `[pdf] page-rules page=<n> lines=<n> boxes=<n> cut=<bool>` as a
  page's lines and boxes are first read, `[pdf] page-rules-failed page=<n>` where they could not be, and
  `[pdf] no-fields-notice` as the notice is first shown for a document.

## Errors

| When                                  | A person sees                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A value fails its format              | Beside the field: "Enter a date like 21/11/2026." (the format's own example)                   |
| A value fails its range               | "Enter a number from 1 to 100."                                                                |
| A value is too long                   | "This field holds at most 20 characters."                                                      |
| Clear all fields, asked first         | "Clear all fields?" "Every field you can fill is emptied for everyone." **Clear** `(default)`  |
| A Participant's, asked first          | "Clear your values?" "The 4 values you filled are emptied for everyone." **Clear** `(default)` |
| An import names fields this PDF lacks | "18 values imported. 4 were for fields this PDF doesn't have."                                 |
| A field is locked by a signature      | "This field was locked when the PDF was signed."                                               |
| A picture field's file is not one     | "That picture couldn’t be read. Choose a PNG, JPEG, SVG or PDF."                               |
| A picture field's picture is too big  | "That picture is too large. Choose a smaller one."                                             |
| A picture field's picture isn't kept  | "That picture couldn’t be added. Try again."                                                   |
| Its picture finds the files full      | "Your files are full. Free some space, then try again."                                        |
| Highlight fields could not be kept    | "Your choice couldn’t be saved. It applies until you close this PDF."                          |
