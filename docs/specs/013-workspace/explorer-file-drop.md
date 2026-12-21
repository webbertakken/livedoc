# Explorer: files dropped from the computer

**Status: specified; being built.** Files dragged from the computer onto the Explorer become documents where they are
dropped, with a progress list while they upload; they are selected, not opened.

## Why

- Dropping files is how people move work in from their computer; it must feel like a file manager, not a viewer.
- A drop used to open the first file and leave the Explorer, with no sign of where the rest went or how far they were.
- An upload of several files takes seconds: without progress the page looks stuck, and a failure was easy to miss.

## Vocabulary

- **File drag**: a drag from the operating system whose data carries files (its types include `Files`).
- A drag that carries a LiveDoc document (`application/x-livedoc-id`) is never a file drag, whatever else it carries:
  a document is moved, never uploaded as the picture it was dragged by.
- **Drop zone**: the main pane while a file drag is over it, showing where the files will land.
- **Folder target**: a folder that takes a file drag on its own: a folder in the sidebar tree, or a folder card or row
  in the main pane.
- **Upload list**: the panel listing each dropped file with its progress, its outcome and, on failure, Retry.
- **Arrivals**: the documents a drop made; they become the Explorer's selection.

## What a drop takes

| File                                                                                                    | Becomes                                                            |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| A PDF (by its bytes)                                                                                    | A PDF document ([Files, print and sync][pdf])                      |
| `.ods`, `.fods`, `.xlsx`, `.csv`, `.tsv`                                                                | A spreadsheet ([Spreadsheet][sheet])                               |
| `.odt`, `.fodt`, `.ott`, `.docx`, `.dotx`, `.docm`, `.txt`, `.md`, `.markdown`, `.html`, `.htm`, `.rtf` | A text document ([Text document][text])                            |
| Anything else                                                                                           | Refused in the upload list: "LiveDoc can't open this kind of file" |

- A file is told by its extension; a PDF is also checked by its bytes before anything is sent.
- Each file is refused or made on its own: one refusal never stops the others.

[pdf]: ../035-pdf-documents/files-print-and-sync.md#opening
[sheet]: ../029-sheets/spreadsheet.md
[text]: ../034-text-documents/text-document.md

## Where it lands

- **On a folder target**: in that folder.
- **Anywhere else on the page**: in the folder in view; on My Documents, at its root.
- A place is offered only where New document is offered ([New document menu](new-document-menu.md 'Where it goes')):
  My Documents and the person's own folders.
- **No place here** (a team, Shared with me, the Trash, the Inbox, This Browser, Tags and the other views): the drop
  zone reads "Files can't be added here" and the drop makes nothing. Team folders and team rows are no folder target.
- **Who may add**: only a person whose own place it is; a folder target is drawn only for a place that takes files.
- **Where it is kept** is where a new document is ([Save Locations][where]): LiveDoc for a signed-in person; This
  Browser for a guest where sign-in is offered, where only PDFs are kept and other kinds are refused by name:
  "Sign in to add this kind of file".

[where]: ../006-document/save-locations.md#the-default-depends-on-who-is-creating

## While dragging

- A file drag over the page draws the drop zone: an outlined area over the main pane with "Drop files to add them to
  <place>", where `<place>` is the folder in view or My Documents. It catches no pointer: the folders under it stay
  targets.
- `<place>` is where the files will be kept, said before they are: for a guest whose drop on My Documents' root keeps
  them in This Browser, the zone and the My Documents target read "Drop files to add them to This Browser". A
  folder is a place on the server, so its target keeps its own name.
- A file drag over a folder target rings that target as a document drag does, and the drop zone names that folder.
- Resting on an expandable tree folder opens it, as for a document drag (`DRAG_HOVER_TOGGLE_MS`).
- The zone and the rings go when the drag leaves the page, ends, or is dropped.
- A file dropped anywhere on the Explorer page is taken here, never left to the browser, which would replace LiveDoc
  with its own viewer.

## Pasting files

- **Files pasted on the Explorer page** (⌘V, Ctrl+V off a Mac, with files copied in the computer's file manager) are
  taken as files dropped anywhere else on the page `(default)`: kept in the folder in view, on My Documents at its
  root, with the same limits, list and refusals; on a view that takes no files, "Files can't be added here".
- A paste into a field (the search box, a name being typed) stays the field's; a paste that carries no file is left
  to the page, as before.

## After the drop

- **Nothing opens.** The Explorer stays where it is, unless the arrivals were kept in This Browser: then, once the
  batch is done and the person is still on the place they dropped on, the Explorer moves to This Browser, where the
  arrivals are listed and selected.
- **The arrivals are selected** ([Selection](explorer-selection.md)): each appears in the place it landed and,
  when that place is in view, they are the selection, together, once the last file is done. Documents kept in This
  Browser are listed there, so This Browser is the place they landed.
- **Previews are made at once**: a PDF's first page is drawn in this browser with the PDF engine and sent as its
  thumbnail ([A browser's thumbnail][thumb]), as an open PDF surface sends one; spreadsheets and text documents
  are drawn by LiveDoc as any document is.
- A preview that cannot be made changes nothing: it is logged, and the document's own surface sends one when opened.

[thumb]: ../035-pdf-documents/live-editing-and-storage.md

## The upload list

- It opens at the bottom right of the Explorer as the drop lands, titled "Uploading 3 files", then "3 files added",
  or "2 files added, 1 failed".
- Each file has a row: its name, a progress bar, and its state: waiting, uploading, added, or failed with its reason.
- Once added, the name links to the new document: the way to one that landed out of view (a folder not shown, or
  This Browser, where a guest's documents are kept).
- The batch has a progress bar over all its bytes.
- When the arrivals were kept in This Browser, the summary carries a link, **Open This Browser**, to where they are.
- **Progress** is reported in steps where a file goes in one request: read, sent, made, preview; by bytes for a file
  sent in parts.
- A failed file has **Retry**, which sends it again to the same place; **Retry all** retries every failed file.
- Files go one at a time: two uploads of tens of megabytes at once are each slower.
- The list closes on **Close**, or by itself 6 seconds after every file is added `(default)`; a failure keeps it open.
- A drop while a list is open adds its files to it.
- A drop of more than `FILE_DROP_MAX_FILES` files is refused whole and said: "LiveDoc takes up to 50 files in one
  drop; this one had 73."
- **A drop in the page's first moments waits**: files dropped before the Explorer knows who is here (a guest's id is
  asked of the server as the page opens) wait in the list, up to `FILE_DROP_OWNER_WAIT_MS`, then go; past it each
  fails with "LiveDoc isn't ready yet. Retry in a moment."

## Accessibility

- The drop zone and each folder target say what they do while a file drag is over them, through a polite live region:
  "Drop to add files to <place>".
- Each progress bar is a `progressbar` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and a label naming its
  file; the batch's names the batch.
- The list's outcome is announced once: "3 files added", or with the failures.
- Under `prefers-reduced-motion` the bars jump to their value and the zone appears without a fade.
- A keyboard has the same way in: New document > PDF document > Open file, and Import, unchanged.

## Telemetry

- Each document a drop makes counts `Document · Created · <Cloud|Offline>` as any new document, and its kind's own
  import pair: `Pdf · Imported · Explorer`; `Spreadsheet · Created · Import` and `Spreadsheet · Imported · <format>`;
  `Tab · Imported · <type>`.
- Each drop counts `Explorer · Imported · <Pane|Folder|Paste>`: on the main pane (or anywhere else on the page), on
  a folder target, or pasted.

## Logs

- `[explorer-file-drop] dropped files=<n> place=<root|folder> on=<pane|folder|paste>`, `added kind=<kind> ms=<n>`,
  `refused kind=<kind> reason=<name>`, `preview-failed kind=pdf`; never a file's name.

## Defaults

| Name                       | Value  | Meaning                                                                     |
| -------------------------- | ------ | --------------------------------------------------------------------------- |
| `FILE_DROP_LIST_LINGER_MS` | 6,000  | `(default)` How long the list stays once every file is added; 3 to 15 s     |
| `FILE_DROP_MAX_FILES`      | 50     | `(default)` Files taken from one drop; more are refused whole, with a count |
| `FILE_DROP_OWNER_WAIT_MS`  | 10,000 | `(default)` How long files dropped as the page opens wait for who is here   |

## Decisions

- **Selected, not opened** (Webber, 2026-11-28): a drop of several files is a filing gesture; opening the first left
  the rest unseen. It replaces the PDF drop's "first opened" ([Files, print and sync][pdf]).
- **The folder argument** is the opener's own (`place: { folderId?: string }`), so every opener files the same way.
