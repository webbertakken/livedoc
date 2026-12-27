# Files, print and sync

**Status: built.** Built: every way in of [Opening](#opening) but the Drive mirror; File > Download's every item (PDF; PDF, flattened; PDF without comments; PDF, pages…;
Pages as pictures…; Text; Field data; the comments summary); Print with or without a comments summary.
A file sent to LiveDoc is sent before the document opens.
Built of [Other kinds meeting a PDF](#other-kinds-meeting-a-pdf): Keep a PDF copy in LiveDoc, a tab's Export > PDF,
the one writer with a guard that finds a second, and Open as a text document.
Repository sync is built as [Repository sync](#repository-sync) says, its bake on the person's machine.
Built: File > Replace file, as [Replacing](#replacing) says.
Later: the Drive mirror for PDFs, with the text documents' and the spreadsheets' (Webber, 2026-12-22).

How a PDF arrives as a [PDF document](pdf-document.md), how it leaves by Download and print, how a repository
link and the Drive mirror keep it as a file, and how the other kinds meet it. Every file that leaves is a bake
([Saving](saving.md)); a PDF nobody changed leaves as its stored file, byte for byte.

## Opening

A file whose bytes are a PDF ([What becomes a PDF document](pdf-document.md#what-becomes-a-pdf-document)) arrives by:

| Way                                          | Result                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A drop of files on the Explorer              | A PDF document in the folder dropped on, or the folder in view; several files make several documents    |
| A paste of files on the Explorer             | As a drop on the folder in view ([Pasting files][paste-files])                                          |
| The Explorer's New > PDF document, or Import | The file chooser; the same result                                                                       |
| A drop or a paste on an open canvas document | A PDF tab joins it, for whoever may add tabs `(default)`; a toast names it with **Open** ([Canvas][cv]) |
| A drop on a PDF document's pages             | Asked: **Open as a new document**, or (Editing) **Insert its pages here**                               |
| File > Open in a PDF document or spreadsheet | Its chooser takes `.pdf`; the PDF opens as a new PDF document, in this browser tab `(default)`          |
| File > Open in a text document               | The PDF is imported as a text document, a copy ([Files and print][text-open]) (Webber, 2026-12-21)      |
| A repository sync                            | A `.pdf` file is adopted as a PDF document ([Repository sync](#repository-sync))                        |
| The Drive mirror                             | A PDF in the mirrored folder is adopted as a PDF document ([The Drive mirror](#the-drive-mirror))       |
| An agent                                     | `pdf.import` with bytes ([Agents](agents.md))                                                           |

- **Where it is kept is where a new document is** `(default)`
  ([Save Locations](../006-document/save-locations.md#the-default-depends-on-who-is-creating)): LiveDoc for a
  signed-in person, for anyone on a guest-only deployment, and for a drop on a folder or a team's place; **This
  Browser** for a guest where sign-in is offered, whose file is kept in this browser and sent nowhere
  ([Live editing and storage](live-editing-and-storage.md#this-browser)). One taken inside an open document follows
  [What is made from a document](../006-document/offline-mode.md#what-is-made-from-a-document).
  - A browser that will not keep the file says so by name and makes nothing
    ([Errors in This Browser](live-editing-and-storage.md#errors-in-this-browser)).
- **The pages show before the upload ends**: the browser hashes the file, opens it from its local bytes, and sends it
  to the [blob store](../006-document/blob-store.md) meanwhile; the save status reads "Uploading 42%". Changes made
  meanwhile are live changes, sent once the stored file is confirmed.
- A file already held for that owner is not sent again.
- A drop where no file storage exists, or of a file too large, is answered by its
  [refusal](opening.md#refusals) at once, before any byte travels, and nothing is made. Whether file storage exists
  is asked of the host before the file is read
  ([Without object storage](../006-document/blob-store.md#without-object-storage)).
- A person who may not add a document where they dropped is told so; the drop is never taken silently by the browser
  (which would replace LiveDoc with the browser's own viewer).
- A drop on the Explorer is the Explorer's own ([Files dropped from the computer][drop]): each PDF becomes a document
  where it was dropped, with its progress in the upload list; nothing opens, and the new documents are selected.
  Several files, a drop in the page's first moments and a drop of too many are handled there.

[drop]: ../013-workspace/explorer-file-drop.md
[cv]: #on-an-open-canvas-document
[text-open]: ../034-text-documents/files-and-print.md#opening
[paste-files]: ../013-workspace/explorer-file-drop.md#pasting-files

### From an open PDF document

- **File > Open** is the shell's Open a file dialog: the person's documents on its LiveDoc tab, and Upload, which
  takes a `.pdf` chosen or dropped; a file of another type is refused in the dialog's words.
- A PDF taken there becomes a new PDF document filed beside this one, kept where this one is (This Browser for a
  document kept there), and opens in its place, as a text document's File > Open opens what it makes `(default)`.
  A refusal says its [Opening](#opening) copy and the document stays open.
- **A PDF dropped on the pages** asks, in a dialog named for the file: **Open as a new document** (chosen as it
  opens), or, for whoever may insert pages there (an Editor in Editing), **Insert its pages here**
  `(default)`. Insert opens Pages > Insert's From a PDF… with the file read, beside the page dropped on.
- Of several files dropped, the first PDF is taken; a drop holding no PDF is left to what else takes it (a picture
  is Editing's own, [Objects](objects.md)), and never to the browser, which would leave LiveDoc `(default)`.
- Counted `Pdf · Imported · Open` and `Pdf · Imported · PagesDrop`; logged `[pdf] pages-drop page=<n>` for a PDF
  dropped and `[pdf] opened-from way=<open|drop> ok=<bool>`.

### On an open canvas document

- **A PDF dropped or pasted on a canvas tab** joins the document as a PDF tab, as the add menu's PDF from a file
  adds one ([A PDF tab from a file](pdf-document.md#a-pdf-tab-from-a-file)): stored first, then the tab after the
  others, named as the file is. A slow one and a refusal are said in the same words.
- **It lands without being selected** (Webber, 2026-12-21): the canvas stays in view, and a toast names it,
  "“Report” was added as a PDF tab.", with **Open**, which selects the tab.
- A drop takes the first file, as every drop on the canvas does; a paste takes the first PDF when the clipboard holds
  no picture (a picture pastes as a picture). A file named or typed as a PDF goes this way; one whose bytes are no
  PDF is refused in [Opening](#opening)'s words.
- **Who**: an Editor whose link reaches the whole document. On a link to one tab the drop or paste adds nothing and
  says "This link can't add tabs." `(default)`. A Participant's or a Viewer's canvas takes no files.
- **Where**: a document stored on LiveDoc, as the add menu offers it. In a document kept in This Browser the drop or
  paste adds nothing and says "A PDF tab needs a document stored on LiveDoc." `(default)`.
- Counted `Tab · Created · Pdf` and `Pdf · Imported · <Drop|Paste>`; logged `[pdf] tab-refused why=<link|browser>`
  for an arrival not taken.

## Downloading

File > Download, the Explorer's row menu and an agent's `pdf.download`:

| As                       | Is                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| **PDF**                  | The bake: every live change in the file, recognised text where asked. Unchanged, the stored file   |
| **PDF, flattened**       | The bake with marks and fields written into the page content, a copy; the document is unchanged    |
| **PDF without comments** | The bake without its comments and who made them; marks stay, as they are drawn                     |
| **PDF, pages…**          | A page range ("1-3, 8") of the bake, as a new PDF                                                  |
| **Pages as pictures…**   | PNG or JPEG, one a page or the pages chosen, at 72 to 600 dpi, zipped when more than one           |
| **Text**                 | The text by page as `.txt`, in reading order                                                       |
| **Field data**           | The field values as FDF or XFDF ([Fields](fields.md#field-data))                                   |
| **Comments summary**     | The threads by page, two items: Comments summary as PDF, as text ([Comments](comments.md#summary)) |

- The file is named as the document is, with `.pdf`.
- A download is made in the browser that asks for it, from the stored file it already holds; a large one shows
  "Preparing the PDF…" with a progress bar and **Cancel**.
- Dark pages never reaches a download ([Dark pages](dark-pages.md)).
- A protected PDF is downloaded protected as it was; **Remove protection** is an Editor's document tool.
- Downloading, printing, making a copy and copying are open to every level unless the document's sharing turns
  copying out off for Viewers and Participants, when the controls are not drawn
  ([Copy out](../013-workspace/copy-out.md)).
  That setting is no lock.
- Other formats (Word, Excel, PowerPoint, HTML, RTF) are not written from a PDF document; **Open as a text
  document** is the way to an editable office file ([Other kinds meeting a PDF](#other-kinds-meeting-a-pdf)).
- Every download is logged `[pdf] download as=<as> ms=<n>`, `as` one of `pdf`, `flattened`, `without-comments`,
  `pages`, `pictures`, `text`; one that cannot be made, `[pdf] download failed`, and says
  [Errors](#errors)' copy.

### PDF without comments

- The bake, then a copy of it with the comments taken out `(default)`: LiveDoc's threads and the file's own alike.
- What leaves whole: every note (`Text`), every recorded comment (`Sound`), every reply and state reply (an annotation
  answering another, `IRT`), every pop-up (`Popup`), and every mark the file still holds and no page lists, which is one
  deleted before `(default)`.
- What stays: every other mark, as it is drawn and where it is.
- A mark that stays keeps its look alone `(default)`: its box, shape, colours, drawing, style, group and name (`NM`).
- Everything else it holds is its comment's or another program's, and leaves: its words (`Contents`), its rich text,
  who made it (`T`), its subject (`Subj`), its dates, its link to its pop-up, LiveDoc's private entry
  ([Comments](comments.md#in-the-file)) and any entry the standard does not draw by `(default)`.
- A mark whose words are its look keeps them, and still loses who made it: a Text box (`FreeText`) and a line showing
  its caption (`Cap`) `(default)`.
- A pinned file stays with its file; the file's description goes where it repeats the comment `(default)`.
- Links, fields, signatures' widgets and redactions stay.
- A tagged file stays tagged: the tag of a mark that stays says what kind of mark it is in place of its words
  `(default)`, as PDF/UA asks a mark to be described; one that also holds the marked text gets a tag of its own for it.
- What leaves is [taken out of the file](#taken-out-of-the-file), not off its page alone.
- It asks about recognised text as **PDF** does ([Scans](scans.md#writing-it-into-the-file)).
- The copy is written whole, so a signature the file carried no longer verifies in it `(default)`; the document is
  unchanged.
- Logged `[pdf] comments-left-out notes=<n> replies=<n> words=<n>`: the notes and replies taken out, and the marks
  whose comment was.

### Taken out of the file

- One way out for every annotation that is to be gone: PDF without comments, Flattening
  ([Document tools](document-tools.md#flattening)), redactions and Remove hidden information
  ([Redaction and protection](redaction-and-protection.md)).
- A PDF is written with all it still leads to, so an annotation taken off its page alone stays in the bytes wherever
  something else names it.
- So it leaves with its pop-up and the replies to it, and everything that names it lets go of it: the structure tree
  with its parent and identifier trees, a mark grouped with it, the form, an article, a private entry.
- An action that showed or hid it stays, with what follows it, and shows nothing `(default)`.
- The tag of an annotation goes with it, its alternative text, actual text, expansion and title too.
- A tag that holds something else stays, and loses those words where a mark was taken from it; a link's or a field's
  tag keeps them, since they speak for the text it stood on `(default)`.
- A table's cell, a list item's label and body, and the document's own tag stay though nothing is left in them, so the
  table and the list stay whole `(default)`.
- The tags around it lose the comment's words where they repeat them, as names lose a redaction's
  ([Redaction and protection](redaction-and-protection.md)) `(default)`.
- Such a copy is always written whole, so no earlier save stays in it.
- **PDF without comments** and **Flattening** read the file they wrote again and look through its every text for the
  words of each comment taken out.
- A copy that says one more often than its bookmarks, fields and other texts said it by themselves is not handed over:
  "A comment couldn't be taken out of this PDF, so it wasn't written. Your changes are safe." `(default)`
- That refusal is logged `[pdf] comments-left of=<without-comments|flatten|hidden>`.

### PDF, pages

- **PDF, pages…** opens a dialog: **Pages**, as Print's (All, Current page, Pages "1-3, 8"), and, where pages
  hold recognised words, **Include recognised text**, unticked; **Download** makes it, Escape closes it.
- The pages chosen of the bake, kept as an extracted document is
  ([Organising pages](organising-pages.md#deleting-extracting-and-replacing)): the other pages leave as a delete
  takes them, with what only they reach; each page keeps its label.
- A range that is none says Print's "Pages like 1-3, 8, from 1 to <n>." under the field and downloads nothing.

### Pages as pictures

- **Pages as pictures…** opens a dialog: **Pages**, as Print's; **Format**, PNG (default) or JPEG; **Resolution**,
  a number of dots an inch from 72 to `PDF_PICTURE_MAX_DPI`, `PDF_PICTURE_DPI` when it opens `(default)`.
- Each page is drawn as it shows on light paper: the file's pages as they stand, with every live mark over them, as
  Print draws a page as a picture; nothing of Dark pages, a selection or presence `(default)`.
- A page whose picture would pass `PDF_PICTURE_MAX_PIXELS` is drawn smaller to fit, its shape kept `(default)`.
- A JPEG is drawn on white at quality `PDF_PICTURE_JPEG_QUALITY` `(default)`.
- One page is one file, `<name>.png`; several are one `<name>.zip` of `<name> page <n>.png`, by the page's
  number in the document `(default)`.
- A resolution outside 72 to `PDF_PICTURE_MAX_DPI`, or no number, says "From 72 to 600 dots an inch." under the
  field and downloads nothing.

### Text

- The text of every page as it stands, as Find and copying read it: a scanned page's text is its recognised words
  ([Scans](scans.md#what-recognition-gives)); in the order the page's text is read `(default)`.
- Each page starts with a line `Page <n>`, its label in brackets where it has one other than its number
  (`Page 4 (iv)`), then its text, then a blank line; a page with no text says `(No text)` `(default)`.
- A page's lines lose their trailing spaces, and the blank lines at its start and end go `(default)`.
- Written as UTF-8, lines ended by a line feed, named `<name>.txt` `(default)`.

## Printing

- **File > Print** (⌘P) hands the browser the bake itself, so the browser's own print path draws it at the printer's
  resolution, with the browser's dialog for copies, sides, pages a sheet, scale and paper.
- Before it, LiveDoc's own small dialog asks only what the browser cannot know:

| Choice     | Options                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| **Pages**  | All; Current page; Pages ("1-3, 8"); Selected thumbnails                            |
| **Marks**  | Document and marks (default); Document only; Document, marks and a comments summary |
| **Fields** | With their values (default); Blank                                                  |

- **Document, marks and a comments summary** prints the bake and then the comments summary
  ([Comments](comments.md#summary)) of the threads on the pages printed, and, where all are, those whose mark is gone
  `(default)`.
  - Printed as a PDF, the summary's own pages follow the chosen pages in the one file the browser is handed.
  - Printed as pictures, the summary follows them as text on the browser's own paper `(default)`.
  - With no thread on the pages printed, it prints the bake alone.

- The dialog offers what LiveDoc can make now `(default)`: **Selected thumbnails** once thumbnails can be selected,
  the comments summary where the PDF holds a thread, and **Fields** once a PDF's fields are drawn; until then a print
  is with the fields' values, as the bake is.
- **Fields** is offered where the PDF has fields `(default)`. **Blank** prints every field a person may fill emptied,
  as an Editor's Clear all fields empties it ([Fields](fields.md#filling)), and changes nothing in the document; a
  read-only field prints as it holds `(default)`. With **Document only**, Blank empties the stored file's own values.
- Where the pages are drawn as pictures, Blank is not offered and the fields print with their values `(default)`.
- **Pages** takes a range as Download's does: numbers from 1 and runs "1-3", joined by commas, in any order, each
  page once, in the file's order; anything else, or a page past the last, says "Pages like 1-3, 8, from 1 to
  <n>." under the field and prints nothing `(default)`.
- A part that is no number or run of numbers is read as a page's label ("iv"), or a run of two labels ("i-iv"),
  matched as Go to page matches one ([Organising pages](organising-pages.md#page-labels)) `(default)`.
- **Document and marks** prints the bake ([Saving](saving.md)); **Document only** prints the stored file as it
  arrived. Pages other than all are cut from it as a new PDF of those pages alone.
- The browser is handed the file in a frame of its own, out of sight, and asked to print it; the frame goes once the
  print dialog closes, or after `PDF_PRINT_FRAME_MS` `(default)`.
- Where a browser cannot print a PDF it is handed (phones), the chosen pages are drawn at `PDF_PRINT_DPI` into a
  print-only document.
  - Each is drawn as it prints, not as it shows: what a file or a watermark shows only when printing is drawn, and what
    it shows only on screen is not ([Document tools](document-tools.md#a-watermark)) `(default)`.
  - A browser that says it shows no PDF itself (`navigator.pdfViewerEnabled` false) is such a browser `(default)`.
  - A file that allows printing only at low resolution is printed this way too, on every browser.
  - Each page is one picture filling one sheet of its own size; nothing else is in the document.
- Print and ⌘P run Print; with the dialog open, Enter prints and Escape closes it.
- A print that cannot be made says "This PDF couldn't be printed." and leaves the document as it was.
- Logged `[pdf] printed pages=<n> marks=<yes|no|summary> fields=<values|blank> way=<pdf|pictures>`,
  `[pdf] print-failed step=<bake|cut|summary|draw|frame>`,
  `[pdf] print-refused`; counted as `Pdf · Exported · Print`.
- Print is always light paper as the file says. Dark pages, selections, presence and LiveDoc's chrome never print.
- A PDF whose permissions forbid printing dims Print with the reason until the permissions password is given
  ([Opening](opening.md#passwords)): "Print (this PDF asks not to be printed)", and ⌘P says "This PDF asks not to be
  printed." `(default)`.
- Booklets, posters, tiling, colour separations and print production are left out
  ([Parity matrix](parity-matrix.md#left-out)); what the browser's dialog offers (two sides, several pages a sheet)
  is there.

## Replacing

- **File > Replace file** (an Editor's) takes another PDF's bytes as the stored file: bytes arriving from outside
  ([Saving](saving.md#when-the-stored-file-is-replaced)), as `livedoc sync --take file` takes a repository's file.
- In This Browser it is dimmed `(default)`: no version history keeps the earlier file there.
- It opens the computer's file picker for one PDF at once `(default)`; on a signed file Editing's question comes first
  ([Signing](signing.md)). Choosing nothing changes nothing.
- The file is read before anything is replaced, each refusal said in the title row `(default)`:
  - not a PDF, or a PDF the engine cannot read: "Choose a PDF file.";
  - past `FILE_TAB_MAX_BYTES`: Combine files' "<name> is larger than 100 MB, the most LiveDoc holds for one file.";
  - locked by a password `(default)`: "<name> is protected. Choose a PDF without a password."
- **What LiveDoc holds is kept** `(default)`: where the live changes are not empty, the bake of everything made here
  first replaces the stored file, reason `budget`, so LiveDoc's side stays a previous version to restore. The
  live changes are never carried onto the new file (Webber, 2026-12-22): they are in that previous version.
  A bake that cannot be made replaces nothing and says the bake's failure.
- Then the chosen file replaces the stored file, reason `replaced`; the comment threads stay, by their marks' ids, and
  those whose mark the new file lacks are listed under "On deleted content" ([Comments](comments.md)).
- While it runs, the notice bar says "Replacing with <name>…" `(default)`; done, it says "Replaced with <name>. The
  earlier file is in version history." with **Previous versions** and Dismiss `(default)`.
- The room refusing because the document changed meanwhile (`stored_file_changed`, `live_changes_moved`) says
  "This PDF changed while it was being replaced. Try again." `(default)`; any other failure, the bake's failure copy.
- Logged `[pdf] replace-file-kept`, `[pdf] replace-file-stored` and `[pdf] replace-file-refused why=<why>`; counted
  `Pdf · Changed · Replaced.File`.
- Built in `apps/live/lib/pdf-document/pdf-replace-file.ts` and `usePdfReplaceFile.ts`.

## Email

**Email this file is left out** (Webber, 2026-12-22): File has no such item. A person downloads the PDF, or copies a
link from the share dialog, and sends it from their own mail.

## Other kinds meeting a PDF

- **Kept as a PDF document**: a text document's and a spreadsheet's File > **Keep a PDF copy in LiveDoc**, an item
  beside Download so a download gains no step (director, 2026-11-28), and a tab's Export > PDF, whose panel offers
  **Keep a PDF copy in LiveDoc** beside its Download (Webber, 2026-12-21; a canvas has no File menu): the PDF its
  Download as PDF writes becomes a PDF document beside its source, linked back to it in Properties: the file's
  Subject says "Made from ‹name› (‹address›)", the source's name and its address in LiveDoc (default). It is a
  copy: later changes to the source do not reach it. A tab's copy is named as its download is, "‹document› - ‹tab›";
  an exported selection keeps no copy.
- **One writer.** Every kind's Download as PDF, every bake and every Blank PDF are written by the repository's one PDF writer; a
  second PDF writer anywhere in the codebase is a defect, and a test finds one by the words no writer can do
  without.
- **A canvas tab's and a Pages tab's PDF** is a page a picture: the pixels packed without loss, never re-encoded,
  each page the size in points its tab or sheet shows at. The writer loads when a PDF is asked for, never with the
  editor, and refuses by name what is no PDF: no page (`no_pages`), a picture that is not its size
  (`picture_size`), a page past the most a PDF page measures (`page_size`). The file is titled as its tab is named,
  says LiveDoc made it and when, and names no author `(default)`.
- A page of pictures may carry **entries of LiveDoc's own** in its document information: a sent board names its board
  under `LiveDocBoard` ([reMarkable import](../020-import-export/remarkable-import.md#notes-on-a-board)). A name is a
  letter then letters or digits, at most 64, never one the standard owns; a value is at most a property's 2,048
  characters; anything else is refused `info_entry`.
- **A text document's PDF** is its pages as laid out: what the kind drew, handed to the writer as fills, lines,
  pictures, words and links at their places in points. Words are text, each run shaped in its own font, embedded
  once as a subset, and scaled across to the width it was drawn at, so the words stand where the page's stood;
  characters the font lacks are set in the mark faces, in their order. Links lead to the web, mail or a place in the
  pages, any other is left out; the outline is the headings, nested by level; the file is tagged (the kind's
  structure, alt text on pictures, everything else an artifact) and says its language. It refuses no page
  (`no_pages`), a page past the most a PDF page measures (`page_size`), and fonts that cannot be shaped (`face`).
- **Opened as a text document**: File > Open as a text document runs the text document's own import of a PDF (text
  and pictures, reading order guessed) and makes a **copy** as a text document
  ([Files and print](../034-text-documents/files-and-print.md#opening)); the PDF document is unchanged.
  - What is read is the PDF as Download writes it: the bake, every live change in it, recognised words written in
    where pages have them, so a scan comes over as words `(default)`.
  - The copy is named as the PDF document, made in the person's default place, and opens in this browser tab, as a
    text document's File > Open opens what it makes `(default)`. A toast says "Opening a text document copy…" while
    it is read.
  - Anyone who may download may open a copy. A PDF document kept in This Browser makes no copy, which would send its
    words to LiveDoc (Webber, 2026-12-21): it says "A text document copy needs a PDF document stored on LiveDoc.".
  - A refusal of the import (a password, too large, too long) is said in its own words, and a bake that cannot be
    made in Download's; the PDF document stays open.
  - Counted `Pdf · Exported · TextDocument` beside the import's own `Tab · Imported · Pdf`; logged
    `[pdf] opened-as-text ok=<bool> ms=<n>`.
- **Pages from a LiveDoc document**: Editing's Insert pages takes another PDF document's pages, or another kind's
  pages written as PDF first ([Organising pages](organising-pages.md#inserting)).
- **On a canvas**: a link to the PDF document, as to any document. A PDF page as a picture on a canvas is the image
  element's own import.

## Repository sync

A PDF document is a **native file** ([Native files](../027-repositories/native-files.md)): `<name>.pdf`, its bake.
The command line writes and reads it; the api bakes nothing for a sync.

- **Written out**: the bake, deterministic, so a sync at unchanged revisions writes the same bytes; unchanged, the
  stored file itself. The sync record holds the tab's [revision](../006-document/kinds-outside-the-canvas.md#the-revision)
  and the hash of the bytes written. The command line reads the live changes and their revision together
  (`GET …/pdf-documents/:tabId/state`, its `ETag`), the stored file and the pictures the live changes name from the
  document's blobs, and bakes on the person's machine with the room's own bake
  ([Signing](signing.md#the-signed-file-is-checked-by-the-room)), so it writes the bytes a browser writes. An edited
  text box is written by the reader's binary from the command line's own `@embedpdf/pdfium` dependency, the version
  the editor pins, never bundled into the command line ([Editing text](editing-text.md#in-the-file)).
- **The mark faces** a bake sets words in come from LiveDoc's own host: `GET /api/pdf/faces/:key` answers each face
  `MARK_FACE_HASHES` names by its SHA-256, the same files the editor ships, cached for a year as immutable, with no
  sign-in, the same on a self-hosted host, never from a third party; any other key is `404 face_not_found`. The
  command line asks only for those keys, a face the document's blobs hold first, and keeps a face only when its bytes
  hash to its key; a face it cannot get, or that does not match, refuses the bake by name, as the room's does. The api
  logs `[pdf] face-missing key=<8>` for a key the table names but its assets lack, and `[pdf] face-unavailable` on a host
  without them.
- **A PDF the command line cannot bake** `(default)`: a protected one (no password is held), a form that calculates
  or formats the values filled (no reader runs), or one whose marks need a picture the document's blobs do not hold
  or a face the host does not answer. Its file is the stored file, and the line names what it lacks:
  `~ contract.pdf  "Contract" · rev 4→9 · 12 changes in LiveDoc not in this file`. Its record is written as any.
- **Adopted**: a `.pdf` file whose bytes are a PDF, up to `FILE_TAB_MAX_BYTES`, becomes a PDF document: its bytes
  stored for the person syncing, then a document of one PDF tab naming them, in the folder its directories name,
  printing `+ <path>  "<name>" · adopted as a PDF document`. A `.pdf` that is not a PDF is left and counted with the
  other `local-new` files until file documents are built ([Native files](../027-repositories/native-files.md#sync-states)).
- **Folded back**: a `.pdf` changed in the repository is bytes arriving from outside, sent through the same
  replacement as every other trigger ([Replacing the stored file](live-editing-and-storage.md#replacing-the-stored-file)),
  reason `sync`, by `POST /api/documents/:id/pdf-documents/:tabId/stored`.
  - **Only the file changed** (LiveDoc at the recorded revision): the file's bytes become the stored file, the live
    changes they were baked from emptied but for the comment threads, as any replacement leaves them. The line:
    `~ <path>  "<name>" · from the file · rev <a>→<b>`. A file written as the stored file because the command line
    could not bake it is not sent: `? <path>: not sent: 12 changes in LiveDoc are not in this file; kept, never
written over` `(default)`, settled by `--take`.
  - **Both changed**: a conflict, as a file document's is: nothing is sent or written,
    `! <path>: changed here and in LiveDoc; nothing sent or written. Keep one whole: livedoc sync --take file <path>,
or --take livedoc <path>` `(default)`.
  - **`--take file <path>`** `(default)`: LiveDoc's bake first replaces the stored file, so LiveDoc's side stays a
    previous version to restore; then the file's bytes replace it. The live changes are never carried onto the new
    file ([Saving](saving.md#when-the-stored-file-is-replaced)): they are in that previous version. A PDF the command line cannot bake is not taken this way: `? <path>: not sent: …`.
  - **`--take livedoc <path>`** writes LiveDoc's bake over the file.
  - Moved on meanwhile (the room answers `stored_file_changed` or `live_changes_moved`): kept, and judged again at
    the next sync. A file that is not a PDF, or does not open: `? <path>: does not read as a PDF document (not a PDF);
kept, never written over`.
- **Only an Editor** folds a file back: `sync` asks the Editor's level, so a Participant's token is refused
  `level_too_low` before the room reads anything of the file ([Share roles](#share-roles)).
- **Renamed, moved or deleted** in the repository, a `.pdf` moves, renames or trashes its document as a text
  document's file does. A file both moved and changed in one step is not paired with its document `(default)`: a PDF
  is compared by its bytes, never by its text.
- Files over `FILE_TAB_MAX_BYTES` and Git LFS pointer files are left and reported, as for every file.
- The CLI's own log names each step, with the document id: `pdf-baked`, `pdf-bake-refused reason=<…> lacks=<n>`,
  `pdf-stored reason=sync`, `pdf-stored-refused name=<…>`, `pdf-adopted`, `blob-sent`; the api's are
  `[pdf] stored-asked` and `[pdf] stored-refused` ([Replacing the stored file](live-editing-and-storage.md#replacing-the-stored-file)).
- Built in `apps/cli/src/link/native/pdf-adapter.ts` (with `pdf-bake.ts`, `pdf-stored.ts`, and
  `packages/agent-verbs/src/files/send-blob.ts`); the route in `apps/api/src/routes/pdf-document-routes.ts`.

## The Drive mirror

Later, built with the text documents' and the spreadsheets' (Webber, 2026-12-22); until then a PDF document is not
mirrored.

- A PDF document is mirrored to Google Drive as `<name>.pdf` (`application/pdf`), its bake, renewed when the
  document's live changes or stored file change, at the mirror's own cadence
  ([Drive mirror](../022-drive-mirror/drive-mirror.md)) `(default)`.
- A PDF put into the mirrored folder in Drive is adopted as a PDF document; a mirrored PDF whose bytes change in
  Drive is bytes arriving from outside.
- The bake is made by the browser that runs the mirror; one it cannot make is mirrored as the stored file, with the
  note in the mirror's status, never silently.

## Limits

| Constant                   | Value      | Why                                                                                                                     |
| -------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| `PDF_PRINT_DPI`            | 150        | `(default)` Where pages are drawn for print; safe range 100 to 300                                                      |
| `PDF_PRINT_FRAME_MS`       | 60,000     | `(default)` How long the print frame stays where the browser never says the dialog closed; safe range 10,000 to 300,000 |
| `PDF_PICTURE_MAX_DPI`      | 600        | `(default)` Pages as pictures; a Letter page at 600 dpi is 33 megapixels                                                |
| `PDF_PICTURE_DPI`          | 150        | `(default)` Pages as pictures' resolution when the dialog opens; safe range 72 to 600                                   |
| `PDF_PICTURE_MAX_PIXELS`   | 40,000,000 | `(default)` The most pixels one page's picture is drawn at, A4 and Letter at 600 dpi under it; safe range 2^24 to 2^28  |
| `PDF_PICTURE_JPEG_QUALITY` | 0.92       | `(default)` A JPEG picture's quality, past what a page shows; safe range 0.75 to 0.98                                   |

## Share roles

| Role            | May                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| **Editor**      | Everything here: add a PDF tab, replace the file, download every form, print; fold a repository file back |
| **Participant** | Download and print, unless the owner turned those off; import and export field data                       |
| **Viewer**      | Download and print, unless the owner turned those off                                                     |

Making a PDF document in a folder asks what making any document there asks.

## Keyboard and accessibility

- A drop has a keyboard equal everywhere: the Explorer's New and Import, File > Open, Pages > Insert.
- The print and download dialogs are the shell's dialogs: labelled, focus trapped while open, Escape closes.
- Progress ("Uploading 42%", "Preparing the PDF…") is a polite live region, updated at most once a second.

## Telemetry and observability

- `Pdf · Imported · <Way>`; `Pdf · Exported · <Pdf|Flattened|WithoutComments|Pages|Pictures|Text|FieldData|
CommentsSummary|Print|TextDocument>`;
  `Pdf · Changed · StoredFile.Arrived` for a replace.
- A PDF copy kept from another kind is counted by its source: `Document · Exported · TextDocumentPdfCopy`,
  `Spreadsheet · Exported · PdfCopy`, and `Document · Exported · TabPdfCopy` for a tab's.
- `Document · Created · <Offline|Cloud>` beside `Pdf · Imported` for a PDF that arrives as a new document, by where it
  is kept.
- Fingerprints: `[pdf] arrived way=<way> bytes=<n> held=<bool>`, `[pdf] tab-refused why=<link|browser>`, `[pdf] upload ms=<n> parts=<n>`,
  `[pdf] download as=<as> ms=<n>`, `[pdf] download failed`, `[pdf] sync wrote=<bake|stored> lacking=<n>`,
  `[pdf] stored-file-replaced reason=sync` for a repository file folded back, with `[pdf] anchors-lost count=<n>`
  where live changes did not carry, `[pdf] drive wrote=<bake|stored>`.

## Errors

| When                                       | A person sees                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| The upload stops                           | "Upload paused. It continues when you are back online." The pages stay open    |
| The upload is refused after the pages show | The refusal's copy, with **Download** of the local bytes; nothing is stored    |
| A download or print's bake fails           | "This PDF couldn't be written. Your changes are safe." **Try again**           |
| A download's mark font does not load       | [Marks](marks.md#loading)' copy, with **Try again**                            |
| A comments summary cannot be made          | "The comments summary couldn't be made." Nothing is downloaded                 |
| Pages as pictures or Text cannot be made   | "This download couldn't be made. Your changes are safe." Nothing is downloaded |
| The browser blocks the download            | "Your browser blocked the download." **Download again**                        |
