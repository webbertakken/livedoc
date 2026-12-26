# Files and print

**Status: partly built.** File › Open, File › Import (from the device), Download in `.ods`, `.fods`, `.xlsx`, CSV,
TSV and PDF, Print with its settings, and Convert; the rest is specified.

How a [spreadsheet](spreadsheet.md) comes in, goes out, is printed, copied, shared and synced: Google Sheets' File
menu on LiveDoc's own sharing. Both native formats are equals (C1, ruled 2026-11-18): a workbook keeps the file
format it arrived in ([Standard mapping](standard-mapping.md)).

## Import

**File › Import** (and a file dropped on the grid): a file from the device or a LiveDoc document's file, then:

- **Import File**, a dialog, first asks for the file: **Browse** (or a file dropped on the dialog), the formats below.
  A LiveDoc document's file joins once [file tabs](../006-document/file-tab.md) are built.
- Then it names the file and asks for the **Import Location**, one of the six below, **Insert New Sheet(s)** chosen
  first (default, D589), the text options for a CSV or TSV, and **Import Data** with **Cancel**.
- A file dropped on the grid opens the dialog with that file.
- While the file is read and sent, the dialog says **Importing “<name>”… <n>%**; a file refused says why in the
  dialog, as File › Open does, and nothing changes.
- Anything the file leaves behind opens the [import report](#the-import-report) once the data is in; a new
  spreadsheet shows it there, any other location on this spreadsheet.

| Import location                   | Does                                                       |
| --------------------------------- | ---------------------------------------------------------- |
| **Create New Spreadsheet**        | A new spreadsheet of the file, keeping its file format     |
| **Insert New Sheet(s)**           | Its sheets added after the active one                      |
| **Replace Spreadsheet**           | Every sheet replaced; the workbook takes the file's format |
| **Replace Current Sheet**         | The active sheet replaced by the file's first              |
| **Append to Current Sheet**       | Its rows under the last filled row                         |
| **Replace Data at Selected Cell** | Its cells written from the active cell                     |

- CSV and TSV add **Separator Type** (Detect Automatically, Tab, Comma, Custom) and **Convert Text to Numbers, Dates
  and Formulas** (on by default); encoding detected (UTF-8, UTF-16 with a byte order mark, else Windows-1252).
  - Detect Automatically splits a `.csv` as below and a `.tsv` and a `.txt` by tabs; a Custom separator is one
    character, and **Import Data** waits for it (default, D590).
  - Convert off keeps every field as its text, never a number, date or formula (an empty field stays empty).
- **Insert New Sheet(s)** adds the file's sheets after the active one, in the file's order, each with its cells,
  layout, pictures and comments, as Insert › Sheet adds one (default, D591):
  - A name the spreadsheet already has takes the next number ("Data 2"), listed as the report's sheet names
    are; a table takes a free name (D451).
  - A named range whose name the spreadsheet already has is left out and listed.
  - What the file holds for the whole workbook stays behind and is listed: its named functions and its kept content
    ([Standard mapping](standard-mapping.md#unknown-content)); the spreadsheet keeps its own format and settings.
  - Sheets past the spreadsheet's 200 are left out and listed; a part the api refuses takes every sheet the import
    added back out and says the file could not be imported.
  - The sheets added are one undo step: Undo takes them all back out.
  - In a spreadsheet in This Browser, a file's pictures and comments are left out and listed, as such a spreadsheet holds
    none; so in one made there by File › Open or Create New Spreadsheet.
- **Replace Spreadsheet** puts the file's sheets in place of every sheet, as Insert New Sheet(s) adds them, then
  deletes the sheets that were there; each file sheet keeps its own name (default, D592):
  - The workbook takes the file's format, as Convert would; a CSV or TSV leaves it as it is.
  - Its name, settings, named functions and sharing stay the spreadsheet's.
  - It is one undo step: Undo puts the old sheets and format back and takes the file's sheets out.
  - The open sheet stays until the file's are in, so a file's sheets past 199 are left out and listed.
- **Replace Current Sheet**, **Append to Current Sheet** and **Replace Data at Selected Cell** take the file's first
  sheet's cells, as a paste of a sheet's own cells takes them (default, D593):
  - Each cell's value or formula, format and note; a formula shifted by the distance moved, reading the file's other
    sheets by their names.
  - Replace Current Sheet first empties every cell of the active sheet (its value, format and note) and its merges,
    then writes from A1; the sheet keeps its name, its sizes and everything else it holds.
  - Append writes from column A of the row under the last row holding a value or formula (the first row of an
    empty sheet).
  - Replace Data at Selected Cell writes from the active cell.
  - Past the grid the sheet grows up to its limits and the rest is cut, said as a paste's is.
  - One undo step, as a paste is; a protected range refuses it as it refuses a paste.
  - What the file holds beyond those cells is left out and listed in one line ("Only cells" below).
- Telemetry: `Spreadsheet · Imported · <Format>`, and `Spreadsheet · Imported · <Location>`
  (`NewSpreadsheet`, `InsertSheets`, `ReplaceSpreadsheet`, `ReplaceSheet`, `AppendRows`, `AtSelectedCell`).
- File › Import is an Editor's; Create New Spreadsheet stores what it makes where File › Open does
  ([What is made from a document](../006-document/offline-mode.md#what-is-made-from-a-document)).
- Files: `.ods`, `.fods`, `.xlsx`, `.xlsm` (an XLSX workbook, its macros dropped and reported, never run:
  [D85](standard-mapping.md#defaults)), `.xls` is refused ("Save it as .xlsx first", default), `.csv`, `.tsv`, `.txt`
  (as TSV).
- Every guard of [Security](../../research/sheets-open-standard/security.md) applies, each with its named rejection.
- **File › Open** takes a `.pdf` too: it opens as a new PDF document beside this one, not as a spreadsheet
  ([Files, print and sync](../035-pdf-documents/files-print-and-sync.md#opening)) `(default)`.
- **File › Open** takes a file as a new spreadsheet (Create New Spreadsheet) with the text options' defaults; a
  `.csv`, `.tsv` or `.txt`:
  - Its text is read as UTF-8 (a byte order mark or none), as UTF-16 when a byte order mark says so, else, when it
    is not UTF-8, as Windows-1252 (default, D117).
  - A `.csv` is split by the separator it was written with, by the rules of [Sheet](sheet.md#csv) (comma,
    semicolon or tab); a `.tsv` and a `.txt` by tabs (default, D117).
  - Its one sheet is named after the file and holds at least a new sheet's grid; each value is read as if typed in
    the workbook's locale, so numbers, dates, percentages and formulas are read as such
    (Convert Text to Numbers, Dates and Formulas on, as by default).
  - It is read up to the workbook's limits, each cut named in the read's losses, as any file's.
  - The spreadsheet is made in the format a new one is ([Spreadsheet](spreadsheet.md#making-a-spreadsheet)), with
    Google's meaning, as its formulas are typed (default, D117).

### A file sent in parts

- A file is read up to the workbook's limits ([Spreadsheet](spreadsheet.md#limits)): a sheet's rows and columns, the
  rows over every sheet, the grid's cells and 200 sheets; past them it is cut, each cut named in the read's losses
  (shown to the person in the [import report](#the-import-report)).
- The new spreadsheet is made with each sheet's first 1,000 rows and 26 columns and as many of its cells as one
  request of 4 MB carries; the rest follows in writes, in order: each sheet's other rows, its other columns, its
  cells, then the charts read from the file ([Charts in the file](standard-mapping.md#charts-in-the-file)) in one
  layout write once every cell they read is there, each write within a write's own limits (default, D86).
- Then what the file holds that the model does not, its kept content ([Standard
  mapping](standard-mapping.md#unknown-content)), up to its sizes (D113), in requests of its own (D114).
- While it is sent, the title row shows **Opening “<name>”… <n>%**, the share of rows, columns and cells sent.
- A part refused moves the half-made spreadsheet to the Bin and says the file could not be opened; nothing half-made is
  left in the Explorer.

### The import report

- A file opened that left anything behind opens its spreadsheet with the **import report**, a dialog titled
  **Opened “<name>”** saying "Some of what the file holds is not in the spreadsheet:", then one line a kind, counted,
  naming up to three sheets, cells, codes or parts, as the conversion dialog lists ([Converting](#converting)), and
  **OK** (default, D120).
- It is shown once, to the person who opened the file, on the spreadsheet the file made; nothing left behind is
  silent, and a file that left nothing behind opens without it.
- A file imported into this spreadsheet (File › Import's other locations) shows it here once the data is in, titled
  **Imported “<name>”** (default, D589).
- Its lines, in this order (default, D120):
  - **Sheets**: "3 sheets past the 200th are left out"; "1 chart sheet is left out: Chart1".
  - **Limits**: "1 sheet is cut to the spreadsheet's limits: Data"; "Cells past the first 2,000,000 are left out of
    1 sheet: Data" ([Limits](#limits)).
  - **Formulas**: "4 formulas LiveDoc cannot read keep only their last values: Data!B2, Data!B3 and Data!C9" (a
    reference to another workbook, a table's structured reference).
  - **Named ranges**: "2 named ranges LiveDoc cannot read are kept for the file: Rate and Mine"
    ([Named ranges in the file](standard-mapping.md#named-ranges-in-the-file)).
  - **Tables**: "1 table LiveDoc cannot read stays plain cells: Sales"
    ([Tables in the file](standard-mapping.md#tables-in-the-file)).
  - **Filters**: "2 filter columns LiveDoc cannot read are left unfiltered: Data!C1 and Data!F1" (a top ten, a colour
    or icon filter, a condition LiveDoc has none for; a view past 50, named by its name)
    ([Filters in the file](standard-mapping.md#filters-in-the-file)).
  - **Slicers**: "1 slicer LiveDoc cannot read is left out: Data" (one in LiveDoc's record it cannot read) and
    "Slicers LiveDoc cannot read stay as the file had them on 1 sheet: Data" (Excel's, kept as they came)
    ([Filters in the file](standard-mapping.md#filters-in-the-file)).
  - **Protection**: "1 protected sheet frees more than 50 ranges; the rest stay protected: Data"
    ([Protection in the file](standard-mapping.md#protection-in-the-file)).
  - **Named functions**: "1 named function LiveDoc cannot read is kept for Excel: TOOLONG"
    ([Named functions in the file](standard-mapping.md#named-functions-in-the-file)).
  - **Text**: "1 cell's text is cut to 50,000 characters".
  - **Left-out functions**: "2 formulas use functions LiveDoc leaves out and keep the values the file last showed:
    GOOGLEFINANCE" ([Left-out functions](formulas.md#left-out-functions)).
  - **What may run**: "The file's macros are removed and never run"; "The file's digital signature is removed, as
    LiveDoc changes what it signed"; "2 embedded objects are left out".
  - **Kept content**: "3 things the file holds could not be kept"
    ([Standard mapping](standard-mapping.md#unknown-content)).
  - **Number formats**: "2 number formats LiveDoc cannot read are left out: Data!A1"; "1 number format is shown as
    near as LiveDoc can: [$-F800]dddd"; "Formats over long runs of empty cells are left out of 1 sheet: Data".
  - **Styles**: "Rotation, indents, patterned fills and other styling are left out of 2 sheets: Data and Totals".
  - **Format rules**: "1 conditional formatting rule LiveDoc cannot read is left out: Data!A2"
    ([Format rules in the file](standard-mapping.md#format-rules-in-the-file)).
  - **Validation rules**: "1 data validation rule LiveDoc cannot read is left out: Data!A2"
    ([Validation in the file](standard-mapping.md#validation-in-the-file)).
  - **Sizes**: "Row heights and column widths past the most a sheet holds are left out of 1 sheet: Data".
  - **Charts**: "Charts are left out of 1 sheet that keeps the file's own drawings: Data"
    ([Charts in the file](standard-mapping.md#charts-in-the-file)).
  - **Pictures**: "2 pictures over the cells are left out, as the image gallery did not take them or their sheet
    was full: Data"
    ([Pictures in the file](standard-mapping.md#pictures-in-the-file), D628).
  - **Sheet names**: "2 sheet names are changed to fit: “Data” becomes “Data (2)”".
  - **Named ranges taken**: "2 named ranges are left out, as the spreadsheet already has their names: Rate and Mine"
    (Insert New Sheet(s), Replace Spreadsheet).
  - **Workbook parts**: "The file's named functions and kept content stay behind, as its sheets join this
    spreadsheet" (Insert New Sheet(s), Replace Spreadsheet).
  - **Pictures**: "2 pictures are left out, as a spreadsheet in This Browser holds none: Data".
  - **Comments**: "3 comments are left out, as a spreadsheet in This Browser holds none: Data".
  - **Only cells**: "Only the first sheet's cells are imported: 2 other sheets, merges and charts are left out",
    naming up to three of other sheets, merges, sizes, charts and pictures, filters, rules, tables, named ranges,
    protections, comments and kept content (Replace Current Sheet, Append, Replace Data at Selected Cell).
- A file's preview picture (its thumbnail) is not listed: it shows nothing in the sheet, and LiveDoc's files carry
  none.

### Import security

Every case of [Security](../../research/sheets-open-standard/security.md) is a test citing it
(`packages/sheets/src/files/import-security.test.ts`), each with its named rejection or its line in the import report:

- A file past 100 MB is refused before it is read (`package_too_large`); so is a package inflating past 200 MB or
  holding more than 5,000 entries. One entry's inflation ratio has no cap of its own: deflate's is at most 1,032 to 1,
  and the shared budget bounds what every entry inflates to (default, D122).
- A DOCTYPE is refused (`xml_doctype_refused`); no entity is ever resolved.
- Macros, scripts, signatures and embedded programs are dropped, never run and never written back, and listed.
- A text cell starting `=` stays text, never a formula; a CSV download writes it safe ([Sheet](sheet.md#csv)).
- A link opens only by an allowed scheme ([Formulas](formulas.md#functions)); a reference to another workbook keeps its
  last value, listed as a formula LiveDoc cannot read.
- However few bytes repeat them, a file makes at most 200 sheets (`sheets_cut`) and 2,000,000 cells (`cells_cut`);
  its names and other kept content stay within their sizes (`kept_too_large`, D113). Styles make no table in the
  model: each cell carries its own format, so a file's styles cost no more than its bytes and the cells they format.
- Fetching functions and regular expressions are guarded where they run ([Formulas](formulas.md)), and tested there:
  fetches to private addresses in `apps/api/src/public-fetch.test.ts`, fetches made by the Worker, never the viewer's
  browser, in `apps/live/lib/api/sheet-imports.test.ts`, and catastrophic patterns in
  `packages/sheets/src/formula/regex-cost.test.ts`.

## Download

**File › Download**: Microsoft Excel (.xlsx), OpenDocument (.ods), Flat OpenDocument (.fods), PDF (.pdf), Web Page
(.html, zipped), Comma-Separated Values (.csv, the active sheet), Tab-Separated Values (.tsv, the active sheet).

- The workbook's own format downloads as it is; the other format is a **conversion** (below), listing its losses in
  the dialog before the download runs (**Download** and **Cancel**); the download is a converted copy, and the
  workbook keeps its own format.
- CSV and TSV are injection-safe, as today ([Sheet](sheet.md#csv)).
- **PDF (.pdf)** opens the print settings view ([Print](#print)) with **Export** in place of **Next**: Export
  downloads the PDF Print would print, as `<spreadsheet>.pdf` (D594).
- **File › Keep a PDF copy in LiveDoc**, an item beside Download, so a download gains no step (director, 2026-11-28),
  opens the same view with **Keep** in place of **Next** `(default)`. Keep writes the PDF Export would, its Subject
  "Made from ‹name› (‹address›)", and stores it as a
  [PDF document](../035-pdf-documents/files-print-and-sync.md#other-kinds-meeting-a-pdf) named as the spreadsheet,
  kept where the spreadsheet is (LiveDoc, or This Browser for one there), in the folder the person's new documents go
  to. The view closes, and a toast says "Kept a PDF copy of “‹name›”." with **Open** (the copy in a new tab)
  `(default)`; a copy that cannot be kept says "The PDF copy couldn’t be kept. Try again." in the bar. Anyone who
  may download may keep a copy, as a text document's.
- **Web Page (.html, zipped)** downloads `<spreadsheet>.zip`, as Google's: a page `<sheet>.html` for each sheet not
  hidden, in the sheet bar's order, and a `resources` folder with `sheet.css` and the pictures the pages show
  (D702).
  - A page is the sheet as a table under its name: its column letters and row numbers, then its cells from A1 to the
    last filled cell or the last cell a chart or an image over cells covers, in rows and columns not hidden, each as
    the grid draws it (its text as shown, font, size, colour, fill, alignment, wrapping, borders, merged cells, a link
    by an allowed scheme, a sparkline, a dropdown chip, a picture in a cell kept in proportion), at the grid's
    column widths and row heights.
  - Its images over cells and its charts sit over the cells where they sit in the grid, images under charts; a
    chart is drawn on its card in light colours, as an SVG in the page.
  - A page is HTML and CSS alone: no script, no address outside the zip.
  - A file name is the sheet's name with `\ / : * ? " < > |` and control characters made `_`; a name taken twice
    over, ignoring case, gets ` (2)`, ` (3)` and so on.
  - A picture that cannot be read is left out of its page; the zip still downloads.
  - While the zip is made a notice says "Making the web page…"; one that cannot be made says "The web page
    couldn’t be made. Try again."; a workbook whose pages hold more than 500,000 cells says "This workbook is too
    large for a web page. Download it as Excel instead." (`SHEET_WEB_PAGE_CELLS_MAX`).
  - Telemetry: `Spreadsheet · Exported · Html`.
- Built for CSV and TSV: the open sheet's every row and column up to its last filled cell or the last value a spill
  or pivot table shows, each value as shown, written by the api (in this browser for a spreadsheet in This Browser) as
  `<spreadsheet> - <sheet>.csv` (or `.tsv`), UTF-8; a TSV is a CSV with tabs for commas, quoted the same way, so it
  reads back whole (default, D118).

## Converting

- **File › Convert to Excel (.xlsx)** or **Convert to OpenDocument (.ods)**: changes the workbook's file format, one
  undo step, after a dialog listing what the other format cannot hold ("3 filter views will be dropped") with
  **Convert** and **Cancel**. Nothing is lost silently.
- Converting changes the file format alone: the sheets, their names, cells and formulas stay as they are in LiveDoc,
  and what the new format cannot hold is what each file written in it leaves out (default, D87). What the old file
  carried that LiveDoc does not model is left behind ([Standard mapping](standard-mapping.md#unknown-content)).
- The dialog, **Convert to Excel?** (or **Download as Excel?**, and the same for OpenDocument), lists what the new
  format's file cannot hold that the old one could, one line a kind, counted, with up to three names
  (default, D88):
  - **Named functions**, first: "2 named functions are left out: CONTAINS and TWICE", as an OpenDocument file holds
    none ([Named functions in the file](standard-mapping.md#named-functions-in-the-file)).
  - **Sheet names**: "2 sheet names are cut to Excel's 31 characters: “Quarterly results for the northern…” becomes
    “Quarterly results for the north”".
  - **Formulas other apps cannot calculate**: "3 formulas keep only their last values in Excel, which has no
    EUROCONVERT or EASTERSUNDAY"; a formula Excel's grammar cannot hold for another reason says so without names.
  - **Formulas written as values**: "2 formulas are written as their values only" (a spilled range, an intersection or
    a union in OpenDocument; a formula past Excel's 8,192 characters).
  - **Text**: "1 cell's text is cut to Excel's 32,767 characters".
  - **Columns**: "Columns past XFD are left out of 1 sheet: Wide" (Excel's last column; a workbook reaches ZZZ).
  - **Formulas that may answer differently**: "2 formulas may answer differently in OpenDocument: CEILING and SORT",
    each formula calling a function the spreadsheet's meaning (Google's for one made in LiveDoc) and the new format's
    standard answer differently ([The file's meaning](formulas.md#function-catalogue), D100). Converting gives a
    spreadsheet with a file's meaning the new format's; one with Google's keeps it.
  - **Validation rules other apps hold more simply**: "3 data validation rules work more simply in Excel: option
    colours, chips and arrows, multiple selections and checkboxes", counted by rule, naming what is lost in this
    order; listed on every conversion and download to the other format, as both formats carry the same standard rule
    ([Validation in the file](standard-mapping.md#validation-in-the-file)). "in other apps" for OpenDocument.
  - **Protections other apps hold more simply**: "2 protections work more simply in Excel: protected ranges and
    warnings", counted by protection, naming what is lost in this order (protected ranges, warnings); listed on every conversion and download to the other format, as
    validation rules are ([Protection in the file](standard-mapping.md#protection-in-the-file)). "in other apps" for
    OpenDocument.
  - **Pivot tables other apps hold more simply**: "2 pivot tables work more simply in Excel, without custom summaries
    and grouping", counted by pivot table, naming what is lost in this order (summaries it has no function for, custom
    summaries, calculated fields, sorting by a value, grouping, filters by condition, filters by formula, repeated row
    labels), as both formats carry the standard form beside LiveDoc's record
    ([Pivot tables in the file](standard-mapping.md#pivot-tables-in-the-file), D606). "in other apps" for OpenDocument.
  - **Filter views and slicers**, to OpenDocument: "2 filter views and 1 slicer are left out", as an OpenDocument
    file holds neither ([Filters in the file](standard-mapping.md#filters-in-the-file)).
    To Excel, a slicer over a range that is not a table: "1 slicer is not seen by Excel", kept in LiveDoc's record.
  - **File passwords**: "1 protected sheet leaves its file password behind", a password hash read from a file of the
    other format, which a file of this one cannot carry (D351).
  - **Kept from the file**: "4 things kept from the OpenDocument file stay behind: drawings, notes and named ranges",
    the kept content ([Standard mapping](standard-mapping.md#unknown-content)) counted by element, named by kind, the
    three most common first; it stays with the spreadsheet, and converting back writes it again (D109).
  - When there is none: "Everything in this spreadsheet fits the Excel format."
- While it checks, the dialog says **Checking what the .xlsx file can hold…** with **Convert** off; a check that fails
  says "This spreadsheet could not be checked. Try again." with **Try Again** and **Cancel**, and nothing changes.
- A conversion the api refuses or cannot reach closes the dialog and says "The spreadsheet could not be converted. Try
  again." in the title row; the format stays as it was.
- **Undo** converts back, and **Redo** again, without the dialog: nothing in LiveDoc changed but the format and its
  meaning, which undo restores with it, so the way back loses nothing.
- Everyone on the spreadsheet sees its new format at once, in the title row's pill.
- Telemetry: `Spreadsheet · Converted · <Format>` (`Xlsx`, `Ods`), the format it went to.

## Print

**File › Print**, the toolbar's Print and Ctrl+P open the **print settings view** over the whole window, as Google's:
the pages on the left as they print, the settings on the right, and a bar above with **Cancel** and **Next** (or
**Export**, from Download › PDF).

- **Print**: Current Sheet, Workbook (every sheet not hidden, in the sheet bar's order), Selected Cells (the
  selection's range on the open sheet; offered only when more than one cell is selected).
- **Paper Size**: Letter, Tabloid, Legal, Statement, Executive, Folio, A3, A4, A5, B4, B5.
- **Page Orientation**: Portrait, Landscape.
- **Scale**: Normal (100%), Fit to Width, Fit to Height, Fit to Page, Custom Number (10% to 400%). A fit shrinks
  the cells to the page's width, height or both, and never enlarges them.
- **Margins**: Normal (0.75 in top and bottom, 0.7 in left and right), Narrow (0.25 in), Wide (1 in), Custom
  Numbers (each side 0 in to 3 in, in inches).
- **Set Custom Page Breaks** (Current Sheet only, offered while it prints on more than one page): the pages give way
  to the sheet at its print scale, every page break drawn across it, a custom one solid and an automatic one dashed,
  and the bar says **Cancel**, **Reset Breaks** and **Confirm Breaks** (D598).
  - A break dragged, or moved a line at a time with the arrow keys once focused, to another row or column line between
    the breaks on either side becomes a custom break there; the breaks after it are worked out again.
  - A custom break starts a new page in every scale, the fit worked out on the whole sheet first; a page still too
    big for the paper gets an automatic break where it runs out (D598).
  - **Reset Breaks** drops every custom break; **Confirm Breaks** takes the pages back with the breaks drawn;
    **Cancel** and Escape take them back as they were. The breaks are kept with the other settings (D596).
  - Each break is a separator named "Page break before row 12" (or "column D"); the frozen rows and columns a page
    repeats are drawn once, at the top and left, and take no break.
  - A custom break before a hidden line starts its page at the next line shown; one whose line is deleted goes with
    it; a sheet holds at most 1,026 custom breaks each way, Excel's (`SHEET_PRINT_BREAKS_MAX`).
- **Formatting**: Show Gridlines, Show Notes, Page Order (Down, Then Over; Over, Then Down), Alignment (Horizontal: Left,
  Centre, Right; Vertical: Top, Middle, Bottom), each page's cells placed in its printable area by it.
  - **Show Notes** prints each sheet's notes after its cells, on pages of their own under the heading "Notes", each
    note its cell's address and its words, row by row; only the notes of cells the print covers, in lines not hidden.
    The note pages carry the header and footer and count in the page numbers and the 1,000 pages (D599).
- **Headers and Footers**: Page Numbers (the footer's right, `1 of 3`), Workbook Title (the header's left), Sheet
  Name (the header's centre), Current Date and Current Time (the header's right), drawn in the margin's middle;
  **Edit Custom Fields** writes each of the six places' words, with the page number, page count, title, sheet name,
  date and time as fields among them.
  - It shows six labelled boxes, Header Left, Centre and Right and Footer Left, Centre and Right, each up to 200
    characters, and **Insert Field** (Page Number, Page Count, Workbook Title, Sheet Name, Date, Time), which puts
    the field where the last box's caret was, as `{page}`, `{pages}`, `{title}`, `{sheet}`, `{date}` or `{time}`;
    the checkboxes above follow what the boxes say (D700).
- **Repeat Frozen Rows** and **Repeat Frozen Columns**: the sheet's frozen rows on top of every page, its frozen
  columns at the left of every page.
- What prints of a sheet: its cells from A1 to the last filled cell (a value, a format, a border or a spill) or the
  last cell a chart or an image over cells covers, in rows and columns not hidden, each drawn as the grid draws it
  (fills, borders, text as shown, its font, colour, alignment and wrapping, merged cells, turned text at its angle,
  stacked text a character a line, sparklines, dropdown chips and arrows, pictures in cells kept in proportion in
  their cells), then its images over cells and its charts over them, split into pages along its rows and columns
  (D595).
  - A chart or an image over cells prints where it sits over the cells, at the print's scale, a chart on its card in
    light colours; each page prints the part of it over that page's cells, so one a page break crosses goes on over
    the next page, and the repeated frozen rows and columns carry their part only on the first pages (D701).
  - A picture that cannot be read (deleted, or out of reach) is left out of the pages; the PDF is still made.
- Every page is drawn as it prints, and Next and Export make one PDF of them with LiveDoc's one PDF writer: Next
  hands it to the browser's own print, and where the browser cannot print a PDF, its pages as pictures, as a text
  document's print is ([Printing](../034-text-documents/files-and-print.md)); Export downloads it.
- While the PDF is made, the bar says **Making the PDF…** with Next and Export off; a PDF that cannot be made says
  "The PDF couldn’t be made. Try again." in the bar; a print the browser blocks says "Your browser blocked printing.
  Export the PDF and print it from there."
- A sheet still loading its rows says "The sheet is still loading. Try again in a moment." with Next and Export off.
- A sheet with nothing to print shows one empty page; a print past 1,000 pages says "This print is longer than
  1,000 pages. Print fewer cells, or scale them down." with Next and Export off.
- Print settings are kept per sheet in the workbook: the view opens on the open sheet's, and Next or Export keeps
  what changed on that sheet, one undo step, for an Editor (D596); a Workbook print lays out every sheet in the
  view's settings. A Participant's or a Viewer's changes are for that print alone.
- Escape is Cancel; the view gives the grid its keys back as it closes.
- Telemetry: `Spreadsheet · Exported · Pdf` on Export, `Spreadsheet · Exported · PdfCopy` on Keep,
  `Spreadsheet · Exported · Print` on Next, and the settings kept as the sheet change `PrintSettings`.

## Copies, sharing and publishing

- **File › Make a Copy**, and the title row's **Make a copy** for whoever may not share, open the shell's **Copy
  document** dialog, the text document's ([Make a copy](../034-text-documents/files-and-print.md#make-a-copy)): its
  name, folder, Share it with the same people, primary, refusals and new browser tab alike. The copy is a new
  spreadsheet in the same file format (its pill the source's), its sheets, cells, notes, settings, named functions and
  kept content with it ([Copies and exports](sheet-store.md#copies-and-exports)).
  - **Copy comments**, off (Google's): off, the copy holds no comment thread; on, each open thread on a copied sheet,
    its comments, reactions and assignee as they are, anchored to the same cells (default, D703).
  - **Include resolved comments**, off, shown only while Copy comments is on: off, resolved threads are left out
    (default, D703).
  - Neither is offered to a Viewer, who receives no thread (D655), nor for a spreadsheet in This Browser, which holds
    none (D656).
  - A refusal is logged `[spreadsheet] copy refused`, a copy left private `[spreadsheet] copy not shared`; a copy made
    sends `Document · Duplicated · Spreadsheet`.
- **Share** is LiveDoc's share dialog; neither it nor Publish to Web names Google.
- **File › Share › Publish to Web** (default, D704) is LiveDoc's public view of the whole workbook, through its own
  sharing: published is an active view link to All tabs ([Share roles](../013-workspace/share-roles.md)). It is the
  owner's, as every share link is; nobody else sees the item.
  - The **Publish to the web** dialog says "Anyone with the link can see this spreadsheet, without signing in. It
    stays up to date as the spreadsheet changes." Under it, **Link** and **Embed** tabs.
  - **Opens on**: **First sheet**, or a sheet shown in the sheet bar; a sheet adds `#t=<its tab>` to the link and the
    embed. It reads "Every sheet is visible." under it, whichever is chosen: a choice of start, never a scope.
  - Not yet published, the primary is **Publish**: it makes the view link, as Share's Anyone with the link does.
  - Published, the Link tab shows the share view's address (`/document/shared?s=<code>`) and the Embed tab the
    embed's `<iframe>` ([Embeds](../013-workspace/embeds.md#share-dialog)), each in a read-only field with
    **Copy**; **Stop publishing** turns off every active view link to All tabs, in Share too, as the dialog says.
  - With a share password, it says "People are asked for the share password."
    ([Share password](../013-workspace/share-password.md)).
  - A refusal is said in the dialog ("Publishing didn't work. Try again."); logged `[spreadsheet] published`,
    `[spreadsheet] unpublished`, `[spreadsheet] publish failed`; telemetry `Document · Shared · Publish`,
    `Document · Removed · Publish`, and Copy's `UI · Copied · ShareLink` or `EmbedCode`.
  - **One sheet alone is not published (gap)**: a sheet's formulas read the others, and formulas are worked out in
    the browser, so a view of one sheet that hides the rest needs values worked out on the server first.
- **Rename** is the title row's ([Office shell](../004-interface-design/office-shell.md)).
- **Make Available Offline is left out** (director, 2026-12-05, as for a text document): Google's keeps a copy that
  opens with no connection, which needs a service worker LiveDoc has not got
  ([Live editing and storage](../034-text-documents/live-editing-and-storage.md)); File has no such item, a
  spreadsheet keeps going through a dropped connection, and This Browser holds one wholly here.
- **Details** opens the shell's Details dialog, read only, for every level, as a text document's
  ([Details](../034-text-documents/files-and-print.md#details)): the shell's rows (Owner, Location, Created, and
  Modified as the last save's day and time), then the spreadsheet's own (default, D804):
  - **Format**: "OpenDocument spreadsheet (.ods)", "Flat OpenDocument spreadsheet (.fods)" or "Excel workbook
    (.xlsx)".
  - **Sheets**: how many the workbook holds, hidden ones included.
  - Nothing to confirm, so no button row: its × and Escape close it, and the grid has the focus back. Opening it is
    logged `[spreadsheet] details` and counted `UI · Used · SpreadsheetDetails`.
- **Move to Trash** (Google's Move to Bin) is LiveDoc's [Trash](../013-workspace/trash.md), as a text document's
  ([Trash](../034-text-documents/files-and-print.md#trash)): the same delete as everywhere, no question first; the
  editor goes to the Explorer, which says "“‹name›” deleted" with **Undo**; a refusal keeps the spreadsheet open and
  says "Could not delete “‹name›”. Try again." It is drawn only for whoever may delete the document (its owner, or a
  member of its team), and is named Trash as LiveDoc names it everywhere (default, D805).

## Repositories

- A repository link at the `files` level writes a spreadsheet as its native file ([Native files](../027-repositories/native-files.md)):
  an ODF workbook as `.fods` where the link asks for diffs (default), else `.ods`; an XLSX workbook as `.xlsx`.
- A changed file in the repository folds back: changed only there, its sheets replace the spreadsheet's as
  [Import](#import)'s Replace Spreadsheet does; changed in LiveDoc too, its rows and cells merge three ways, one sheet
  changeset a sheet ([Native files](../027-repositories/native-files.md#a-spreadsheet)).
- The CLI's `livedoc` commands read and write them ([Agents](sheet-store.md#agents)).

## Who may do what

- **Import**, **Convert**, print settings: Editors. **Download**, **Print**, **Make a Copy**: anyone who may read,
  unless the document's sharing turns copying out off for Viewers and Participants
  ([Copy out](../013-workspace/copy-out.md)).

## Limits

A file up to 100 MB, read up to 2,000,000 cells (D121); the workbook's limits
([Spreadsheet](spreadsheet.md#limits)); a print up to 1,000 pages (`SHEET_PRINT_PAGES_MAX`).

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D86** How a file's sheets are sent: Made at a new sheet's grid with what fits one 4 MB request, the rest in writes
  (default).
- **D87** What converting changes: The file format alone; what the new format cannot hold stays in LiveDoc and is left
  out of each file written in it (default).
- **D88** How the conversion dialog lists its losses: One line a kind, counted, naming up to three sheets or functions
  (default).
- **D117** A CSV or TSV opened: UTF-8, UTF-16 by its byte order mark, else Windows-1252; a `.csv`'s separator
  detected, a `.tsv`'s and a `.txt`'s a tab; made in a new spreadsheet's format with Google's meaning (default).
- **D118** A CSV or TSV downloaded: The open sheet, named `<spreadsheet> - <sheet>` as Google names it; a TSV quoted
  as a CSV is (default).
- **D120** The import report: A dialog on the spreadsheet a file made, shown once, one line a kind, counted, naming
  up to three, in the order above; a file's thumbnail not listed (default).
- **D121** Cells one file makes: 2,000,000, the rest left out and listed (`cells_cut`); a file of two million repeated
  cells takes about 550 MB through the read, the sheets and their parts (measured in Node); safe range 1,000,000 to
  4,000,000 (default).
- **D122** One package entry's inflation ratio: No cap of its own; the shared byte budget bounds every entry
  (default).
- **D589** File › Import: Insert New Sheet(s) chosen first, as Google's dialog; an import into this spreadsheet
  reports here, titled Imported (default).
- **D590** Import's text options: Detect reads a `.csv`'s separator and tabs for a `.tsv` or `.txt`; a Custom
  separator is one character (default).
- **D591** Insert New Sheet(s): after the active sheet in the file's order, names fitted, a taken named range left
  out, the file's named functions and kept content left out, one undo step (default).
- **D592** Replace Spreadsheet: the file's sheets added, the old ones deleted, the file's format taken (a CSV's
  none), the spreadsheet's own name, settings and named functions kept, at most 199 file sheets, one undo step
  (default).
- **D593** Replace Current Sheet, Append and Replace Data at Selected Cell: the first sheet's cells pasted as a
  sheet's own are; Replace Current Sheet empties cells and merges first; Append under the last row with a value or
  formula, from column A (default).
- **D594** Download › PDF: the print settings view with Export in place of Next, one PDF for both, named
  `<spreadsheet>.pdf` (default).
- **D595** How a sheet splits into pages: whole columns into the page's width and whole rows into its height,
  each page at least one line, a line too big for a page printed alone and cut at the page's edge; a merged cell
  split by a break draws on its first page; the scale Fit to Width, Fit to Page applied before the split (default).
- **D596** The print settings kept: on the open sheet when Next or Export runs, only for an Editor, one undo step;
  a sheet without its own prints Letter for an `en-US`, `en-CA`, `es-MX` or `fr-CA` locale, else A4, Portrait,
  Fit to Width, Normal margins, gridlines shown, Down, Then Over, top-left, no headers or footers, frozen rows and
  columns repeated (default).
- **D599** Show Notes: the notes on pages of their own after each sheet's cells, as Excel's At End of Sheet and
  LibreOffice's comments print, each `A1` and its words wrapped to the page, row by row; off for a new sheet (default).
- **D700** Edit Custom Fields: six boxes and Insert Field, the fields written in braces as the checkboxes write them,
  as Google's custom fields are edited (default).
- **D701** Charts and images on printed pages: each page prints the part over its cells, as Excel splits a picture
  across a page break; the repeated frozen rows and columns carry their part only on the first pages, so it prints
  once; a whole-sheet print reaches the last cell one covers; a chart and a cut picture drawn as a picture at twice
  its printed size (default).
- **D702** Web Page (.html, zipped): Google's zip of one page per sheet and a `resources` folder; each page the
  sheet's table with its letters and numbers, its objects placed over it, made in the browser so a spreadsheet in
  This Browser downloads it too; at most 500,000 cells in all (default).
- **D598** Custom page breaks: Google's way, the breaks a print makes dragged, each one moved custom; a custom break
  starts a page in every scale, the fit worked out on the whole sheet first, and a page still too big splits where it
  runs out, as Excel's manual breaks do; the view draws the sheet's pages at the print scale, each drawn as it nears
  the view (default).
- **D703** Make a Copy: the text document's Copy document dialog, its review choices named Copy comments and Include
  resolved comments; with them, a copied sheet's threads go as they are, resolved ones only when asked (default).
- **D704** Publish to Web: the whole workbook through an active view link to All tabs, the owner's; Opens on a
  sheet by `#t=`, saying every sheet is visible; Stop publishing turns off every such link (default).
- **D705** A spreadsheet's embed: the grid and the sheet bar alone, Open in LiveDoc at the sheet bar's end
  ([Surface](surface.md#layout)) (default).
- **D804** File › Details' own rows: Format in words and Sheets, hidden ones included; Modified the last save (default).
- **D805** Google's Move to Bin named Move to Trash, as LiveDoc's Trash is named everywhere (default).
