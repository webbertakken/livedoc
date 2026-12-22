# Starting and finding

**Status: specified; built in part.** Built: adding a tab's PDF from a file, a PDF arriving by a drop on the Explorer,
New Document's Blank PDF and Open a PDF file, the Kind, the default folder, the glyph, the row menu's Download,
content search and the Details view. A file the room cannot read is found by its name
and the words of its marks and comments alone (Webber, 2026-12-22).

How a [PDF document](pdf-document.md) comes to be in the Explorer and is found again.

## Starting one

Fork F12, ruled (Webber, 2026-11-26): **a PDF document is offered in the New Document flow**, blank or from a file.
A PDF also arrives, or is made from another document:

- **A PDF arrives** by a drop, a paste, an import, a sync, the Drive mirror or an agent
  ([Files, print and sync](files-print-and-sync.md#opening)).
- **New Document** (the Explorer's menu and the `/new` wizard) offers **PDF document**: it makes a **Blank PDF**, one
  empty A4 page (default), and offers **Open a PDF file**, whose chosen PDF becomes a document in the current folder,
  opened once stored ([New Document menu](../013-workspace/new-document-menu.md#the-blanks),
  [New document route](../007-editor/new-document-route.md#choosing-a-mode)). `/new?kind=pdf-document` makes a Blank
  PDF.
- **A Blank PDF** is a real PDF file of one empty page, written by the repository's one PDF writer
  ([Files, print and sync](files-print-and-sync.md), "One writer") and stored as any PDF is; everything a PDF document does,
  it does from there (adding text, pages, fields).
- **Another document kept as a PDF**: a text document's or a spreadsheet's File > **Keep a PDF copy in LiveDoc**, an
  item beside Download (director, 2026-11-28), or a tab's Export > PDF, stores the PDF its Download as PDF writes
  beside its source
  ([Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf)).
- **Adding a tab** to a document offers **PDF from a file** ([PDF document](pdf-document.md#a-pdf-tab-from-a-file)).
- There is no template gallery for PDF documents.

## Finding it

- **Kind**: the Explorer's **Kind** chip has **PDF document** (`kind:pdf`), as the first tab's kind
  ([Explorer filters](../013-workspace/explorer-filters.md)).
  - A PDF document is Kind `pdf` however it arrives: a create that names no intent and whose first tab is a PDF tab
    is read by that tab ([Creation intent](../013-workspace/default-folders.md#creation-intent)), so the editor's
    arrivals, an agent's import and a repository sync need not name it.
  - A PDF document made before Kind `pdf` existed was recorded unknown, and no Kind value finds it `(default)`;
    a PDF in This Browser records none, as every document there does.
- **Default folder**: the key `kind:pdf`, named **PDFs**, offered as every kind's default folder is
  ([Default folders](../013-workspace/default-folders.md)).
- **Glyph**: a page with a folded corner and the letters PDF, in the Explorer's glyph style; never another
  company's PDF mark. A protected PDF's glyph has a lock and one LiveDoc cannot read a warning triangle, captioned
  "Protected" and "Can't be read" `(default)`, from the summary's `pdf`. A thumbnail with no picture yet shows it, captioned "No preview yet" where a card has room
  `(default)`, solid where the other kinds' sketches are dashed, since the file is there and only its picture is
  not (`ThumbnailPlaceholder`).
- **Thumbnail**: the first PDF page, light paper always, marks included
  ([Live editing and storage](live-editing-and-storage.md#what-the-servers-make)); a protected PDF shows the glyph with
  a lock; a PDF LiveDoc cannot read shows the glyph with a warning mark.
- **Content search** finds text in its pages, recognised text, Text marks and comments, and names the page a match is
  on (`page` in [Content search](../013-workspace/content-search.md#what-it-answers)'s answer); a protected PDF is found
  by its name only `(default)`. Comments are searched here, where a text document's are not, since every level reads a
  PDF's comments `(default)`.
- **The Details view** shows pages, size, and "Signed" or "Protected" where they apply.
  - Its Size reads "N pages (S)" for a PDF document, the pages as they stand (stored, less those deleted, with those
    inserted: `pdfDigest`; the stored file's own, as read, before a change names it); a PDF whose pages are not known
    (protected, or not read yet) shows its size alone `(default)`; "Signed" and "Protected" are pills beside the name, an icon and the word, in slate
    `(default)`.
  - What it shows comes from the content summary's `pdf`, where the first tab is a PDF tab
    ([Document storage](../006-document/document-storage.md#the-content-summary)): its pages from the tab's digest,
    signed, protected or unreadable from the room's reading of its stored file
    ([Live editing and storage](live-editing-and-storage.md#what-the-servers-make)); a file not read yet says neither.
    A kept reading that does not parse says neither and is logged `[pdf] summary-reading-unreadable`.
- **The row's menu** adds **Download** (the PDF) beside every document's own items.
  - It is on a row of the reader's own or team documents recorded as Kind `pdf`, after Change Folder `(default)`;
    a row shared with the reader has its own menu, without it.
  - It saves what File > Download > PDF saves: the first PDF tab's bake, every live change in it, or its stored file
    where nobody changed it, named as the document is, made in this browser by an engine of its own, as Combine files
    makes another document ([Organising pages](organising-pages.md#combining-files)); a PDF in This Browser is read
    from its record (`pdf-row-download.ts`).
  - While it is made, a toast says "Preparing the PDF…" `(default)`. A protected PDF someone changed is not baked
    here: "This PDF is protected with a password. Open it to download it with its changes." `(default)`, since only
    its open document asks for the password. One that cannot be made says "This PDF couldn't be written. Your changes
    are safe."
  - It is logged as every download is, `[pdf] download as=pdf ms=<n>` or `[pdf] download failed`, with
    `where=row`, and counted `Pdf · Exported · Pdf`.

## Share roles

Starting one in a folder asks what making any document there asks. Finding follows the Explorer's own rules: a
document a person may not read is not listed.

## Telemetry

`Pdf · Imported · <Way>` ([PDF document](pdf-document.md#telemetry-and-observability)) for each start;
`Explorer · Selected · Kind` when the Kind chip gains a value, as for every kind. Never a name.
