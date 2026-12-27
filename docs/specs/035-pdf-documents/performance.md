# Performance

**Status: built; every budget is held** ("Measured again" below).

How fast a [PDF document](pdf-document.md) opens, how its pages scroll, what it holds in memory, and what it adds to
what the editor downloads. Measured on the tracer bullet (plan 0022, Phase 4) and held to the platform's
[web performance](../016-platform/web-performance.md) rules.

## Budgets

| Measure                                                  | Budget                                                                                             | Measured                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| The engine's binary (`pdfium.wasm`), gzipped             | Under 2,200 KiB, loaded only with a PDF tab, in its worker                                         | 2,088 KiB (4,647 kB before compression)                         |
| What the engine's worker starts with: the reader         | Under 200 KiB gzipped, loaded only with a PDF tab; a gate of the build                             | 158 KiB, and 38 KiB of the binary's own glue                    |
| The mark faces' shaper (HarfBuzz, its glue, bidi-js), gz | Under 200 KiB, loaded only by a bake whose marks need a mark face                                  | 175 KiB binary, 11 KiB glue, 6 KiB bidi-js                      |
| The reader in the api's bundle (`pdfium.wasm`), gzipped  | Under 7 MiB for the whole api; started only by a bake holding an edited text box                   | 2,139 KiB more: the api 3,693 to 5,832 KiB                      |
| The api's start-up with the reader in its bundle         | Within 50 ms of the api without it; past that, a bake worker of its own                            | 85 to 105 ms active (`wrangler check startup`, median of three) |
| The mark faces' table (their advances), gzipped          | Under 44 KiB `(default)`, in the PDF tab's model chunk, a region of CJK as one face                | About 39 KiB of that chunk's 47 KiB                             |
| A region's table of slices, gzipped                      | Under 40 KiB, loaded only where a mark in that region is drawn or baked                            | 26 KiB (KR) to 33 KiB (SC, JP)                                  |
| The first pages' code                                    | Under 48 KiB gzipped, loaded only with a PDF tab; a gate of the build                              | 19 KiB                                                          |
| The workspace's code                                     | Under 840 KiB gzipped `(default)`, everything it loads beyond the first pages; a gate of the build | 783 KiB                                                         |
| The document route's first load                          | Within its budget in `apps/live/first-load-budget.json`; no engine, surface or model code          | 1,036 KiB of 1,064 (then 1,060); 2 KiB over `main` without PDFs |
| The engine started and the file open, local stack        | Under 500 ms for a file read whole                                                                 | 165 to 331 ms, from 840 bytes to 93 MB                          |
| Opening a short file, local stack, unthrottled           | Surface ready under 1,000 ms; page one drawn under 1,500 ms                                        | Ready 485 to 944 ms; page one 580 to 1,001 ms                   |
| Opening a 1,000-page file, the same way                  | As a short file: every page's size is read without loading a page                                  | Ready 485 to 919 ms; page one 580 to 1,036 ms                   |
| Opening a 100 MB file read whole, local stack            | Page one drawn under 3,000 ms `(default)`                                                          | 93 MB: ready 1,003 ms; page one 1,436 ms                        |
| Layout shift while opening                               | CLS under 0.1                                                                                      | 0.001                                                           |
| Scrolling, unthrottled, at 1,800 and 6,000 px a second   | No main-thread task over 50 ms; the page under the middle of the view drawn in 99 frames of 100    | None; drawn in every frame; frames 17 ms at p95                 |
| Scrolling at 4x CPU                                      | No main-thread task over 100 ms `(default)`                                                        | Slowest 82 ms; frames 50 to 67 ms at p95                        |
| A jump to the end of a 1,000-page file                   | The last page drawn within 500 ms                                                                  | 88 ms; 279 ms at 4x CPU                                         |
| Memory of the page's process, a 1,000-page file          | Under 640 MiB while scrolling `(default)`                                                          | 296 to 415 MiB open; 524 MiB at its peak                        |
| Memory of the page's process, a 100 MB file read whole   | Under `PDF_WORKER_MAX_BYTES` (1 GiB)                                                               | 93 MB: 506 to 545 MiB open; 724 MiB at its peak                 |

- The route's 2 KiB are the kind's hosting: its host, its bus and the room's two branches for its ops. None of
  `@livedoc/pdf-documents` is in a first-load script (a search of every one for the model's and the engine's names).
- A dropped file is a document once its bytes are hashed and stored: 0.5 to 0.9 s for files up to 6 MB, 12.7 s for
  93 MB on the local stack. Page one shows 0.8 to 1.3 s after that.
- The largest contentful paint (272 to 612 ms) is the shell's, not the page's: a canvas is no candidate for it. The
  time to page one above is read from the surface (`data-pdf-page-drawn`).
- A three-line highlight is 670 bytes of live changes, so `PDF_LIVE_CHANGES_MAX_BYTES` (4 MiB) holds about 6,200 of
  them before the stored file is replaced ([Saving](saving.md#limits)).
- At 4x CPU the tasks of 50 to 82 ms while scrolling are a whole-page picture put on its canvas; tiles
  ([Reading surface](reading-surface.md#the-pages)) make each put smaller.
- Taken under load (28 cores, load 34 to 45): the workstation is shared, so the measured numbers are upper bounds.
  One run of the 93 MB file was ended by the machine's low-memory guard, the page's process at 588 MiB, while other
  work had left the machine under a tenth of its memory; the run recorded here was made with 15 GB free. A quiet run
  is still to be recorded.

## Measured again

Measured 2026-12-22 on the production build of `main` with every Phase-20 change in, under load 12 to 18; the table
above keeps the tracer's numbers.

- **Held:** the engine's binary (2,088 KiB gzipped), the document route's first load (794 KiB of 1,051), first pages
  (one page 455 to 809 ms, 14 pages 586 to 1,116 ms, the A1 plan 1,252 to 1,377 ms, 93 MB 1,663 to 2,089 ms),
  scrolling unthrottled (no task over 50 ms, frames 17 ms at p95), a jump to the end (92 to 127 ms; 259 ms at 4x CPU),
  and the 93 MB file's memory (929 MiB at its peak).
- **Layout shift while opening** is 0.001: the comment margin stays out of sight until a card has its place. It was
  0.26 on every open of a PDF with threads.
- **Opening a 1,000-page file** is ready in 619 to 1,162 ms: the room reads its search text 50 pages a drain and
  answers between pages ([Live editing and storage](live-editing-and-storage.md#what-the-servers-make)). Read whole
  in one drain, it held the open 19 s.
- **What a PDF tab loads before page one** is the first pages' 19 KiB, where it was the whole surface: 824 KiB, 450 of
  it the surface's own chunk. The table's 28 KiB was the tracer's, before the surface had its tools.
- **The engine's worker starts with** 158 KiB gzipped, where it was 608 of the 320 allowed then: checking signatures and
  writing a file came with reading one. They are code of their own now ([The first pages](#the-first-pages)).
- **On a slow network** page one shows about a quarter sooner than with the surface loaded whole. Medians of three
  opens in new browsers, 2026-12-22, load 35 to 60, in seconds after the address is opened, before and now:

  | File                | Page one, slow 4G | Page one, fast 4G | Whole surface, slow 4G | Whole surface, fast 4G |
  | ------------------- | ----------------- | ----------------- | ---------------------- | ---------------------- |
  | One page, 840 bytes | 27.0, now 19.7    | 6.5, now 4.9      | 27.0, now 23.9         | 6.4, now 6.0           |
  | 14 pages, 1 MB      | 33.0, now 23.5    | 7.5, now 5.1      | 32.7, now 27.4         | 7.3, now 6.0           |
  | An A1 plan, 6 MB    | 60.1, now 50.9    | 13.6, now 10.1    | 59.2, now 54.1         | 12.8, now 10.3         |

  The document's name shows 5.4 s after on slow 4G, where it took 10.4 s; the menus come with the whole surface, where they
  stood over an empty page from 10.4 s. The engine's binary alone is 12 s of a slow 4G open.

- **On the local stack, unthrottled**, page one of the three is drawn in 320, 761 and 1,465 ms, where it was 1,003, 1,191
  and 1,642; at 4x CPU over fast 4G, the 14-page paper's in 6.4 s, where it was 8.6 s.
- **Scrolling at 4x CPU** has no task over 79 ms, frames 50 to 67 ms at p95. It was 181 to 194 ms: every page was
  laid out again whenever a page was drawn or the view moved, as what every page is handed changed with it
  ([Reading surface](reading-surface.md#the-pages)).
- **Memory scrolling a 1,000-page file** peaks at 584 to 637 MiB of its 640, and the reload holds 462 to 476 MiB
  (`main` beside it on the same machine: 634 to 686 at its peak, 558 to 560 reloaded). It missed while every page
  was a whole page: a page component, its state and its picture's canvas for each of a thousand, all rendered again
  as any page came near view or was first drawn. Now a page far from view is its named region alone
  ([Reading surface](reading-surface.md#the-pages)), only a page that crosses the margin renders, and a canvas
  leaving gives its pixels up at once rather than when it is collected. The page's JavaScript allocates 76 MiB
  over the two scrolls where it allocated 268.

## The first pages

What reading needs loads first; everything else about a PDF loads behind it. Two parts, one surface:

- **The first pages** (`PdfFirstPages`): the document's name, its pill, Back, and the pages. This is what the editor
  loads for a PDF tab, and all that stands between a person and page one beside the engine.
- **The workspace** (`PdfDocumentSurface`): the whole surface, with every menu, tool, panel and dialog.

How one becomes the other:

- The first pages start the engine, read the live changes and the stored file, and open it, once. The workspace takes
  over that engine with the file open in it: nothing is read or parsed a second time.
- **They show only what is true.** With no live change on the stored file, its own pages are the PDF, and they show.
  With any, a page drawn from the file alone could lack a mark or hold a page someone deleted, so the workspace is
  asked for as soon as the changes are read and draws them itself. A password, a refusal or a failure is the
  workspace's to say too.
- **The workspace's code is asked for once the engine has the file open**, so it never shares the network with the
  engine's binary or the file; nor does what the editor fetches ahead for other surfaces, which waits until the workspace
  shows. It mounts once page one is drawn, or `PDF_FIRST_PAGE_WAIT_MS` after the file is open
  where page one takes longer, so a heavy page never keeps the menus away `(default)`.
- **The engine reads first too**: its worker starts with the reader alone, which opens a file and draws its pages. All
  else the engine does (writing, signatures, fields, text, comparing) is code of its own, loaded with the first call that
  needs it, which takes over the reader with the file open in it. It is never loaded ahead: a worker thread loads code by
  standing still for it, and until the workspace asks, a person scrolls through pages that must be drawn.
- **Nothing moves.** The first pages lie where the workspace will lay them: the title row, the menus, the toolbar, the
  rail and a panel remembered as open keep their places, empty, in the shell's colours. The workspace mounts under the
  first pages, which stay until every page in view is drawn in it, or refused in its own frame, then go. At the latest they go
  `PDF_HAND_OVER_MAX_MS` after it mounted, or as the person presses, types or scrolls `(default)`.
- A person who has scrolled the first pages keeps their place in the workspace; one who has not gets the file's own
  [initial view](document-tools.md#initial-view).
- They are drawn in the person's own look ([Dark pages](dark-pages.md)).
- For assistive technology the PDF is still opening until the workspace is there: the status "Opening this PDF…" is
  read, and the pages scroll by keyboard. The keyboard's focus passes to the workspace's pages with the rest.
- **The workspace mounts once.** Who the person is may be known only after the PDF opened, on a slow network above all:
  the first pages then open it again for that person, or, once they gave way, the workspace does so by itself.
- Once the workspace's code is in, as for a second PDF, it mounts at once, with no first pages before it.
- In This Browser the reading of the live changes is code of its own, loaded beside the engine.

## Where the engine runs

The engine reads PDFs in a browser, in the CLI, and on a server for whoever has none of these.

- On a server it runs in a Worker of its own, the **PDF reader** (`apps/api/pdf-reader.toml`), and nowhere else.
- What a file does to the engine it does there, away from every request and every room of the api.
- The api and its rooms ask it over a binding, by the names object storage knows the files by.
- Words, pictures of pages and bakes come back; a room holds no file and runs no engine.
- The PDF reader holds the files' bucket and nothing else: no database, no secret, no address.
- One answer may take its processor 25 s `(default)`, about what a file at the ceiling on content takes to read.
- Its engine holds at most `PDF_SERVER_ENGINE_MAX_BYTES`; past it the engine fails and the Worker stands.
- An engine that failed is let go of, and the next file starts a new one.
- A host that deploys no PDF reader runs the same code in its api Worker, under the same ceilings.
- One door leads to it, `askPdfReader`: whatever asks is counted, marked and refused alike.

The binding costs no request of its own, and the time is paid where it is spent, so a Worker apart costs a deploy.

## What a file asks for

A file of two kilobytes can ask for two million drawings, so its size says little of what reading it takes.
What it asks for is counted from its bytes before the engine has them (`packages/pdf-documents/src/file-asks/`).

- The count walks what the pages name, each thing once with its answer remembered, never what they draw.
- It takes time in step with the file's size: under half a second for every file of the corpus on a busy workstation.
- Where a tree miscounts itself, the larger number counts.
- A file that is encrypted, or writes an object more than once, is counted from a copy the engine writes of it first:
  each object once and open, as the engine has it, before a page is loaded.
- Past `PDF_SERVER_COPY_MAX_BYTES` no copy is made: such a file is left to the reader's own time and memory.
- Forms that draw one another in a circle ask for more than any ceiling.
- Every call that hands the server's engine a file counts it, whichever call it is (`serverEngine`).

| `PDF_SERVER_ASKS` | Ceiling `(default)` | What is counted                                                                | The most measured |
| ----------------- | ------------------- | ------------------------------------------------------------------------------ | ----------------- |
| `objects`         | 250,000             | Objects, and the fields of a form as they are walked                           | 2,070             |
| `pages`           | 10,000              | Pages as the tree is walked, and as it says of itself                          | 1,000             |
| `unpacked`        | 128 MiB             | What the streams the engine unpacks whole come to: content, fonts, objects     | 4.8 MiB           |
| `page-content`    | 4 MiB               | Content on one page, each form, glyph and pattern as often as it is drawn      | 0.9 MiB           |
| `file-content`    | 20 MiB              | The same for all pages, where all are read; for the pages read, where some are | 4.8 MiB           |
| `drawing`         | 2,000 million units | The work of drawing one page, a unit being about 4 ns                          | 419 million       |

Measured on the corpus and on a book of 1,000 pages of 50 lines, which has the most pages and content.

- **Drawing** adds up the pixels of every picture, and for each paint the tiles of its pattern, the steps of its
  colours' functions, the mask it lies under and the glyphs of its Type 3 font.
- The ceiling on drawing holds for the page drawn: a file with one page past it is read, and its other pages drawn.
- What is over the ceilings by none of these counts (large shapes painted by the thousand) ends at the reader's time.
- A file past a ceiling is refused `pdf_asks_too_much`: it draws or unpacks more than the server reads of one file.
- A browser counts nothing: its engine has a worker of the page, a time and a memory of its own
  ([Security](security.md#the-boundary)), and the page says when it stopped.

## A try leaves a mark

A file that ends the engine would end it again each time it is asked for.

- Before the PDF reader has a file, a mark is written in the database that all documents share, by the file's own key.
- It is taken away when the reader answered, a refusal by name included.
- A mark stays and counts where the engine failed, and where its Worker ended.
- Whoever asked may leave: the try goes on without them and settles its own mark.
- A mark nobody settled, as when a deploy ends a room, says nothing of the file and does not count.
  Where the engine runs in the api itself it counts after two minutes, since there the asker ends with the engine.
- After two marks `(default)` the file is not given to the reader again: `pdf_stops_reader`.
- Many documents that hold one file have its marks together.
- Reading and drawing are marked apart, so a file that cannot be drawn is still found by its words.
- A mark holds for one version of the engine and the count (`PDF_SERVER_ENGINE_VERSION`); the next tries anew.
- Storage that does not answer is nothing the file did, and leaves no mark.

## Counted for the asker

- What the PDF reader works is taken from whoever asks: a network, or the token of a Worker of ours with no address.
- A signature checked in a room is taken from the person who signs.
- An answer takes one unit and one more for each 250 ms it took `(default)`, 80 at most.
- What a file last took is taken before it is read again, so many asked at once are held by what they cost.
- An asker has 240 units a minute `(default)`, a minute of the engine's time; past it, `429` `rate_limited`.
- What a room reads for search by itself is taken from nobody: each stored file is read once.
- A host without the limiter holds nobody back.

## What the reader logs

Never a name, an address or content; `blob` is the first eight characters of the file's key.

- `[pdf] reader-ended blob=<8>`: the reader's Worker ended with the file in its hands, or could not be reached.
- `[pdf] reader-failed`, with the error: the engine failed in the reader and was let go of.
- `[pdf] reader-refused reason=time asker=<network|token|person>`: an asker out of its time.

## How it is measured

- The production build on the e2e stack (`scripts/e2e-stack.mjs`), Chromium, dark, 1440 by 900:
  `node apps/live/scripts/pdf-document-measure.mjs <base-url> <file.pdf>... [--cpu 4]`.
- **A dropped file**: the file dropped on the Explorer, until the document's address shows and page one is drawn.
- **Opening**: a new browser with nothing cached opens the document, then reloads it; from navigation until the
  surface reports ready (`data-pdf-surface="ready"`) and page one is drawn, with the layout shift and every
  main-thread task over 50 ms. The surface's `[pdf] opened` line says how long the read and the engine took.
- **Scrolling**: the wheel at a reading pace and a fast one, 8 s each; every frame's length, every main-thread task
  over 50 ms, and whether the page under the middle of the view is drawn in each frame.
- **A slow network**: `--network slow-4g|fast-4g --opens 3` opens the document in new browsers through one throttled link
  (`throttled-proxy.mjs`: 1.6 Mbit/s with a round trip of 150 ms, 9 Mbit/s with 60 ms), which the engine's worker shares:
  a browser's own throttle leaves out what a worker fetches.
- **Memory**: the resident memory of the page's process, which holds the engine's worker, read from the system.
- **Code**: `node apps/live/scripts/pdf-first-pages-gate.mjs apps/live/out`, which the build runs: what the first pages
  load beyond the document route's own scripts, and the workspace beyond them. Beside it the gzipped chunks in the
  export, and `node scripts/first-load.mjs live` against a build of `main`.
- Files: a one-page file of 840 bytes, a 14-page paper (1 MB), a 1,008-page file (1.1 MB), a one-page A1 plan (6 MB)
  and a 5-page file of pictures (93 MB), from the plan's corpus.
- Measured 2026-11-22 on the developer workstation (assumed representative of a recent laptop, not of a phone).
