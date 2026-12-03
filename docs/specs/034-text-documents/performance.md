# Performance

**Status: specified.** The budgets below hold for what is built; each later area keeps to them.

How fast a [text document](text-document.md) opens and how fast typing reaches the screen and the other people on it,
and what it adds to what the editor downloads. Measured on the first thin build of the kind and held to the
platform's [web performance](../016-platform/web-performance.md) rules.

## Budgets

| Measure                                              | Budget                                                                                            | Measured                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Keystroke to paint, here (Event Timing)              | Every keystroke within one frame (16 ms); none past 50 ms                                         | Max 16 ms over 60 keystrokes                                                                |
| Keystroke to a peer's screen, local stack            | p95 under 100 ms                                                                                  | p50 6 ms, p95 10 ms                                                                         |
| Opening, local stack, unthrottled                    | Surface ready p50 under 1,000 ms; LCP under 2.5 s                                                 | Ready p50 511 ms; LCP 416 ms                                                                |
| Opening, 4x CPU, 4 Mbit/s, 100 ms                    | At most 85% of a canvas document's time on previews (Webber); the nightly guard 95% on its runner | Previews: 4.19 s; a canvas document 4.60 s (91%), quiet rounds (2026-12-03)                 |
| Layout shift while opening                           | CLS under 0.1                                                                                     | 0.005                                                                                       |
| What opening one loads beyond the route's first load | Under 539 KiB gzipped, held by `text-document-weight.spec.ts` (below)                             | 523.5 KiB in 29 files                                                                       |
| The document route's first load                      | Within its budget in `apps/live/first-load-budget.json`; Yjs and the file mapping never in it     | 969 KiB of 1,051 (2026-12-01, plan 0027 Slice 2); no canvas state before a canvas tab shows |

The budget for what opening a text document loads replaces the first thin build's "the surface's own code under
48 KiB" (34 KiB then): the kind has since grown to its parity. Measured with `text-document-weight.spec.ts` (the
JavaScript a fresh page fetches beyond the route's first load until the surface is ready, gzipped as the export
serves it, idle prefetching held off) on the e2e stack, 2026-11-29: 574.3 KiB in 25 files on `main` at `451fe5de6e`,
33% of it run to open and type; 547.8 KiB in 27 files once the dialogs loaded on first use, 34% run (548.4 KiB with
`main` merged at `9242aa41a5`); 523.5 KiB in 29 files once the panels a menu or the toolbar opens did too, 36% run. The
budget is that last result plus 3% `(default)`: room for a dependency's patch release, never for a feature; a feature
that needs more moves something else to first use. Each later slice that loads less lowers it to its own result plus
3%.

The throttled open is measured with `apps/live/e2e/perf/document-open.perf.ts` (`E2E_PERF=1`, the `perf` project,
never on a CI runner): every kind of document, each from a cold cache in its own browser context, alternated three
times, from navigation to its content drawn; medians compared ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md)
"Not yet" holds every kind's).

**Judging a change to the open** (director, 2026-12-03). A change that moves what an open loads is judged on
Cloudflare, where docs.nu runs, never on the local stack alone:

- The change's pull request preview is measured against a **baseline preview** built from the same `main` commit: a
  do-not-merge pull request whose build matches `main`'s, deployed again whenever `main` moves.
- Both previews are opened with `document-open.perf.ts` (`E2E_BASE_URL` the preview), interleaved over several rounds,
  the order alternating; every kind is reported as its median with its spread (lowest to highest), both sides.
- No kind's open may be slower beyond that spread; the text document's share of the canvas's is reported beside it.
- The local stack is a fast screen only. It serves HTTP/1.1 (six connections per host, the api on the same origin),
  where the order of a surface's chunk list moves an open by about 200-300 ms, and Turbopack reorders that list when
  any module of the group changes. So every local run reports the surface core's place in its chunk lists beside it
  (`node scripts/surface-chunk-order.mjs`), and two local runs are compared only where that place matches.

- It was first measured while a text document still loaded the canvas editor around its surface: 15.4 s against a
  canvas document's 15.9 s. [Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md) took the canvas
  out of its load (the route's first load 1,368 to 1,020 KiB).
- Measured again (2026-11-29, load under 5) a text document took 12.8 s against 11.8 s: its surface's code was first
  asked once the editor had hydrated, two seconds after the open read named the tab, while a canvas tab's code was
  asked at once. Asked at the open now ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md) "The
  surface"), and with dialogs and panels loaded on first use, it takes 11.0 s against 11.9 s.
- **Open:** "well below" a canvas document is not reached; it is made a number, at most 85% of a canvas document's
  time (Webber, 2026-12-03; it was 80% `(default)`, which only every first use deferred could reach), reached by moving the canvas state out of the shared state ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#the-editors-state)). Both still download about 4.5 MB of the document page's
  shared script before compression (the e2e stack serves it uncompressed, so its share carries over, not its
  seconds), most of it the editor's shared state that still holds the canvas's
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md) "Not yet"). The budget holds what is
  reached until that split lands.

## A 300-page document

The budgets of [Page layout](page-layout.md#performance) for a long document: 8,000 paragraphs (each two lines and an
empty one), 320 pages, 870,000 characters, typed into on page 158 and pasted into there.

| Measure                                        | Budget                                                              | Measured (load under 5 of 28 cores)               | Measured (load 5 to 8)                                 | Measured (load 12 to 45)                                |
| ---------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------- |
| Keystroke to paint, here (Event Timing)        | Three in four within one frame (16 ms); none past 50 ms `(default)` | 16 ms at the 75th percentile; slowest 32 to 40 ms | 16 ms at the 75th percentile; slowest 32 to 40 ms      | 16 to 40 ms at the 75th percentile; slowest 32 to 80 ms |
| Pages laid out again after a keystroke         | Within the keystroke's frame                                        | 29 ms when the paragraph gains a line             | 1 to 3 ms; 16 to 33 ms when the paragraph gains a line | 35 to 56 ms when the paragraph gains a line             |
| Pages laid out again after a paste of 10 pages | 100 ms                                                              | 13 to 15 ms                                       | 13 to 26 ms                                            | 16 to 29 ms                                             |
| Opening the file (File > Open), laid out       | 1.5 s `(default)`                                                   | 1.15 to 1.26 s                                    | 1.1 to 1.6 s                                           | 1.5 to 5 s                                              |
| The page's heap once collected, opened         | 40 MiB `(default)`                                                  | 32.6 to 33.0 MiB                                  |                                                        |                                                         |
| The page's heap once collected, after typing   | 43 MiB `(default)`                                                  | 35.2 to 35.8 MiB                                  |                                                        |                                                         |

- The open and heap budgets are the slowest and largest of three runs under load 5 (2026-11-29: 1,229 to 1,239 ms;
  32.6 to 33.0 MiB opened, 35.2 to 35.8 MiB after the 60 keystrokes), plus 20%: room for a quiet workstation's
  spread, never for a slower build. The heap is Chromium's JavaScript heap after a forced collection, read through the
  DevTools protocol.
- Three in four within a frame is the 45th quickest of 60 keystrokes; a run whose 46th took 24 ms meets it.
- Before incremental layout every keystroke there took 16 ms or more, three in four 32 to 40 ms and the slowest 48
  to 192 ms.
- A keystroke that gives its paragraph another line moves every later page start, so every later page's spacer is
  drawn again (159 of them): the one keystroke past a frame in most runs.
- That keystroke took 150 to 180 ms at times while a layout made a range per block measured: 8,000 live ranges after
  opening, each updated by every spacer added or taken away. Read through one range, it has not passed 60 ms since.
- The workstation is shared: each run waited for a 1-minute load under 5 and is recorded by the load it ran at.
  Under 5, Event Timing meets both budgets in every run: each keystroke's processing 12 to 13 ms at the median and 14
  to 15 ms at the 75th percentile, its duration to paint 16 ms at the 75th percentile and never past 40 ms. The
  probe's own frame count puts the keystroke that gives its paragraph a line at 56 ms, its layout 29 ms of it: the
  one keystroke a run near the 50 ms budget. At load 12 and above that keystroke reaches 80 ms.
- Measured with `apps/live/e2e/perf/text-document.perf.ts` (`E2E_PERF=1`, the `perf` project) on the e2e stack.
  The probe is not run on CI runners.

## Loaded on first use

- What a text document shows only when asked for, its dialogs and the panels a menu or the toolbar opens, loads on
  first use, never with the surface: the surface draws and is ready without it.
- Once the surface is ready, while the browser is idle, each such part is fetched in turn; a pointer over, or focus
  in, the menu bar or the toolbar fetches every one still missing at once. So a part opened for the first time is
  there already and opens within one interaction (INP under 200 ms); one opened before it arrived appears as it
  does, nothing drawn in its place.
- Code that only an act runs (printing, Download as PDF, Keep a PDF copy, version history, comparing, converting) loads
  the same way: fetched with the parts while idle once the surface is ready, and awaited by the act when it is not in
  yet; one that cannot load fails the act as the act's own failure does, logged `[lazy-module] failed <name>`, and the
  next act fetches it anew.
- A part that cannot load (the connection gone before it was fetched) is closed again and says so in a toast,
  "That could not open. Check your connection, then try again.", logged `[lazy-part] failed <name>`; the next try
  fetches it anew.
- What the surface's opening loads is measured before and after with JS coverage and the analyser's module sizes
  (How it is measured); the budget for it is the result plus a stated margin.

## A keystroke's frame

- The frame that paints a keystroke holds the writing's own work alone: the edit, its live state, and the pages laid
  out again from the paragraph it touched.
- What reads the writing is drawn after that frame is painted, once however many changes came in it: the toolbar's
  pressed states and font size, the ruler, the outline, the footnotes under the writing, the save status, and the
  caret as collaborators are told of it.
- Every React commit while the writing has the focus reads the caret's place in the whole body, so the surface draws
  nothing again for a keystroke that only these parts need.
- What is drawn from the blocks alone (breaks, paragraph boxes, sections, list items) is mapped through an edit of
  text, never worked out again; a list item's own text edited draws the list items again.
- Laying out reads text through one range per document, reused: each range left for the garbage collector makes every
  node added to or taken from the body slower until it is collected (a 320-page layout leaves 8,000).
- A local edit works out no selection in the live state: y-prosemirror walks the body up to the caret for each one,
  read only when a peer's edit arrives, so `patches/y-prosemirror@1.3.7.patch` leaves it unread; an upgrade of
  y-prosemirror carries the patch or drops it once upstream does the same.

## How it is measured

- The production build on the e2e stack (`scripts/e2e-stack.mjs`), Chromium, dark, 1280 by 860.
- **Here**: Event Timing entries of 16 ms or more for `keydown` and `keypress` over 60 keystrokes 40 ms apart.
- **To a peer**: a second browser on an edit link; the time from each of 30 keystrokes until a mutation observer on the
  peer's body sees the character.
- **Opening**: five fresh browser contexts opening the document by its share link until the surface reports ready
  (`data-text-document-surface="ready"`), then the largest contentful paint and the layout shift.
- **Code**: what a fresh page fetches beyond the route's first load until the surface is ready, gzipped, with JS
  coverage of how much of it runs (`text-document-weight.spec.ts`, on CI); and `node scripts/first-load.mjs live`.
- Measured 2026-11-18 on the developer workstation (assumed representative of a recent laptop, not of a phone);
  [A 300-page document](#a-300-page-document) holds a long one to them.
