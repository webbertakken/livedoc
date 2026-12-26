# Redaction and protection

**Status: built.** Protection is built: setting, changing and removing passwords and permissions. Removing hidden information is built, every row of its table.
Of redaction, the redaction mark is built: marking text and areas with the tool, and pages by range, drawn outlined
and hovered as applied, listed under Redactions, its look when applied chosen, in the file as a `Redact`; Find text
to redact; redaction codes, kept with their owner and picked for a mark. Applying is built, a redacted copy or in place.

Three tools that change what a file gives away: **redaction** removes content for good, **removing hidden
information** strips what a reader does not see, and **protection** sets a PDF's passwords and permissions. All three
are Editing's, an Editor's, and a person's: no agent runs them ([Agents](agents.md#changesets)). Each rewrites the
file **and replaces the stored file with its history**, since what was removed must survive nowhere. The research is
[Security](../../research/pdf-documents/security.md) and [Saving](../../research/pdf-documents/saving.md).

## Marking

Redaction is two steps, so nothing is destroyed by a slip: content is **marked**, reviewed, then **applied**.

- **Mark for redaction** (⇧Y, Tools > Redact): with the tool in hand, selecting text marks it; a drag marks an area
  (over a picture, a scan, a drawing); a double press marks a word, a press on a picture marks the picture. **Mark
  pages** marks whole pages by range.
- **Find text to redact**: a word or phrase, several at once (a list, one a line), or a pattern: email addresses,
  phone numbers, dates, credit card numbers, national identity numbers in the formats listed. Results are listed
  with their line of text; the person ticks the ones to mark. Patterns are LiveDoc's own matchers, run in the
  browser; nothing is sent anywhere.
- **A redaction mark** shows as an outline in the redaction colour over content still readable, so it can be
  checked; hovering shows it as it will look applied. It is moved, resized and deleted as a mark is, and is listed
  in the comments panel under **Redactions**, each with its page and the text it will remove.
- **Look when applied** (per mark, with a default): the fill colour (black by default, or none, which leaves the area blank; from the one
  [colour picker](../004-interface-design/colour-picker.md)), optional **overlay text** (custom words, or a
  **redaction code**) in a font, size and colour, repeated to fill the area or once, aligned.
- **Redaction codes**: named sets of codes with their meanings ("Exemption 6: personal privacy"); a person makes,
  edits and deletes sets and codes, kept with the account, and picks one or several for a mark. Two sets ship, as Acrobat's do: the exemptions of the U.S. Freedom of Information Act and of the U.S. Privacy Act,
  each code with its paragraph; a person may delete them.
- Redaction marks are **live for everyone and not yet applied**: others see them outlined; they are in the file as
  the standard's own redaction annotations if it is baked meanwhile, so another reader can apply them too.

### Finding text to redact

`(default)` as it is built:

- **Find text to redact** (Tools > Redact) opens the panel "Find text to redact" on the right, where Find's results
  and Properties open; an Editor's in Editing. It asks for one of: **Words** (a word or phrase), **A list** (one a
  line, each searched) or **Patterns** (any of the five below, each a tick), with **Match case** and **Whole words**
  for words and lists, as Find has them.
- **Search** reads every page's text in turn, saying "Searching page 3 of 12…", and lists the results by page: each
  a tick and its line of text, the match marked. Every result starts ticked; **Tick all** and **Tick none** sit above
  them. A search past `PDF_REDACTION_FIND_MAX` results lists that many and says "More than 5,000 found. Narrow the
  search to see the rest."
- **Mark** (the primary, "Mark 14", dimmed while nothing is ticked) makes a redaction mark of each ticked result,
  its glyphs and its text, all one step of undo, refused whole past the limit of marks; the marked results then read
  "Marked" without a tick. A result whose text a redaction mark covers already reads "Marked" from the start.
- A press on a result's line goes to it as Find goes to a match: its page in view, the match two lines below the top.
- Matches overlapping on a page are one result; a list's lines that are only spaces are passed over.
- The patterns, each matched over the page's text, spaces and line breaks between parts allowed where a part may be
  spaced:
  - **Email addresses**: a local part of letters, digits and `.!#$%&'*+/=?^_`{|}~-`, `@`, then a domain of labels
    of letters, digits and hyphens joined by dots, its last of two or more letters.
  - **Phone numbers**: `+` then 8 to 15 digits, as an international number has; or 9 to 11 digits starting with
    `0`; or a North American `(212) 555-0187` or `212-555-0187`, its area code from 2. Parts may be split by one
    space, dot or hyphen, and an area code bracketed; digits past the most are left out of the match.
  - **Dates**: ISO `2026-12-20`; numbers `20/12/2026`, `12.20.26`, `20-12-2026` (day, month and year in either
    order, a two- or four-digit year); and English written dates, `20 December 2026`, `December 20, 2026`,
    `Dec 20 2026`, `20 Dec 2026`. A date of an impossible day or month is no match.
  - **Credit card numbers**: 13 to 19 digits, in groups split by spaces or hyphens or none, passing the Luhn check.
  - **National identity numbers**: a U.S. Social Security number `123-45-6789` (not an area of 000, 666 or 900 to
    999, a group of 00 or a serial of 0000); a U.K. National Insurance number `AB 12 34 56 C`; a Dutch BSN of nine
    digits passing the eleven test.
- A match is whole: a pattern's match never starts or ends inside a longer run of letters or digits.
- `UI · Opened · PdfDocumentPanelFindToRedact` counts the panel opened, `Pdf · Added · RedactionMark.Found` a Mark; the log is `[pdf] redaction-found results=<n> pages=<n>
by=<words|list|patterns>` and `[pdf] mark-added kind=redaction how=found marks=<n>`, never the words or patterns.

### A redaction mark

`(default)` as the model holds it:

- It covers text as the quadrilaterals of the glyphs it covers, as a text mark does; an area, a picture or a page
  as one upright box, held as one quadrilateral.
- It holds **the text it will remove**, read where it is made: the text under its glyphs, or under its box; none
  for an area over no text.
- Its **outline** is its colour, the colour picker's strong Red for light paper at full opacity, drawn
  `PDF_REDACTION_OUTLINE_PT` wide along each quadrilateral; nothing inside it is covered until it is applied.
- Its **look when applied**: a fill, `#000000` until chosen, or none; and overlay text, none until chosen: words of
  at most `PDF_OVERLAY_TEXT_MAX_CHARS`, in a family of the Font menu (Helvetica until chosen),
  a size (`PDF_REDACTION_OVERLAY_SIZE_PT` until chosen), a colour (white until chosen), once or repeated (once until
  chosen), and aligned left, centre (until chosen) or right.
- **Hovering** a redaction mark draws it as applied: each quadrilateral filled, its overlay words over it.
- Its look when applied is changed in its Properties ([Marks](marks.md#changing-a-mark)), under **When applied**:
  **Fill**, the one colour picker with None first; **Overlay text**, taken by Enter or leaving it, its words emptied
  taking the overlay away; and, while it has words, **Font**, **Size** (points, whole, within a Text's sizes),
  **Text colour**, **Repeat to fill** and **Align**. Each change is one step of undo; a file's own mark changed
  becomes LiveDoc's, as any mark does.
- It is moved whole; one over an area or a page is resized by its box's handles, one over text is not.
- Only an Editor in Editing selects, moves, changes or deletes one; everyone sees it.
- With the tool in hand, a drag begun on text marks the text it covers, a drag begun on no text marks the area it
  spans, or the text it covers where it is too flat to span one; taken with text selected, the tool marks the selection at once and the tool in hand stays as it was.
- **Mark pages…** (Tools > Redact) opens the dialog "Mark pages for redaction": the pages as Print asks them,
  starting at Current page, and **Mark**, an Editor's in Editing.
- Each page chosen takes one redaction mark over the page as shown, its crop box, holding the text under it; all of
  them are one step of undo.
- Marks that would take the document past its limit of marks are refused whole, said as any mark past it is; a
  range that is none is said under its field.
- **The Redactions list** heads the comments panel while the document has a redaction mark: "Redactions" and how
  many, folded until opened. A row per mark, in page order and down each page: "Page 3" and the text it will remove
  quoted, or "An area" where it removes no text; a press goes to the mark and, for an Editor in Editing, selects it.
  A file's own redaction marks join the list as their pages are read.
- **In the file** it is a `Redact`: `QuadPoints` its quadrilaterals, `Rect` their bounds, `C` its outline, `IC` its
  fill (absent for none), `OverlayText`, `Repeat`, `DA` the overlay's font, size and colour, `Q` its alignment,
  an appearance of its outline as drawn here, and `RO` its look when applied (its fill, then its overlay words in
  their font), which a reader applying it draws where it stood.
- A file's `Redact` reads back as a redaction mark: its `QuadPoints`, or its `Rect` where it has none; its text the
  file's text under them; no fill where it has no `IC`; overlay words in a font, size or colour its `DA` does not
  say take the defaults above.
- A Participant's update that adds, changes or deletes a redaction mark asks an Editor, `level_too_low`
  ([Live editing](live-editing-and-storage.md#the-rooms-op-kinds)).

### Redaction codes

`(default)` as it is built:

- A **set** has a name and its codes, in the order made; a **code** is its words ("(b)(6)") and its meaning
  ("Personnel, medical and similar files…"), the meaning optional. A set holds a code's words once; letter case tells words apart.
- Sets are a person's, kept by LiveDoc for their owner as custom stamps are, guests included; a guest's go to their
  account at sign-up, and go with the account deleted. Codes are a picker's aid: a mark holds only its overlay words.
- The two shipped sets, **U.S. FOIA** (5 U.S.C. § 552(b), the nine exemptions and the six of (b)(7)) and **U.S.
  Privacy Act** (5 U.S.C. § 552a, (d)(5), (j)(1), (j)(2) and (k)(1) to (k)(7)), each code with its meaning, are
  given to an owner the first time their sets are read; deleted, they stay deleted. At sign-up a guest's shipped
  sets as given are left behind where the account was given its own.
- **Redaction codes…**, a button under a redaction mark's Overlay text in its Properties, opens the dialog
  "Redaction codes": the sets on the left, the chosen set's codes on the right, each a tick, its words and its
  meaning. **Use codes** ("Use 2 codes", dimmed while none is ticked) makes the ticked codes, in their set's order
  joined by ", ", the mark's overlay words, one step of undo; past `PDF_OVERLAY_TEXT_MAX_CHARS` it is refused, said
  under the codes: "Too long for overlay text. Tick fewer codes." Ticks are of one set at a time.
- In the dialog: **New set**, **Rename set** and **Delete set** under the sets, for the chosen set; **New code**
  under the codes, and **Edit** and **Delete** on each code's row. New, Rename and Edit open a form in place, the
  set's name or the code's words and meaning, **Save** (or Enter) and **Cancel** (or Escape); Delete asks "Delete
  the set <name> and its codes?" or "Delete the code <words>?", **Delete** and **Cancel**. A refused change is said
  under the dialog, the form left open, nothing kept: "Give the set a name.", "Give the code its words.", "This set
  has that code already.", "A set holds at most 500 codes.", "You can keep at most 100 code sets."
- While the sets are read the dialog says "Reading your redaction codes…"; a read that fails says "Couldn't read
  your redaction codes." with **Try again**; a change that fails says "Couldn't save that change. Try again." and the
  sets are read again. A person with no sets left sees "No code sets. Make one with New set."
- `/api/redaction-codes`, owner-scoped (`requireOwner`), guests included, the sets oldest first:

| Request                           | Body                                           | Answer         |
| --------------------------------- | ---------------------------------------------- | -------------- |
| `GET /api/redaction-codes`        |                                                | `200 { sets }` |
| `POST /api/redaction-codes`       | `{ id, name, codes }`                          | `201 { set }`  |
| `PATCH /api/redaction-codes/:id`  | `{ name?, codes? }`, one at least, codes whole | `200 { set }`  |
| `DELETE /api/redaction-codes/:id` |                                                | `204`          |

| Refusal                        | Status | When                                                                                                                                        |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `redaction_codes_invalid`      | 400    | An id not `codes-<uuid>`, a name or a code's words empty or too long, a meaning too long, words twice, codes past `PDF_REDACTION_CODES_MAX` |
| `redaction_code_set_exists`    | 409    | The id is taken (a create sent again)                                                                                                       |
| `too_many_redaction_code_sets` | 409    | The owner keeps `PDF_REDACTION_CODE_SETS_MAX` sets already                                                                                  |
| `redaction_code_set_not_found` | 404    | No set of that id is the owner's (another's reads as none)                                                                                  |

- The api logs `[redaction-codes] shipped sets=2`, `created`, `changed` and `deleted` with the set's id and its count
  of codes, `refused reason=<name>`, and `codes-unreadable id=<id>` for a set kept in no set's form, read as empty;
  never a set's name nor a code. The browser logs `[pdf] redaction-codes-read sets=<n>`,
  `[pdf] redaction-codes-changed how=<made|renamed|deleted|code-made|code-changed|code-deleted>` and
  `[pdf] redaction-codes-failed reason=<list, or the change's how>`. The dialog's opening counts
  `UI · Opened · PdfDocumentRedactionCodesDialog`, Use codes `Pdf · Changed · RedactionMark.Codes`.

## Applying

- **Apply redactions** (Tools > Redact) opens a dialog that says exactly what will happen, and nothing proceeds
  without it. It offers two ways (fork F15; Webber, 2026-12-23):
  - **Make a redacted copy** (the default button, as Acrobat saves a redacted file beside the one it came from): a
    new PDF document, "<name> (redacted)", in the same folder, holding the redacted file and nothing of this
    document's history. This document is unchanged, and the dialog says so: "This PDF still holds what you
    redacted. Share the copy."
  - **Redact this PDF**: "Apply 14 redactions on 6 pages? The marked text and pictures are removed from this PDF for
    good. The earlier file, its versions and its history are deleted, for everyone. This can't be undone."
- A tick, on by default: **Also remove hidden information** ([below](#removing-hidden-information)). It removes
  the rows Remove hidden information ticks first, marks removed, the title kept.
- The dialog `(default)`: "Checking the redactions…" while every redaction is applied to the bake to count them; then
  the question, each way and its consequences, any widened count, any names changed, the tick and the copies it never
  reaches, read before the buttons **Cancel** (where focus starts), **Redact this PDF** (outlined in the error colour) and **Make a
  redacted copy** (the primary). A redacted copy made is opened; this PDF redacted stays open, its marks gone.
- Nothing to apply says "This PDF has no redactions to apply." and opens no dialog.
- **What applying does to the content**: nothing that draws under a mark is left in the file, whatever draws it: the page
  itself, a form it draws, a form within that, a pattern, a soft mask, or a glyph drawn as a picture is.
  - Text under a mark is removed from the content, not covered; recognised text goes as any text does.
  - The part of a picture under a mark is replaced in the picture's own pixels, and in its masks'.
  - A path keeps only its outline's runs and its inside's area outside every mark, in its colours, width and dashes; a
    curve a mark meets is followed in short straight runs. A path that clips, or that paints nothing, is cut alike.
  - A plain fill whose edges no mark meets stays whole: it says nothing of what lies under the mark `(default)`.
  - A line that runs beside a mark is cut where its width reaches more than `PDF_REDACTION_STROKE_SLACK_PT` under it.
  - A form, a pattern, a mask or a picture drawn more than once loses what lies under a mark only in the drawing that
    does: that drawing gets a copy of its own. What nothing draws any more is emptied.
  - A pattern's cell loses every part that a mark hides, unless a repeat shows the same part whole in the open.
  - What text paints with is cut under every mark of the page where its font comes with the file: such a glyph may reach
    anywhere.
  - What cannot be cut exactly goes whole, and its marks count as widened: a shading that may be a picture, a form that
    cannot be read, an operator no reader knows.
  - Words said in the place of content (actual text, alternative text, an expansion) go where part of it lay under a mark.
  - Marks, links and field values under it are removed: an annotation whose box meets a mark's goes, with its replies and
    pop-up, and a widget's field loses its value, the field itself going where no widget of it is left `(default)`.
  - They, and each mark once it is applied with the comment on it, are
    [taken out of the file](files-print-and-sync.md#taken-out-of-the-file), their tags too.
  - The page's small picture of itself and what programs wrote about it go.
  - The fill and overlay text are then drawn. A mark that is slanted covers its upright bounds.
- **Names that repeat the words** ([below](#names-that-repeat-the-words)) are changed with them.
- **The test of a redaction** is the file, not the page: text extracted from a redacted area of the baked file is
  empty, a search of the file's bytes for the removed text finds nothing, and the picture's removed pixels are gone
  from its stream.
- **What no mark covers stays as it is drawn**, its colours in their own spaces
  ([A page written anew](saving.md#a-page-written-anew)).
- Glyphs are removed by their boxes, whatever their font's character map: a glyph a mark only touches is removed
  whole, so a mark can remove more than it covers. A page that loses text outside every mark counts its marks as
  widened, and the dialog says so before applying: "2 redactions remove more than was marked, to be safe."
- **The check after applying** reads the written file again, everything its pages draw, by a list of what it
  understands; a mark's own drawing aside, the file is refused, and nothing is changed, where under a mark is left:
  - a character whose middle falls there, on the page or in a form, a pattern or a mask;
  - a path, a clip, a shading that may be a picture, a glyph drawn as one, or an annotation;
  - a picture whose pixels there are not all alike, or cannot be read;
  - anything the check does not know, or cannot read.
- A file whose marks ask for more than `PDF_REDACTION_DRAWINGS_MAX` drawings to be read is refused.
- Applying is refused while anyone else has unconfirmed changes to the document, and while a bake is being made.

### Names that repeat the words

A file says its headings again: in bookmarks, in the names of places. What lay under each mark, all of it and, for a mark
of at most `PDF_REDACTION_PHRASE_LINES` lines, each line, is compared with every such name `(default)`.

- **Compared**: bookmarks' titles; structure elements' title, alternative text, actual text, expansion and table summary;
  named places; page labels; layers' names; fields' tooltips; and the document's title, subject and keywords, in its
  information and its XMP. Its file name and author are not.
- **How**: by letters and digits alone, whatever the capitals, spaces, hyphens, soft hyphens and accents' form, a number
  before a heading left out ("3.", "2.1", "IV.").
- **Both ways**: words marked are taken out of a name that holds them, whole words, or
  `PDF_REDACTION_NAME_INSIDE_MIN_CHARS` letters or more; a name that is itself among the words marked goes whole.
- Shorter than `PDF_REDACTION_PHRASE_MIN_CHARS` letters and digits, neither is compared.
- **A bookmark that leads to a mark**, to its place or up to `PDF_REDACTION_PLACE_ABOVE_PT` above it, goes whole where it
  shares a word with what was marked; one that leads into a mark no text was read under goes whatever it says.
- **A name with no letters left** becomes "Redacted", so that the tree it is in stays valid; actual text and an expansion
  become empty; a place becomes "redacted-1", and all that leads to it follows.
- **The dialog says how many**: "2 names that repeat the marked text are changed too, like bookmarks and layers."

## What applying removes

Redacting this PDF in place, and removing hidden information from it, do what no other change does (a redacted copy
starts clean instead: it never held the content):

- The stored file is **replaced** by the rewritten one ([Saving](saving.md#when-the-stored-file-is-replaced)).
- **Every earlier stored file is purged** from the blob store, held or not, with every previous version and named
  version that pointed at one ([Blob store](../006-document/blob-store.md#holds-and-retention)).
- **The live changes' history is cut**: version history starts again from the redacted file; undo before it is gone
  for everyone.
- Branches of the document that hold the earlier file are listed in the dialog and are purged with it, or the
  redaction is not applied `(default)`. Branches of a PDF document are not built yet.
- Copies made earlier (Make a copy, a download, a repository's git history, a Drive revision) are **not** reached,
  and the dialog says so: "Copies made before now, and files already downloaded or synced, still hold the removed
  content."
- Search text, thumbnails and previews are remade from the new file.

## Removing hidden information

**Tools > Protect > Remove hidden information** finds what the file holds that a reader does not see, lists it with
counts, and removes what is ticked:

| Found                                                                                         | Removing it                                                              |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Metadata: properties, XMP, the producing program, where and when photographs were taken       | Emptied, but the title where the person keeps it                         |
| Marks and comments, with their authors and dates                                              | Removed, or flattened, as chosen                                         |
| Field values, and field data stored for import                                                | Emptied                                                                  |
| Embedded files, pinned files, and files that a page or a drawing carries                      | Removed                                                                  |
| Scripts and actions                                                                           | Removed                                                                  |
| Hidden PDF layers                                                                             | Removed with their content; shown layers flattened                       |
| Hidden text: invisible, in the colour behind it, tiny, off the page, under a picture or shape | Removed (recognised text of a scan is listed apart, and kept by default) |
| Cropped-off content, pictures that do not show, and the hidden parts of cropped pictures      | Removed                                                                  |
| Content of earlier saves, comments in the page code, and data nothing leads to                | Always removed by the whole rewrite                                      |
| Overlapping objects                                                                           | Listed only, with their pages, for a person to look at                   |
| Drawings no page uses, thumbnails, private data of other software, embedded search indexes    | Removed                                                                  |
| Links                                                                                         | Listed; removed where ticked                                             |
| Other data LiveDoc does not know                                                              | Removed                                                                  |
| Accessibility text that repeats hidden words                                                  | Named, and kept                                                          |
| Pages that could not be read to the end                                                       | Named, and kept as they are                                              |

- **Everything the file leads to is either seen or used by a reader, or it is a row's.** The search walks all of it
  against a list of what a reader needs, never against a list of what is known to hide; what the list does not name is
  a row of its own, "Other data LiveDoc does not know", ticked.
- **Nothing is left behind.** Pressing Remove, and applying redactions with hidden information removed too, writes
  the file whole, also where no row found anything: a header, the objects the file leads to, their table and its
  trailer, and no byte before, between or after them.
- **What cannot be taken away is said**, and never counted as gone. A file that, searched again once it is written,
  still holds something of a row ticked is not kept.
- Removing follows the rules of [What applying removes](#what-applying-removes): a rewrite, the stored file
  replaced, earlier files purged, said first.
- Accessibility content (the structure tree, alternative text) is never removed `(default)`, but the tags of the marks
  and links [taken out of the file](files-print-and-sync.md#taken-out-of-the-file); where it says hidden words again,
  the search names it.

### Its dialog

- The item bakes everything made here and the engine searches the bake; the dialog "Remove hidden information"
  says "Looking for hidden information…" meanwhile `(default)`.
- A row a kind of the table, in its order: a tick, the kind, how many were found ("3 found"), and what removing does
  under it. A row that found nothing says "None found", its tick off and dimmed; where a page could not be read to
  the end it says "None found on the pages that could be read" `(default)`.
- Accessibility text that repeats hidden words, and Pages that could not be read to the end, are rows only where there
  are any, before the others and with no tick `(default)`.
- Rows bound to pages say where, "On pages 1, 3 and 4", at most `PDF_HIDDEN_PAGES_LISTED` pages and then "and 6
  more" `(default)`.
- Every row that found something starts ticked, but Links, and recognised text, which start off; Overlapping objects
  has no tick; Content of earlier saves is always removed, its tick on and dimmed, and says so whatever was found
  `(default)`.
- Marks and comments has a choice under it, **Remove** (the default) or **Flatten**; Metadata has **Keep the title**,
  ticked `(default)`.
- Before the buttons, the consequences: "What is ticked is removed from this PDF for good. The earlier file, its
  versions and its history are deleted, for everyone. This can't be undone." and "Copies made before now, and files
  already downloaded or synced, still hold the removed content." The primary is **Remove**, there whatever
  is ticked, for it always writes the file whole; focus starts on **Cancel** `(default)`.
- Done, the stored file is replaced, reason `hidden-removed`; Marks and comments removed takes this document's
  comment threads with them, flattened keeps them, as Flattening does.

### What each row reads and removes

`(default)` as the engine counts and removes them:

- **Metadata**: each entry of the information dictionary that holds something; the metadata and the date of change of
  the file or any part of it (a page, a form, a picture, a font); article threads; who made a layer and whom it is
  for; the file and program a form came from; and each photograph (a JPEG) that says something beside its picture
  (Exif, XMP, a comment, a small picture of itself) or has more behind its end. Removed: the information dictionary
  emptied but its title where kept, the rest taken away; the photograph's own bytes and its colour profile stay.
- **Marks and comments**: every annotation but fields, links and the pop-ups of the marks counted. Removed, or drawn
  into the page as Flattening draws them. How a mark or a field looks is its own row's, and not searched for text.
- **Field values**: each field holding a value, and the form's XFA data. Removed: every value emptied, its
  appearance drawn again empty, and the XFA taken away.
- **Embedded files**: each file of the embedded files' tree, each pinned file, the files associated with the
  document or any part of it (a page, a form, a picture, a structure element), and the settings of a portfolio. Removed,
  pinned files with their marks.
- **Scripts and actions**: every script (the document's, on opening, on a page, in a mark, a link or a field) and
  every action LiveDoc never performs ([Security](security.md#links-and-actions)). Removed; a link or bookmark whose
  only action goes is left with none.
- **Hidden PDF layers**: each layer off in the file's default view or off on a screen by its own usage, and each
  membership of layers (by its policy, or its visibility expression where it has one) that leaves what it marks off,
  wherever a page, a form or a pattern names it. Removed: what each draws, then every layer's marking, so the shown
  layers' content is the page's own. A picture or form whose own dictionary names a layer off is drawn empty where it
  is drawn; a mark in one is removed, before marks are flattened.
- **Hidden text**: text a reader cannot see, whatever hides it ([What shows](#what-shows)); drawn invisible (render
  mode 3); less than `PDF_HIDDEN_TEXT_POINTS` high; or wholly cut away or off the crop box. Of a text only part of
  which shows, the letters that do not. Invisible text on a page that is one picture is recognised text, its own row.
  Removed: the text, or those letters; the letters that stay stand where they stood. What the page's content says to
  be read in place of a text taken goes with it.
- **Cropped-off content**: objects wholly outside the crop box, or that their clip leaves nothing of; pictures that do
  not show; and each picture that shows only in part. Removed: the objects, and the part of the picture that does not
  show ([Cutting a picture to what shows](#cutting-a-picture-to-what-shows)).
- **Content of earlier saves**: each incremental update after the first save, objects nothing leads to, what only a
  way back leads to (a page taken out that a bookmark or a tag still names), bytes before the file starts and after it
  ends, and comments in the page code. Always removed. Comments in functions and character maps go too, uncounted.
- **Overlapping objects**: text that shows, some of it under a picture or a filled shape drawn after it, no letter
  wholly; and text and pictures this reader draws nothing of though nothing hides them, which another may show.
  Listed only.
- **Drawings no page uses, and private data**: what a list of resources names and no content draws with; page
  thumbnails; alternate pictures; other programs' private entries (page pieces, web capture, a field's name for
  export, a page's or a picture's identifiers); and a structure element's user properties. Removed.
- **Links**: each link annotation. Removed where ticked.
- **Other data**: each entry of a dictionary, and in the page code each operator, operand and entry of marked content,
  that is neither the standard's, as far as a reader needs it, nor LiveDoc's own. Removed.
- **Accessibility text that repeats hidden words**: alternative text, replacement text, expansions, a structure
  element's title and a link's description that say a hidden text again, compared as
  [names are](#names-that-repeat-the-words). Kept.
- **Pages that could not be read to the end**: a page the reader does not load, or whose content it and the writer
  read differently, or that draws more than `PDF_HIDDEN_OBJECTS_MAX` objects. Nothing its content draws is removed,
  nor anything of a form it shares. Applying redactions with hidden information removed too is refused then, for no
  list is shown there.
- Each object is counted under the first row of the table it is, so no object is counted twice.
- An object is taken out by the operators that draw it, in the page's own content or in a form's; all else of the
  content stays byte for byte. A page that would then no longer look as it did is not written: hidden words that clip
  what follows them, say, where they hide some of it.

### What shows

`(default)`, for text and pictures alike:

- **The page is drawn with a text and without it**, by LiveDoc's own reader: a text whose absence changes no pixel by
  more than `PDF_HIDDEN_CHANNEL_SLACK` is not seen. So it is told of any colour on that colour, of transparency, of a
  soft mask, and of whatever lies over it, without a rule for each.
- One that seems not to show is drawn again close by, its short side at least `PDF_HIDDEN_CLOSE_PIXELS` across, before
  it is said to be hidden: what a person sees by zooming in shows.
- Of two that hide each other, one stays: all that is taken is left out together, and the page must still look the same.
- **Forms are looked into**, as deep as they nest, with the matrix, the clip and the graphics state they are drawn in.
- What one form draws is hidden only where it is hidden at every place the form is drawn.
- **Patterns, soft masks and the glyphs of drawn fonts** are looked at by themselves, on no paper: white in them is not
  hidden.
- Pages are looked at without their marks and fields.

### Cutting a picture to what shows

A picture may show in part only: a page cropped over a scan, a picture cropped where it stands. The rest of it is
still in the file, so removing cropped-off content takes that out too (Webber, 2026-12-22).

- **What shows** of a picture is the rectangle of it within the crop box and its own clip, widened by
  `PDF_PICTURE_CUT_MARGIN_PX` of its pixels, over every place the pages and their forms draw it `(default)`. A picture a
  mark or a pattern draws too is left whole: it shows there.
- **Every pixel outside goes**, from the picture's own bytes, its soft mask and its stencil mask alike. Each takes the
  colour of the nearest pixel kept, so the edge looks as it did and nothing tells what stood there `(default)`.
- The picture's size in pixels and its place on the page stay, so no page's content is written again for it.
- **How it is written**: a picture held as plain samples (packed without loss, or not at all) keeps its colour space,
  its bits and every shown pixel exactly. Any other is decoded: a JPEG or JPEG 2000 is written as a JPEG at
  `PDF_PICTURE_CUT_JPEG_QUALITY` where the runtime can make one, black and white stays black and white, and the rest is
  written without loss `(default)`.
- **A picture held in the page's own content** (an inline image) is first made an object of the file's, its page's
  content written again for it.
- **The file cut is read again**: a picture found to hold more than shows stops the removal.
- **A picture cut says so**: its `LDCut` entry names the box of it kept, so a later search passes it over until less of
  it shows `(default)`.
- **A picture that cannot be cut stops the removal**: one the engine cannot decode, over `PDF_PICTURE_CUT_MAX_PIXELS`,
  held in a form's own content, or a decoded one seen through by a colour or by an alpha of its own. Nothing is written, the
  file is as it was, and the person may untick the row `(default)`: a file is never said to be rid of what it still
  holds.

## Protection

Fork F9 (Webber, 2026-12-23). A PDF's protection is its **open password** and its **permissions password**
([Opening](opening.md#passwords) says how a protected file is read).

- **Tools > Protect > Set passwords and permissions** opens the dialog "Passwords and permissions" `(default)`:

| Setting                       | Choices                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| **Open password**             | Off, or a password asked of everyone who opens the file                                            |
| **Permissions password**      | Off, or a password that guards the permissions below; it must differ from the open password        |
| **Printing**                  | Allowed; low resolution only; not allowed                                                          |
| **Changes**                   | Any; marks, filling and signing; filling and signing; inserting, deleting and rotating pages; none |
| **Copying text and pictures** | Allowed; not allowed (text for screen readers stays allowed, always)                               |
| **What is encrypted**         | Everything; everything but the metadata (so search engines read the title)                         |

### The dialog

- Two ticks, **Ask for a password to open** and **Limit printing, changes and copying** `(default)`. Each, ticked,
  shows its password field and a **Confirm** field below it; the second also shows Printing, Changes and Copying.
- **What is encrypted** shows once either tick is on; it starts at Everything.
- On a file with no protection both ticks start off and the permissions start at Allowed, Any and Allowed.
- On a protected file the dialog is **Change** `(default)`: the first tick starts on where the file asks a
  password to open it, the second where it limits anything, the permissions as the file asks them, and What is
  encrypted as the file does. Every password field starts empty: a tick left on asks its password again, since
  LiveDoc keeps no password to write back.
- **Protect** (the primary; **Save** on a protected file) is dimmed until a tick is on and every password it shows is
  typed and confirmed `(default)`.
- Without a permissions password the open password guards the permissions, as the standard has it: nothing is
  limited, and the open password changes and removes the protection.
- Each permission maps to the standard's bits `(default)`, accessibility (bit 10) always set:

| Choice                                    | Bits set       |
| ----------------------------------------- | -------------- |
| Printing: Allowed                         | 3 and 12       |
| Printing: low resolution only             | 3              |
| Changes: Any                              | 4, 6, 9 and 11 |
| Changes: marks, filling and signing       | 6 and 9        |
| Changes: filling and signing              | 9              |
| Changes: inserting, deleting and rotating | 11             |
| Copying: Allowed                          | 5              |

- The file's own permissions read back to the dialog's choices by the same table; a set of bits it does not name
  shows the nearest choice that allows no more `(default)`.

### Passwords

- **A strength meter** and a second entry guard each password. The meter is reckoned in the browser from the
  password's length and the kinds of characters it uses (lower case, upper case, digits, others), as bits: under 40
  is **Weak**, under 60 **Fair**, under 80 **Good**, else **Strong** `(default)`. It says its word beside its bar; a
  weak password is allowed, as Acrobat allows one.
- LiveDoc says plainly, under the open password: "If you forget this password, the PDF can't be opened. LiveDoc can't
  recover it."
- A password longer than `PDF_PASSWORD_MAX_BYTES` in UTF-8 is refused under its field.
- **Passwords are the person's.** They are typed into the dialog, handed to the engine's worker, used to encrypt
  there, and never stored, logged or sent to LiveDoc's servers; the protected bytes are what is stored.
- **The permissions are a request**, and the dialog says so under the second tick: "Other programs may ignore these
  limits. To keep people from reading a PDF, use an open password."

### Writing it

- **Encryption is AES-256** always (the standard's revision 6); older, weaker ciphers are read and never written.
- AES-256 asks PDF 1.7 with Adobe's extension level 8, or PDF 2.0: a file below 1.7 is raised to 1.7 with that
  extension, as Acrobat writes it `(default)`. The dialog says so: "Encrypted with AES-256. Acrobat X and later,
  and every current browser, open it."
- **Everything but the metadata** leaves the XMP metadata stream readable (`EncryptMetadata` false).
- **Encrypting embedded files alone** is left out (Webber, 2026-12-22): the pages would stay readable by anyone.
- **Applying protection** bakes the document, rewrites the bake whole, protected, and replaces the stored file
  ([Saving](saving.md#when-the-stored-file-is-replaced)), reason `protected`; on a signed file Editing's question
  comes first ([Signing](signing.md#changes-after-a-signature)), since the rewrite ends its signatures.
- Everyone on the document is asked for the open password from then on. **The person who set it is not**: their
  browser hands it to the engine that opens the new file, once, and keeps it nowhere else `(default)`.
- LiveDoc's servers never draw or search a protected file
  ([Live editing and storage](live-editing-and-storage.md#what-the-servers-make)); a thumbnail a browser sent for
  the earlier file is dropped when the stored file becomes protected, so a list shows the lock `(default)`.
- **Earlier, unprotected stored files are purged** `(default)`: the room purges every previous version of the tab
  with the replacement ([What applying removes](#what-applying-removes)), and the dialog says so first: "Earlier
  versions of this PDF, which anyone on it could read, are deleted."

### Changing and removing it

- Changing or removing protection asks the permissions password where this person opened the file without it: the
  dialog "Permissions password" of [Opening](opening.md#passwords) opens first, and the tool's own once it is given.
  This person may change and remove it with owner access (the permissions password given), or with the open
  password where the file limits nothing `(default)`: a file that asks nothing has no permissions to guard.
- **Change** rewrites the file with the settings now chosen and replaces the stored file, reason `protected`.
- **Remove protection** (Tools > Protect; dimmed with "This PDF isn't protected." on a file that is not) asks
  "Remove this PDF's protection? Anyone with it can open, print, change and copy it.", **Remove** and **Cancel**
  (the default), then rewrites the file unprotected and replaces the stored file, reason `unprotected`
  `(default)`. Its earlier files are kept, as any replacement's are.
- Certificates as recipients (encrypting to people's certificates), security policies and rights servers are left
  out; a file encrypted that way is refused by name ([Opening](opening.md#refusals); F14, ruled).
- Sharing in LiveDoc is not protection: who may open a document here is its share roles
  ([PDF document](pdf-document.md#share-roles)).

## Limits

| Constant                                | Value      | Why                                                                                           |
| --------------------------------------- | ---------- | --------------------------------------------------------------------------------------------- |
| `PDF_PASSWORD_MAX_BYTES`                | 127        | The standard's own limit for a revision 6 password, in UTF-8                                  |
| `PDF_HIDDEN_PAGES_LISTED`               | 10         | `(default)` Pages a row of Remove hidden information names                                    |
| `PDF_HIDDEN_CHANNEL_SLACK`              | 5          | `(default)` Of 255 in each channel, what a page may change by without a text that is not seen |
| `PDF_HIDDEN_TEXT_POINTS`                | 0.5        | `(default)` Points: text less high is of next to no size                                      |
| `PDF_HIDDEN_CLOSE_PIXELS`               | 24         | `(default)` The short side a text or picture that seems not to show is drawn again at         |
| `PDF_HIDDEN_OBJECTS_MAX`                | 200,000    | `(default)` Objects a page is read for, its forms' wherever they are drawn                    |
| `PDF_PICTURE_CUT_MARGIN_PX`             | 1          | `(default)` A picture's own pixels kept past what shows, for its smoothing                    |
| `PDF_PICTURE_CUT_JPEG_QUALITY`          | 95         | `(default)` Of 100: a photograph cut is written once more, unseen                             |
| `PDF_PICTURE_CUT_MAX_PIXELS`            | 67,108,864 | `(default)` 2^26: an A4 sheet scanned at 800 dpi; 256 MB decoded                              |
| `PDF_REDACTION_FIND_MAX`                | 5,000      | `(default)` Results one Find text to redact lists; more asks to narrow                        |
| `PDF_REDACTION_CODES_MAX`               | 500        | `(default)` Codes in one set                                                                  |
| `PDF_REDACTION_CODE_SETS_MAX`           | 100        | `(default)` Sets one owner keeps                                                              |
| `PDF_REDACTION_CODE_SET_NAME_MAX_CHARS` | 80         | `(default)` A set's name                                                                      |
| `PDF_REDACTION_CODE_MAX_CHARS`          | 60         | `(default)` A code's words                                                                    |
| `PDF_REDACTION_CODE_MEANING_MAX_CHARS`  | 500        | `(default)` A code's meaning                                                                  |
| `PDF_OVERLAY_TEXT_MAX_CHARS`            | 200        | `(default)` A redaction's overlay text                                                        |
| `PDF_REDACTION_OUTLINE_PT`              | 1.5        | `(default)` A redaction mark's outline, in points                                             |
| `PDF_REDACTION_OVERLAY_SIZE_PT`         | 10         | `(default)` A redaction's overlay words until chosen, in points                               |
| `PDF_REDACTION_PHRASE_MIN_CHARS`        | 3          | `(default)` The shortest text under a mark taken out of names too                             |
| `PDF_REDACTION_NAME_INSIDE_MIN_CHARS`   | 6          | `(default)` The shortest taken out of the middle of a word                                    |
| `PDF_REDACTION_PHRASE_LINES`            | 3          | `(default)` The most lines of a mark each compared alone                                      |
| `PDF_REDACTION_PLACE_ABOVE_PT`          | 24         | `(default)` How far above a mark a bookmark's place is still at it                            |
| `PDF_REDACTION_STROKE_SLACK_PT`         | 1          | `(default)` A line's width under a mark it runs beside before it is cut                       |
| `PDF_REDACTION_CHECK_SLACK_PT`          | 0.05       | `(default)` How far within a mark the check looks: a file's rounding                          |
| `PDF_REDACTION_TILES_MAX`               | 64         | `(default)` A pattern's repeats under marks; with more its cell goes whole                    |
| `PDF_REDACTION_DRAWINGS_MAX`            | 20,000     | `(default)` Forms, patterns, masks and glyphs read for one file                               |

## Share roles

| Role            | May                                                                                     |
| --------------- | --------------------------------------------------------------------------------------- |
| **Editor**      | Mark and apply redactions, remove hidden information, set, change and remove protection |
| **Participant** | See redaction marks; nothing more. Marking for redaction is not a Reviewing tool        |
| **Viewer**      | See redaction marks                                                                     |

## Keyboard and accessibility

- Text is marked for redaction from a keyboard selection; areas by a rectangle placed at the caret and sized by
  keys; every mark is a row in the Redactions list, with its text read out.
- The Apply dialog's consequences are its text, read in full before its buttons; the default button is **Cancel**.
- A redacted area in the file is announced as "Redacted" where the file is tagged.

## Telemetry and observability

- `Pdf · Added · RedactionMark.<Text|Area|Page|Found>`, `Pdf · Changed · RedactionsApplied`,
  `Pdf · Changed · HiddenInformationRemoved`, `Pdf · Changed · Protection.<Set|Changed|Removed>`. Never a password, a
  pattern, a code or any removed text.
- Fingerprints: `[pdf] redactions applied=<n> widened=<n> names=<n> pages=<n>`,
  `[pdf] redactions-failed why=<none|unreadable|unwritten|content-left|too-much|drawing-lost>`, `[pdf] redactions-refused why=<name>`,
  `[pdf] redactions-copied applied=<n> hidden=<bool>`, `[pdf] redaction-verified text-left=<0|n>` (a non-zero count
  fails the apply and nothing is stored), `[pdf] redactions-cut <kind>=<n>`, `[pdf] redaction-left <kind>=<n>` (fails it too), `[pdf] hidden-found kinds=<n>`, `[pdf] hidden-removed kinds=<n>`,
  `[pdf] pictures-cut count=<n>`, `[pdf] picture-cut-failed why=<unread|undecoded|too-large|see-through|unwritten>`,
  `[pdf] hidden-failed why=<name>`, `[pdf] hidden-left kinds=<names>` (rows still found in the file written, which is
  not kept), `[pdf] hidden-unlike glyphs=<bool>` (a page looked different without what was taken), `[pdf] hidden-refused name=<name>`, `[pdf] purged files=<n> versions=<n>`,
  `[pdf] protection set open=<bool> permissions=<bool>`, `[pdf] protection removed`,
  `[pdf] protection-failed why=<name>`, `[pdf] protection-refused name=<name>`, `[pdf] password-handed` (the setter's
  engine opened the new file with the password handed), `[pdf] purge-failed`. No log carries what was removed, nor a
  password.

## Errors

| When                                                                                                                   | A person sees                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Verification finds removed text still in the file                                                                      | "The redactions couldn't be applied safely. Nothing was changed." Nothing is stored                                                                                                                                                                    |
| A page would lose something that stands beside what is taken                                                           | "The redactions couldn't be applied. Nothing was changed." Nothing is stored                                                                                                                                                                           |
| A cropped picture cannot be cut to what shows                                                                          | "A cropped picture couldn't be cut to what shows, so nothing was removed. Untick cropped-off content to remove the rest."; as redactions are applied, "… so nothing was changed. Untick Also remove hidden information to apply the redactions alone." |
| The file written still holds something ticked                                                                          | "Some hidden information couldn't be removed, so nothing was changed. Untick hidden text and other data to remove the rest."                                                                                                                           |
| Redactions are applied with hidden information removed too, and a page cannot be read to the end, or something is left | "Not all hidden information could be found and removed, so nothing was changed. Untick Also remove hidden information to apply the redactions alone."                                                                                                  |
| Someone has unconfirmed changes                                                                                        | "Wait until everyone's changes are saved, then apply."                                                                                                                                                                                                 |
| The two passwords are the same                                                                                         | "Use a different password for permissions."                                                                                                                                                                                                            |
| The passwords do not match                                                                                             | "The passwords don't match."                                                                                                                                                                                                                           |
| The permissions password is wrong                                                                                      | "That password doesn't change this PDF's protection."                                                                                                                                                                                                  |
| A password is longer than `PDF_PASSWORD_MAX_BYTES`                                                                     | "This password is too long."                                                                                                                                                                                                                           |
| The document changed while it was being protected                                                                      | "This PDF changed while it was being protected. Try again."                                                                                                                                                                                            |
| A branch holds the earlier file                                                                                        | "2 branches still hold the content you are removing." **Delete them and apply**                                                                                                                                                                        |
