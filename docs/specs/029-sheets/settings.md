# Settings

**Status: specified; the dialog is built.** The settings are stored with the workbook and saved through the api
([Sheet store](sheet-store.md#changing-the-workbook)); the locale and time zone are applied as
[Formulas](formulas.md#locale) says. The dialog's default font, Tools (but Notification Settings) and View are not built.

A [spreadsheet](spreadsheet.md)'s own settings and the Tools and View items around them.

## Spreadsheet settings

**File › Settings** opens a dialog of two tabs:

- **General**: **Locale** (how numbers, dates and currency read and show, and function argument separators as typed),
  **Time Zone** (what `NOW` and `TODAY` read, and edit history's times), **Display Language** for functions (English
  only to start; names are always stored in English), the default font, and **Cards From** (the Plan document the `CARD` functions read,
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

- **Spelling** › **Spell Check**: walks the workbook's text cells with suggestions, **Change**, **Ignore**, **Add to
  Dictionary**; the browser's own dictionaries, no outside service. **Personal Dictionary** lists the added words.
- **Suggestion Controls**: Enable Autocomplete, Enable Formula Suggestions, Enable Formula Corrections, Enable Named
  Function Suggestions; each the person's own.
- **Notification Settings** › **Notification Rules**: email me when any changes are made, or a user submits a form,
  daily or right away; where the deployment has email configured. Where it has none, the item is absent, and nothing
  else depends on it ([Notification rules](#notification-rules)). **Comment Notifications** are LiveDoc's own: they
  open Settings at **Notifications**, where the account's mention and assignment emails are switched (D569).
- **Accessibility**: screen reader support on (adds the announcements of [Grid and editing](grid-and-editing.md#accessibility)),
  braille support, announce formula on cell focus.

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

## Left out

Tools › **Create a New Form** makes a LiveDoc form whose responses land in a new sheet of this workbook, and
**Activity Dashboard** shows who viewed and edited, from the Timeline (an Editor's); Conditional Notifications are
left out (C3 list, ruled 2026-11-18). Extensions
(Add-ons, Macros, Apps Script, AppSheet) is left out (C3) ([Parity matrix](parity-matrix.md)).

## Who may do what

Spreadsheet settings: Editors. Notification Rules: Editors, for their own email (D563). Tools and View: everyone,
for their own view.

## Telemetry

`Spreadsheet · Changed · Settings`; `Spreadsheet · Toggled · <Setting>` for the person's own switches, fired before
the change is saved. `Spreadsheet · Changed · NotificationRules<Changes><Form>` when a person saves their rules, the
two frequencies as one type (`NotificationRulesRightAwayNever`, ...), never who or which spreadsheet; `Email · Sent ·
SpreadsheetChanges` per email sent.
