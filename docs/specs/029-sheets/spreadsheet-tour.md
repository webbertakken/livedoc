# Spreadsheet tour

**Status: specified and built.**

A guided tour of a [spreadsheet](spreadsheet.md), run in the person's own spreadsheet and started from its title
row's **Start Spreadsheets Tour** button. It runs on the shared tour engine ([Structured
tour](../007-editor/editor-tour.md)): the same anchored step cards, glide, dimming, Skip, Back and last card as every
other tour. Where this spec is silent, the Structured tour's rules hold. It takes over from the
[Plan tour](../026-plan/plan-tour.md)'s Sheets track ([Plan's links](plan-links.md#starts-and-tours)).

## Domain language

| Term                   | Means                                                          | Never called                   |
| ---------------------- | -------------------------------------------------------------- | ------------------------------ |
| **Spreadsheet tour**   | This tour                                                      | Sheets tour (Plan's track)     |
| **Start Tour button**  | The shared button that starts any tour (`TourOfferButton`)     | tour chip, play button         |
| **tour spreadsheet**   | The spreadsheet open when the tour starts: the person's own    | example sheet, demo            |

## Where it appears

- **The Start Tour button in the title row.** A spreadsheet draws the office title row, not the editor's actions
  group, so the button sits in the title row as the spreadsheet's own action, first on the right, before Comment
  history ([Office shell](../004-interface-design/office-shell.md#title-row)), glyph only, its hover card and
  accessible name **Start Spreadsheets Tour** (D516). It is the same button the actions group draws, so it offers
  whatever tour is on offer, and is not drawn when none is.
- **On offer** while an Editor has a spreadsheet's sheet tab open and the editor is ready: hydrated, no welcome
  overlay, not read-only, not an embed, the tab not locked. Its offer ranks as a tab's own tour
  (`TOUR_OFFER_RANK.mode`). A Plan Sheet tab (a `sheet` tab in a document with no workbook) is not a spreadsheet: it
  keeps the Plan tour's Sheets track.
- It never starts, prompts or offers itself on its own, stays on offer once taken, and a press while another tour is
  on screen does nothing.
- **Taken, on every device**: however a run ends (completed or skipped), it writes the synced `spreadsheetTourSeen`
  user preference ([User preferences](../007-editor/user-preferences.md)). That record only feeds Settings' Tours ›
  **Spreadsheets Tour** row; it never hides the button. Turning the row on from off and closing Settings runs the
  tour straight away when it is on offer; elsewhere the button is there once a spreadsheet is open.

## The steps

A press starts the first step; then the steps, then the last card, outside the step count. The tour adds, selects,
types and changes nothing: the spreadsheet, its selection and its history are exactly as before it. Copy is one or two
short sentences per step; the exact strings live in `apps/live/components/tour/spreadsheet-tour-steps.ts`.

1. **Your Spreadsheet**: a centred card, no ring (one round the grid would light most of the screen). A workbook of
   sheets, saved as an open file, worked on together.
2. **Type Into Cells**: highlights cell A1 alone (scrolled out of view, the step is left out). Click a cell and
   type; Enter moves down, Tab across, and numbers, dates and percentages are read as typed.
3. **Formulas and the Name Box**: highlights the formula bar, the Name box with it. A cell starting with `=` is a
   formula, and clicking cells while writing one points at them; the Name box shows where you are and goes to any
   cell or range typed into it.
4. **Every Command**: highlights the menu bar. File, Edit, View, Insert, Format, Data, Tools and Help hold
   everything, and Help › Search the Menus finds any command. Left out on a phone, where the menus are in More.
5. **The Toolbar**: highlights the toolbar: what is used most, on the selected cells.
6. **More Sheets**: highlights the sheet bar's **Add Sheet**. It adds a sheet; a sheet's tab menu renames,
   colours, copies or hides it.
7. **That Is Your Spreadsheet** (the last card): nothing in it was changed; a help-centre link to the Sheets
   article (**Learn More**, a new tab, D517) and **Start**, which completes the tour.

- Back goes to the step before and shows it again. A step whose target never appears is skipped, as in every tour.
- **Ending as skipped**: if the tour can no longer run (the person's edit rights go, the tab is locked, or the open
  tab is no longer a spreadsheet's) it ends as skipped. Moving to another sheet of the same spreadsheet keeps it
  running: every step points at what every sheet has.

## Share roles

| Role            | Sees the button | Runs the tour |
| --------------- | --------------- | ------------- |
| **Editor**      | Yes             | Yes           |
| **Participant** | No              | No            |
| **Viewer**      | No              | No            |

What it shows (typing into cells, the menus and toolbar, adding sheets) is an Editor's to use.

## Telemetry ([Telemetry](../017-telemetry/telemetry.md))

The tours' funnel, with its own tokens, charted as the **Spreadsheets Tour** stack in Pages & Help › Tours &
Prompts and as a line of the Dashboard's Onboarding Tours:

- **Offer**: `UI` · `Opened` · `SpreadsheetTourOffer`, the first time the Start Tour button shows it in a page load.
- **Start**: `UI` · `Started` · `SpreadsheetTour` on a press, or a Settings rerun.
- **Stage views**: `UI` · `View` · `SpreadsheetTourStep<Id>` once per step entry: `SpreadsheetTourStepSpreadsheet`,
  `SpreadsheetTourStepCells`, `SpreadsheetTourStepFormulaBar`, `SpreadsheetTourStepMenus`,
  `SpreadsheetTourStepToolbar`, `SpreadsheetTourStepAddSheet`, `SpreadsheetTourStepOutro`.
- **End**: `UI` · `Ended` · `SpreadsheetTourCompleted` | `SpreadsheetTourSkipped`.
- **Settings row**: `UI` · `Toggled` · `SpreadsheetTourSeenOn` | `SpreadsheetTourSeenOff`, describing the preference
  as every tour's row does.
- The tour sends no `Spreadsheet` or `Sheet` events.

## The Plan tour's Sheets track

The Plan tour's Sheets track stays as it is while Plan Sheet tabs exist: Plan makes none any more (D515), but stored
ones remain until the [migration](migration.md) turns them into spreadsheets, and those tabs keep their tour. It is
retired with the Plan Sheet itself, with its Settings row and its telemetry, once no Plan Sheet is left (D518).

## Power user mode

[Power user mode](../007-editor/power-user-mode.md) marks this tour seen with the others (`spreadsheetTourSeen`).

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D516** Where the spreadsheet's Start Tour button sits: in the office title row, first of the spreadsheet's own
  actions and glyph only, as its 32 px round neighbours are, since a spreadsheet draws no actions group (default).
- **D517** The last card's help link: the Sheets article (`/help/canvas/plan-tabs/sheets/`), which covers cells,
  formulas, formatting and charts, until a spreadsheet article of its own is written (default).
- **D518** The Plan tour's Sheets track goes with the Plan Sheet, not with this tour: removing it now would leave
  stored Plan Sheet tabs with no tour until they are migrated (default).
