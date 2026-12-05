# Spreadsheet templates

**Status: built.** New Document's Spreadsheet pane, `/new?template=`, the editor's template picker and agents make
the fifteen spreadsheet templates as spreadsheets, and the three companion sheets as spreadsheets linked from their
drawing; no template makes a Plan Sheet.

The finished spreadsheets a person starts from, as Google Sheets' template gallery offers.

- The catalogue is today's sheet templates ([Sheet](sheet.md#sheet-templates)): Budget, Invoice, Expense Report,
  Loan Calculator, Tracker, Timesheet, Sales Pipeline, Inventory, Threat Register, Driver Model, Value Stream,
  Contacts, Guest List, Grade Book, Habit Tracker, each with its example data, formulas, look and chart, grouped as
  Money, Work, and People and Life.
- Each makes a **spreadsheet** of one sheet (named as today), born in ODF (C5), its chart
  a chart of the workbook ([Charts](charts.md)). Dates are reckoned from the moment it is made, as today.
- They show in the Explorer's new document menu under **Spreadsheet › From a Template**, and in the template gallery
  with their previews (`@livedoc/template-previews`).
- The diagram templates' **companion sheets** (Threat model, Metric tree, Value stream map) become a spreadsheet of
  their own made with the diagram's document and linked from it, so the drawing and the sheet still agree when made.
- Telemetry: `Spreadsheet · Created · Template` with the template's name without spaces.

## The templates

The fifteen Plan spreadsheet templates ([Spreadsheet templates](../026-plan/plan-templates.md#spreadsheet-templates)):
the twelve that once made a Plan tab holding a Sheet keep their ids, names and previews, and Threat Register, Driver
Model and Value Stream make the companion sheets' templates on their own, with no drawing (D525).

| Template        | Id                | Sheet template  | Group           |
| --------------- | ----------------- | --------------- | --------------- |
| Budget Planner  | `budget-planner`  | Budget          | Money           |
| Invoice         | `invoice`         | Invoice         | Money           |
| Expense Report  | `expense-report`  | Expense Report  | Money           |
| Loan Calculator | `loan-calculator` | Loan Calculator | Money           |
| Task Tracker    | `task-tracker`    | Tracker         | Work            |
| Timesheet       | `timesheet`       | Timesheet       | Work            |
| Sales Pipeline  | `sales-pipeline`  | Sales Pipeline  | Work            |
| Inventory       | `inventory`       | Inventory       | Work            |
| Threat Register | `threat-register` | Threat Register | Work            |
| Driver Model    | `driver-model`    | Driver Model    | Work            |
| Value Stream    | `value-stream`    | Value Stream    | Work            |
| Contact List    | `contact-list`    | Contacts        | People and Life |
| Guest List      | `guest-list`      | Guest List      | People and Life |
| Grade Book      | `grade-book`      | Grade Book      | People and Life |
| Habit Tracker   | `habit-tracker`   | Habit Tracker   | People and Life |

- A template's group is its sheet template's; within a group they keep the sheet templates' order.
- Blank Spreadsheet (`blank-spreadsheet`) is the pane's row, not a card: the row makes a blank spreadsheet.

## What one makes

- **A spreadsheet of one sheet tab**, the sheet named as its sheet template ("Budget") and filled from it: its example
  data, formulas and look (Banded, the header frozen), in the light look, as a spreadsheet's paper is light; its chart
  is a chart object of that sheet, where the template places it. No card types and no example cards.
- **Its name** is the template's untitled name, "Untitled Budget Planner", as every template made by New Document is
  named ([The document's name](../007-editor/templates-by-mode.md#the-documents-name)) (D520).
- **Its place** is where a blank spreadsheet goes: the place asked for, else the person's default folder for a
  spreadsheet ([Default folders](../013-workspace/default-folders.md)); This Browser holds one as it holds a blank.
- **Telemetry**: `Spreadsheet · Created · Template`, beside the `Template · Used · BudgetPlanner` every template
  counts (the id in title case, which is the name without spaces), `Document · Created` and `Theme · Changed`.

## Where they show

- **New Document's Spreadsheet pane** lists the fifteen under the headings Money, Work, and People and Life, each a
  card of its preview and its name; a card makes its template through `/new?template=<id>` with the Explorer's place
  ([New Document menu](../013-workspace/new-document-menu.md#the-blanks)) (D521).
- **`/new?template=<id>`** with one of their ids makes it, as `?kind=spreadsheet` makes a blank.
- **`/new?gallery=spreadsheet`** is the gallery as a page, as a text document's is
  ([Where the gallery shows](../034-text-documents/starting-and-finding.md#where-the-gallery-shows)): under the
  heading "Template gallery", a Blank spreadsheet card, then Money, Work, and People and Life, each card its preview
  and its name. Choosing one makes it at its own address (`?template=` or `?kind=spreadsheet`, the place kept), so
  Back from the new spreadsheet returns to the gallery.
- **File › New** in a spreadsheet: **Spreadsheet** opens `/new?kind=spreadsheet` and **From Template Gallery** opens
  `/new?gallery=spreadsheet`, each in a new browser tab, as Google's do; counted `UI · Used · SpreadsheetFileNew`
  and `SpreadsheetFileNewFromGallery`.
- **Agents**: a create whose one tab names a spreadsheet template and nothing else (the MCP's `create_document`, the
  CLI's `--template`, `POST /api/documents`) makes the spreadsheet: one sheet tab named as its sheet, the sheet, and
  a workbook in en-GB and UTC, as the templates are written (D522). It is filed as a spreadsheet.
- **Agents elsewhere** (Director, 2026-11-29: the api makes and links): a spreadsheet template among other tabs of a
  create, one an agent lands on a tab of a document (the MCP's `add_tab`, the CLI's `replace --template`), and a
  companion template made by an agent each make the spreadsheet and link it, under the editor's own rule
  ([Starts and tours](plan-links.md#starts-and-tours)), one shared rule rather than a second copy:
  - **Who and where**: the same owner, folder and share roles the editor gives it; the same refusal for an actor who
    may not make it (a Viewer, a Participant); an Editor through a share link gets what the editor gives them.
  - **Order**: the spreadsheet is made first, then the create or changeset that links it is applied. When that
    fails, the new spreadsheet is removed again and the failure logged (`[templates] spreadsheet.link_failed`); a
    retry under the same idempotency key never makes a second spreadsheet.
  - **Revert**: reverting the changeset removes the link, never the spreadsheet, as undo does in the editor.
  - **The key** (D523): the spreadsheet's id is keyed by who makes it, the document, the tab and the template, so a
    retry finds the one made before and links it again; the key taken by someone else's document or one in the
    Trash makes a fresh one.
  - **On a tab**: the replace is checked as any template's (a locked tab, one outside Plan refuse it), then the tab
    is emptied and becomes the Dashboard linking it, named as the spreadsheet unless it has a name of its own. A
    replace landing a companion template on a tab makes its drawing only, as before; its sheet comes with a create.
- **The editor's template picker** (a start's search, the Plan section, Popular) makes one as Start Planning's
  Spreadsheets do ([Starts and tours](plan-links.md#starts-and-tours)): the spreadsheet first, named as the template's
  sheet ("Budget") unless the tab has a name of its own, in the Plan document's folder; then linked from the tab
  through a Spreadsheet slot, the empty tab becoming a Dashboard of one row filling the page. The tab holds no Sheet.
  Blank Spreadsheet makes a blank one. A template picked on a new document's first tab files that document as a Plan
  document, never under Spreadsheets ([Default folders](../013-workspace/default-folders.md)): the spreadsheet is a
  document of its own.
- **A companion template in the editor and New Document** (the template picker, `/new?template=threat-model`, the
  Explorer's new document menu, the workspace frame): the drawing is made as ever, on its own tab; its sheet is made
  once the drawing's tab is open in the editor, by whoever made it, as Start Planning's Spreadsheets make one
  ([Starts and tours](plan-links.md#starts-and-tours)) (D524):
  - **What**: a spreadsheet of the companion's sheet template, named as its companion (Threat Register, Driver
    Model, Flow Data), in the document's folder when its maker keeps it, else their default folder for a
    spreadsheet. It is always made in the cloud, so a document in This Browser links one too.
  - **Linked** after the drawing: a Dashboard tab of one row filling the page holding its Spreadsheet slot, named as
    the spreadsheet, straight after the drawing's tab. The drawing stays the open tab.
  - **Who**: only an Editor makes it; a Viewer or a Participant opening the document makes none.
  - **Failing**: one that cannot be made leaves the drawing alone and says "The spreadsheet couldn’t be made. Try
    again."; Start Planning's Spreadsheets on a new tab makes one by hand.
  - **Once**: New Document leaves the ask with the drawing's tab for this browser tab only; the first open takes it,
    so a reload never makes a second spreadsheet.

## Defaults

- **D520** A template's spreadsheet is named as every New Document template is ("Untitled Budget Planner"), not after
  its sheet: one rule names every new document, and the name still reads as a default, so a later rename is the
  person's own.
- **D521** The pane groups the templates by their sheet templates' groups rather than listing them as one family, as
  Google Sheets' gallery sections do and as Setup Sheet already shows them; the order within a group is the sheet
  templates' order, so the two never disagree.
- **D522** The api makes a template's workbook in en-GB and UTC rather than guessing a locale it is not told: the
  templates' currency, dates and chart reads are written in en-GB, and an agent's own spreadsheets are UTC.
- **D523** An agent's retry is recognised by a key derived from the request rather than an idempotency key the agent
  sends: changesets carry none, a create's document id is its own key, and deriving it asks nothing new of the CLI,
  the MCP or a script. The cost: the same template landed again on the same tab links the spreadsheet made before.
- **D524** New Document makes a companion's spreadsheet once the document is open in the editor rather than before
  its create: one path makes it for the picker and every New Document entry, a document in This Browser still opens
  at once with no wait on the network, and the spreadsheet lands in the document's folder as every Plan start's
  does. The cost: an undo straight after takes the link back, as it does for any start.
- **D525** The three companion sheets are templates of their own under the sheet templates' names, with ids of their
  own (`threat-register`, `driver-model`, `value-stream`) rather than the drawings' ids, which make the drawing; each
  sits in the picker's Spreadsheets category and is also shown beside its drawing (Threat Register and Value Stream
  in Technical, Driver Model in Strategy), so a person looking for the numbers alone finds them where the drawing is.
