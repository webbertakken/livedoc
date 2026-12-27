# Version history

**Status: built.** Built: versions taken, named, thinned and restored in the room, in
the current term and an earlier one; a replacement opening a version and keeping the old term's live changes; a
signed file's version kept for good; the history cut by redaction, hidden information and protection; a named
version holding its file; the api; the mode: its list with reason lines and signed titles, each version drawn
read-only from its term, naming and restoring, Previous versions, Show changes and its keys, and the save status's
"Last edit was …", Compare with now, and the signatures panel's rows.

A [PDF document](pdf-document.md)'s versions: what it held at a moment, who changed what since the one before, and a
way back to it. The shell's version-history mode draws them
([Review surfaces](../012-collaboration/review-surfaces.md#version-history)), as a text document's
([Review](../034-text-documents/review.md#version-history)); a PDF's version also names the stored file it stood on,
so a version taken before a replacement still reads, and restoring it brings that file back
([Saving](saving.md#previous-versions-and-version-history)).

## What a version is

- **A term** is a stored file's time as the tab's stored file: from the replacement that made it the stored file to
  the one that replaced it. Its live changes are one Yjs history; each replacement starts the next term, numbered on.
- **A version** is a stored file's key and a point in its live changes: the Yjs snapshot of the term's live changes
  (its state vector and the deletions it adds over the version before it in the same term), with the term and the
  `blob` the live changes stood on, as a text document's
  ([Versions](../034-text-documents/live-editing-and-storage.md#versions)).
- Each also holds its kind (automatic or named), its name, when it was taken, who took it (the restorer, the namer,
  the person whose replacement opened it; none for an automatic one), the version it was restored from, its
  **editors** (who wrote since the version before it), and, for one that opened a stored file, the **reason** the
  file was replaced.
- **What it shows** is the PDF as it was then: its stored file drawn with the live changes up to the version, marks,
  field values, text boxes, pages and comments' anchors as they stood; never the comment threads, which stay as they
  are, as a text document's.
- The versions are rows in the document's room, beside the tab, and go with it: the Trash keeps them, a purge removes
  them. A copy and a branch start with none; a PDF in **This Browser** keeps none, as a text document's.

## Taking a version

- **Automatic**: after `PDF_VERSION_EVERY_MS` of changes since the window's first, or `PDF_VERSION_EVERY_UPDATES`
  stored changes, whichever comes first, as a text document's; a quiet tab takes none, and **Current version** is the
  live changes themselves.
- **Named**: naming the current version names the newest version when nothing was stored since it, else takes a
  version of now and names it; naming an automatic one makes it named. A named version is kept for good, its stored
  file with it ([Saving](saving.md#previous-versions-and-version-history)).
- **Thinning** is a text document's: automatic versions older than `PDF_VERSION_KEEP_ALL_DAYS` keep the newest of each
  UTC day, then the oldest automatic one goes while the tab holds more than `PDF_AUTO_VERSIONS_MAX` or its versions
  pass `PDF_VERSIONS_MAX_BYTES`. A version that goes hands its deletions and editors to the next kept version in its
  term. One whose row would pass `PDF_CHUNK_BYTES` is not taken, logged `[pdf] version-too-large`.

## Across a replacement

- **A replacement opens a version** ([Live editing and storage](live-editing-and-storage.md#replacing-the-stored-file)):
  right after the room writes it, it takes a version of the new live changes, automatic, standing on the new file,
  with the replacement's reason, taken by its sender; its editors are who wrote since the version before it on the
  old file, and the sender.
- **The old term's live changes are kept** with its previous version, as they stood when it was replaced, so every
  version taken in it still reads; they go when the previous version goes, and its versions with them.
- **A named version keeps its term**: while one is named, its previous version, its file and its live changes are
  held for good; once none is, the previous version's 30 days count from when it was replaced, as before.
- **A signed file is kept for good** ([Signing](signing.md#changes-after-a-signature)): the version a `signed`
  replacement opens is named "Signed by <name>, <date>" (the signer's name as their presence carries it, the date in
  the reader's locale), counted with neither the named versions' cap nor thinning; its name can't be removed, and it
  can be renamed.
- **Redaction, removing hidden information and protection** cut the history: applying one removes every version, every
  kept change and every previous version, and the version the replacement opens is the first
  ([Redaction and protection](redaction-and-protection.md#what-applying-removes)).

## The mode

- **File > Version history > See version history** (⌘⌥⇧H, Ctrl+Alt+Shift+H off a Mac) opens the shell's mode: the PDF
  drawn read-only at the chosen version, its own page and zoom bar, no toolbar, menus or comments; and the panel.
  The save status's "Last edit was …" opens it too.
- **The panel**: Current version first, then every version newest first, grouped by day, each with its time or name,
  its editors, "Restored from <name or time>" for one from a restore, and the reason line for one a replacement
  opened (below); **Only show named versions**; **Show changes**.
- **Reason lines** `(default)`: `budget` "Changes written into the file", `flattened` "Flattened", `scaled` "Pages
  scaled", `reduced` "File size reduced", `protected` "Protected", `unprotected` "Protection removed", `hidden-removed`
  "Hidden information removed", `redacted` "Redactions applied", `recognised` "Recognised text included", `signed`
  "Signed", `sync` "Replaced from the repository", `replaced` "Replaced with another file", `restored` "Restored an
  earlier file".
- **A version on an earlier file** is drawn from that file's bytes, read from the document as any previous version's
  ([Blob store](../006-document/blob-store.md#holds-and-retention)), in an engine of its own, opened and closed with
  the version; one that can't be read says "This version can't be shown." `(default)`.
- **File > Version history > Name current version** and each row's menu (Name this version, Rename, Remove name,
  Restore this version) are a text document's, an Editor's in any mode (Webber, 2026-12-21; a Participant's Name
  current version is dimmed with "Only editors can name versions." `(default)`), with its caps:
  `PDF_VERSION_NAME_MAX_CHARS` (100) characters a name and `PDF_NAMED_VERSIONS_MAX` (40) named versions, the copy of a
  text document's. **Make a copy** of a version is not offered `(default)`.
- **File > Version history > Previous versions** opens the mode on the newest version that stands on an earlier
  stored file; where none is, it opens on Current version and the panel says "No earlier file is kept." `(default)`.
- Escape and Back leave the mode on the current version.

## Show changes

- **On by default**, as a text document's: what the chosen version changed since the version before it in the same
  term, each in the colour of the editor who wrote it last in that span: a mark added or changed is outlined
  and tinted in it, a text box edited tinted under its text, a field whose value changed outlined, a page added,
  turned, moved or otherwise changed ringed on the pages and in the page panel `(default)`; a mark or a page deleted
  since is not drawn, and is listed as the editor's under the list: "Ada deleted 2 marks and 1 page"
  (Webber, 2026-12-21).
- **What changed** is what reads otherwise at the version than at the one before: a mark's, a text box's, a field
  value's or a page's entry in the live changes. A picture's or a shape's place is not drawn `(default)`.
- **Who wrote it** is the Yjs client of the entry's newest write in the span, by Yjs clock `(default)`; what was taken
  away is its deleter's, by the deletions the version records; the editors' colours are the version's record of
  them, as a text document's.
- A writer the room could not name is drawn in the neutral grey of a file's author `(default)`.
- Show changes is offered for a chosen version, never for Current version, as a text document's.
- **A version that opened a stored file** compares with nothing: its row's reason line says what changed, and Show
  changes draws none, said "No changes shown".
- ⌘⌥ N then R and ⌘⌥ P then R (Ctrl+Alt+K and Ctrl+Alt+J off a Mac) go to the next and previous change, in page order,
  then top to bottom: the page scrolled to it, the change ringed, a screen reader told "Change 2 of 5, page 3", or
  "No changes shown". Within a page the page's own change comes first, then its marks top to bottom, then its text
  boxes in the file's order, then its fields by name `(default)`; a field's page is read from the file on the first
  step. The keys are a text document's registry rows, heard inside the mode only, so Dark pages' ⌘⌥N stays the
  surface's.

## Comparing with now

- **Compare with now**, last in a version's menu, opens [Compare](document-tools.md#comparing)'s view over the mode: the
  version as it stood on the left, its live changes in its own stored file, and this PDF now on the right. Closing the
  view returns to the mode, on that version.
- It only reads, so it is offered to everyone who sees the mode, a Participant's rows holding it alone. Current version
  has none.
- The version goes by its name, or by its date and time where it has none ("Yesterday, 14:05 with this PDF now").
- A version that cannot be read says "This version can't be shown." in the panel, and nothing opens; one on a protected
  file asks its password as any side of a comparison does.
- Show changes says what one version changed since the one before; Compare with now says everything that differs since.

## Restoring a version

- **Restore this version** asks "Restore this version?" with "Your current PDF will revert to this version. You can
  always restore the current version later.", **Cancel** and **Restore** (default copy, a text document's).
- **In the current term**: the room first takes an automatic version of now, then makes the live changes read
  as the version in one change by the restorer, threads untouched, as a text document's restore; then a version of
  the result, restored from it.
- **In an earlier term**: the room replaces the stored file with the version's (reason `restored`): the tab
  names the version's file, the live changes read as the version, the current threads kept; the file restored over
  becomes a previous version with its live changes kept, and a new term begins; then a version of the result,
  restored from it. Everyone hears it as any replacement.
- A file whose bytes are gone (`blob_missing`) refuses the restore with "This version's file is no longer kept."
  `(default)`; one on a version gone meanwhile `version_not_found` with "This version is no longer kept.".
- The mode closes on the current version, which every surface reloads as after any replacement.

## The signed versions on the signatures panel

- After a rewrite of a signed file, the signatures panel lists its signed versions under **Signed an earlier
  version** `(default)`: one row a version, titled as the mode titles it ("Signed by <name>, <date>", or the name it
  was given), and **View signed version**, which opens the mode on that version
  ([Signing](signing.md#changes-after-a-signature)); the pages no longer show them as valid.
- The rows come from the pinned versions a `signed` replacement opened, newest first, read once the panel opens.
- **A rewrite** is told by the bytes: a signed version is listed when the stored file no longer starts with its file's
  bytes `(default)`. A later addition (another signature, marks written in) keeps the signed file as its prefix, and
  the panel lists those signatures as the file's own; a version standing on the stored file itself is never read.
- A version whose file cannot be read is left out, logged `[pdf] earlier-signed-unread count=<n>`; nothing shows
  while the rows are read, nor where there are none; This Browser keeps no versions and shows none.

## The api

- `GET /api/documents/<id>/pdf-documents/<tabId>/versions`: the list, newest first, and the last edit.
- `POST …/versions` names the current version; `PUT …/versions/<versionId>` names, renames or unnames one.
- `GET …/versions/<versionId>`: the version, its `blob`, its snapshot and the one before it in the same term
  (encoded, base64; none before a term's first), the writers of each Yjs client, and, for a version in an earlier
  term, that term's kept live changes (a Yjs update, base64), without its comment threads for a Participant.
- `POST …/versions/<versionId>` restores it.
- Refusals: `404 pdf_not_found` (no PDF tab), `404 version_not_found`, `400 version_name_invalid`,
  `409 named_versions_full`, `409 version_signed` (removing a signed version's name), `409 blob_missing`,
  `503 room_unavailable`.

## Limits

| Constant                     | Value     | Why                                                        |
| ---------------------------- | --------- | ---------------------------------------------------------- |
| `PDF_VERSION_EVERY_MS`       | 1,800,000 | `(default)` A text document's 30 minutes                   |
| `PDF_VERSION_EVERY_UPDATES`  | 1,000     | `(default)` A text document's                              |
| `PDF_VERSION_KEEP_ALL_DAYS`  | 30        | `(default)` A text document's; then the newest of each day |
| `PDF_AUTO_VERSIONS_MAX`      | 1,000     | `(default)` A text document's                              |
| `PDF_VERSIONS_MAX_BYTES`     | 8,388,608 | `(default)` A text document's                              |
| `PDF_NAMED_VERSIONS_MAX`     | 40        | Google's and a text document's                             |
| `PDF_VERSION_NAME_MAX_CHARS` | 100       | A text document's                                          |

## Share roles

| Role            | Versions                                  |
| --------------- | ----------------------------------------- |
| **Editor**      | See, name, restore                        |
| **Participant** | See, and View signed version              |
| **Viewer**      | None; File > Version history is not shown |

A Viewer's page holds nothing that was deleted, and a Participant's no deleted comment, since no version shows one
([What a reader receives of the past](../006-document/kinds-outside-the-canvas.md#what-a-reader-receives-of-the-past)).

## Telemetry and observability

- `Pdf · Opened · VersionHistory`, `Pdf · Changed · VersionNamed`, `Pdf · Changed · VersionRestored.<Same|Earlier>`.
- Fingerprints with the document and tab ids: `[pdf] version-window`, `[pdf] version-taken kind=<kind> trigger=<trigger> bytes=<n>`,
  `[pdf] version-too-large bytes=<n>`, `[pdf] version-named`, `[pdf] version-restored from=<id> to=<id> earlier=<bool>`,
  `[pdf] version-failed error=<name>`, `[pdf] versions-thinned count=<n> bytes=<n>`,
  `[pdf] versions-cut reason=<reason>`, `[pdf] version-restore-refused name=<name>`, and in the browser
  `[pdf] version-history-opened versions=<n> ms=<n>`, `[pdf] version-history-failed reason=<load|list>`,
  `[pdf] version-shown earlier=<bool> changes=<bool|none> ms=<n>`,
  `[pdf] version-change-step forward=<bool> at=<n> of=<n>`, `[pdf] version-change-fields-unread`,
  `[pdf] earlier-signed-read rows=<n> ms=<n>`, `[pdf] earlier-signed-failed`, `[pdf] earlier-signed-unread count=<n>`,
  `[pdf] version-unreadable`, `[pdf] version-named named=<bool>`,
  `[pdf] version-restored earlier=<bool> ms=<n>` and `[pdf] version-write-failed reason=<name|name-current|restore>`.
