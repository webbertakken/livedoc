# Spreadsheet performance

**Status: specified; budgets set by the tracer bullet** (plan 0020, Phase 4). The budgets below hold for what is built,
and each later area keeps to them. They are promised for a workbook of up to 200,000 filled cells (default).
The limit (S7, [Spreadsheet](spreadsheet.md#limits)) is 20 million grid cells, filled or not: a workbook past
200,000 filled cells opens and works, and what it still misses is [open work](#open-work).

## Budgets

| Measure                                                | Budget                                                                                      | Measured (tracer)                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Keystroke to paint in a cell, here (Event Timing)      | p95 of keystrokes within 24 ms; none past 100 ms                                            | p95 16 to 24 ms; max 24 to 88 ms over 4 runs                                                                                                                                         |
| A value saved to a peer's screen, local stack          | p95 under 100 ms                                                                            | p50 31 to 39 ms, p95 38 to 49 ms                                                                                                                                                     |
| Opening, local stack, unthrottled                      | Surface ready p50 under 1,000 ms; LCP under 2.5 s                                           | Ready p50 456 to 496 ms; LCP 428 to 500 ms                                                                                                                                           |
| Opening, 4x CPU, 4 Mbit/s, 100 ms                      | Within 5% of a canvas document opened the same way                                          | 15.3 to 15.8 s; a canvas document 15.2 to 15.6 s                                                                                                                                     |
| Layout shift while opening                             | CLS under 0.1                                                                               | 0 unthrottled; 0.005 throttled                                                                                                                                                       |
| The surface's own code                                 | Under 16 KiB gzipped, loaded only with a spreadsheet                                        | 6 KiB                                                                                                                                                                                |
| The file mapping (`@livedoc/sheets/files` and its XML) | Under 24 KiB gzipped, loaded only for File › Open                                           | 11 KiB                                                                                                                                                                               |
| The document route's first load                        | Within its budget in `apps/live/first-load-budget.json`; the engine and mapping never in it | 1,050 KiB of 1,064 (raised from 1,060 for comment threads); 8 KiB left it when the Diagram tour's stage began loading on its first start and `selfLabelled` left the export renderer |

The throttled open above was measured while a spreadsheet still loaded the canvas editor around its surface, its
largest paint a step later (14.0 s against 11.6 s) because the surface's chunk follows the editor's.
[Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md) took the canvas out of its load (the route's
first load 1,368 to 1,020 KiB); the opening budgets are tightened when the open is measured again.

## What is measured

- **Load**: opening a spreadsheet to its first cells drawn, for an empty one, a 50,000-cell one and one of the most
  filled cells promised.
- **Typing**: a keystroke in a cell to its paint; a value saved to every dependent drawn.
- **Scrolling**: frames while wheel-scrolling and jumping (Ctrl+End) at the most filled cells promised.
- **Recalculation**: a one-cell change at the top of a long chain; a full recalculation; on a 4× slowed CPU too.
- **Memory**: the browser heap with a workbook of the most filled cells promised open.
- **Bundle**: the spreadsheet's code and engine, loaded only when a spreadsheet opens, against
  [Web performance](../016-platform/web-performance.md).

## How it is measured

- The production build on the e2e stack (`scripts/e2e-stack.mjs`), Chromium, dark, 1280 by 860.
- **Here**: Event Timing entries of 16 ms or more for `keydown` and `keypress` over 60 keystrokes 40 ms apart, typed into
  one cell after selecting it in the Name box.
- **To a peer**: a second browser on an edit link; the time from each of 30 values' Enter until a mutation observer on
  the peer's grid sees the value.
- **Opening**: five fresh browser contexts opening the spreadsheet by its share link until the surface reports ready
  (`data-spreadsheet-surface="ready"`), then the largest contentful paint and the layout shift; the throttled open once
  each for a spreadsheet and a blank canvas document.
- **Code**: the gzipped chunks of the export holding the surface and the file mapping, and
  `node scripts/first-load.mjs live`.
- Measured 2026-11-18 on the developer workstation (assumed representative of a recent laptop, not of a phone).

## Where it starts (2026-11-18, the Plan Sheet)

- A 50,000-cell Sheet tab: 5.7 s to its first values (seeded through the api), 60 fps scrolling, 73 MB of heap;
  the engine evaluates 50,000 cells in about 250 ms and holds about 350 bytes a cell (verified, measured;
  [Recalculation research](../../research/sheets-open-standard/recalculation.md)).
- Before the compact store, a number cell held about 150 bytes and a formula cell about 400 in the sheet's Map, and
  the engine about 770 more for each formula worked out (verified, measured in Node at 200,000 cells).

## At scale (2026-12-05, plan 0020 Phase 17)

`apps/live/e2e/perf/spreadsheet.perf.ts` opens a workbook of 10 columns by `SHEET_PERF_ROWS` rows by File › Open (nine
numbers and a running total, one chain the sheet long), then opens it again from its room, types, scrolls, jumps with
Ctrl+End and changes the chain's head. It runs on the reference workstation, never on CI, as the text document's does;
it fails only on the keystroke budget above.

| Measure (local stack, Chromium)                     | 100 cells  | 50,000 cells | 200,000 cells |
| --------------------------------------------------- | ---------- | ------------ | ------------- |
| File › Open to the first cells drawn                | 0.4-0.6 s  | 1.8 s        | 12.8-14.6 s   |
| Opened again from its room, first cells drawn       | 0.3-0.4 s  | 4.3 s (\*)   | 0.4 s (\*)    |
| Heap once opened                                    | 19 MiB     | 19.5 MiB     | 20-22.5 MiB   |
| Keystroke p95 / slowest (Event Timing)              | 24 / 32 ms | 24 / 32 ms   | 24 / 48 ms    |
| Wheel scrolling                                     | 60 fps     | 60 fps       | 60 fps        |
| Ctrl+End to the last cell said                      | 9 ms       | 17 ms        | 32 ms         |
| A change at the chain's head worked out to its foot | 0.17 s     | 0.35 s       | 1.7-1.9 s     |
| Longest main-thread task while it is worked out     | 0 ms       | 55 ms        | 121 ms        |

Each finding below is fixed; the table after them is the probe again, twice: with #1284 to #1287, then with every fix
(2026-12-05). A range spans both runs; the keystroke at a million cells fell from 64 to 56 ms (p95) with the
last two.

- Typing at 50,000 cells missed the keystroke budget (p95 40 ms, slowest 96 ms) while every render asked whether any
  formula imports, reading every cell; it is kept now ([Rules](#rules)).
- (\*) Opened again at once (50,000) and 40 s after File › Open (200,000). After an open, the Explorer snapshot of
  the new spreadsheet renders on the server from every cell of the workbook (38 s at 200,000 cells), and the room
  answers nothing else meanwhile: an open in that time waits for it (33 to 36 s at 200,000).
- Most of those 38 s was reading the cells: each was added to its sheet's list by copying the list, so n cells cost
  n²/2 copies (verified, Node and SQLite: 102 s of a 108 s snapshot at 200,000 cells; 0.67 s once grown in place, the
  engine and the drawing 0.3 s of it). Every whole read of a workbook paid it, a write's search text too (a 5,000-cell
  part landing on 100,000 cells: 33 s, then 0.48 s). The lint rule `livedoc/no-copying-append` keeps it out
  ([Linting](../003-system-architecture/linting.md)).
- A million cells (100,000 rows) did not open: File › Open stopped at 92%, its parts each answered slower (34 ms the
  first, 480 ms the 184th), and the 185th never answered. Besides that copying, after each part the room read the
  whole sheet for its search text and counted every cell for its caps; both now read only what the write changed
  ([Content search](../013-workspace/content-search.md#what-is-searched),
  [Sheet store](sheet-store.md#changing-a-sheet)): a 5,000-cell part costs 0.16 s on an empty sheet and 0.31 s on
  900,000 cells (Node, SQLite).
- Typing at a million cells took 192 ms a keystroke (p95): every keystroke walked every cell three times, to say
  whether the selection holds a note, what the formulas call and which rows may grow. Each now reads only the cells a
  change names ([Rules](#rules)).

| Measure (local stack, Chromium, two runs)           | 50,000 cells  | 200,000 cells    | 1,000,000 cells   |
| --------------------------------------------------- | ------------- | ---------------- | ----------------- |
| File › Open to the first cells drawn                | 1.9-2.7 s     | 6.9-9.0 s        | 41-45 s           |
| Opened again at once, first cells drawn             | 0.5-0.7 s     | 1.1-1.5 s        | 0.5-0.6 s         |
| Heap at the end                                     | 24 MiB        | 24-32 MiB        | 31-69 MiB         |
| Keystroke p95 / slowest (Event Timing)              | 16 / 24-32 ms | 16-24 / 24-32 ms | 56-64 / 72-384 ms |
| Ctrl+End to the last cell said                      | 11 ms         | 11-27 ms         | 12-75 ms          |
| A change at the chain's head worked out to its foot | 0.25-0.29 s   | 0.44-0.97 s      | 2.8 s             |
| Longest main-thread task while it is worked out     | 0-51 ms       | 91-100 ms        | 427 ms            |

- The budgets above are promised up to 200,000 filled cells (default): the most this probe has met them at.
- At 50,000 cells (default): File › Open draws its first cells within 3 s, a spreadsheet opened again within 1 s, and a
  change at a chain's head is worked out to its foot within 0.5 s, no task over 100 ms.

### Open work

Past the 200,000 filled cells promised, a workbook misses budgets it is meant to meet in time. Each item is tracked
work, measured at a million cells (100,000 rows of 10 columns), not how a spreadsheet is meant to be:

- **Redraw as values arrive**: after an open, the grid is drawn again each time the Worker sends values (React renders
  of 30 to 70 ms), so a keystroke waits on them: p95 56 ms, slowest 72 to 384 ms, against 24 and 100.
- **Opening a million cells**: File › Open takes 41 to 45 s to its first cells drawn.
- **The chain's long task**: a change at a 100,000-formula chain's head is worked out in 2.8 s, its longest
  main-thread task 427 ms, against none past 100 ms.

## Held in memory

A sheet's cells live in a compact store, the same in the editor, the api and the MCP worker (default):

- **Typed columns**: each filled cell is a slot holding its kind, its number, its style and its row and column, in
  typed arrays; text is held as strings beside them, and a formula as integers in its page (its shape, then its
  references' ids), or as given when a reference names another sheet or keeps positions.
- **Interned**: row and column ids, styles and formula texts are held once each, however many cells name them.
- **Copy on write by pages**: a sheet's next version shares every page of 4,096 slots with the one before but those
  its write touched, so a write costs the same at 50 cells as at 20 million, and undo keeps the version before.
- **Formulas shared by shape**: a formula's shape is its text with each reference taken out; formulas of one shape
  are parsed once, so a filled-down column holds one parse.
- **The order kept**: cells read back in the order they were first written, as before.

| Measure (1 million cells, 100,000 rows of 10 columns)   | Budget             | Measured (Node, 2026-11-18) |
| ------------------------------------------------------- | ------------------ | --------------------------- |
| Held a number cell, in the store                        | 60 bytes           | 46 bytes                    |
| Held a filled-down formula cell of up to two references | 120 bytes          | 76 bytes                    |
| One cell written into the next version of the sheet     | Under 1 ms of CPU  | 30 µs                       |
| Loading the cells from their stored rows                | Under 1.5 s of CPU | 0.7 s                       |

In the room, a cell write reads of a sheet's order only the rows it names, the first and last rows of the sheet's
validation rules and its first row, found by SQLite in the stored chunks, never the whole order (default): which rows
exist and how they lie against one another is all a cell write asks of it. A change of rows or columns still reads
the order it changes.

| Measure (a sheet of 1,000,000 rows, in the room on node:sqlite) | Budget      | Before         | Measured (2026-11-19) |
| --------------------------------------------------------------- | ----------- | -------------- | --------------------- |
| A one-cell write, start to answer                               | Under 50 ms | 180 to 240 ms  | 7 to 14 ms            |
| Memory a one-cell write holds while it runs                     | Under 5 MB  | About 100 MB   | Under 1 MB            |
| A write of 5,000 cells (one write's most), start to answer      | Under 1 s   | (not measured) | 160 ms, 15 MB         |

`apps/api/src/db/sheet-cell-head.test.ts` holds the read (a cell write never reads its rows' order whole); the times
are measured, not held, as CPU budgets bend under CI coverage.

Measured in Node, whose pointers are 8 bytes; a browser's are 4, so a page holds less (inferred).
`packages/sheets/src/cells/cell-map.perf.test.ts` holds the bytes and the write (the write at four times in CI); the load is
held as growth, ten times the cells under thirty times the time, as coverage on a CI runner bends an absolute budget.

`packages/sheets/src/engine/perf.test.ts` holds a 50,000-cell sheet's recalculation by the work it does, everywhere: each
formula worked out once, a change working out again only what reads it (each link of a 5,000-cell chain once), and the change's time against the full
workout's in the same run; its absolute CPU budgets hold only uninstrumented, as coverage slows the engine eightfold.

The engine holds its own values and dependencies by cell number in typed columns
([Recalculation research](../../research/sheets-open-standard/recalculation.md)): each cell it works out or reads one
by one gets a number, found by sheet and position; a value is a kind byte and a number, with text, errors and arrays
beside them; a read of one cell is an edge on two linked lists, a read of a range a record listed under its columns.

| Measure (the 50,000-cell sheet above, Node)     | Budget    | Before (string keys) | Measured (2026-11-20) |
| ----------------------------------------------- | --------- | -------------------- | --------------------- |
| Held by the engine for each formula worked out  | 160 bytes | 766 bytes            | 126 to 128 bytes      |
| Working out every cell, CPU, uninstrumented     | 400 ms    | 196 to 202 ms        | 152 to 174 ms         |
| The page's copy of the values, for each formula | 64 bytes  | (none)               | 50 to 53 bytes        |

`packages/sheets/src/engine/perf.test.ts` holds the bytes everywhere, the copy's too (a value, its cell's number and
its place in the lookup table). The engine's are measured after the same work once, thrown away: the code it compiles
and the counters coverage keeps for that code are held once, not by each formula, and counted in they made the figure
drift with the run (147 to 161 bytes); measured so, it reads the same with and without coverage. Most of the engine's are typed columns grown by doubling, so a sheet
whose cells just pass a power of two holds up to twice what it uses (inferred).

A long chain worked out again holds the page up for no longer than a frame or two, as the engine runs in a Web
Worker: 10,000 links each summing 400 cells, changed at its head, measured as the longest main-thread task from the
change until the last link's value arrives:

| Measure (Chromium, local stack, 2026-11-20)  | The engine on the page | The engine in its Worker |
| -------------------------------------------- | ---------------------- | ------------------------ |
| Longest main-thread task while recalculating | 640 ms                 | 55 ms                    |

`apps/live/e2e/spreadsheet-long-chain.spec.ts` holds the page to it on any machine, however busy.
It holds the Worker's answers back and types: the word shows while the chain's cells still show their last values.
It then lets the answers land: no task that takes in a keystroke or an answer may use 250 ms of CPU or more.

## Rules

- A spreadsheet costs nothing to every other document: its code and engine load on first open.
- Recalculation runs off the main thread; the grid never waits on it, showing a cell's last value until its new one
  arrives.
- Only the cells in view and a screen around them are drawn, and fetched first.
- Nothing grows a list by copying it: n additions cost n copies, never n²/2.
- Nothing a keystroke or a render asks reads every cell: whether the workbook's formulas read cards, import from the
  web or read another spreadsheet comes from the functions each formula calls, counted once and then moved by the cells
  a change names; only a change that renumbers the workbook (rows, columns, sheets, named functions) reads them again
  (default).
- A sheet's rows are fitted to their cells from the cells that may need more than the row height (wrapped, tall,
  turned, or holding a line break): found once, then moved by the cells each change names; a change to rows, columns
  or sheets finds them again (default).

## On a server

- A request to the api works out what it shows: a view, a picture, a file, a range another spreadsheet reads. All its
  formulas together read at most `SERVER_READS_MAX = 3,000,000` cells (default), two to five seconds of a processor;
  each alone is still held to `RECALC_READS_MAX`.
- Past it a formula shows what one too large for its own budget shows: `#NUM!`, "This sheet is too large to
  recalculate at once". What was worked out before stands, and cells that hold no formula are always shown.
- **A file never holds an answer the server does not have.** Such a formula is written without a value beside it, and
  the program that opens the file works it out. A CSV or TSV holds values alone, so it is refused
  (`workbook_too_heavy`, 413).
- The editor has no such budget: that work is the reader's own computer's.
