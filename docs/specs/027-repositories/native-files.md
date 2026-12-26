# Native files

**Status: text documents, spreadsheets and PDF documents built.** At `files`, text documents are written as native files (`.fodt`, `.odt` under
`[text-documents] form = "package"`, `.docx`) with main's sync records: written, rewritten as they move on,
moved with a rename or a form change, a missing or partial record rebuilt, names held back, removed when gone or
lowered; one that has gained tabs has a mirror file of the other tabs. Folders are directories of their names at
`files`, mirror files included (moved once from their slugged directories), a folder that cannot be one holding its
documents back. A `.fodt`, `.odt` or `.docx` added to the repository is adopted as a text document, in the folder
its directories name; `[mirror] ignore` leaves paths alone. A text document file changed only here is sent back
whole; one changed on both sides has its text, formatting, tables, objects and comments merged three ways from its
nearest base, every other change listed and the file kept until `--take file|livedoc` settles it. A text document
file moved or renamed in the repository, changed or not, moves and renames its document; one deleted there, on
the main git branch or outside git, moves its document to the Trash. One signed-in end-to-end test drives the CLI
as it ships through all of it (`apps/live/e2e/account/repository-sync-text.spec.ts`). `[git] commit` commits and
pushes a sync, and the records merge in git by their driver. Spreadsheets are written the same way (`.fods`,
`.ods` under `[spreadsheets] form = "package"`, `.xlsx`), every sheet in one file at its workbook rev: adopted,
sent whole as Replace Spreadsheet, merged by rows and cells
(`apps/live/e2e/account/repository-sync-spreadsheet.spec.ts`), and renamed, moved and deleted by the layer text
documents use. PDF documents are written as their `.pdf`, the bake made by the CLI, adopted from a `.pdf` whose
bytes are a PDF, made the stored file from a file changed only here, and a conflict until `--take` when both
changed (`apps/live/e2e/account/repository-sync-pdf.spec.ts`). Ahead: branches (they wait on document branches),
and `--watch` on native files.
Pages and file documents wait on their own plans: the [markdown tab](../031-markdown/markdown-tab.md) and the
[file tab](../006-document/file-tab.md) they are written from are not built yet, so their sections below describe
where they are going.

A **native file** is a document in its own file form: a page as its `.md` file, a file document as its bytes, a PDF
document as its `.pdf`, a [text document](../034-text-documents/text-document.md) as its `.fodt`, `.odt` or
`.docx`, a [spreadsheet](../029-sheets/spreadsheet.md) as its `.fods`, `.ods` or `.xlsx`. A
[repository link](repository-link.md) at the `files` level writes every covered page, file document, PDF document,
text document and spreadsheet as a native file, so whoever reads the repository with `rg`, `cat` or GitHub reads
exactly what people edit in LiveDoc, and it folds the changes made to those files back in.

Everything in [Repository link](repository-link.md) holds here; this spec adds what a file that _is_ the document
asks for. LiveDoc stays the source of truth: a native file is a snapshot of a document branch (or of main) at a
recorded revision, and a change made to it is a proposal that reaches that branch as a
[changeset](../024-agents/agent-changesets.md), or does not count ([Branches](#branches)).

This spec names things as LiveDoc's command line does: the command `livedoc`, the link file `livedoc.toml`, the
mirror file `<slug>.livedoc.json`. [Repository link](repository-link.md) keeps LiveDoc's spelling of the same
names until the rename reaches it.

## What a link writes

At the `files` level, per covered document:

| Document                                                     | Files                                                                                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| A page: one [markdown tab](../031-markdown/markdown-tab.md)  | `<name>.md` (or `.markdown`, as it was adopted): the text's bytes                                                                    |
| A file document: one [file tab](../006-document/file-tab.md) | `<name>.<extension>`: its bytes, with the executable bit when it carries one                                                         |
| A text document: one text document tab                       | `<name>.fodt`, or `<name>.odt` ([its form](#a-text-documents-form)), for ODF; `<name>.docx` for OOXML                                |
| A [PDF document](../035-pdf-documents/pdf-document.md)       | `<name>.pdf`: its bake, the stored file with every live change written in                                                            |
| A spreadsheet: its sheet tabs, every one                     | `<name>.fods`, or `<name>.ods` ([its form](#a-spreadsheets-form)), for ODF; `<name>.xlsx` for OOXML                                  |
| Any other document                                           | The mirror file and the outline file ([Repository link](repository-link.md#mirror-levels))                                           |
| A document of these kinds that has gained tabs               | Its native file for its **native tab** (a spreadsheet's: every sheet tab), plus a mirror file and an outline file for the other tabs |
| A document a page embeds as an image                         | Also `<slug>.livedoc.svg`: its first tab drawn, so the page shows it on GitHub too                                                   |

- **The native tab** is the tab a native file holds: the one it was made from, or the first when the document was
  created in LiveDoc.
  Its id is kept in the [sync record](#the-sync-record), so reordering tabs never moves the file.
  A spreadsheet's file holds every sheet tab, so a recorded tab gone (a replacement makes its sheets anew) rewrites
  nothing; the record names the native tab at its next write (default).
- <a id="a-text-documents-form"></a>**A text document's form.** An ODF text document is written as its flat file
  (`.fodt`) by default, so a diff and `rg` read its XML; `[text-documents] form = "package"` writes `.odt` instead.
  An OOXML one is always its `.docx`. The bytes are the file the document downloads as at the recorded revision
  ([Revision and hash](../034-text-documents/live-editing-and-storage.md#storage)). Changing the form writes each
  ODF text document in the new form at the next sync and removes its file of the old one, as lowering the mirror
  level removes files; an old file holding an unsent change is kept and refused.

```toml
[text-documents]
form = "flat"                      # flat | package; default flat
```

- <a id="a-spreadsheets-form"></a>**A spreadsheet's form**, as a text document's: an ODF spreadsheet is written as its
  flat file (`.fods`) by default, `[spreadsheets] form = "package"` writes `.ods`; an OOXML one is always its
  `.xlsx`. The bytes are the file the spreadsheet downloads as at the recorded revision, every formula's value
  cached beside it ([Files and print](../029-sheets/files-and-print.md#repositories)); changing the form moves each
  file as a text document's does.

```toml
[spreadsheets]
form = "flat"                      # flat | package; default flat
```

- **The outline file** is named after its mirror file, `<slug>.livedoc.md`, so it never takes a page's name.
- **A render** (`.livedoc.svg`) is written while any covered page embeds the document
  (`![Architecture](architecture.livedoc.svg)`) and removed when none does. Its bytes are deterministic, like every
  file a link writes.
- **Generated files are never documents.** Mirror files, outline files, renders, `INDEX.md`, the link file and the
  sync records are never adopted, wherever the link's `dir` puts them; an edit made to an outline or a render is reported as not sent and overwritten at their next
  write.
- `INDEX.md` is not written where a page's file would take its path, compared case-insensitively: a wiki's
  [entry page](../032-wikis/wiki.md#the-entry-page) holds that place.

## Names and paths

At the `files` level the directories under the link's `dir` are the folders of its covered folder: a folder is a
directory of the same name, and a native file's path is its folders' names, then the document's name and its
extension.

- **The path follows the name.** Renaming or moving a page or file document in LiveDoc moves its file at the next
  sync (`git mv` inside a git work tree). A mirror file keeps its slug when its document is renamed; a native file
  cannot, because the file is the page, and the [links](../032-wikis/links.md) between pages are paths.
- **A name is a file name.** In a folder a link covers at `files`, a page's, file document's or folder's name must
  be a portable file name: none of `/ \ : * ? " < > |`, no control character, not ending in a space or a dot, not a name Windows
  reserves (`CON`, `NUL`, `COM1`, ...). A rename that breaks this is refused with "“<name>” can’t be a file name in
  <folder>, which syncs to a repository: remove <character>."
- **Names that predate the link.** A page, file document or folder already named otherwise when the link arrives is
  held back from the sync and reported with the character to remove; nothing is renamed for it. A folder held back
  holds back every document below it, mirror files included, each reported naming the folder.
- **Siblings differ.** Within such a folder no two documents with the same extension, and no two folders, share a
  name compared case-insensitively and after Unicode NFC, so a clone on macOS or Windows never folds two files into
  one. A rename or a new document that would collide is refused, naming the other. Siblings that collide already
  when the link arrives (or that a teammate's change brings) keep the path for the first in the index order; each
  other is held back from the sync and reported, naming the file that holds its path. Of sibling folders that
  collide, the first by name in code units keeps the directory; the documents below each other are held back,
  naming the directory.
- **Names from files keep their length.** A document named after a file keeps the file's name whole, up to 255 bytes
  ([Name length](../006-document/name-length.md#names-from-files)).
- **Empty folders write nothing**: git keeps no empty directories. An empty directory in the work tree creates no
  folder.
- A move never lands on a file LiveDoc did not write ([Repository link](repository-link.md#the-mirror-file)).

## The sync record

A native file cannot carry its own sync data without changing its bytes, so a link at `files` keeps its **sync
records** in `.livedoc/` beside its link file, committed: **one small file per document and per branch**, so two git
branches that change different documents never touch the same file.

```text
.livedoc/main/doc_3h9x2a.json                 main's snapshot
.livedoc/branches/feature-x/doc_3h9x2a.json   the document branch feature-x's snapshot

{"path":"tools/pm2.md","document":"doc_3h9x2a","tab":"0b34","branch":"feature-x","rev":41,"hash":"sha256:9f2c..."}
```

- A record names the file's `path` (relative to the link's `dir`, POSIX separators), the document, its native tab,
  the [document branch](../006-document/document-branches.md) (absent for main) and the revision the file holds (a
  live tab's, a text document's or a PDF's, is its
  [live revision](../006-document/kinds-outside-the-canvas.md#the-revision); a spreadsheet's, its
  [workbook rev](../029-sheets/sheet-store.md#the-workbook-rev)), and `"git":"out"` when the file is
  [kept out of git](committed-files.md). A branch name's `/` is a directory, as git's refs are.
- A record is one line of JSON, its keys in the order above, ending in a newline, so equal records are equal bytes.
- It holds no time, so a sync at unchanged revisions writes the same bytes, as a mirror file does.
- `hash` is over the file's bytes. **A file is a snapshot of whichever record its bytes match**; a file matching none
  of its document's records is a local edit ([Branch binding](branch-binding.md#files-on-every-branch)).
- A sync writes only the records of the branch it syncs with. On the main git branch it also removes the records of
  branches that have merged; on any other git branch it never touches another branch's records, so a merge in git
  never meets a record changed on both sides by different branches.
- **A missing or partial record is rebuilt**, never trusted blindly: a file at the path of a covered document is that
  document, and its base is found as for any file ([Folding a file back](#a-page)).
- **In git** two clones that synced the same branch of a document to different revisions change the same record; the
  merge driver takes the higher revision, which on one branch holds the lower, and the merge of the file itself
  decides the rest ([Git](#git)). Every other record merges in git's own merge, GitHub's included.

## Sync states

A native file is in one of the [sync states](repository-link.md#sync-states), read from its record line, its bytes
and the document now. Beyond them:

| State       | Means                                                                              | A sync                                             |
| ----------- | ---------------------------------------------------------------------------------- | -------------------------------------------------- |
| `local-new` | A file under `dir` with no record line, at no covered document's path, not ignored | Creates the document ([Adopting](#adopting-files)) |
| `deleted`   | A recorded file is missing from the work tree, and no rename explains it           | See [Deletes](#deletes)                            |
| `moved`     | A recorded file is missing and an unrecorded file is its rename                    | See [Renames and moves](#renames-and-moves)        |

A text document file changed only here (`ahead`) is sent back whole, and one changed here and in LiveDoc
(`diverged`) merged by its text ([A text document](#a-text-document)); a file with no record that differs from
LiveDoc is merged without a base. A file saved again while the sync sends or merges it is kept, never written over:
`! <path>: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync`.
Until a kind's adapter is built, a `local-new` file only
that kind would adopt (a page, a file document) is counted in one line and never created. A `deleted` file
that a sync does not act on ([Deletes](#deletes)) is reported and nothing of its document is written or removed; the
file put back, or its record removed (the document is then `new` and written again), ends it.

### Adopting files

- **Which files.** Every file under `dir`, walked as the scan walks it (a directory holding its own link file is
  that link's), that is not generated, not ignored (below), and not at the path of a covered document or a record.
- **Where.** A `local-new` file becomes a document in the folder its directories name below the covered folder, in
  the covered folder's library; missing folders are created by those names, each once.
  - A directory names the folder of exactly its name. A directory whose name is no portable file name
    ([Names and paths](#names-and-paths)), or that matches a sibling folder only by letter case or Unicode form,
    adopts nothing below it; reported once, naming the directory.
  - A link that covers no folder, or whose covered folder this account cannot read, adopts nothing; its `local-new`
    files are counted in one line.
- **Its name** is the file's name without its extension, kept whole
  ([Name length](../006-document/name-length.md#names-from-files)). A file whose name is no portable file name, or
  whose document would collide with a sibling ([Siblings differ](#names-and-paths)), is not adopted; reported,
  naming the character or the other file.
- **Which kind.** Each kind's adapter says which files it adopts, by the extension and a read of the bytes; the first
  that adopts a file makes its document.
- `.md` and `.markdown` files become pages when they read as text
  ([Markdown tab](../031-markdown/markdown-tab.md#reading-a-file)); a file whose bytes are a PDF becomes a PDF
  document ([Repository sync](../035-pdf-documents/files-print-and-sync.md#repository-sync)); a `.fodt`, `.odt` or
  `.docx` that reads as a text document becomes one
  ([Repository sync](../034-text-documents/agents-and-sync.md#repository-sync)); a `.fods`, `.ods` or `.xlsx` that
  reads as a spreadsheet becomes one ([Files and print](../029-sheets/files-and-print.md#repositories)); everything
  else becomes a file document.
- **A text document** is adopted from a `.fodt` whose bytes are XML holding an `office:document`, or a `.odt` or
  `.docx` whose bytes are a zip package, of up to `TEXT_DOCUMENT_FILE_BYTES_MAX`; the api opens it as File › Open
  does, in its format. A file the api refuses is reported with the refusal's words and left as it is.
- **A spreadsheet** is adopted from a `.fods` whose bytes are XML holding an `office:document`, or a `.ods` or
  `.xlsx` whose bytes are a zip package, of up to `SPREADSHEET_FILE_BYTES_MAX`; it is opened as File › Open opens
  one (`livedoc spreadsheet import`), in its format, its pictures to the gallery. A file that does not open is
  reported with the reader's words and left; then its file is written and recorded as a text document's is, and it
  prints `+ <path>  "<name>" · adopted as a spreadsheet`.
- **Made by the person or token syncing**, as `livedoc text import` makes one; a token that may not add a document
  there is reported with the api's words, and nothing is made.
- **Then its file is written** as the new document downloads, in the link's form (a `.odt` under the flat form
  becomes its `.fodt`, the `.odt` removed), with its record, as for a new document; the document is `in-step`. The
  bytes it was adopted from stay in git's history, and what LiveDoc cannot show is kept in the document
  ([Live editing and storage](../034-text-documents/live-editing-and-storage.md#storage)).
- A file changed after the sync read it is kept, never written over: its document is made, and the file is judged
  again at the next sync. A dry run prints what it would adopt.
- Each adopted file prints `+ <path>  "<name>" · adopted as a text document`, its new path after `→` when the form
  moved it.
- **Ignored**: dotfiles and dot directories (`.git`, `.github`), files git ignores, symbolic links (never followed),
  files over `FILE_TAB_MAX_BYTES`, Git LFS pointer files, and paths matching the link file's `[mirror] ignore` globs.
  Where a person may have meant a file to be a document, it is reported once per sync, one line each: a symbolic
  link, a file over the limit, an LFS pointer. Dotfiles, files git ignores and `ignore` matches are left in silence.
- **`ignore` globs** are paths relative to `dir`, with `/` between names: `*` matches within a name, `**` any number
  of directories, `?` one character; a glob with no `/` matches a name at any depth. A native file is never written
  at a path `ignore` matches: its document is left out of the sync, its file and record as they were.

```toml
[mirror]
level = "files"
dir = "docs"
ignore = ["drafts/**", "*.tmp"]   # never adopted, never written
```

## Folding a file back

### A page

1. **The base is the snapshot the file is nearest to.** Among the snapshots the sync can reach (its kept bases, the
   CLI's read copies of the page, LiveDoc's text while it is still at the record's revision, and inside git the
   file's own history) the base is the one fewest characters away from the
   file; a tie takes the newest. An agent that read a page, waited, and wrote the whole file back started from an
   older snapshot; merging it from the newest would quietly undo everything that arrived in between. With no snapshot
   to reach (a fresh clone of a squashed history, a lost record), the merge is
   [baseless](repository-link.md#merging): LiveDoc's text stands, and every stretch where the file differs is a lost
   local value (below).
2. **A three-way merge** of the base, the file and the page as LiveDoc holds it now: by lines, then by words inside
   a line both sides changed. A change only one side made is taken; the same change made on both sides is taken once.
3. **A stretch both sides changed differently** keeps LiveDoc's text. The file's version of that stretch is a
   [lost local value](repository-link.md#merging): in the sync report, and as a margin note on the stretch, "Not
   applied from <path>: <the file's text>", by the person syncing, so whoever reads the page sees it and settles it.
4. **The send** is one `patch` changeset: the edits that turn the revision the merge read into the merged text, based
   on that revision ([Markdown tab](../031-markdown/markdown-tab.md#writing)). The document's room maps them onto the
   characters as they stood at that revision, so they merge with anything typed since by character, as a
   reconnecting editor's edits do ([Markdown tab](../031-markdown/markdown-tab.md#how-the-merge-works)). A revision the room no longer keeps answers
   `412 stale_tab`; the sync re-reads and re-merges, up to `SYNC_MERGE_ATTEMPTS` times.
5. The changeset is credited to the person or token syncing, with the summary "From <path>", so people with the page
   open see the file's edit arrive under a name.
6. The sync then writes the page's new bytes to the file, and its record line.

### A file document

A file document is changed whole ([File tab](../006-document/file-tab.md#changing-it)).

| Local file | LiveDoc since the base | A sync                                                                                  |
| ---------- | ---------------------- | --------------------------------------------------------------------------------------- |
| Changed    | Unchanged              | Replaces the bytes                                                                      |
| Unchanged  | Changed                | Writes the new bytes                                                                    |
| Changed    | Changed                | A **conflict**: nothing is written or sent; reported, naming the file and both ways out |

A conflicted file document is settled with `livedoc sync --take file <path>` (the file's bytes
replace LiveDoc's) or `--take livedoc <path>` (LiveDoc's bytes replace the file). The bytes that lose stay
restorable ([File tab](../006-document/file-tab.md#changing-it)), or in git's history.

### A text document

A changed `.fodt`, `.odt` or `.docx` is read into a model by the api, as File › Open reads it. A file that does not
read is reported with the reader's words and left, never written over:
`? <path>: does not read as a text document (<words>); kept, never written over`. Two cases follow, by whether
LiveDoc moved since the record.

- **Only the file moved** (`ahead`: the tab's live revision is the record's). The file's whole model replaces the
  tab's state, so its formatting, tables, pictures and comments all carry, but for a thread LiveDoc holds that the
  file lacks: it is kept, as [a thread the file removed](#a-thread-the-file-removed) is. It is one changeset
  "From <path>", credited to the person or token syncing and revertable as any changeset is, based on the record's
  revision; a tab that moved meanwhile answers `412 stale_tab`, and the sync judges the file again as `diverged`. The sync then writes the
  tab's bytes to the file, and its record. It prints `~ <path>  "<name>" · from the file · rev <a>→<b>`.
- <a id="a-thread-the-file-removed"></a>**A thread the file removed** is never deleted by a sync: many tools drop
  comments on save without anyone meaning to, and a thread deleted cannot come back (a version restores no comment
  threads). It stays in LiveDoc, resolved, with a reply by the person syncing, "Resolved by sync: <path> no longer
  holds this comment"; written to the file again, it returns resolved. One already resolved stays as it is. The
  sync reports it once per file:
  `? <path>: <n> comment threads the file removed are resolved in LiveDoc, not deleted`. Only `--take file` deletes
  threads.
- <a id="a-reply-the-file-removed"></a>**A reply the file removed** while its thread stays is a deliberate edit, and
  goes from LiveDoc too, by a merge or a file sent whole; the sync names each:
  `? <path>: removed a reply by <author>, as the file did: "<its first words>"` (at most `SYNC_REPLY_WORDS_MAX`
  characters). A file that removed **every** reply of a thread, keeping its first comment, is stripping, not an
  edit: the replies stay, and a note says so, "Not applied from <path>: removed every reply of the comment "<its
  first words>"", reported as a comment kept (below).
- **Both moved** (`diverged`). A three-way merge of **text and formatting**, by paragraph, then by character inside a
  paragraph both sides changed, of the base, the file and the tab as it stands, sent as one changeset "From <path>":
  - A paragraph added, removed or changed in its characters on one side is taken; the same change made on both sides
    is taken once. The paragraphs merged are the first document tab's, and its tables' (below).
  - **Formatting** merges the same way, in every paragraph LiveDoc and the file both still hold, whatever became of
    its text, one property at a time: a paragraph's style, its list place and each of its
    own formatting's properties (alignment, indents, spacing, line height, borders, shading, tab stops, ...), and
    each character's formatting, one property at a time (font, size, bold, italic, underline, strike, raised or
    lowered, colour, highlight, small capitals, capitals, its link and its character style). A property only the file
    changed is taken, one LiveDoc changed stands, the same change on both is taken once. Text and paragraphs the file
    added carry the file's formatting whole.
  - **Styles and lists** come with the formatting that uses them. A style is the same style on both sides by its
    name; one the file's paragraphs use that LiveDoc lacks is added. A style the file's paragraphs use that the file
    changed (the formatting it gives, with its parents and the document's defaults) is taken when LiveDoc left it as
    the base had it, written so it gives in LiveDoc what it gives in the file. The document's defaults are never
    taken on their own, as an office app moves formatting between them and its styles: a change of them is a change
    of each style it reaches. A list the file's paragraph joins is the LiveDoc list its neighbours in the
    file share with LiveDoc; one LiveDoc holds nothing of is added as the file draws it.
  - **Tables** merge as the body does, a table being the same table on each side in its place. Its rows are merged
    three ways by their cells' words: a row added or removed on one side is taken; a row changed on one side or both
    merges cell by cell, each cell's paragraphs as the body's (text, then formatting, a clash noted on LiveDoc's
    paragraph in the cell). The table's own settings (alignment, indent), each row's (height, breaking across pages)
    and each cell's (formatting, width) merge one property at a time. A table whose columns one side changed (a column
    added or removed, cells merged or split) is the file's whole when LiveDoc left the table as the base had it, and
    LiveDoc's otherwise, the file's table a lost local value noted on the table's first paragraph: "Not applied
    from <path>: the file's table", reported `? <path>: ¶<n> changed here and in LiveDoc; LiveDoc's table kept, the
file's noted on it`. A table the file added is added; one it removed goes when LiveDoc left it as
    the base had it, and otherwise stays, noted "Not applied from <path>: removed".
  - **Objects in a line** (a picture, an equation, a field, a bookmark) merge as characters do: one the file added is
    added in its place; one it removed goes, unless LiveDoc changed it, which keeps it and notes "removed"; one it
    changed (a picture's size, crop, wrapping or alternative text, an equation's maths, a field's kind) merges one
    property at a time, a clash noted as formatting is ("Not applied from <path>: formatting: picture width
    120"). A picture the file added is put in the owner's gallery as File › Open puts one; one holding the same bytes
    as a picture LiveDoc holds uses LiveDoc's.
  - **Comments** merge thread by thread. A thread is the same thread on each side by its first comment: its
    author's name and its words (an office app renames every thread it saves, and keeps no LiveDoc person's key);
    of several alike, they pair in order. The threads merged are those anchored in the first document tab's body and
    its tables.
    - A thread the file added is added, its comments by their authors as the file names them (as File › Open shows
      a file's comments), anchored at the same characters of LiveDoc's paragraph that the file's paragraph pairs
      with (a paragraph the merge took from the file, at its own). A thread LiveDoc holds already is taken once.
    - In a thread both hold, a reply the file added is added after LiveDoc's replies, in the file's order, unless
      LiveDoc holds one in the same words by the same author; a reply the file removed goes where LiveDoc holds it
      as the base had it ([A reply the file removed](#a-reply-the-file-removed)). Resolved or open is taken when only the file changed it.
    - A thread the file removed is resolved, never deleted ([above](#a-thread-the-file-removed)), when LiveDoc holds
      it as the base had it (its comments and whether it is resolved), or as an earlier sync resolved it. One LiveDoc
      changed otherwise stays open, noted on its paragraph "Not applied from <path>: removed the comment
      "<its first words>"", and reported
      `? <path>: ¶<n> changed here and in LiveDoc; LiveDoc's comment kept, the file's noted on it`.
    - A thread the file added or changed where it cannot be anchored (in a paragraph LiveDoc removed, in a note,
      in another document tab), one LiveDoc removed that the file changed, or past `TEXT_DOCUMENT_THREADS_MAX`
      threads or `TEXT_DOCUMENT_THREAD_COMMENTS_MAX` comments, is an item `a comment` with the file's paragraph
      where it has one.
    - A thread both hold keeps LiveDoc's anchor, reactions, mentions, assignment and times: an office app keeps them
      only in part.
    - The merge's own notes are LiveDoc's threads like any other: written to the file with the tab, they are in the
      base and the file alike after, and merge to nothing.
  - A property both sides changed differently keeps LiveDoc's, as a text clash does; the file's is a lost local
    value, noted on the paragraph with each property and the file's value, so it can be found and set again:
    "Not applied from <path>: formatting: align center; bold on at "Hello"" (a character's: the stretch it covers;
    a value the file removed: `none`; a style's: on the first paragraph using it, "Not applied from <path>: the style
    <name>: size 30, bold on"), and reported:
    `? <path>: ¶<n> formatted here and in LiveDoc; LiveDoc's formatting kept, the file's noted on it`. Formatting
    the file gave a paragraph LiveDoc removed is one of the file's other changes (below).
  - A stretch both sides changed differently keeps LiveDoc's text; the file's is a
    [lost local value](repository-link.md#merging), noted on the stretch as "Not applied from <path>: <the file's
    text>", by the person syncing, and reported:
    `? <path>: ¶<n> changed here and in LiveDoc; LiveDoc's text kept, the file's noted on it`. `<n>` is LiveDoc's
    paragraph, the one the note is on. A paragraph the file removed while LiveDoc changed it stays, noted "Not
    applied from <path>: removed". A note already on a paragraph in the same words is not added again, so a later
    sync notes nothing twice.
  - **Every other kind of change** the file holds against the base is not applied, and is never dropped in silence: the file is kept as it is,
    its record unmoved, and the report lists each item under the file's line:

    ```text
    ! docs/Plan.fodt: merged its text; 2 changes not applied, the file kept. Keep one whole: livedoc sync --take file docs/Plan.fodt, or --take livedoc docs/Plan.fodt
        formatting · ¶4
        a table · ¶7
    ```

    Each item is one of `formatting` (a paragraph's style, list or formatting, its characters' formatting, or a
    style its paragraphs use), `a table`, `a picture`, `an equation`, `a field`, `a note`, `a bookmark`,
    `a table of contents`, `a section`, `a header or footer`, `page setup`, `a watermark`, `a comment`,
    `a document tab`, `document properties` (title, subject, description) or `an element` (any other), with the
    file's paragraph where it has one.

    Both files are compared by what they mean, so a file saved again in an office app, unchanged, lists nothing:
    a style by its name and the formatting it gives (with its parents and the document's defaults), never the id a
    file gave it; a paragraph's own formatting only where its style does not already give it; a list place by its
    level and what the list draws there, a bullet by its kind; lengths to `MERGE_LENGTH_PRECISION_PT`; a table's
    indent and its cells' margins, and a header's or footer's distance, only where both files state them. Who saved
    the file and when, its language, how it is packaged, the styles and lists nobody uses, and what the model keeps
    as it came (an office app's own markers) follow LiveDoc and are never items: every save in an office app
    rewrites them.

    A later sync merges the text again, which is already there, and lists the same items, until one side is taken.

  - With nothing left unapplied, the sync writes the tab's bytes to the file and its record, and prints
    `~ <path>  "<name>" · merged from the file · rev <a>→<b>`.
- **`--take file <path>`** makes the file's whole model the tab's state, its comment threads too: it is the one act
  that deletes LiveDoc's threads the file lacks, and it says how many:
  `~ <path>  "<name>" · from the file · <n> comment threads removed · rev <a>→<b>`. LiveDoc's state before it stays
  a version to restore; its threads do not. **`--take livedoc <path>`** writes the tab's bytes over the file; what
  the file held stays in git's history once committed.
- **The base** of the merge is the snapshot nearest the file, as for a page ([A page](#a-page)): the bytes its record
  names (their hash), found among the bases the CLI keeps in its local sync state (the latest `SYNC_BASES_KEPT` per
  tab: each file the sync writes, and each file found matching its record), then inside git the file as committed
  and as staged. Without one the merge is baseless: LiveDoc's text stands, every paragraph where the file differs
  is a lost local value, and every other difference is an item not applied.
- Formatting, tables, objects in a line and comments are listed as items only by a baseless merge, when the file
  changed them in a paragraph, row or table LiveDoc removed, or for a comment that cannot be anchored.
- **A revert** of the merge undoes its writing, and resolves the threads it added, as any changeset's notes are; the
  replies it added and removed and what it resolved or reopened stay as the merge left them, as comment threads are
  in neither a revert nor a restore.

### A spreadsheet

A changed `.fods`, `.ods` or `.xlsx` is read by the command line, as File › Open reads it. A file that does not
read is reported with the reader's words and left, never written over:
`? <path>: does not read as a spreadsheet (<words>); kept, never written over`. Two cases follow, by whether LiveDoc
moved since the record (default).

- **Only the file moved** (`ahead`: the spreadsheet's revision is the record's). The file's sheets replace the
  spreadsheet's, as File › Import's Replace Spreadsheet replaces them
  ([Files and print](../029-sheets/files-and-print.md#import)), credited to the person or token syncing; the
  spreadsheet's state before it stays in its [version history](../029-sheets/review.md#version-history) to
  restore. A spreadsheet that moved meanwhile is judged again as `diverged`. The sync then writes the spreadsheet's
  bytes to the file, and its record, and prints `~ <path>  "<name>" · from the file · rev <a>→<b>`.
- **Both moved** (`diverged`). A three-way merge of the base, the file and the spreadsheet as it stands, sheet by
  sheet, a sheet being the same sheet on each side by its name:
  - **Rows** merge as a text document's paragraphs do: a sheet's rows, each read as its cells' inputs across, are
    merged three ways; a row the file added is inserted at its place, one it removed is deleted when LiveDoc left it
    as the base had it, and stays, noted "Not applied from <path>: removed", otherwise.
  - **Cells** of a row both sides hold merge one at a time, by column: a cell's input and its format, each whole,
    only the file changed is written; the same change on both is taken once. One both changed differently keeps
    LiveDoc's, and the file's is a [lost local value](repository-link.md#merging), noted on the cell as its note
    "Not applied from <path>: <the file's input>", and reported
    `? <path>: <sheet>!<cell> changed here and in LiveDoc; LiveDoc's kept, the file's noted on it`.
  - **How a sheet is read** (default): the command line reads the base and the file as File › Open reads them, and
    the spreadsheet's sheets as they stand. A sheet's rows run to its last row holding a cell; a row reads as each
    cell's input as typed (a formula in its own sheet's places), its columns to its sheet's last column holding a
    cell. A cell's format compares whole.
  - **A stretch of rows both changed** (default) merges cell by cell, row by row in order, when the base, the file
    and LiveDoc hold as many rows there; otherwise LiveDoc's rows stand, and the file's are one lost local value,
    noted on the stretch's first cell "Not applied from <path>: rows <n>-<m>", reported as a cell is.
  - **A note on a cell** that holds one already (default) goes after LiveDoc's note, a blank line between.
  - **A formula the file wrote** (default) reads in LiveDoc the cells it reads in the file: each reference follows
    its row and column to the spreadsheet's (columns by place). One that reads a row LiveDoc does not hold, a table,
    or a sheet the merge cannot pair is not written: an item `a formula` with its cell.
  - **Columns** (default) are the file's change when its sheet's last column holding a cell differs from the base's;
    a column moved reads as its cells changed. A sheet whose columns changed merges no cells: an item `columns`.
  - **A sheet** is the item `a sheet` when only one of the base and the file holds it, or they hold it in a
    different place (default); a sheet LiveDoc no longer holds that the file changed is that item too.
  - The writes go as one write a sheet, credited to the person or token syncing, based on the revision the merge
    read (a strict [sheet changeset](../024-agents/agent-changesets.md#a-sheets-changesets)); a spreadsheet that
    moved meanwhile is merged again, up to `SYNC_MERGE_ATTEMPTS` times.
  - **Every other kind of change** the file holds against the base is not applied, never dropped in silence: the file
    is kept, its record unmoved, and the report lists each item under the file's line, as a text document's do:
    `a sheet` (added, removed, renamed or moved), `columns` (added, removed or moved), `layout` (sizes, hidden,
    frozen, merged ranges, filters), `a chart`, `a picture`, `a pivot table`, `a comment`, `a note`,
    `validation`, `conditional formatting`, `named ranges`, `protection`, `print settings` or `an element`, with
    the sheet's name. Both files are compared by what they mean, so a file saved again unchanged lists nothing:
    cached values, styles nobody uses and who saved it and when are never items.
  - With nothing left unapplied, the sync writes the spreadsheet's bytes to the file and its record, and prints
    `~ <path>  "<name>" · merged from the file · rev <a>→<b>`. Otherwise it prints, as a text document's does,
    `! <path>: merged its cells; <n> changes not applied, the file kept. Keep one whole: …`, each item under it as
    `<kind> · <sheet or cell>` (default).
- **`--take file <path>`** replaces the spreadsheet's sheets with the file's, as when only the file moved;
  **`--take livedoc <path>`** writes the spreadsheet's bytes over the file.
- **The base** is found as a text document's is ([A text document](#a-text-document)); without one the merge is
  baseless: LiveDoc's cells stand, every cell where the file differs is a lost local value, and every other
  difference is an item not applied; rows pair by place, and the file's rows past LiveDoc's last are the item
  `rows` (default).

### A PDF document

A changed `.pdf` is changed whole, as a file document is: its bytes replace the stored file when only the file moved,
a conflict settled by `--take` when both did. LiveDoc's bake that loses stays a previous version. How it is written,
read and sent is the PDF document's ([Repository sync](../035-pdf-documents/files-print-and-sync.md#repository-sync)).

## Renames and moves

- **In LiveDoc.** The next sync moves the file and its record line. [Links](../032-wikis/links.md#renames) to it are
  rewritten in the pages that hold them, as edits that sync like any other.
- **In the repository.** A recorded file missing from the work tree and an unrecorded file found in the same sync are
  one **move** when their bytes are equal, or when they are at least `SYNC_RENAME_SIMILARITY` alike (as git judges a
  rename). The document is renamed and moved to the folder of the new path, and any change of content is folded back
  as above. Of several candidates the most alike is taken; a tie is no move.
  - A file pairs only with a missing file of its own kind: a text document's `.fodt`, `.odt` or `.docx` with a text
    document's record, a spreadsheet's `.fods`, `.ods` or `.xlsx` with a spreadsheet's (default).
  - **How alike** two spreadsheets are is read as two text documents are, each row of each sheet a paragraph: its
    cells' inputs as typed, a tab between (default).
  - **How alike** two text documents are is read from their text: the missing file's base (the bytes its record names,
    found as a merge finds its [base](#a-text-document)) against the file found, paragraph by paragraph. It is the
    characters of the paragraphs both hold, each paragraph counting its length and one for its break, over those of
    the larger of the two, as git counts the lines a rename keeps. With no base to read, only equal bytes pair.
  - **Only an unambiguous pair moves** (director, 2026-12-04): equal bytes first, then the one file at least
    `SYNC_RENAME_SIMILARITY` alike to the missing one, itself alike enough to no other missing file. Two or more files
    alike enough, equal bytes included, are no move: the missing file is judged as a delete and each file as a new
    one, and the sync names them,
    `? <old path>: not read as a move: <path>, <path> are each alike enough; judged as a delete and new documents`
    (one file alike enough to several missing ones: `<path> is alike enough to more than one missing file`).
  - **A file moved and changed** is moved as above, then folded back as a changed file is
    ([A text document](#a-text-document)): sent whole when only the file moved, merged when LiveDoc moved too. The
    move's line comes first, then the fold-back's.
  - The new path is judged as adopting judges a file ([Adopting files](#adopting-files)): its directories name the
    folder, made when missing, and its name less its extension is the document's. A directory that cannot be a
    folder, a name that is no portable file name, or a path a sibling holds keeps the move back: nothing is renamed
    or moved, the record stays, and the file is reported,
    `? <path>: not moved here from <old path>: <the fix>; nothing changed` (default).
  - A move prints `~ <path>  "<name>" · moved here from <old path>`, with `rev <a>→<b>` when LiveDoc moved on since
    the record, whose bytes are then written; a file whose extension the link's form changes (a `.odt` under the
    flat form) is written in that form at its new path, as an adopted one is (default).
  - Only a whole pass judges moves, as only a whole pass adopts; a dry run prints `would move here` (default).
- **Both sides.** A document renamed differently on each side keeps LiveDoc's name; the file is moved to it, and the
  repository's name is reported as not applied:
  `~ <path>  "<name>" · from <the file's path> · renamed here and in LiveDoc; LiveDoc's name kept` (default). Moved
  to the same path on both sides, it is a move with nothing to rename.
- **Case only.** A rename that changes only letter case moves through a temporary name, so case-insensitive file
  systems see it.

## Deletes

- **Deleted in LiveDoc** (moved to the Trash, or purged): the file is `gone` and removed; git history keeps it. A
  file holding a change nobody has sent stays, and is refused, never removed
  ([Repository link](repository-link.md#sync-states)). Restored from the Trash, the document is written again.
- **Deleted in the repository** (an agent's `git rm`, a file removed by hand): on the main git branch the document
  moves to the [Trash](../013-workspace/trash.md), recoverable for 30 days, and its record is removed; on any other
  git branch it is deleted on that branch only ([Branches](#branches)). A [kept-out](committed-files.md) file
  removed from the work tree is written again, never a delete. An edit outranks a
  delete: a file deleted while LiveDoc changed its document since the file's base is written again, and the sync
  says so.
- **A folder** whose documents have all gone, either way, goes with them.
- **A directory gone whole is never a delete.** When the link's `dir` is missing, or every recorded file is missing
  at once, nothing is deleted or written; the sync says so at every run until the files are back
  ([Local copy](local-copy.md#deleted)).

Until [document branches](../006-document/document-branches.md) are built, a delete in the repository reaches
LiveDoc only from where it reaches main (default):

- **Where a delete acts**: outside a git work tree, and on the main git branch (`[git] branch` in the link file, else
  the remote's default branch as the clone knows it, `origin/HEAD`;
  [Branch binding](branch-binding.md#the-binding)). On another git branch, a detached `HEAD`, or a clone that knows
  no default branch, the file is reported and its document left; the delete reaches LiveDoc when it reaches the main
  git branch:
  `? <path>: deleted on git branch <branch>; a delete reaches LiveDoc from <main> only. Put it back, or delete the document in LiveDoc`
  (`deleted here while HEAD is detached`, or `deleted here; set [git] branch in livedoc.toml: this clone does not
know the default branch`, in their place).
- **Only a whole pass deletes**, as only a whole pass judges moves; a narrowed pass reports the file
  `? <path>: deleted here; judged at the next whole sync`.
- **A delete** prints `- <path>  "<name>" · deleted here, in the Trash for 30 days · restore: livedoc document restore <id>`;
  a dry run prints `would be deleted here, to the Trash for 30 days`; a document already gone from LiveDoc only loses
  its record. The api's refusal (a token that may not delete it) is reported in its words, and the record stays:
  `? <path>: not deleted: <words>; put it back, or delete the document in LiveDoc`.
- **An edit outranks a delete** when the document's native tab moved past the record's revision:
  `+ <path>  "<name>" · written again: changed in LiveDoc since · rev <a>→<b>`.
- **A folder goes** when every covered document in it and below it went to the Trash in this sync, no folder is left
  below it, and no file is left in its directory: `- <dir>/  folder "<name>" · its documents deleted here`. Its
  contents, if any, move up as deleting a folder moves them. A browser sign-in may not delete a folder
  ([What a connection may delete](../015-api/public-api-and-tokens.md#what-a-connection-may-delete)): the folder stays,
  empty, and the line says so: `? <dir>/: folder not deleted: <words>`.
- **Gone whole** means no file is left under `dir` but those a link generates (`INDEX.md`, outlines, records): no
  recorded native file, no tracked mirror file, no other file. The pass then acts on nothing, INDEX.md included, and
  says
  `! <dir> is missing its files: nothing was deleted. Put them back, or delete the documents in LiveDoc`.

## While people and agents edit

A page has two front doors, the document and its file, and both stay one page:

- **With `livedoc sync --watch` running**, a change in either place reaches the other once it settles: a burst of
  typing in LiveDoc, or `SYNC_LOCAL_SETTLE_MS` of quiet on the file. A sync never writes over a file edited while it
  runs ([Repository link](repository-link.md#commands)).
- **Without it**, files catch up at the next sync: one run by hand, the pre-commit hook, or CI asking `link status`.
- **Edits from a fresh read are always safe.** An agent's exact-text edit fails cleanly when the words it looked for
  have moved, and it reads again.
- **A whole-file write from a stale read loses nothing**: it merges from the snapshot it was nearest to
  ([Folding a file back](#a-page)).
- **A changeset to a covered page refreshes its file at once.** When the command line writes a page through a
  changeset, the file is rewritten right away if it is unchanged since its record, so `rg` finds the agent's own
  words without waiting; a file changed meanwhile waits for the next sync's merge.
- **Live typing and a file edit at once** merge; neither replaces the other.

## Git

The [hooks and the merge driver](repository-link.md#git) apply to native files on every git branch, each syncing
with its own document branches ([Branch binding](branch-binding.md)).

- **A page git left conflicted** (markers in the text) is refused, naming `livedoc sync --resolve <file>`. Resolve
  reads git's three versions and merges the two document branches they name, by character, so both branches' words
  arrive, then writes the merged page and stages it ([Conflicts git leaves](branch-binding.md#conflicts-git-leaves)).
- **The records** merge as [The sync record](#the-sync-record) says.
- **Commits and pushes are the link's choice**, `[git] commit` in the link file: `none` writes files only and leaves
  commits to people and the hook; `commit` commits each settled sync; `push` commits and pushes it. `link init`
  suggests `push` for a whole-repository wiki, which nobody else commits to, and `none` otherwise. Whatever the
  setting, a sync never force-pushes, never rewrites history, commits only files under the link's `dir`, its
  records and its managed `.gitignore` section, refuses partial staging as the hook does, and authors a commit as
  the work tree's own git identity. A commit message names the pages by path with their revisions, never the names
  or emails of the people who edited them in LiveDoc: a public
  repository would publish them.
- **`[git] commit`, in detail** (defaults, until a person confirms them):
  - `none` is the default. `commit` and `push` act after a whole `sync` (one link or `--all`) that wrote, moved or
    removed files; `--dry-run`, `--hook` (the person's commit carries the files) and `--watch` (until it is built
    there) commit nothing.
  - Only on a git branch: a detached `HEAD` commits nothing, with one line naming it.
  - The commit holds exactly the paths the sync touched and the link's records, staged as the hook stages them
    (`git add -A`, then `git commit -- <paths>`, so anything else staged stays staged and uncommitted). A link file
    staged other than the work tree holds is refused as the hook refuses it; the files stay written.
  - Its message is `Docs: sync from LiveDoc`, then one line per file, `<path> rev <revision>` for a native file and
    `<path>` for any other, paths from the work tree's top.
  - `push` pushes the branch to its upstream (`git push`, never forced), so it carries every local commit of the
    branch, as `git push` does. Rejected because the remote moved, it is
    rebased onto the fetched upstream (`git pull --rebase`) and pushed once more; a rebase that conflicts is aborted.
    Still rejected, the commit stays local and the next sync pushes it before anything else. Refused by the remote's
    rules, it says "<branch> refuses pushes: set `[git] commit = "none"` for this link" and stops pushing that
    branch in this clone; a branch with no upstream says "no upstream: git push -u origin <branch> once".
  - Each prints one line: `» committed <n> files: <short sha>`, `» pushed <branch>`, or the refusal.
- **A rejected push** (the remote moved): fetch, rebase the sync's commit onto it, sync once more, push. Still
  rejected, it is reported and retried at the next sync; the commit stays local, nothing is lost. A push refused by
  the remote's rules (a protected branch) is never forced or retried around
  ([Main after a merge](branch-binding.md#main-after-a-merge)).
- **Which files are committed** at all is the repository's choice: [Committed files](committed-files.md).

## Branches

Every git branch syncs with the [document branches](../006-document/document-branches.md) of its name, and the main
git branch with the documents themselves: one rule for pages, file documents and diagrams alike, written in
[Branch binding](branch-binding.md). For a native file that means:

- **A page or file document changed on a git branch** changes its document branch, never main, and its file on that
  git branch holds the branch's snapshot. Main changes when the branch merges.
- **Adopting, renaming, moving and deleting** on a git branch happen on the document branch: a new file is a document
  that exists only on the branch, a deleted file deletes its document on the branch, and both reach main with the
  merge ([Merging](../006-document/document-branches.md#merging)).
- **A page changed on both a branch and main** merges by character, as a reconnecting editor's edits do, whether the
  merge happens in LiveDoc or is found in git.

## Offline

- **The command line offline**: local edits wait in the files; snapshots stay as they are; the hook lets the commit
  through ([Repository link](repository-link.md#the-hooks)). The next sync folds them back from their nearest base.
- **A page edited offline in the browser** merges when the browser reconnects
  ([Markdown tab](../031-markdown/markdown-tab.md#collaboration)); the next sync writes the result.

## Limits

| Constant                    | Value | Why                                                                                                                           |
| --------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------- |
| `SYNC_RENAME_SIMILARITY`    | 0.5   | Git's own rename threshold, so the sync and `git log --follow` agree on what a rename is; one rule for every kind             |
| `MERGE_LENGTH_PRECISION_PT` | 0.5   | An office app saves lengths through its own unit (6pt as 6.012pt, a width split into whole twips); half a point is never seen |

How many revisions a room keeps for a `patch` is the markdown tab's `MARKDOWN_REVISIONS_KEPT`
([Markdown tab](../031-markdown/markdown-tab.md#limits)).

## Observability and telemetry

- Fingerprints, each with the document id and path hash, never content: `[sync] adopted`, `[sync] ignored`,
  `[sync] moved`, `[sync] deleted`, `[sync] nearest-base`, `[sync] patched`, `[sync] lost-local-value`,
  `[sync] file-conflict`, `[sync] taken`, `[sync] committed`, `[sync] pushed`, `[sync] push-rejected`.
- Telemetry: category `Cli`, action `Used`, type `SyncTake` for `--take`; the rest counts as `Sync`.
