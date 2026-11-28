# Migration from Pages mode

**Status: specified.** Nothing is built.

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
- **The run** and **the way back** are specified above (Articles) and built after the dry run's counts are in.
- **Afterwards**: once production's counts are read, a change of its own turns the switch back off; the rows stay,
  the counts Webber's yes to the run is given on. `pages_migration_plans` is emptied when the run is complete, or
  when Webber declines it, by a migration in the change that removes Pages (C2), which also removes the switch and the
  sweep. A preview's rows go with its preview.

## Observability

`[migrate-pages] dry <documentId> ...` (counts), `[migrate-pages] dry sweep found=<n> counted=<n> failed=<n>`,
`[migrate-pages] failed <documentId> <reason>`, `[migrate-pages] article-migrated` (document, article, new document, blocks),
`[migrate-pages] article-refused` (the difference found), `[migrate-pages] pages-retired` (document, pages by kind).
