# Abuse reports

**Report abuse** is how anyone tells the operator that a document hosted here holds illegal content: the notice and
action mechanism a hosting service owes under the Digital Services Act (Regulation (EU) 2022/2065,
[Article 16](https://eur-lex.europa.eu/eli/reg/2022/2065/oj)). A report becomes a card on a private board
of its own, the **Abuse Reports** board, never the Bug Tracker, so it is never an engineering card (director,
2026-11-29). It is the hosted service's: a self-hosted deployment has none until its operator configures one.

## Vocabulary

- **Abuse report** (`AbuseReportSubmission`): what the browser sends: where the content is, the reason, the
  explanation, the notifier and the good-faith statement. It never carries the document's content.
- **Notifier**: who sends the report: their name and email as they give them, and the api's resolved identity (an
  account, a guest or anonymous) as for a bug report.
- **Abuse Reports board**: the LiveDoc document the reports land in (`ABUSE_REPORT_DOCUMENT_ID`) and its board tab
  (`ABUSE_REPORT_TAB_ID`), in the operator's account, unshared.
- **Filed** and **stored**: as a bug report's ([Bug reports](bug-reports.md#vocabulary)), each in its own place.

## Where

- **Help > Report abuse**, in every office kind's Help menu (text documents, spreadsheets, PDFs), after Help improve
  LiveDoc, as Google places it: open to every share level, a Viewer and a link visitor included; anyone may notify
  (Art. 16(1)). It opens the form over the document.
- It is drawn only where the deployment takes abuse reports (capabilities `abuseReports`: both
  `ABUSE_REPORT_DOCUMENT_ID` and `ABUSE_REPORT_TAB_ID` set); elsewhere it is absent (director: self-hosters off by
  default). A document in This Browser has none: no one else can see it.
- Every office kind binds it the same way, through the shell (`useOfficeAbuseReport`, the item `report-abuse`): the
  kind hands the title row where its content is (`abusePlace`), its Help menu holds the shell's one item
  (`officeReportAbuseItem`): a text document's and a PDF's after Help improve LiveDoc or Report a bug, a
  spreadsheet's as "Report Abuse", in its Title Case, after Help. A spreadsheet's and a PDF's place is its document
  and tab (`useOfficeAbusePlace`), with no selection; a text document's adds the selection's positions.
- A workbench session, view or edit, may send one, as it may report a bug (`POST /api/abuse-reports` in both scopes).
- Telemetry: `Feedback · Opened · Abuse` when the form opens, `Feedback · Completed · Abuse` when a report is sent.

## The form

`AbuseReportDialog`, an office dialog titled "Report abuse", holds, in order, the elements Art. 16(2) asks of a notice:

1. **Where** (Art. 16(2)(b), the exact electronic location): "This document", its link as the browser shows it,
   read-only, and, when a document tab is open, "Tab: <name>" with a choice "Only this tab" (on by default); in a text
   document with a selection, "The selected text" (on by default) adds where the selection is, as positions, never as
   its words.
2. **Reason** (required): a choice of: Child sexual abuse material; Terrorist content; Illegal hate speech; Violence or
   threats; Non-consensual intimate images; Scam or fraud; Intellectual property infringement; Privacy or personal
   data; Other illegal content (D667).
3. **Why is it illegal?** (Art. 16(2)(a), required, at least 20 and at most 5,000 characters, with a counter): "Explain
   why you believe this content is illegal, and under which law if you know."
4. **Your name** and **Your email** (Art. 16(2)(c)): required, except where the reason is Child sexual abuse material,
   where both are optional and the form says "You may report this anonymously." (Art. 16(2)(c): the offences of
   Articles 3 to 7 of Directive 2011/93/EU). The email must read as an address (one `@`, a dot after it, at most 254
   characters); the name at most 200.
5. **Statement** (Art. 16(2)(d), required): a checkbox "I believe in good faith that the information and allegations
   in this report are accurate and complete."

Pressing Send report with a field still wanting says what each needs, under it ("Choose a reason.", "Write at least 20
characters.", "Enter your name.", "Enter your email address.", "Enter an email address like name@example.com.",
"Confirm the statement to send the report."), moves focus to the first and sends nothing. 6. **Send report**, in the footer.

What the form says it does, under the title: "Tell us about illegal content in this document. We review every
report and tell you what we decide." Nothing of the document is copied into the report: the link, the tab and the
selection's positions name where it is.

**After sending** the form shows the receipt on screen (Art. 16(4)): "Report received", "Reference: AR-<n>." when it
was filed or "Your report is saved and will be reviewed." when it was stored, and, when an email was given and the
deployment sends email, "We have sent a confirmation to <email>." Focus moves to the receipt; Done closes the form.

**On failure** the form keeps every field and says: "You have sent several reports just now. Try again later." for
`429`; otherwise "Sending failed. Please try again."

## A report without a name

A report of Child sexual abuse material whose name and email are both empty leads to nobody (`isUnnamedAbuseReport`).

- **The request** carries no session, no guest id, no cookie and no referrer.
  It carries the share code the document was opened by, which leads to the document.
- **The api** decides by the report's reason, name and email, so a credential that comes along all the same is not read.
- **The card** says Identity "Anonymous", the store keeps no owner, and no log line names one.
- **The limits** count it by its network alone. The api's general limits count every report of abuse so, since they come
  before the body is read.
- It shows no right to the document, so none is asked: it is filed on the document it names, and the answer is the same
  when there is no such document (the card then says "Document not found").
- With a name or an email the report keeps the identity.

A share link carries no name of whom it was made for, so its code never leads to one person by itself.
Whoever made a link for a single person knows whom they gave it to.

## Filing

`POST /api/abuse-reports`, with the browser's identity as every api call, but for [a report without a
name](#a-report-without-a-name):

1. Refuses where the deployment takes none (`404 not_enabled`), any method but `POST` (`405`), a body over 64 KB
   (`413`).
2. **Rate**: per network and per notifier (director): the `ABUSE_REPORT_RATE_LIMITER` binding, 3 a minute keyed
   `abuse-ip:<network>` and again keyed `abuse-owner:<owner id>` when the report names its sender (D668); over either, `429
rate_limited` with `Retry-After: 60`. Absent binding: no limit, logged once per request.
3. **Parses** (`parseAbuseReportSubmission`): the document id must name a document, the tab id a tab of it when given,
   the selection two non-negative integers in order; the reason one of the list; the explanation, name, email and
   statement as the form asks (the name and email may be absent only for Child sexual abuse material; the statement
   must be `true`). Any other field is dropped. A refused body is `400 invalid_abuse_report`.
4. The document of a report with a name must exist (`404 document_not_found` otherwise, the same answer for a document the notifier cannot
   see, so a report never tells whether an id exists); its content is never read.
5. **Files** it as a bug report is filed (the room's item store, the same write), on the Abuse Reports board: an
   **Abuse Report** card in the first column of the first live board on the configured tab that takes that type.
6. When the board cannot take it, **stores** it in D1 `abuse_reports` with the reason, for the scheduled refile, as
   bug reports are ([Bug reports](bug-reports.md#filing), the same reasons and the same 15-minute refile of 20). A
   stored row that no longer reads is left in place and logged (`[abuse-reports] stored.unreadable`).
7. When an email was given and the deployment sends email, sends the receipt (Art. 16(4)): subject "We received your
   report", the reference, the document's link and the reason, and that a decision will follow; a failed send is
   logged and changes nothing. The receipt counts against the ceilings of typed addresses
   ([Ceilings](../014-identity/transactional-email.md#ceilings)); over one, `emailed` is false and the report is filed
   all the same.

| Outcome                        | Response                                        |
| ------------------------------ | ----------------------------------------------- |
| Filed                          | `201 { reference: 'AR-<n>', emailed: boolean }` |
| Stored                         | `202 { stored: true, emailed: boolean }`        |
| Not taken here                 | `404 not_enabled`                               |
| No such document               | `404 document_not_found`                        |
| Throttled                      | `429 rate_limited`, `Retry-After: 60`           |
| Body too large                 | `413 payload_too_large`                         |
| Invalid body                   | `400 invalid_abuse_report`                      |
| Not filed and the store failed | `503 abuse_reports_unavailable`                 |

Every path logs under `[abuse-reports]` with the outcome, the reason category and the document id, never the
explanation, the name or the email.

## The Abuse Reports board

A document in the operator's account, unshared, with a board tab (`ABUSE_REPORT_TAB_ID`) whose columns are
**Received**, **Reviewing**, **Removed**, **No action** (the last two done columns), and a card type **Abuse Report**
with the fields **Reason** (Choice: the list above), **Location** (Link), **Tab** (Text), **Selection** (Text),
**Notifier** (Text), **Email** (Text), **Identity** (Text), **Good faith** (Text) and **Decision** (Long Text).

The card a report makes (`abuseReportCard`):

- **Title**: "<Reason>: <document name>".
- **Description**: the explanation.
- **Reason**, **Location** (the document's link on this host, with the share code the notifier opened it by, so the
  operator can open it, and `#t=<tab>` when given), **Tab** (the tab's id), **Selection** ("characters
  <from>–<to>"), **Notifier** (the name, left out when none), **Email** (or "Anonymous (child sexual abuse
  material)"), **Identity** (as a bug report's Reporter: "Account `<id>`", "Guest `<id>`" or "Anonymous"),
  **Good faith** ("Confirmed").
- **Decision**: empty; the operator writes it and tells the notifier (Art. 16(5)), by hand.

Fields are matched by label as a bug report's are; a field the type lacks goes into the Description under its label.

## Self-hosting

Off by default: without both vars the item is absent, the api answers `404 not_enabled`, and nothing is stored. An
operator who turns it on makes the board (columns and card type above) and sets the two vars; the rate limiter
binding is optional.

## Privacy

- The report holds the notifier's name and email only as they typed them, for the receipt and the decision; never
  in a log, never in telemetry.
- Nothing of the reported document's content is copied: its link, tab and selection positions only.
- The privacy policy names abuse reports under what we store.

## Decisions

- **A private board of its own, never the Bug Tracker** (director, 2026-11-29): reports are not engineering cards.
- **Art. 16(2) in the form**: location, reason and explanation, name and email (optional for child sexual abuse
  material), good-faith statement (director, 2026-11-29).
- **A receipt on screen, and by email where email is sent** (director, 2026-11-29, on screen; Art. 16(4) says the
  receipt is sent to the notifier's contact, so an email follows where the deployment can send one (default)).
- **Rate-limited per network and per notifier; no content copied** (director, 2026-11-29).
- **Hosted only; self-hosters off by default** (director, 2026-11-29).

## Defaults

- **D667** The reason list: the nine above, after the DSA's statement-of-reasons categories, Child sexual abuse
  material first (default).
- **D668** The rate: 3 reports a minute per network and per notifier (default); safe range 1 to 10.
- **D669** The explanation's bounds: 20 to 5,000 characters (default).
- **D670** The board's columns and the card type's fields, as above (default).
