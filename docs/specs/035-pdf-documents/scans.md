# Scans

**Status: built in part.** Built: knowing a scanned page, its notice, Recognise text in the browser with progress and
cancel, the recognised words as the page's text for selecting, finding, copying and marking, a duplicate's copy of
them, their writing into every bake (a download where asked), Tools > Include recognised text, Find's count of pages
not searched, "recognised text" in Find's results and the accessible tree, and Review recognised text. Not built:
agents' "recognised text" (with [Agents](agents.md)).

A **scanned page** is a PDF page that is a picture of a page: it has no text to select, find, mark, read aloud or
search. **Text recognition** reads its words in the browser, on demand (fork F10, design C; Webber, 2026-12-21).
The research is
[Text recognition](../../research/pdf-documents/text-recognition.md).

## Knowing a scanned page

- A page is a scanned page when it has no text of its own (or only invisible text) and one picture covers at least
  `PDF_SCAN_PICTURE_SHARE` of it. A page with a picture and real text beside it is not.
- A picture drawn through a form counts with the box of the form on the page; its resolution is its pixels over that
  box, the finer of its two sides.
- Each page is judged once by its page name, `PDF_SCAN_PAGES_ASKED` pages an ask of the engine, so the pages are drawn
  between asks; a page the engine cannot read is judged no scan.
- A page **waits to be recognised** while it is a scanned page with no text at all and no recognised words.
- A file with scanned pages shows the notice "These pages are scans. Recognise their text to find and mark words."
  with **Recognise text**; Find says how many pages it could not search
  ([Reading surface](reading-surface.md#find)).
- A scanned page that already carries invisible text (another program recognised it) is read as text at once:
  selected, found and marked as any page's, with nothing to recognise.

## Recognising

- **Tools > Recognise text** (Reviewing's, so a Participant may): a dialog asks the **language** (one or several, the
  person's own first) and the **pages** (all scanned pages, a range, the page in view).
- The languages offered are English, Dutch, French, German and Spanish `(default)`; the person's own (the browser's
  first language LiveDoc reads) is listed first and ticked; at most `PDF_OCR_MAX_LANGUAGES` are ticked at once, the
  rest dimmed; none ticked says "Choose a language."
- The dialog says "The first time, about 4 MB is downloaded; each further language about 3 MB."
- Of the pages chosen, only those waiting to be recognised are read; where none is, "None of these pages is a scan
  without text." is said.
- **It runs in the browser**, in worker threads, page by page, the pages in view first: no page, picture or word
  leaves the browser, and no outside service is called.
- **The engine and a language's data load only now**, from LiveDoc's own origin: about 4 MB the first time for the
  engine and one language, about 3 MB for each further language; cached afterwards, so recognition works offline and
  self-hosted.
- **Progress** shows in the notice bar: "Recognising text: page 12 of 40", with **Cancel**; what is done is kept.
  Reading and marking go on meanwhile; the surface never waits.
- A page is drawn for recognition at its picture's own resolution, at most `PDF_OCR_MAX_DPI`; a picture under
  `PDF_OCR_MIN_DPI` is recognised and flagged "Low resolution: words may be wrong".
- About 4 seconds a page on one thread; pages are shared among `PDF_OCR_WORKERS` workers.
- The engine draws one page at a time; each worker reads one page at a time, the page drawn grey over white paper.
- Skew is allowed for by the engine's own line finding; the page itself is not straightened, cleaned or recompressed,
  so every word's box is the page's own.
- The engine is Tesseract (tesseract.js-core), its neural network alone, laying the page out itself; its data is each
  language's compact integer form ([Text recognition](../../research/pdf-documents/text-recognition.md)).

## What recognition gives

- **Recognised words join the live changes as each page is read**, by page name, each word with its place and a
  confidence ([Live editing and storage](live-editing-and-storage.md#the-layout)). So everyone on the document can
  at once select, find, copy and mark the scan's text, and content search finds it; nobody recognises a page twice.
- A page's entry holds its words as one text (a space between two on a line, a line break where a line ends), their
  boxes in tenths of a point, their confidences in percent, the languages and the picture's resolution. An entry that
  is none of that is read as none. A page keeps at most `PDF_OCR_MAX_WORDS` words of at most
  `PDF_OCR_WORD_MAX_CHARS` characters each.
- A scanned page's text is its recognised words; a page with words of its own is read as the file has it.
- Recognition is no step of anyone's Undo `(default)`: it changes nothing of the page.
- A duplicate of a page copies its recognised words ([Organising pages](organising-pages.md#moving-and-duplicating)).
- **The stored file is not changed by this.** Recognised words reach the file in a bake
  ([Writing it into the file](#writing-it-into-the-file)); a download carries them only where a person asks.
- Recognised text is **marked as recognised** wherever it is quoted: in agents' views, in Find's results, in the
  accessible tree ("recognised text").
- A word below `PDF_OCR_LOW_CONFIDENCE` is selectable and findable like the rest, and offered in **Review recognised
  text**.

## Writing it into the file

- **Recognised words are written as invisible text** over the picture, word for word in its box, so every reader
  selects and searches them. The picture and the page's own content are kept as they were.
- Each word is set in Helvetica, sized so the face's height fills its box and scaled across to its width, neither
  filled nor stroked (render mode 3) `(default)`. A character Helvetica cannot write is left out of its word, and a
  word with none left is not written `(default)`.
- A page's words are one content stream appended to the page, after its own content wrapped to keep its graphics
  state; they are written in the bake's appending stage, so the stored file stays the bake's prefix
  ([Saving](saving.md#addition-or-rewrite)).
- A page carrying them is a scanned page with invisible text: it no longer waits to be recognised
  ([Knowing a scanned page](#knowing-a-scanned-page)).
- **Every bake writes them**, as it writes every live change: a replacement of the stored file (the budget,
  flattening, reducing, protecting, redacting, signing), a print, and pages taken to another document
  (Webber, 2026-12-21).
  A replacement empties the live changes of them, as the new file holds them. The room's own bake of a Participant's
  signed file writes them the same way, so the two agree; a Participant thereby writes invisible text, never anything
  seen.
- **A download of the PDF leaves them out unless asked** `(default)`: Download > PDF, and PDF, flattened. Where a page
  of the document holds recognised words, it first opens "Download PDF": "This PDF's recognised text is in LiveDoc
  only." with **Include recognised text** (unticked), **Cancel** and **Download**. Ticked, that download alone carries
  them; the document is as it was.
- **Tools > Include recognised text** (Editing's, an Editor's) replaces the stored file with its bake (reason
  `recognised`), so the file itself holds them for every reader. It changes page content, so a file carrying
  certificate signatures is asked first ([Signing](signing.md#changes-after-a-signature)).
  - Where no page standing holds recognised words, the item is dimmed with "No page has recognised text." `(default)`
  - It asks first in "Include recognised text": "The recognised words are written into this PDF as invisible text, for
    everyone who opens it. Undo can't take this back." with **Include** and **Cancel**; the primary says
    "Including…" while it runs `(default)`.
  - Done, the stored file is replaced and its pages no longer wait to be recognised. The room refusing because the
    document changed meanwhile says "This PDF changed while its recognised text was being included. Try again."; any
    other failure says the bake's own "This PDF couldn't be written. Your changes are safe." `(default)`

## Reviewing recognised text

- **Review recognised text** steps through low-confidence words, each shown as its picture beside what was read,
  with a field to correct it; Accept moves on. Corrections are live changes, attributed.
- **Tools > Review recognised text** (Reviewing's, a Participant's) opens it; where no page standing holds a word
  below `PDF_OCR_LOW_CONFIDENCE`, the item is dimmed with "No recognised word needs review." `(default)`
- The words are those below `PDF_OCR_LOW_CONFIDENCE` on the pages standing, in page order, then reading order, taken
  as the dialog opens `(default)`.
- The dialog "Review recognised text" says "Word 3 of 41, page 2", shows the word's picture (its box and 2 points
  round it, drawn from the page at three times its size) and **Read as** holding what was read; **Accept** keeps what
  Read as holds and moves on, **Skip** moves on and changes nothing, **Cancel** ends it `(default)`.
- **Accept** sets the word as Read as holds it, its spaces taken out and cut to `PDF_OCR_WORD_MAX_CHARS`, and makes
  it sure (100%), so it is not offered again; Read as empty dims Accept `(default)`.
- After the last word it says "Every word has been reviewed." with **Done** `(default)`.
- A correction rewrites the page's entry whole, by the person's own origin, so it is a step of their Undo and the
  version history names them `(default)`. A word gone from its page meanwhile (its page recognised again or
  deleted) is skipped.
- Correcting changes the recognised word (what is found and selected), never the picture.

## Editing a scan's words

Left out `(default)`: at best one word in twenty is wrong on dense small type, so a scan's words are not edited as if
they were the author's.

- In Editing, a scanned page has no text boxes; the page offers **Add text** (a new text box over the picture) and
  **Redact** (which removes the picture's pixels).
- Replacing a scan with editable text is another kind's work: **Open as a text document** makes a copy through the
  text document's import ([Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf)).
- Driving a scanner, and enhancing a scan's picture (straighten, clean, sharpen), are left out
  ([Parity matrix](parity-matrix.md#left-out)).

## Limits

| Constant                 | Value | Why                                                                                    |
| ------------------------ | ----- | -------------------------------------------------------------------------------------- |
| `PDF_SCAN_PICTURE_SHARE` | 0.85  | `(default)` As Dark pages tells a scan from a photograph; safe range 0.7 to 0.95       |
| `PDF_OCR_MIN_DPI`        | 150   | Under it fewer than 9 words in 10 are found (measured: 69.6% at 100 dpi, 92.3% at 150) |
| `PDF_OCR_MAX_DPI`        | 300   | `(default)` Above it time grows and accuracy does not (95.6% at 300)                   |
| `PDF_OCR_WORKERS`        | 2     | `(default)` Half the device's cores, at most 4, at least 1                             |
| `PDF_OCR_LOW_CONFIDENCE` | 0.6   | `(default)` Below it a word is offered for review; safe range 0.4 to 0.8               |
| `PDF_OCR_MAX_LANGUAGES`  | 3     | `(default)` Languages in one run; each is about 3 MB and slows a page                  |
| `PDF_OCR_MAX_WORDS`      | 5,000 | `(default)` Words kept of a page; a dense page holds about 1,000                       |
| `PDF_OCR_WORD_MAX_CHARS` | 64    | `(default)` A word's characters; longer is cut                                         |
| `PDF_SCAN_PAGES_ASKED`   | 25    | `(default)` Pages judged as scans in one ask of the engine                             |

## Share roles

| Role            | Scans                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------- |
| **Editor**      | Recognises, reviews, corrects, includes recognised text in the file                                |
| **Participant** | Recognises, reviews and corrects, as part of Reviewing (F7, ruled): it changes nothing of the page |
| **Viewer**      | Selects, finds and copies text others recognised; recognises nothing                               |

## Keyboard and accessibility

- A scanned page without recognised text tells a screen reader so and names the action
  ([Accessibility](accessibility.md#the-accessible-tree)); once recognised, its words are its tree, in reading
  order.
- Progress is a polite live region, updated at most every five pages; Cancel is reachable while it runs.
- Review recognised text is fully keyed: Enter accepts, Tab moves from Read as to Skip and Accept; the picture is an
  image named "The word as scanned"; the count is a polite live region.

## Telemetry and observability

- `Pdf · Started · Recognition`, `Pdf · Ended · Recognition.<Done|Cancelled|Failed>`,
  `Pdf · Changed · RecognisedTextIncluded`, `Pdf · Changed · RecognisedWordCorrected`. Never a word or a language
  beyond its code.
- Fingerprints: `[pdf] recognition pages=<n> ms=<n> workers=<n> languages=<codes> low-confidence=<n>`,
  `[pdf] recognition-data loaded bytes=<n> cached=<bool>`, `[pdf] recognition failed reason=<reason>`,
  `[pdf] page-scans count=<n> scans=<n> recognisable=<n>`, `[pdf] page-scans-failed pages=<n>`,
  `[pdf] recognised-text-written pages=<n> words=<n> dropped=<n>` (`dropped`: words with no character Helvetica writes),
  `[pdf] recognised-included pages=<n>`, `[pdf] recognised-include-failed <why>`,
  `[pdf] recognised-include-refused name=<refusal> tab=<id>`, `[pdf] recognised-review words=<n>`,
  `[pdf] recognised-word-accepted page=<n> changed=<bool>`, `[pdf] recognised-word-gone page=<n>`,
  `[pdf] recognised-word-picture-failed page=<n>`.

## Errors

| When                                | A person sees                                                          |
| ----------------------------------- | ---------------------------------------------------------------------- |
| The language data cannot be fetched | "Text recognition couldn't load. Check your connection and try again." |
| A page fails                        | "Page 12 couldn't be read." in the summary; the rest carry on          |
| The device runs out of memory       | "This device ran out of memory. Recognise fewer pages at a time."      |
| No text is found on a page          | "No text was found on page 3."                                         |
| No page chosen waits to be read     | "None of these pages is a scan without text."                          |
