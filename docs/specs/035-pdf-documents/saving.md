# Saving

**Status: built.** Built: a bake in the browser for Download: the stored file itself when
nothing was changed, else the stored file with one addition holding the highlights, the field values and the removal
of the file's own marks that were deleted, deterministic, reopened before it is handed out, and proven a prefix; and
a rewrite, for a page turned, for an edited text box (written by the reader, the same bytes in the browser, the room
and the command line) and for a file that cannot take an addition, with what Reviewing added appended to it.
Built too: the validators' check that a rewrite draws a page nobody touched as before; replacing the stored file for
every trigger below; previous versions and version history ([Version history](version-history.md)); a changed file's
conformance claims removed.
Ruled out (Webber, 2026-12-22): live changes carried onto bytes arriving from outside, and a bake by the servers.

LiveDoc has no Save button. A [PDF document](pdf-document.md) is saved as it is worked on, live, for everyone on it.
"Saved" means the document's file is always whole and current: every way a file leaves LiveDoc hands out a valid PDF
holding every change, and a PDF nobody changed leaves byte for byte as it came. The evidence is
[Saving](../../research/pdf-documents/saving.md) and [The engine](../../research/pdf-documents/engine.md).

## The stored file and its live changes

- **Stored** are two things, both safe as each change lands: the **stored file** (the PDF's bytes, exact, in the blob
  store under their SHA-256) and the **live changes** (what people changed since, in the document's room). Nothing
  else is "the file".
- **Handed out** is a **bake**: the stored file with the live changes written in. Download, print, repository sync,
  the Drive mirror and an agent's download each hand out a bake
  ([Files, print and sync](files-print-and-sync.md)).
- **A bake starts from the stored file every time.** A file does not grow by one section per download: it is the
  stored file plus one addition, however often it is handed out.
- **A bake is deterministic**: the same stored file and the same live changes bake to the same bytes, wherever it runs
  (a browser, the api, the CLI), so a sync at unchanged revisions writes nothing. A certificate signature is never
  made by a bake ([Signing](signing.md#certificate-signatures)).
- **A file with no identifier** gets one in its bake: the first 16 bytes of the stored file's SHA-256, twice, never a
  random one, so the bake stays deterministic `(default)`.
- The save status in the title row says **Saved** when the room has confirmed every live change and the stored file's
  bytes are in the blob store; it never waits for a bake.

## An unchanged file

- **Empty live changes are never baked.** The download of a PDF nobody changed streams the stored file itself; no
  engine touches it.
- The test is a SHA-256 over the download, equal to the tab's `blob`.
- **A stored file that holds threads a bake wrote is never unchanged** `(default)`: a thread deleted since leaves
  nothing in the live changes, and only a bake takes it out of the file
  ([Comments](comments.md#in-the-file)).
- Reading changes nothing: opening, scrolling, finding, selecting, Dark pages, a person's zoom and a PDF layer shown
  or hidden for one person make no live change.

## Addition or rewrite

A change is written one of two ways, by its kind, never by the engine's convenience:

| Change                                                  | Written as                                               | Why                                                                                |
| ------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Marks, comments, field values, drawn signatures         | An **addition**: an incremental update                   | They sit on top of the page; the stored file stays a prefix; signatures stay valid |
| A certificate signature                                 | An addition, and the result becomes the stored file      | It signs the bytes it is appended to                                               |
| Page content: text, pictures, shapes                    | A **rewrite**                                            | The page's content stream is regenerated                                           |
| Pages: order, rotation, deletion, insertion, crop       | A rewrite                                                | The page tree changes                                                              |
| Page labels alone                                       | An addition                                              | Only the catalogue changes; the pages are as they were `(default)`                 |
| Properties alone                                        | An addition                                              | Only the metadata changes; the pages are as they were `(default)`                  |
| Bookmarks alone                                         | An addition                                              | Only the outline changes; the pages are as they were `(default)`                   |
| Headers, footers, watermarks, backgrounds, built fields | A rewrite                                                | They change the pages or the document's own structure                              |
| Recognised text written into the file                   | An addition: a content stream appended to each page      | Invisible words over the picture; the page's own content is kept as it was         |
| Flattening, reduce file size                            | A rewrite                                                | Their purpose                                                                      |
| Redaction, removing hidden information, protection      | A rewrite, and the stored file replaced with its history | What was removed must survive nowhere                                              |

- **A bake has at most two stages.** Where the live changes hold a rewriting change, the stored file is rewritten with
  those changes applied; then what Reviewing added is appended to the result as one addition. One writer appends in
  both cases, so a mark is written the same way whichever path its file took.
- **An addition is exact**: it holds the changed objects and nothing else. The stored file is a byte-for-byte prefix of
  the baked file, and every earlier signature still covers what it covered
  ([Signing](signing.md#changes-after-a-signature)).
- **A rewrite keeps everything the change did not touch** ([What is kept untouched](#what-is-kept-untouched)) and is
  guarded: each page outside what the change touched draws the same before and after, or the change is undone and
  reported ([Editing text](editing-text.md#guards)).
- **A file that cannot take an addition** (one opened only by rebuilding a broken cross-reference) is rewritten, and
  says so before the first change ([Opening](opening.md#damaged-files)). The writer is asked first whether it can
  append; a silent fall back to a rewrite is a defect.
- **The first rewriting change on a file that carries certificate signatures** is where a person is told, before it is
  made, how many signatures it invalidates ([Signing](signing.md#changes-after-a-signature), fork F8).
- **A rewrite keeps the names the live changes use**: its pages stand in the stored file's order, so a mark is
  appended to the page it was made on, and a protected file is rewritten protected, opening with the same password.
- **What an addition could not place is counted, never dropped silently**: a mark whose page the stored file does not
  hold, and a field value whose field it does not hold or that the field does not take
  ([Fields](fields.md#in-the-file)). The bake says how many of each.
- **The file's version** is its own: a bake writes the version the file came in, raising it only when a change needs a
  newer feature, and File > Properties says when it was raised.
- **A linearised file** stays linearised only while unchanged; a baked one is not, and a rewrite is written
  linearised when the stored file was.

## What is kept untouched

"The file is the author's": what a change does not touch is never rewritten, and what LiveDoc does not understand is
kept and written back.

- In an **addition**, every byte of the stored file is kept by construction.
- **A page keeps every mark and field a change does not name.** Most software writes a page's list of marks and
  fields as an object of its own; a mark added to such a page, or removed from it, leaves every other entry of the
  list on the page. A page no change names is not written at all.
- In a **rewrite**, everything the engine reads is carried across object for object: fonts and their subsets, pictures
  in their own encoding (a JPEG is never re-encoded), colour spaces and output intents, PDF layers, embedded files,
  the structure tree, metadata streams, page labels, article threads, named destinations, the form's scripts as text,
  XFA data, portfolios' collections, rich media and 3D streams, and private data of other software.
- **A rewrite keeps every object's number** `(default)`, those no longer used listed as free, so what is known by its object is the same one
  in the file written: a page, and a mark, link, bookmark, field or PDF layer the file gives no name of its own. A
  comment thread on such a mark stays on it, and a change made in the same bake lands on what it was made on.
- **A rewrite writes a number as the file had it**, to ten significant digits, more than a reader keeps `(default)`: a
  font or a drawing counted in small units keeps its size.
- **XFA data** is the one thing a change removes: where a value filled would contradict it ([Fields](fields.md#xfa)).
- **A conformance claim** (PDF/A, PDF/UA, PDF/X) is the file's word that it meets a standard, and LiveDoc cannot
  prove a changed file still does. So any change removes it (Webber, 2026-12-22):
  [Conformance claims](#conformance-claims).
- **Scripts a file carries** are kept as text and never run ([Security](security.md#scripts)).

## A page written anew

Where a change reaches a page's own content, the engine's reader writes that page's content and resources again: an edit
of its text, pictures or shapes, a header, footer, watermark or background, or a redaction applied. Removing hidden
information takes out the operators of what goes and leaves the rest of the content as it is. The reader draws more than it writes, so what it would lose is made something it writes before it opens the
file, and put back after `(default)`:

- **A pattern or gradient written straight into the page's resources** is made an object of the file, which the reader
  names by its number.
- **What draws from the page's resources, having none of its own** (a form, a tiling pattern, a soft mask, a Type 3
  font) is given a copy that names what it draws with and nothing else: what the page no longer draws is held by no
  copy. Pages that lend it the same share one copy.
- **A list of resources the file shares**, with a form or another page, is copied for the page: the reader takes what
  the page no longer names out of the list itself, wherever else it is used.
- **A graphics state** the page builds up in parts is made whole wherever it is named: opacity, blending and soft masks
  set before, the miter limit and the rendering intent with them, a line's width and dashes as operators. A soft mask
  is set where the page's own matrix stands, so it stays where it was.
- **A colour in a space the reader does not write** (a spot colour, several inks, a calibrated, Lab or indexed colour,
  a pattern painted in a colour) has a colour of its own stand in for it while the reader has the page. Once the page is
  written, what the content said is put back in its own space, so a printer's spot colour stays one. A shape moved or a
  word typed in such a colour keeps it. No stand-in is a colour the page or the change names.
- **A page's default colour spaces** are named again: the reader draws without them, other readers with them.
- **A colour set before any space is** is said as the grey its first number names, as every reader draws it.
- **Words outlined on a scaled part of the page** are set where the page's own matrix stands: the scale in their text
  matrix, their line's width and dashes at the size they are drawn.
- **A clip that words make** (text rendering modes 4 to 7) becomes a soft mask of what those words let through. The
  words stay as they are, and a mask or a clip set beside them is seen through as well. Where a redaction is applied the
  mask draws the words themselves, so a word under a mark is taken out of the mask too; their edges are then drawn as
  type is.

A page that holds none of these is written as it is. The file is prepared and written whole, or the change is refused:
no file with a stand-in in it is ever kept.

What the reader would still lose is refused, never lost unsaid. An edit's guards hold each page against what the
reader drew before it wrote it ([Editing text](editing-text.md#guards)). Applying a redaction, and cutting a picture
drawn from within a page's content, compare each page they write in the same way, once the change is made and before it
is written. They write it once more before they refuse it: nothing is stored then `(default)`.
Of the 1,210 pages of PDF.js's test files an edit was tried on, 2 are refused (2026-12-26).

## Conformance claims

- **What a claim is**: the XMP metadata's PDF/A (`pdfaid`), PDF/UA (`pdfuaid`) and PDF/X (`pdfxid`, and the older
  `GTS_PDFXVersion` and `GTS_PDFXConformance`, in the information dictionary too), as
  File > Properties lists them ([Description](document-tools.md#description)).
- **An unchanged file keeps its claims**, as it keeps every byte.
- **A file written otherwise than the stored one makes none** (Webber, 2026-12-22): a bake that writes anything,
  whatever the change and in both ways of writing it, takes each claim out of the metadata and leaves the rest of it as
  it was. So does every file made from a bake: flattened, reduced, redacted, protected, without comments, some pages
  alone, or signed with a certificate. PDF/X goes with the two Webber named, for the same reason `(default)`.
- **A signature removes them too**: it changes the bytes. A file nobody else changed is first given the addition that
  takes its claims out, then signed; the room, checking a Participant's signature, makes the same addition
  ([Signing](signing.md#certificate-signatures)).
- **It is said before anything is changed**, by the notice bar, to a person whose mode can change the PDF
  ([Notices](reading-surface.md#notices)): "This PDF claims PDF/A-2b. Changing it removes the claim.", or "This PDF
  claims PDF/A-2a and PDF/UA-1. Changing it removes the claims." `(default)`
- **Learn more** opens the dialog "Conformance claims" `(default)`: what each standard claimed is for, that LiveDoc
  can't prove a changed file still meets it, and that an unchanged PDF downloads exactly as it came.
- The claims are read once the first page shows, with whether the file was repaired; metadata LiveDoc cannot read is
  kept as it is, and no claim is seen in it `(default)`.
- **Evidence**: Acrobat opens a file that claims PDF/A read-only, under a bar that says so, and takes the claim out by a
  Preflight fixup, "Remove PDF/A information"; LiveDoc keeps the file open to change and says what a change does.

## When the stored file is replaced

Replacing bakes the file, recognised words included ([Scans](scans.md#writing-it-into-the-file)), stores the result as
the new stored file and empties the live changes but for the comment threads, which stay by their marks' ids, in one
step for everyone on the document; every client reloads the pages it shows, keeping its place
([Live editing and storage](live-editing-and-storage.md#replacing-the-stored-file)).

| Trigger                                                         | Why it cannot wait                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A certificate signature is placed                               | The signature covers bytes, which must exist                                |
| Redaction, removing hidden information or protection is applied | The removed content must leave the stored file, not only the handed-out one |
| Marks or fields are flattened                                   | Flattened content is the page's own, which only the stored file holds       |
| Pages' content is scaled                                        | Everything on the page moves at once, more than live changes can hold       |
| File size is reduced, and the result kept                       | The smaller file is the rewrite itself, which only the stored file can be   |
| Bytes arrive from outside: a sync, a Drive change, **Replace**  | The file changed elsewhere; the new bytes are the stored file               |
| The live changes pass `PDF_LIVE_CHANGES_MAX_BYTES`              | Opening replays them; long ones make every open slower                      |

- Between replacements nothing is rewritten, so undo, version history and concurrent work all stay in the live
  changes.
- **Bytes arriving from outside** replace the stored file as they are; the live changes are never carried onto them
  (Webber, 2026-12-22). They are baked into a previous version first, which holds them whole
  ([Files, print and sync](files-print-and-sync.md#replacing)).
- Replacing for the budget is done by the first client that is able and idle, as an ordinary change: undo history
  before it is no longer steppable, and version history still reaches it. How a replacement is made, checked and
  told is [Live editing and storage](live-editing-and-storage.md#replacing-the-stored-file).
- Who may trigger each: [Share roles](#share-roles).

## Previous versions and version history

- **Every stored file ever held is a previous version**, kept under its SHA-256 as a file tab keeps replaced bytes
  ([File tab](../006-document/file-tab.md#changing-it)): for 30 days after it stopped being the stored file, or for as
  long as a named version points at it.
- **Version history within one stored file** is the live changes' own history, read as a text document's versions are
  ([Review surfaces](../012-collaboration/review-surfaces.md#version-history)): a version is a stored file's key and a
  point in its live changes, shown by applying the changes up to that point
  ([Version history](version-history.md)).
- **Restoring a version** makes its file the stored file and its changes the live changes, as a new replacement;
  nothing is lost, and the state restored over becomes a previous version.
- **Redaction and removing hidden information are the exception**: applying one removes every earlier stored file and
  the history that held the removed content, and says so before it is applied
  ([Redaction and protection](redaction-and-protection.md#what-applying-removes)).

## The validators' claim

- A baked file is handed out only after the engine has **reopened it**: its page count, and each changed page's draw,
  are checked against what was meant; a turned page is checked to stand as it was turned. A bake that fails the
  check is not handed out: "This PDF couldn't be written. Your changes are safe." with **Try again**, and the stored
  file and live changes stay as they were.
- In tests, every baked file also passes `qpdf --check`, has its stored file as a prefix where the bake was an
  addition, keeps every earlier signature valid by poppler's `pdfsig`, and draws pixel for pixel as before outside
  what changed: the first page around the mark added to it, and the last page whole
  ([The corpus and the validators](../../research/pdf-documents/corpus-and-validators.md#validators-and-oracles)).
- **Built**: `pnpm --filter @livedoc/pdf-documents validate:files` writes every file of the repository's corpus
  (`packages/pdf-documents/corpus`) and of the wider corpus as an addition and as a rewrite, in CI's Office files
  job, where a missing tool fails the run. A written file is clean in `qpdf --check` wherever the file it came from
  is, and never holds an error where that one holds none: a flaw a file arrived with is kept, never mended in
  passing.
- **The wider corpus** is other projects' test files under terms the repository does not take in, and files made
  from one of them with qpdf (linearised, protected, cut short, a thousand pages): fetched by URL at a pinned commit
  and held to a SHA-256, into a cache CI keeps, never committed. Each opens with the pages expected of it or is
  refused by the name expected, within `PDF_ENGINE_TIMEOUT_MS`, is read whole, and is left byte for byte as it came.
- **Against a second renderer**: the first page of every file of the wider corpus is drawn by the engine and by
  PDF.js at one size, and a page passes where the two differ on **less than 1% of its pixels** `(default)`,
  counting a pixel as different past a colour distance of 0.3 and leaving out the edges each smooths its own way.
  Measured: a median 0.04%, nine pages in ten under 0.62%. A file past the tolerance is **named** with its measured
  share and what differs (hairlines, a Type 3 glyph's colour, a page a few pixels high); the tolerance is never
  raised for one, and a named file that comes to draw alike fails until it is named no more. The second renderer
  is a tool of the validation, as qpdf is, and ships nowhere.
- **Edited text against the second renderer**: a page whose text boxes are typed in, formatted, set partly in a
  document font and made a list is baked as a rewrite and drawn by the engine and by PDF.js, within the same
  tolerance, adding under half of it to what the two differ on for the file as stored
  ([Editing text](editing-text.md#in-the-file)). Measured: 0.12% before the edit and after it.
- A bake is made in a browser or by the CLI, never by LiveDoc's servers (Webber, 2026-12-22), but for the pages an
  agent's changeset takes from another PDF document ([Agents](agents.md)). It is held to the engine's own time limit,
  `PDF_ENGINE_TIMEOUT_MS` ([Opening](opening.md#limits)).

## Limits

| Constant                     | Value             | Why                                                                                          |
| ---------------------------- | ----------------- | -------------------------------------------------------------------------------------------- |
| `PDF_LIVE_CHANGES_MAX_BYTES` | 4,194,304 (4 MiB) | `(default)` Past it the stored file is replaced; measured: about 6,200 three-line highlights |
| Previous versions            | 30 days           | The file tab's own, as the Trash keeps a deleted document                                    |

## Share roles

| Role            | May                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Editor**      | Everything that replaces the stored file; restore a version or a previous version; **Replace**                   |
| **Participant** | Changes written as additions; a certificate signature, which replaces the stored file by an addition (F7, ruled) |
| **Viewer**      | Nothing that changes what is stored; downloads a bake                                                            |

Every role downloads the same bake: the file holds every live change, whoever made it.

## Telemetry and observability

- Each act that replaces the stored file tracks its own event, named by its spec: flattening and reducing
  ([Document tools](document-tools.md#telemetry-and-observability)), redaction and protection
  ([Redaction and protection](redaction-and-protection.md)), a signature ([Signing](signing.md)), Replace file
  ([Files, print and sync](files-print-and-sync.md)) and a version restored ([Version history](version-history.md)). A
  replacement for the budget is nobody's act and tracks nothing `(default)`. `Pdf · Exported · <As>` carries no size.
- Fingerprints with the document and tab ids: `[pdf] baked kind=<unchanged|addition|rewrite> bytes=<n> ms=<n>
where=<browser|api|cli>`, `[pdf] bake-refused reason=<reopen|timeout|cannot-append>`,
  `[pdf] stored-file-replaced reason=<reason> from=<key prefix> to=<key prefix>`,
  `[pdf] anchors-lost count=<n>`, `[pdf] fields-lost count=<n>`,
  `[pdf] drawing-kept pages=<n> colours=<n>` (the pages made ready to be written anew, those with colours to put back),
  `[pdf] page-lost page=<n> share=<n>` (a page a redaction or a picture cut wrote that lost some of its drawing, and the
  share of its pixels) and `[pdf] page-lost again` (written once more),
  `[pdf] claim-removed claim=<pdfa|pdfua|pdfx>`, one line a claim taken out of a file written;
  `[pdf] conformance-claimed tab=<id> claims=<n>` as a file opened is found to claim one.

## Errors

| When                                                         | A person sees                                                                     |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| A bake fails its reopen check or passes its time             | "This PDF couldn't be written. Your changes are safe." **Try again**              |
| A change would turn a signed file into a rewrite             | The warning of [Signing](signing.md#changes-after-a-signature), before the change |
| The blob store refuses the new stored file (full, too large) | "This PDF couldn't be stored: <reason>. Your changes are still live."             |
| A replacement arrives while a person is mid-change           | The change is carried onto the new stored file, or said to be lost `(default)`    |
