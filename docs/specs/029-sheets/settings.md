# Settings

**Status: specified; the dialog is built.** The settings are stored with the workbook and saved through the api
([Sheet store](sheet-store.md#changing-the-workbook)); the locale and time zone are applied as
[Formulas](formulas.md#locale) says. Default Font, Spelling, Suggestion Controls and Accessibility are built
(`spreadsheet-settings.spec.ts`, `spreadsheet-spell-check.spec.ts`, `spreadsheet-suggestion-controls.spec.ts`,
`spreadsheet-accessibility.spec.ts`); View is not.

A [spreadsheet](spreadsheet.md)'s own settings and the Tools and View items around them.

## Spreadsheet settings

**File › Settings** opens a dialog of two tabs:

- **General**: **Locale** (how numbers, dates and currency read and show, and function argument separators as typed),
  **Time Zone** (what `NOW` and `TODAY` read, and edit history's times), **Display Language** for functions (English
  only to start; names are always stored in English), **Default Font**, and **Cards From** (the Plan document the `CARD` functions read,
  [Plan's links](plan-links.md#the-card-functions)).
- **Calculation**: **Recalculation** (On Change; On Change and Every Minute; On Change and Every Hour: how often
  `NOW`, `TODAY`, `RAND` and `RANDBETWEEN` recalculate), **Iterative Calculation** (off; on with **Max Number of
  Iterations**, 1 to 1,000, default 50, and **Threshold**, default 0.05).
- **Save Settings** writes them, one undo step, seen by everyone; both formats keep them ([Standard mapping](standard-mapping.md)).
- The dialog is Google's **Settings for This Spreadsheet**, opened with the settings as they are; Cancel, Escape or
  closing it changes nothing.
- **Locale** offers a fixed list of locales by their English names (`English (United Kingdom)`), the spreadsheet's own
  added when it is not among them (D510). **Time Zone** offers every zone the browser knows, as Google writes them:
  `(GMT+01:00) Amsterdam`, ordered by offset, then name (D511).
- **Default Font** is the theme's font ([Formatting](formatting.md#themes)), the font of every cell that sets none.
  It offers the Font menu's families, Customise's list, the theme's own first when it is none of them. Another family
  saves the theme customised with it, named **Custom**, as Customise's Font does; choosing the theme's own again
  keeps the theme as it was (default, D577).
- **Cards From** names only a document whoever saves it may open
  ([Plan's links](plan-links.md#the-card-functions)).
- **Cards From** offers **None** and the Editor's own documents that are neither spreadsheets nor text documents,
  newest first; a document named by someone else that is not theirs shows as **Another Document** and stays chosen
  until changed (D512).
- **Max Number of Iterations** and **Threshold** show only with Iterative Calculation on; a value out of range says
  so under its field ("Enter a whole number from 1 to 1,000", "Enter a number of 0 or more") and Save Settings waits.
- A save the api refuses or cannot reach keeps the dialog open with "The settings couldn't be saved. Try again."
- Undo after Save Settings saves the settings as they were; redo saves them again.
- With iterative calculation off a circular reference shows `#REF!` with "Circular dependency detected" as Google's,
  instead of today's wording.

## Tools

- **Spelling** › **Spell Check** and **Personal Dictionary**: [Spelling](#spelling).
- **Suggestion Controls**: [Suggestion controls](#suggestion-controls).
- **Notification Settings** › **Notification Rules**: email me when any changes are made, or a user submits a form,
  daily or right away; where the deployment has email configured. Where it has none, the item is absent, and nothing
  else depends on it ([Notification rules](#notification-rules)). **Comment Notifications** are LiveDoc's own: they
  open Settings at **Notifications**, where the account's mention and assignment emails are switched (D569).
- **Accessibility**: [Accessibility settings](#accessibility-settings).
- **Create a New Form** and **Activity Dashboard**: an Editor's, below; **Manage Form**, below.

### Create a New Form

As Google's: a new form whose responses land in a new sheet of this spreadsheet, the form opened to build.

- **What it makes**, in order: a document "Untitled Form" holding one Form tab, a blank form
  ([Forms](../030-forms/forms.md#starting-a-form)), filed in the spreadsheet's folder as Make a Copy files a copy
  ([Files and print](files-and-print.md)); a sheet "Form Responses N" after the last sheet (N the lowest number no
  sheet's name takes, as Google numbers them); then the form connected to that sheet
  ([Plan's links](plan-links.md#form-responses), D506), so its responses land there from the first.
- The sheet bar then shows the new sheet, and the form's document opens in a new browser tab, reserved as the item
  is chosen so a pop-up blocker lets it through (default, D583). A blocked tab leaves the toast "Form made." with
  **Open Form**.
- The sheet starts empty: the first response writes its header row, as every responses sheet's
  ([Forms](../030-forms/forms.md)); its tab wears the form mark.
- Making the form is no undo step: Undo never takes back the sheet a form writes to; deleting the sheet asks first,
  as any delete does (default, D588).
- **When a step fails** nothing half-made is left: the form's document is binned and the new sheet deleted, and the
  toast says "The form couldn't be made. Try again." (default, D584).
- **This Browser**: dimmed with "Sync this spreadsheet to connect a form." (default, D585), as no form can connect
  to a spreadsheet kept only here.

### Manage Form

Google's Tools › Manage Form, for the form whose responses land on the open sheet
([Plan links](plan-links.md#form-responses)); Google's Form menu (Alt+M) is this submenu, capture pending (default,
D821). Its parity row is a gap, from Google's help rather than the reference capture, which has no form connected. Its items are dimmed while the open sheet takes no form's responses; a sheet taking several forms' acts on the
first the spreadsheet connected (default, D821).

- **Edit Form**: opens the form's document at its Form tab in a new browser tab, for anyone.
- **Go to Live Form**: opens the form link in a new browser tab. Unpublished: "This form isn't published yet."; for
  someone who may not edit the form's document, who is never sent its link: "Only the form's editors can open its
  link."; a failed read: "The form couldn't be reached. Try again."
- **Send Form**: copies the form link and says "Form link copied", as the board's Copy Form Link does; the same
  refusals. Google's Send dialog is the form's own Share Form, a press away under Edit Form (default, D821).
- **Unlink Form**: an Editor's, as the open sheet's tab menu's ([Plan links](plan-links.md#form-responses)).
- Google's **Embed Form in a Webpage** and **Show Summary of Responses** are not offered: a form has neither an
  embed nor a responses summary ([Forms](../030-forms/forms.md#out-of-scope)).
- Telemetry: `UI · Used · ManageFormEdit`, `ManageFormLive` and `ManageFormSend`; Unlink Form counted as the tab
  menu's.

### Activity Dashboard

Who edited the spreadsheet and when, read from its [history](sheet-store.md#history): the writers its log and its
versions name.

- **The dialog** "Activity Dashboard": **Editors**, each person who changed the spreadsheet in its kept history, the
  most recent first: their colour dot, name and "Last edited 3 hours ago" (the full time on hover and for a screen
  reader). Each writer counts once by their key; a write the room could not name (the sweep, the migration) is not
  listed. Agents' writes list under the name their writes carry; a writer with no name reads "Someone", as in
  version history (default, D586).
- **Empty**: "No edits are recorded yet." **Trimmed**: under the list, "Edits before 12 Nov 2026 aren't kept.", the
  date the history kept from (default copy, D587). **Failed**: "Couldn't load the activity." with **Retry**.
- **Viewers are left out**: an open is private to the person who made it
  ([Opens](../013-workspace/explorer-home.md#opens)), so no one else is ever shown who opened a document. The
  dashboard lists edits alone and says nothing of views (Director, 2026-11-30).
- **This Browser**: dimmed with "Sync this spreadsheet to see its activity." (default, D585).
- The api: `GET /api/documents/:id/workbook/activity`, an Editor's, answers the editors and `keptFrom`.
- Each editor is `{ key, name, color, lastEditedAt }`, from the log's writes grouped by writer, their newest write's.
- A writer whose writes were trimmed takes the newest kept version naming them, at that version's time.
- `keptFrom` is null unless the history was trimmed; then the oldest kept write's time, else the trim's own.

### Spelling

- **One checker**: the text documents' ([Spelling and grammar](../034-text-documents/tools.md#spelling-and-grammar)):
  Hunspell dictionaries run by nspell in a Web Worker, each loaded the first time its language is checked, no outside
  service.
- **Dictionaries**: English (US and UK), Dutch and French, as text documents ship and choose them
  ([Tools](../034-text-documents/tools.md) "Spelling and grammar"): an English locale of Britain, Ireland, Australia,
  New Zealand, South Africa or India is checked in English (UK), any other English in English (US) (D570).
- **Which dictionary**: the spreadsheet's locale ([Spreadsheet settings](#spreadsheet-settings)): any Dutch takes
  Dutch, any French French. A locale with none shipped, English among them: Spell Check's card says "Spell check
  isn't available in ‹language›." with its language's English name, and offers nothing else (default copy).
- **What is read**: each cell's text as typed, never a formula, a number, a date, a time or a true or false; on every
  sheet but a hidden one, leaving out hidden rows and columns; words as a text document reads them (none with a
  digit, `_`, `@` or `/`, no addresses, none in capitals only). The grid draws no underlines, as Google's draws none,
  and the cell editor keeps the browser's check off.
- **Spell Check** (Tools › Spelling › Spell Check) opens a card at the top right of the grid, walking the misspelt
  words from the active cell: across each row, then down, the active sheet first, then the sheets after it in their
  order, wrapping round. Each one selects its cell (showing its sheet) and says "Change ‹word› to" with up to five
  suggestions to choose from, then **Change**, **Ignore** and **Add to Dictionary**, then Previous, Next and Close.
  - **Change** replaces that word in that cell, one write and one undo step, and moves on. The cell is read again as
    the button is pressed: a word no longer there is left alone and the card moves on.
  - **Ignore** sets the word aside, every time it appears, in this spreadsheet until the page is closed; **Add to
    Dictionary** keeps it in the person's personal dictionary; each moves on.
  - While it looks for the first one the card says "Checking spelling…" (default copy). With none left it says "No
    spelling suggestions"; a word with none says "No suggestions" and cannot be
    changed. Escape or Close returns focus to the grid.
  - A write the cell refuses (a protected range, a validation rule that rejects) says so as an edit there does, and
    the word stays.
- **Personal Dictionary** (Tools › Spelling) opens the text documents' dialog over the same words: one dictionary per
  person, shared by every kind that checks spelling.
- **Who**: Spell Check is for whoever may change the cells (Editors); the Personal Dictionary is everyone's own.
- **Budgets**: a dictionary loads in under 3 MB; the walk asks the checker for at most `SPELL_CHECK_CELLS_PER_STEP`
  cells' words at a time (500, default), off the main thread, so a large workbook never stalls typing.

### Suggestion controls

Each switch is the person's own, kept with their account (else this browser) for every spreadsheet, and on until
turned off; a tick shows it on.

- **Enable Autocomplete**: while text is typed into a cell, with the caret at its end, a text of the same column on
  this sheet that starts with it (case aside) and is longer shows its rest after the caret, muted; Enter or Tab saves
  it as the column writes it, typing on narrows or drops the offer, and Delete or Backspace drops it until the next
  change. Only one text is offered: when the column holds two different texts (case aside) that start with what is
  typed, nothing is (default, D572). Formulas, numbers, dates, line breaks and a dropdown's cell (which offers its
  options) are never completed; the column is read once as the edit starts, at most `AUTOCOMPLETE_CELLS_MAX`
  (10,000, default) of its cells, nearest the edited one first.
- **Enable Named Function Suggestions**: the spreadsheet's [named functions](formulas.md#named-functions) are offered
  in the function list as a formula is typed; off, they are not, and a named function typed in full still works and
  still shows its hint.
- **Enable Formula Suggestions** and **Enable Formula Corrections** are left out (C3, any assistant): Google's are its
  machine-learnt assistant's, formulas guessed from the data and broken ones rewritten; neither item shows (default,
  D573). A formula that cannot be read keeps its error under the editor ([Grid and editing](grid-and-editing.md#formulas)).

### Accessibility settings

- **Tools › Accessibility** opens the text documents' **Accessibility settings** dialog
  ([Accessibility settings](../034-text-documents/tools.md#accessibility-settings)): **Turn on screen reader
  support**, the same setting as a text document's; then, while it is on, **Announce formula on cell focus**; then the
  sentence that braille displays and screen magnifiers need nothing turned on; then **OK**. Each checkbox acts as it
  is ticked.
- **Always on**: the grid's [accessibility](grid-and-editing.md#accessibility), its mirror, the active cell said with
  its value and Read Row and Read Column, needs no switch: a grid read through its roles reads the same either way
  (default, D574).
- **Screen reader support**: Ctrl+Alt+Z (⌘+Option+Z) or the checkbox turns it on or off, and a polite live region says
  "Screen reader support enabled" or "Screen reader support disabled", as in a text document.
- **Announce formula on cell focus**: the person's own, kept as screen reader support is, off until turned on, heard
  only while screen reader support is on: the active cell, when it holds a formula, is said with ", formula ‹formula
  as typed›" after its value (default, D575).
- **The Accessibility menu** shows after Help only while screen reader support is on (Alt+A, Ctrl+Option+A, as a text
  document's): **Read Row**, **Read Column**, then **Accessibility Settings**, which opens the dialog (default, D576).
- **Braille support** is not offered, as in a text document: the grid's mirror is text a braille display follows
  without a switch; Ctrl+Alt+H stays unbound.

## Notification rules

**Status: built** (`apps/api/src/sheet-notices/`, `routes/sheet-notification-rules-route.ts`;
`e2e/account/spreadsheet-notification-rules.spec.ts`). Google's Tools › Notification Settings › Notification Rules
([Google Docs Editors Help 91588](https://support.google.com/docs/answer/91588), fetched 2026-11-29): a person is
emailed when anyone else changes the spreadsheet, or when a form's response lands in it, right away or once a day.
Only where the host has email configured ([Transactional email](../014-identity/transactional-email.md)); where it is
not, nothing is offered, kept or sent, and nothing else depends on it.

### The rules

- **Tools › Notification Settings › Notification Rules** opens **Set Notification Rules**: "Notify me at
  <address>" (the account's), then two radio groups:
  - **When Any Changes Are Made**: **Never** (default), **Email Right Away**, **Email Daily Digest**.
  - **When a User Submits a Form**: the same three.
  - **Cancel** and **Save**; Save keeps both and closes; a save that fails says "Your notification rules couldn't be
    saved. Try again." in the dialog, which stays; a read that fails says "Your notification rules couldn't be
    loaded. Try again." and Save waits (default copy).
- Google keeps a list of rules, each a trigger and a frequency, with Edit, Delete and Add Another Notification Rule;
  here each trigger holds one frequency, since a second rule for the same trigger tells nothing the more frequent one
  does not (default, D564).
- **Per spreadsheet, per person**: the rules are the person's for this spreadsheet alone, kept on the server by
  account, never in the file; a person with none is sent nothing.
- **Who is offered them**: a signed-in account with an email, at Editor level, on a spreadsheet stored on the server,
  on a host with email configured. Elsewhere the item is absent, as a text document's Notification settings are: a
  guest has no address, a spreadsheet in This Browser has no room to watch it, and a Participant or a Viewer never
  sees who changed what, which an email says, as only an Editor's [version history](review.md#version-history)
  does (default, D563).

### What each rule hears

- **Any changes** is every write the spreadsheet's [history](sheet-store.md#history) records, by anyone but the person:
  cells, notes, sheets, layout and order, the settings and named functions, a restore, an agent's changeset, an
  import, a form's response. A comment is not a change ([Comment Notifications](#tools) are).
- **A form submission** is each write a form's response makes to one of the spreadsheet's sheets
  ([Form responses](plan-links.md#form-responses)): one response, one write.
- **Never the person's own**: a write whose writer is the person's account (any of its identities) is left out; a
  write the history names no writer for reads "Someone".
- **From when the rule is saved**: a rule hears the writes stored after it was saved.
- **What the history holds is what is told**: a sheet's layout, order and title and the settings are recorded as they
  were before the first write after a version, so a later write that changes only those before the next version
  leaves no record and is not told; every cell a write changes is.

### When the email goes

- **Right away**: the first write after the last right-away email opens a window of `SHEET_NOTICE_WINDOW_MS`
  (5 minutes, default D565: soon enough to read as right away, long enough that a burst of typing is one email);
  each write in it joins, and the email goes when it ends.
- **Daily digest**: the first write after the last digest opens a window that ends at the next
  `SHEET_NOTICE_DIGEST_HOUR_UTC` (07:00 UTC, default D566); the digest holds every write since the last.
- **Whole**: each window reads the history from where the last one of its frequency stopped (the last write it
  read), so a write stored while an email is being made goes in the next. A window that finds nothing for someone
  sends them nothing.
- **An hourly cap per person**: these emails count against the same `TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR` (12) as a
  text document's, across documents; one over the cap is not sent and the log names it.

### Who is emailed

- **Accounts with an email only**, read when the email is sent: at Editor level now, so a person lowered to
  Participant or Viewer, or who can no longer open the spreadsheet (their link revoked or expired, the spreadsheet in
  the Trash, gone from the team), is emailed nothing.
- **A tab-scoped edit link** hears only the writes to its tab's sheet.

### The email

- **Subject**: "Changes in <spreadsheet>", "Form responses in <spreadsheet>", or "Changes and form responses in
  <spreadsheet>"; a digest's begins "Daily digest: " (default copy, D567).
- **Each writer**, in the order they first wrote: "<name> changed 12 cells in Costs and Q3", "<name> changed Costs"
  where no cell changed (a sheet added, renamed, deleted or laid out), "<name> changed the spreadsheet's settings";
  sheets by their titles now, "a deleted sheet" for one gone for good, at most three named, then "and N more
  sheets".
- **Each form**: "<form> received 3 responses in Responses"; a person whose any-changes rule shares the email reads
  the form's writes here only, never twice.
- **What it never holds**: a cell's value, a note's text or a formula: the email says who changed where, and the
  spreadsheet shows what (default, D568).
- **A line cap**: at most `SHEET_NOTICE_LINES_MAX` (20, default, as a text document's excerpts) lines, then "and N
  more".
- **Open the spreadsheet**, through the person's own link.
- **In every email**, as a text document's: **Notification rules**, a signed link that opens this spreadsheet's two
  rules for this person, changed with one click without signing in; the `List-Unsubscribe` and
  `List-Unsubscribe-Post` headers (RFC 8058), which set both to Never; the footer the other notification emails carry.

### Logs

`[sheet-notices] window opened`, `batch`, `skipped reason=<why>` and `sent`, each with the document and frequency,
never a name, an address or content.

## View

Show (Gridlines, Formula Bar, Formulas, Protected Ranges), Freeze, Group, Comments, Hidden Sheets, Zoom, Full Screen:
the person's own view except Freeze, Group and Hidden Sheets, which are the sheet's ([Grid and editing](grid-and-editing.md)).

## Defaults

- **D510** The locales offered are a fixed list of common ones (`SPREADSHEET_LOCALES`), named by
  `Intl.DisplayNames`, rather than every tag the browser knows (hundreds, most never chosen). A spreadsheet in
  another locale keeps it, listed first.
- **D511** Time zones are the browser's `Intl.supportedValuesOf('timeZone')`, each labelled by its offset now and its
  city, as Google labels them; the offset is today's, so it follows daylight saving.
- **D512** Cards From lists the Editor's own documents, as Copy To lists spreadsheets (D183), since the api lists no
  document by when the person last opened it.
- **D577** Default Font is the theme's font, not a second font beside it: one font draws every cell that sets none,
  and the files write one default font.
- **D563** Notification rules are an Editor's: an email names who changed where, which only an Editor's version
  history shows.
- **D564** One frequency per trigger, never Google's list of rules: a second rule for a trigger adds nothing.
- **D565** A right-away email waits `SHEET_NOTICE_WINDOW_MS`, 5 minutes, for the writes after its first.
- **D566** A daily digest goes at 07:00 UTC, one hour for every spreadsheet.
- **D567** Subjects: "Changes in", "Form responses in", "Changes and form responses in", a digest's after "Daily
  digest: ".
- **D568** A notification email names writers, sheets and counts, never a value, a note or a formula.
- **D569** Comment Notifications open Settings at Notifications: a spreadsheet's comments email only by mention and
  assignment, which the account's switches govern.
- **D570** A spreadsheet checks spelling in the dictionaries the shared checker takes: English (US and UK), Dutch and
  French; any other locale is told Spell Check isn't available.
- **D572** Autocomplete offers a text only when it is the one text of the column that fits: a guess among several
  is no completion.
- **D573** Formula Suggestions and Formula Corrections are left out (C3, any assistant), their items not shown.
- **D574** The grid's accessibility is always on; screen reader support adds its switch's words and the formula
  announcement.
- **D575** Announce formula on cell focus is off until turned on, and heard only with screen reader support on.
- **D576** The Accessibility menu holds the grid's own reading commands, Read Row and Read Column, then the dialog.
- **D583** Create a New Form opens the form's document in a new browser tab, as Google's opens the form editor, the
  tab reserved as the item is chosen; the spreadsheet stays where it was, on the new sheet.
- **D584** Create a New Form makes the document, then the sheet, then the connection, and takes back what it made when
  a later step fails, so a failed form leaves no orphan sheet or document.
- **D585** Create a New Form and Activity Dashboard on a spreadsheet in This Browser are dimmed with their reason,
  as version history is (D558): neither has a server history or connection there.
- **D586** Activity Dashboard lists editors only, by their last edit: no counts, since a write is a keystroke's
  commit to the room and a count of them reads as effort it does not measure.
- **D587** Activity Dashboard's copy: the heading, "Last edited <relative>", the empty, trimmed and failed lines.
- **D588** Create a New Form is no undo step, so Undo cannot leave a form writing to a sheet that is gone.

## Left out

Tools › Conditional Notifications is left out (C3 list, ruled 2026-11-18); Activity Dashboard's viewers are left
out as [Activity Dashboard](#activity-dashboard) says. Extensions
(Add-ons, Macros, Apps Script, AppSheet) is left out (C3) ([Parity matrix](parity-matrix.md)).

## Who may do what

Spreadsheet settings: Editors. Notification Rules: Editors, for their own email (D563). Create a New Form and
Activity Dashboard: Editors, as version history is; a Participant and a Viewer are not offered them. Other Tools and
View: everyone, for their own view.

## Telemetry

`Spreadsheet · Changed · Settings`; `Spreadsheet · Toggled · <Setting>` for the person's own switches, fired before
the change is saved: `Autocomplete`, `NamedFunctionSuggestions`, `ScreenReaderSupportOn` or `Off`, `AnnounceFormulaOn`
or `Off`. `Spreadsheet · Opened · SpellCheck` and `Spreadsheet · Changed · SpellingChange` for Spell Check. `Spreadsheet · Changed · NotificationRules<Changes><Form>` when a person saves their rules, the
two frequencies as one type (`NotificationRulesRightAwayNever`, ...), never who or which spreadsheet; `Email · Sent ·
SpreadsheetChanges` per email sent. `Spreadsheet · Created · Form` when Create a New Form makes one;
`Spreadsheet · Opened · ActivityDashboard`.
