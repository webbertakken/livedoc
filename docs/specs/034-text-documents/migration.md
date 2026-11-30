# Migration from Pages mode

**Status: built and run.** The dry run, the run and the way back are built, the run scoped to what production holds
(director, 2026-11-29). Production ran 2026-11-30 (see "On docs.nu"); the switch is off again. Removing Pages mode
itself (C2) is still to come.

Pages mode is removed whole (fork C2, ruled): the mode and its five page kinds, article, slide, infographic, logo and
wireframe, with everything only they use. This spec says what becomes of the content stored in them, and what a person
sees. Production held, on 2026-11-18, 113 documents not in the Trash, 2 of them made in Pages, and no article added
through the editor since telemetry began (`Tab · Changed · ArticleAdded` 0); agents wrote articles 7 times
(`Cli · Used · ArticleSet`) (verified: read-only D1 queries).

## Articles (fork D4)

Ruled 2026-11-18: each article is **migrated once** into a new text document, with no compatibility layer:

- One text document per article, in the article's document's folder, named after the article's title (else the
  document's name and "Article"), born in ODF 1.4.
- Blocks map: paragraph styles body, title, subtitle, h1 to h3 and quote to Normal text, Title, Subtitle, Heading 1
  to 3 and a Quote paragraph style; lists to lists (to-do to checklist); code to a monospaced paragraph style; divider
  to a horizontal line; page break to a page break; runs' marks to formatting, links kept; margin notes' comment
  threads and actions to comments on the same text.
- **Zones**: an object zone's element is drawn to a picture (SVG with a PNG fallback) placed in line or wrapped as the
  zone was; a drawing zone becomes a drawing ([Objects](objects.md#drawings)) holding its elements, so it opens again.
- The article's style maps to the document's styles: body and heading fonts, text size, line and paragraph spacing,
  accent colour on headings when on, margins, page numbers.
- **In the source document**, the article's pages are removed and a link to the new text document is placed where the
  article's first page was (a Link card element with its name), so nobody loses their way.
- **Verified one by one**: the migration compares each article's plain text and block count with its text document's,
  and stops at the first difference, changing nothing for that article.
- **A way back**: the source tab's state before the migration is kept as a snapshot for 90 days, restorable by an
  operator.
- **The article templates move too**: both of Pages's article templates, Project Brief and Working Backwards, become
  text document templates in the gallery's Work section, each keeping its writing and its look
  ([The template gallery](starting-and-finding.md#the-template-gallerys-text-documents)); retiring Pages moves what
  people use, it does not drop it (director, 2026-11-28).

## Slides, infographics, logos and wireframes (fork D8)

Ruled 2026-11-18: **no stored content is deleted**: each page's elements stay on the tab's canvas where they are, as leaving
Pages already does ([Editor modes](../007-editor/editor-modes.md) "Leaving Pages"); the pages' sheets, backgrounds and
labels go, and the tab opens in Structured.

## What a person sees

- A document that held an article opens with a one-time notice: "Your article '<title>' is now a text document" and
  **Open it**.
- A document that held other pages opens with: "Pages mode has been retired. Your pages' content is still here on
  the canvas."
- Help articles on Pages mode redirect to the text document's help ([Help app](../018-help/help-app.md)).
- The landing records on each tab it changed what became of its pages (`pagesRetired`: each article's title and text
  document, and how many other pages went); the notice shows once in each browser for each document (kept in this
  browser by document id), on the tab that holds the record. The Link card is a link card whose link names the text
  document (`{ kind: 'document' }`), its size a link card's own.

## Running it

A background job behind a Worker variable, as the [Sheets migration](../029-sheets/migration.md#how-it-runs) and the
[summary refresh](../006-document/document-storage.md#refreshing-the-summaries) are; no admin routes. Each document
is migrated in its room, in one transaction; a failure leaves that document untouched and is reported.

- **The switch**: the api's plain variable `PAGES_MIGRATION`; absent (every fork's default) is off, `dry` counts,
  `run` migrates and `restore` puts a migrated document back. docs.nu sets it in `hosted-vars.json`: a dry run on
  preview, then production, with the director's yes; the run only with Webber's, given the dry run's counts.
- **A dry run**: while the switch is `dry`, each minute up to 25 documents not counted yet, oldest first, are asked by
  their rooms what the migration would do, through the room's read-only view (a read that writes nothing, as the
  summary refresh's: no schema step, no move, no handover, no write noted). Each answer is written to D1's
  `pages_migration_plans` as counts, never content: tabs holding pages, tabs opening in Pages, pages of each kind
  (unchosen, infographic, article, slide, logo, wireframe), articles, their blocks, object zones, drawing zones, margin
  note threads, and the text documents the run would make, with the room's own Durable Object id (an opaque id, never
  content). Each is logged
  `[migrate-pages] dry <documentId> kind=<kind> articles=<n> pages=<n> tabs=<n> room=<roomId>`. A failed count is named
  (`[migrate-pages] failed <documentId> <reason>`) and tried again after an hour. A document with no pages counts as
  `none`.
- **Nothing written, room by room** (director, 2026-11-28): people write rooms too, so a namespace's total proves
  nothing. Each counted room's rows written are read from Cloudflare's analytics by its id in the minute its count was
  planned; every one must be 0, and a room that shows writes is checked against its own requests that minute.
- **The operator's read**: `scripts/pages-migration.ts dry (--local | --remote)` in `apps/api` reads those rows
  through wrangler, never writing. It prints for its environment the documents, how many are counted, how many hold
  pages, the totals of every count, and every failure with its reason, and exits non-zero until every document is
  counted and none failed.
- **The run** and **the way back**: below.
- **Afterwards**: once production's counts are read, a change of its own turns the switch back off; the rows stay,
  the counts Webber's yes to the run is given on. The run, the way back, their switch and sweeps, and the pure article
  model they read outlive Pages mode's removal (director, 2026-11-30): they stay until production's backups expire,
  2027-02-28, so `restore` holds for every migrated document's 90 days. Then a change of its own removes them and
  empties and drops `pages_migration_plans` and `pages_migration_runs` (plan 0032 Phase 7). A preview's rows go with
  its preview.

## Pages mode removed

Fork C2, after the run (Webber, 2026-11-26): Pages mode goes whole, with no compatibility layer.

- **What goes**: the Pages editor mode and its five page kinds (article, slide, infographic, logo, wireframe), their
  editor, toolbars, faces and exports (page PDF, PNG and SVG, the Logo Kit, and the animated GIF, which only Pages
  offered); Pages starts, blanks and templates (Start Making Pages); the Pages tour; the
  agent verbs and MCP tools for pages and articles; the help articles on Pages, each redirected to the text
  document's help ([Editor modes](../007-editor/editor-modes.md#naming-in-the-interface)); marketing of Pages; and
  Pages telemetry. Their specs go with them, into this section.
- **What stays of it**: element data born in Pages is element data. A text element's wordmark type, a path's
  contours (Combine's result), mirrored twins once drawn, Tab Windows and the elements a page layout built keep
  rendering, validating and exporting everywhere; only their Pages-only controls go (the Wordmark section, Combine,
  Mirror While Drawing, Tidy, guides, the logo kit). Their rules move into the elements' own specs
  (009-elements). Page backgrounds stay for form covers and slides (`@livedoc/page-background`), their rules moving
  to [Forms](../030-forms/forms.md) and [Presentation mode](../012-collaboration/presentation-mode.md); Present mode
  stays and loses page slides: a deck slide stored for a page renders empty and stays in the panel for its owner to
  delete, as a slide whose elements are all gone does ([Presentation mode](../012-collaboration/presentation-mode.md)).
- **What stays until 2027-02-28**: the run and the way back above, and the pure article model they read ("Afterwards").
- **A stored tab with pages**: its `pages`, `articles` and `pageOrientation` are read as nothing; its elements stay
  on the canvas where they are, as D8 rules for pages that are not articles; a tab stored opening in Pages opens in
  Structured. Nothing stored is deleted by the removal.
- **Unmigrated pages on a host**: where a room finds a stored tab still holding pages or articles, the api logs once
  per room `[migrate-pages] unmigrated <documentId>`, naming the path: set `PAGES_MIGRATION=run` and let it run
  before upgrading past the last release that carries the migration (named in self-hosting.md once Phase 7 removes it).
  [Self-hosting](../../operations/self-hosting.md) says so from the release that removes Pages mode: its pages are
  unread there, and the migration still runs (`PAGES_MIGRATION=run`, its report read) until Phase 7's release.
- **Guarded**: a test fails on a returning reference to Pages mode (its mode id, page kinds, routes, telemetry types,
  verbs and spec links).

## The run

Webber's yes, 2026-11-29, on the dry run's counts (175 documents, 6 articles of 965 blocks, 2 infographic pages, no
zones, no margin notes). Scoped to what production holds (director): an article with a zone or a margin note is refused
by name and nothing of its document changes; nothing else in this section is dropped from the Articles rules above.

- **Which documents**: with the switch at `run`, each minute up to 5 documents not run yet, oldest first, are asked by
  their rooms to migrate (D671, as the Sheets migration's D526); every document is asked, not only those the dry run
  counted. One at a time. Each outcome is written to D1's `pages_migration_runs` (`none`, `migrated`, `failed`,
  `restored`; the articles, pages and text documents; when; the room), a failure tried again after an hour.
- **Quiet rooms only**: a room migrates only when nothing but its own upkeep has written to it for 10 minutes, and a
  write between its plan and its transaction fails it (`check=edited`), as the Sheets migration's D538.
- **Two asks**: first the room reads, writing nothing, what each article becomes: its title, the text document's name
  and its file (an ODF text document, its model mapped as Articles says), each one's plain text and block count, and
  the room's count of writes. Then the worker makes each text document through the create every document takes, as
  the document's owner, in the document's folder, under an id keyed by the document and the article (D672: a retry
  finds the one made before and never makes a second), and reads each back from its own room: its plain text and block
  count must equal the article's (`check=copy`), else the made ones go to the Trash and nothing else changes. Then
  the room lands its half in one transaction, which reads itself back before it commits.
- **The landing**: the document's tabs as they were are kept (the way back); each article's pages and the article go,
  a Link card naming the text document placed where its first page was; infographic pages go and their elements stay
  on the canvas where they are (D8), and any other page kind is refused (`check=kind`: production holds none); a
  tab opening in Pages opens in Structured; the tab records what became of its pages for the notice. A document
  already migrated, or with no pages, answers `none`: the run is idempotent.
- **Refusals**, each named and changing nothing: `check=zones` (an object or drawing zone), `check=notes` (a margin
  note), `check=kind`, `check=copy`, `check=edited`, `check=plan` (the landing read back is not what was planned),
  `busy` (not quiet), `owner_missing`.
- **The operator's read**: `scripts/pages-migration.ts run (--local | --remote)` prints each document's outcome and its
  text documents, the totals, every failure with its reason; it exits non-zero until every document has run and none
  failed.

## The way back

- With the switch at `restore`, each minute up to 5 migrated documents are put back by their rooms: every tab exactly
  as the backup kept it, in one transaction that reads itself back; the backup goes, so a document is put back once.
  Its text documents go to the Trash (D673: anything written in them since is kept there, restorable, never deleted).
  The outcome becomes `restored` in `pages_migration_runs`, logged `[migrate-pages] restored <documentId>`.
- The backup is kept in the document's room for 90 days (Articles: "A way back"), then expires in the room's upkeep,
  logged `[migrate-pages] backup.expired <documentId>`.

## On docs.nu

- Rehearsed on a preview first (#1070): seeded documents of every shape migrated as planned, the refusals named, every
  document opened, and the way back put every tab back exactly. It found one gap, fixed before the run: a migrated link
  takes a text document's link look (blue, underlined), as Insert > Link gives one.
- Run 2026-11-30, 01:11 to 01:23 UTC (#1074, switched off by #1077): 176 documents asked, 7 migrated, 5 articles (on 14
  pages) made 5 text documents, 2 infographic pages retired, none failed. Each migrated room passed its read-back,
  logged its migration line and logged no error for 30 minutes after. One article the dry run counted had been deleted
  by its owner before the run, so nothing of it remained to migrate.
- `pages_migration_runs` keeps each outcome; each migrated document's backup is kept in its room until 90 days after
  its run, for `restore`.

## Observability

`[migrate-pages] dry <documentId> ...` (counts), `[migrate-pages] dry sweep found=<n> counted=<n> failed=<n>`,
`[migrate-pages] failed <documentId> <reason>`, `[migrate-pages] article-migrated <documentId> article=<id>
text=<newDocumentId> blocks=<n>`, `[migrate-pages] article-refused <documentId> <check>`, `[migrate-pages] migrated
<documentId> articles=<n> pages=<n> infographics=<n> room=<roomId>` (the room's read-back passed), `[migrate-pages]
none <documentId>`, `[migrate-pages] run sweep found=<n> migrated=<n> failed=<n>`, `[migrate-pages] restored
<documentId>`, `[migrate-pages] backup.expired <documentId>`.

## Defaults

- **D671** The run's pace: 5 documents a minute, one at a time (default, as D526).
- **D672** A made text document's id is keyed by its document and article, so a retry never makes a second (default,
  as D528).
- **D673** The way back sends the made text documents to the Trash, never deletes them (default).
