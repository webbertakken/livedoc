# Opening any PDF

**Status: built.** Built: a file read whole by the engine in a worker thread, every page's
size read before any is drawn, the refusals shown by name with their glyph and Download, the open password's screen,
the permissions password's notice and dialog, the repaired notice and its Details. The engine reads a file's
version, properties, page labels, what its permissions ask, and whether it has fields or a structure tree, a page's
text with each character's box, the outline and a page's links (none followed), a page's marks and fields as the file holds them, its certificate signatures, embedded files and
PDF layers, and opens and writes a protected file given its password; the engine is ended when it answers nothing
for too long or holds too much memory, and the PDF then shows as stopped; one page the engine cannot draw is refused
in its own frame while the rest read on. Later: reading a large file by range (Webber, 2026-12-22). Not built: the
notice for pages missing.

What LiveDoc reads of a PDF, what it says when it cannot, and how damaged, protected and very large files are met.
"Any PDF" is every PDF a common reader opens: PDF 1.0 to 2.0, linearised, encrypted, with damaged cross-references,
scanned, tagged, signed, with fields, PDF layers, embedded files and any script's fonts. Each opens here, or is refused
with a named reason; none is changed by being opened, and none is opened by converting it. The evidence is
[The standard](../../research/pdf-documents/the-standard.md) and [The engine](../../research/pdf-documents/engine.md).

## What is read

| Of the file                          | Read as                                                                                | Where it shows                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Pages: size, rotation, boxes, labels | Each PDF page, in order, with its label ("iv", "A-3") where the file gives one         | The pages, the thumbnails, the page field               |
| Page content                         | Drawn by the engine as the file says; text with its place, pictures, shapes            | The pages; text boxes and objects in Editing            |
| Text                                 | Characters with positions, in the file's own order; flagged where a font maps none     | Selection, find, copy, the accessible tree, search      |
| Annotations                          | [Marks](marks.md), and [comments](comments.md) where they carry words or replies       | On the page, the comments panel                         |
| Links and actions                    | Links to a place in the document or an address; every other action listed, not run     | On the page ([Security](security.md#links-and-actions)) |
| The interactive form                 | [Fields](fields.md), with values, order and the standard actions                       | On the page, the fields panel                           |
| Signatures                           | Each [certificate signature](signing.md): signer, time, what it covers, intact or not  | The signatures panel, a banner                          |
| The outline                          | [Bookmarks](document-tools.md#bookmarks), nested as the file has them                  | The outline panel                                       |
| Embedded files                       | Name, size and type of each; never opened by LiveDoc                                   | The embedded files panel                                |
| Optional content                     | [PDF layers](reading-surface.md#the-left-panel), shown as the file sets them           | The layers panel                                        |
| The structure tree                   | Headings, paragraphs, lists, tables, figures and their alternative text                | The accessible tree ([Accessibility](accessibility.md)) |
| Metadata                             | Title, author, subject, keywords, producer, dates, the PDF version, conformance claims | File > Properties                                       |
| Protection                           | Whether an open password is asked, and what the permissions ask                        | The password screen, File > Properties                  |
| Everything else                      | Kept untouched and written back ([Saving](saving.md#what-is-kept-untouched))           | Nowhere                                                 |

- The file is read by **one reader**, the engine in a worker thread ([Security](security.md#the-boundary)); nothing of
  it is read on the page's own thread, and no second reader's opinion decides whether it is open.
- **A file is fetched whole**, whatever its size. Reading a large one by range, page one's blocks first, is later
  (Webber, 2026-12-22; [Later](../005-project-roadmap/prototype-scope.md#later),
  [Bytes](../../research/pdf-documents/bytes.md#getting-the-bytes-out)).
- **A page's pictures** are handed over whole, for a caller that moves them into another document (the text
  documents' PDF import, [Files and print](../034-text-documents/files-and-print.md)): every image XObject drawn on
  the page, those inside form XObjects too (walked to `PDF_MAX_TREE_DEPTH`), in the order the page's content draws
  them. Each says where it is drawn, in page points (y up): the matrix that places its unit square, composed
  through every form it sits in, and the box around its four corners; its own size in pixels; and its bytes:
  - **as the file holds them** when they are a JPEG a browser shows as the file means it: the only filter is
    `DCTDecode` and the colour space is DeviceRGB or DeviceGray (`image/jpeg`, never decoded nor re-encoded);
  - **else its pixels**, decoded by the engine at its own size, red, green, blue and alpha a byte each, row by row
    from the top, every pixel opaque: the picture as stored, its mask (`SMask`, `Mask`) and the page's colours
    over it not applied, as an import wants the picture, not what lies under it.
  - A picture past `PDF_PICTURE_HANDED_MAX_PIXELS`, or one the engine cannot decode, is listed with its place and
    size and no bytes; a page with more than `PDF_PAGE_PICTURES_MAX` lists the first ones and says it was cut. Each
    held back is logged as every value the engine holds back (`[pdf] value-clamped what=picture`, `what=list`),
    never silent. No page of the file is drawn to read them.
- **Opening changes nothing.** No live change is made by reading, the stored file is never rewritten, and the
  download of a PDF nobody changed is the stored file itself ([Saving](saving.md#an-unchanged-file)).

## While it opens

- **The first pages** show before the rest of the surface has loaded: the document's name with its **PDF** pill and
  Back, and the pages, read and scrolled. The **workspace** (the menus, the toolbar, the panels, the tools and all
  they work) loads behind them and takes their place without a page moving
  ([Performance](performance.md#the-first-pages)).
- Until page one is drawn the pages' place holds a page-shaped placeholder on the surface's ground.
- Every page's size is read before any is drawn, so the scrollbar is true from the first frame; page one then draws,
  as a whole-page picture first and sharp tiles behind it ([Reading surface](reading-surface.md#the-pages)).
- **The engine starts at once**, while the live changes and the stored file are still being read, so its binary never
  waits for the file's bytes.
- The view a person left (page, zoom, panel) is restored
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#switching-tabs)), clamped to the pages
  there now.

## Damaged files

Damage is ordinary: a broken trailer, a spoiled cross-reference, a file cut short.

- **A file the engine can rebuild opens**, with a notice bar: "This PDF was damaged. LiveDoc repaired it to show it;
  the file itself is unchanged." **Details** names what was rebuilt.
- A repaired file's changes are written as a **rewritten file**, never as an addition, and the notice says so before
  the first change: "Changes to this PDF are saved as a repaired copy." ([Saving](saving.md#addition-or-rewrite))
  Whether a file can take an addition is the writer's answer, asked once the first page shows: asking reads the whole
  file a second time `(default)`.
- **Repaired** is the writer's answer too, asked at the same time: it read the file only by rebuilding where each of
  its parts lies. A file the writer cannot read at all is not called repaired: its bake is refused by name.
- The notice's second sentence, "Changes to this PDF are saved as a repaired copy.", shows to a person whose mode
  can change the PDF; Viewing shows the first alone `(default)`.
- **Details** opens the shell's dialog "Repaired PDF": "LiveDoc rebuilt this PDF's index of where each part of the
  file lies, to show it. The file itself is unchanged.", and where the person's mode can change it, "Changes are
  saved as a repaired copy: the whole file written anew, never added to its end." `(default)`
- A file opened with pages missing (cut short after page 12 of 40) shows the pages it has and the notice "Only 12 of
  this PDF's pages could be read."; it is read-only, since a bake would write the loss into the file.
  Not built: neither reader says how many pages a file cut short had.
- **A file the engine cannot rebuild** is refused as damaged, below.

## Passwords

Fork F9 (Webber, 2026-12-23).

- **An open password** is asked on the pages' place, never as a browser prompt: "This PDF is protected. Enter its
  password to open it.", a password field, **Open**. A wrong one answers "That password didn't open this PDF." and
  keeps focus in the field; nothing limits the tries, since the check is the person's own browser's.
- The screen is a refusal's in its shape: a lock as its glyph, the sentence as its heading, then the field and
  **Open**, then **Download** (the stored file as it came) wherever the bytes are held `(default)`.
- **Open** is dimmed while the field is empty and while the engine checks a password; the field keeps what was typed
  after a wrong one, selected, so typing again replaces it `(default)`.
- The password is **one person's, held in the engine's worker for the session**: never stored, never logged, never
  sent to LiveDoc's servers. Each person on the document gives it themselves; a reload asks again.
- **A PDF whose permissions forbid changes** opens for everyone with its password-free reading, in **Viewing**, with
  the notice "This PDF asks not to be changed." and **Enter permissions password**. Given, the person's level decides
  their modes as for any PDF. Permissions that forbid copying or printing are honoured the same way: Copy and Print
  are dimmed with the reason until the permissions password is given.
- A file **forbids changes** where it allows none of the four: changing page content, marks, filling and signing,
  and inserting, deleting and rotating pages `(default)`.
- A file that asks anything else (not to be copied, printed, or some changes) opens as any PDF, with the notice
  "This PDF limits what can be done with it." and the same **Enter permissions password** `(default)`.
- **Enter permissions password** opens the shell's dialog "Permissions password": the line "Its permissions password
  lifts this PDF's limits for you.", a password field, **Enter**. A password that does not lift every limit answers
  "That password didn't lift this PDF's limits." in the dialog, focus kept in the field; lifted, the dialog and the
  notice close and the limits go for this person, for the session `(default)`.
- **What the permissions ask** is read as seven answers, each yes where the file asks nothing: printing, printing
  at full resolution, changing page content, copying text and pictures, marks (with filling and signing), filling and
  signing alone, and inserting, deleting and rotating pages. Text for screen readers is always allowed. Given the
  permissions password, every answer is yes.
- **The engine holds the file while it waits for a password**: the password is given to the engine that already has
  the bytes, never sent with them again, and a wrong one leaves the engine waiting.
- Permissions are a request, not a lock: any reader can ignore them
  ([The standard](../../research/pdf-documents/the-standard.md#what-the-design-leans-on)). LiveDoc honours them and says
  so in File > Properties.
- **Inside LiveDoc, sharing decides who reads.** The password guards the file wherever it travels; marks and comments
  people make are LiveDoc's own content, guarded by the document's share roles. The surface loads no live change until
  the engine has opened the file.
- **A file the writer cannot open with its password is read and never written**: one protected by the older security
  handlers (revisions 2 to 4) with a password outside ASCII. It opens, draws and takes marks; a bake of it is refused
  by name (`unreadable`), and Download says "This PDF couldn't be written. Your changes are safe." A known gap of
  the writer, pinned by two files of the corpus.
- A protected PDF is baked only where its password is: in a browser that was given it, or the CLI. LiveDoc's servers
  never bake it, draw it or read its text: it has no thumbnail but a lock, and no search text
  ([Live editing and storage](live-editing-and-storage.md#what-the-servers-make)).
- Adding, changing and removing protection is an Editor's document tool
  ([Redaction and protection](redaction-and-protection.md#protection)).

## Refusals

A refusal fills the pages' place: a glyph, one sentence, a second line saying what can still be done, and
**Download** (the stored file, byte for byte) wherever the bytes are held. The title row, sharing and the Trash work
as for any document.

| Name                        | When                                                                                           | Copy                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pdf_damaged`               | The engine cannot read the file, repaired or not                                               | "This PDF is damaged and can't be opened. You can still download the file."                      |
| `pdf_newer`                 | The file opens with no pages, or names a feature or filter the engine does not know            | "This PDF uses a newer kind of PDF than LiveDoc reads yet. You can still download the file."     |
| `pdf_certificate_protected` | The file is encrypted to certificates (F14, ruled: refused by name)                            | "This PDF is locked to specific people's certificates, which LiveDoc doesn't open."              |
| `pdf_rights_protected`      | The file names a rights service or another security handler                                    | "This PDF is protected by a rights service, which LiveDoc doesn't open."                         |
| `pdf_stopped`               | The engine answered nothing for `PDF_ENGINE_TIMEOUT_MS`, passed its memory ceiling, or trapped | "LiveDoc stopped reading this PDF, because it asked for too much time or memory." **Try again**  |
| `file_too_large`            | The bytes pass `FILE_TAB_MAX_BYTES`; nothing is stored                                         | "This file is larger than 100 MB, the most LiveDoc holds for one file."                          |
| `files_unavailable`         | The server has no file storage; nothing is stored                                              | "This server has no file storage."                                                               |
| `usage_exceeded`            | The owner's allowance for files would be passed; nothing is stored                             | `(default)` "This file doesn't fit in the file storage that is left."                            |
| `blob_missing`              | The stored file's bytes are gone from the store                                                | "This PDF's file is missing from storage." with **Restore a previous version** where one is kept |

- The copy's first sentence is the region's heading; what follows it is the second line.
- The glyph says the kind of refusal at a glance `(default)`: a lock for `pdf_certificate_protected` and
  `pdf_rights_protected`, a warning triangle for `pdf_damaged`, a question mark for `pdf_newer`, an hourglass for
  `pdf_stopped`, a file for `file_too_large`, a cloud struck through for `files_unavailable` and a crossed circle for
  `blob_missing`.
- A refusal is told apart from damage: a PDF made by tomorrow's software is "newer", never "damaged"
  ([The standard](../../research/pdf-documents/the-standard.md#in-the-wild)).
- After `pdf_stopped` the worker is ended and a fresh one started for the next file; **Try again** reads once more, and
  a second stop is final for that open.
- **One page that cannot be drawn** does not refuse the file: the page shows a warning triangle, "This page couldn't
  be drawn." and **Try again** in its own frame, on its paper, and the rest read on. Try again draws it once more.
- A page is never too large to show: past `PDF_MAX_PAGE_PIXELS` it is drawn at the scale that fits within it, so the
  page still shows, less sharp ([Reading surface](reading-surface.md#the-pages)).
- An XFA form is not refused: its static pages show, with a notice ([Fields](fields.md#xfa)).
- Portfolios, rich media, 3D and geospatial pages are not refused: their pages draw as any reader's fallback draws
  them, their data is kept untouched, and the notice says what is not shown
  ([Parity matrix](parity-matrix.md#left-out)).

## Limits

| Constant                        | Value                | Why                                                                                                                                                                |
| ------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `FILE_TAB_MAX_BYTES`            | 100,000,000 (100 MB) | The file tab's cap (F6, ruled): a phone holds such a file by range without loading it whole ([Bytes](../../research/pdf-documents/bytes.md))                       |
| `PDF_ENGINE_TIMEOUT_MS`         | 30,000               | `(default)` The engine answering nothing while a call waits: an open, a draw, a bake. Measured on a 93 MB file: 0.03 s, 0.7 s, 0.5 s; safe range 10 to 120 s       |
| `PDF_ENGINE_PROGRESS_MS`        | 5,000                | `(default)` How often long work over a file's pages (a search for hidden information) says it goes on, as another page is done; the silence counts again from then |
| `PDF_MAX_PAGE_PIXELS`           | 268,435,456          | `(default)` One draw of one page; a decompression bomb draws at most this                                                                                          |
| `PDF_PAGE_PICTURES_MAX`         | 500                  | `(default)` One page's pictures handed over at once, a catalogue page's thumbnails many times over; past it the first ones and a cut                               |
| `PDF_PICTURE_HANDED_MAX_PIXELS` | 33,554,432           | `(default)` One picture's pixels decoded (128 MiB as RGBA), an 8K photograph four times over; past it the picture is listed without bytes                          |
| `PDF_PAGE_TEXT_MAX_CHARS`       | 200,000              | `(default)` One page's text read at once, twenty times a dense page; a page past it reads its first part and says so                                               |
| `PDF_WORKER_MAX_BYTES`          | 1,073,741,824        | `(default)` The reader's memory in a browser, said with every answer. Measured: 724 MiB at most                                                                    |
| `PDF_WORKER_PHONE_MAX_BYTES`    | 268,435,456          | `(default)` The same on a phone: a device that says it has 4 GB of memory or less, or says nothing and is touched, not pointed at                                  |

## Share roles

- Opening, the password screen and every refusal are the same for an Editor, a Participant and a Viewer: reading is
  everyone's who may read the document.
- **Download** on a refusal follows the document's download setting, as every download does
  ([Files, print and sync](files-print-and-sync.md#downloading)).
- **Try again** and **Restore a previous version** are an Editor's where they change what is stored; **Try again**
  alone is everyone's.

## Keyboard and accessibility

- The password field takes focus when it shows; Enter opens; the wrong-password line is tied to the field and
  announced assertively.
- A refusal is a region with the sentence as its heading; its buttons follow in tab order; nothing is conveyed by the
  glyph alone.
- The loading notice is a polite live region, updated no more than once a second.

## Telemetry and observability

- `Pdf · Opened · <Outcome>`, once per open (a password screen answered counts once, when the file opens; a file
  found repaired after its first page shows sends `Repaired` then, after its `Read` `(default)`): `Read`, `Repaired`, `Partial`, `PasswordGiven`, or
  `Refused.<Name>` (`Damaged`, `Newer`, `CertificateProtected`, `RightsProtected`, `Stopped`, `TooLarge`,
  `NoFileStorage`, `BlobMissing`). Never the password or a name.
- Fingerprints with the document and tab ids: `[pdf] opened pages=<n> bytes=<n> ranged=<bool>`, `[pdf] repaired`
  (with `ms`, `read` and `engine`: how long the open, the read and the engine took),
  `[pdf] refused name=<name>`, `[pdf] password-asked`, `[pdf] password-wrong`,
  `[pdf] limits-lifted`, `[pdf] limits-wrong`,
  `[pdf] page-refused page=<n> reason=draw_failed` as one page is refused in its own frame,
  `[pdf] page-try-again page=<n>` as its Try again is pressed,
  `[pdf] worker-restarted reason=<trap|timeout|memory>`, `[pdf] still-working work=<name> pages=<n>`.
- Of the first pages: `[pdf] first-pages shown=<yes|no> why=<open|changed|locked|refused|unread> ms=<n>` once it is
  known whether they show, `[pdf] first-page-drawn page=<n> ms=<n>` once, `[pdf] workspace-mounted by=<drawn|wait|nothing-to-show> ms=<n>`,
  `[pdf] whole-engine-asked`, `[pdf] whole-engine-loaded ms=<n>` and `[pdf] whole-engine-failed` as the engine's other code
  loads, `[pdf] first-pages-gone by=<drawn|state|act|wait> kept=<yes|no>` as the workspace takes their place, and
  `[pdf] early-open-dropped reason=<stopped|unused>` where what was opened early is not what the workspace shows.
