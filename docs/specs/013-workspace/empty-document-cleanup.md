# Empty document clean-up

Status: shipped

## What

A document that has held nothing for 30 days moves to the
[Trash](trash.md) on its own. From there the Trash's usual 30 days apply, so it
can still be restored, and it is removed for good only after both clocks have
run. An empty document gives its owner nothing, but every one of them is a row
the database keeps, lists and sweeps; letting them go keeps the Explorer and
the database clean without anyone having to tidy up.

## Which documents

A document is **empty** when nobody has anything to lose with it: nothing on any of its tabs, nothing beside them, and
nothing in its history that could be brought back.

**On its tabs.** A tab holds content when it holds any of these:

- An element, an article, a form, a stored file, an event-storming board's About, or a dashboard slot holding
  something (a note, a title, a card, a view, a tab).
- An article stored by Pages mode counts even when blank, so the
  [Pages migration](../034-text-documents/migration.md#pages-mode-removed) still finds it.
- A [form](../030-forms/forms.md) counts even with no questions yet.
- A [PDF document](../035-pdf-documents/pdf-document.md)'s tab names its stored file, so a PDF document is never empty.
- In a [text document](../034-text-documents/text-document.md), anything but empty paragraphs, in any document tab,
  header, footer or footnote; a watermark; a comment.
  Empty paragraphs are the one thing named as nothing, so whatever else a page holds is content: a picture, a table, a
  page number, and what LiveDoc keeps of a file without drawing it (a text box, a chart, a content control).
- In a [spreadsheet](../029-sheets/spreadsheet.md), a filled cell, a note or a comment; anything laid on a sheet but the
  look of its grid (a chart, a picture, a table, a rule, a named range); a named function; a connected form; and what
  LiveDoc keeps of a file without drawing it.

**Beside its tabs.** A card counts though its board is gone, and so does a slide though what it showed is.

**In its history.** A document that holds nothing now is kept when:

- it has a named version, which is kept for good;
- anything was ever written in its text document and taken out since, by anyone;
- its spreadsheet's history can bring back a cell, an object, a named function or a deleted sheet.

Nothing else counts: a name, extra blank tabs, a tab's settings (background, grid), a text document's styles and paper,
a share link, a star or a folder never keep a document. A document with no tabs at all is empty too.

A tab shared with another document
([Tab ↔ document many-to-many](../006-document/tab-document-many-to-many.md)) counts in every document that holds it.

Each document's room pushes whether its tabs hold content with the listing's content summary
([Document storage](../006-document/document-storage.md#the-content-summary)). A document whose room has not pushed a
summary is kept.
The editor asks the same of one tab with `tabMayHoldContent` (`@livedoc/document`), to decide whether deleting a
document's last tab asks first ([Deleting a tab](../006-document/document-structure.md#the-last-tab)).

A document is **stale** when it was created at least 30 days ago and has not
been saved for 30 days. Saving an empty document (renaming a tab, changing a
tab's settings, clearing its last element) starts the 30 days again, so a
document someone is still working with is never taken from under them.

Every document on the server is covered: a guest's, an account's and a team
library's, the same rule for each. A team document goes to its team's Trash,
where any joined member can restore it, as it would if a teammate deleted it.
[Offline Mode](../006-document/offline-mode.md) documents live only in the
browser, cost the server nothing, and are never touched.

## The sweep

The api worker's daily `0 3 * * *` cron, the one that already purges the Trash,
moves every live document that is both empty and stale to the Trash.

- **The summary nominates, the room decides.** A stored summary was counted by the code of the day the document was last
  saved. The sweep takes the stale documents whose summary says they are empty and asks each one's room, which counts the
  content anew from the content itself, and looks beside the tabs and in the history. It reads and writes nothing.
- **Empty**: the document moves, unless it was saved or summarised after its room was asked.
- **Not empty**: it stays, its summary takes the room's answer, and its last-saved time stands. It is logged as
  `[empty-sweep] kept document=<id>`.
- **No answer**: it stays and is asked again the next day, logged as `[empty-sweep] unanswered document=<id>`.
- The sweep is capped per run, oldest first, so a backlog drains over a few days. It logs how many it asked, moved and
  kept, and how many did not answer.

The move stamps the document's Trash time with **the moment of the sweep**,
never its creation or last save. The Trash's purge counts from that time, so an
automatically moved document always waits the full 30 days in the Trash, the
same as one a person deleted: the sweep never hands the purge a document it
removes at once. In all, an empty document is removed for good no sooner than
60 days after its last save.

Nothing announces the move: no email, no toast, no Timeline card. An empty
document holds nothing to lose, now or in its history, the Trash lets anyone bring it back, and the
Trash's help article explains the rule.

## In the Trash

An automatically moved document is marked with why it is there, and the Trash
says so on its row: "Moved here {d MMM} because it was empty" in place of
"Deleted {d MMM}", followed by the days left as usual. Opening one by URL shows
the deleted card, worded for what happened: no one deleted it, so someone who
may restore it reads **In the Trash** and "This document is in the Trash", then
that it was empty for 30 days and so moved there. A share-link visitor, who
learns no reason, reads the usual "This document was deleted".

A person deleting a document leaves it unmarked. The mark is a reason, not an
author: it records no one, so it adds nothing to erase on account deletion.

## Restore

Restoring an automatically moved document works like any restore, and counts as
a save: its 30 stale days start again from the restore, so it is not moved
straight back by the next sweep. A document a person deleted restores exactly
as it was, its last-saved time untouched.

## The API

`GET /api/trash` rows carry `reason`: `deleted` (a person, a script or an AI
tool deleted it) or `empty` (the sweep moved it). The MCP server's
`list_trash` carries the same field ([MCP server](../015-api/mcp-server.md)).
Offline Mode's local Trash rows are always `deleted`.

## Decided trade-offs

- **The Trash, not a hard delete.** Removing empty documents outright would be
  simpler, but a rule applied without anyone asking should always be
  reversible. The Trash already is.
- **A history is content.** The clean-up is for the rows nobody ever made anything in. Keeping a document somebody
  emptied on purpose costs one row; moving one that somebody else emptied costs its owner the work, unannounced.
- **Last save, not creation, sets the clock.** Creation alone would move a
  document whose owner cleared it yesterday to start over. Since a document is
  saved when it is created, "saved over 30 days ago" also means "created over
  30 days ago".
- **No room broadcast.** A person deleting a document tells its open sessions
  at once. The sweep does not: a document untouched for 30 days rarely has one,
  and one that does stops at its next save, which answers `document_trashed`,
  the same fallback the Trash already relies on when the room is unreachable.
- **No telemetry event.** Telemetry counts what people do; the sweep is not a
  person. Its log line counts it, and the Trash's `Restored` event already
  says whether anyone comes back for what it moved.

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D141** What rows already in the Trash carry as their reason: NULL (a person deleted them); no backfill (default).
- **D142** How the wire spells "deleted by a person": `'deleted'`, mapped from NULL, so the wire never carries a null
  reason (default).
- **D143** Whether an unreadable tab counts as content: Yes: invalid JSON keeps the document, failing safe (default).
- **D144** How many documents one sweep asks: 100 at a time, at most 300 a run, six rooms at once, since each is a call
  the run makes beside the Trash's own (default).
- **D853** Whether a text document emptied by its own owner is kept too: Yes; its history can still bring the words
  back, and who took them out is not asked (default).
