# Copy out

**Copying out** is taking a document's content out of LiveDoc: downloading it, printing it, making a copy of it, or
copying its content to the clipboard.
One per-document sharing setting decides whether the people it is shared with below Editor may copy it out, as Google
Docs' "Viewers and commenters can see the option to download, print, and copy" does.
It sits beside the [share password](share-password.md) in the Share dialog and, like it, is a property of the
document, not of a link.

## The setting

- **Viewers and Participants Can Download, Print and Copy**: on or off, per document.
- **On by default**, for a new document and for every document made before the setting existed: what they could do,
  they still can.
- Whoever may share the document sets it: its owner, or a joined member of its team ([Share roles](share-roles.md),
  [Team shared documents](team-shared-documents.md)).
  An Editor through a link does not, as an Editor through a link manages no sharing.
- It changes nothing for the owner, a team member or an Editor: they may always copy out.

## Who may copy out

| Level           | Setting on                         | Setting off                              |
| --------------- | ---------------------------------- | ---------------------------------------- |
| **Editor**      | Download, print, make a copy, copy | The same                                 |
| **Participant** | Download, print, make a copy, copy | None of them: the controls are not drawn |
| **Viewer**      | Download, print, make a copy, copy | None of them: the controls are not drawn |

- An embed is a Viewer ([Embeds](embeds.md)) and follows the Viewer's row.
- **Hide, never dead-end.** With the setting off, a control that copies out is not drawn for a Viewer or a
  Participant: menu items, toolbar buttons, the context menu's Copy and the title row's Make a copy.
- **The keys are held too.** ⌘C and ⌘X copy nothing from the document, ⌘P prints nothing and ⌘S saves nothing, as in
  Google Docs; typing in a field of one's own (a comment, the find box) still copies.
- **The browser's own Print** prints one line in place of the document: "Printing is turned off for this document.".

## How the editor holds it

- One flag, `can.copyOut`, in the document core every kind reads
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#the-editors-state)).
- **The office kinds** mark their copy-out entries in their menus as data (`copyOut: true` on an item or a submenu);
  the office shell leaves a marked entry undrawn and unbound while the flag is off, so its shortcut runs nothing.
- **One guard** for every kind and the canvas, held while the flag is off: it stops the document's copy and cut
  events and ⌘P and ⌘S, and marks the page so the browser's print shows the line above.
- Reading stays reading: selecting, finding, zooming and following are untouched.

## What it covers, by kind

Each kind's spec names its own controls and links here for the rule; none restates it.

- **Text documents** ([Files and print](../034-text-documents/files-and-print.md#share-roles)): File > Download,
  File > Print, File > Make a copy, and Copy.
- **Spreadsheets** ([Files and print](../029-sheets/files-and-print.md#who-may-do-what)): Download, Print, Make a Copy
  and Copy.
- **PDF documents** ([Files, print and sync](../035-pdf-documents/files-print-and-sync.md)): every download format,
  Print, Make a copy and Copy.
- **Canvas documents**: the Export dialog (PNG, SVG, PDF and the rest), Make a Copy and copying elements.

## It is no lock

- What a Viewer can see reaches their browser to be shown, so on-screen content can still be read, photographed,
  or copied by the browser's own means (its menu, its developer tools, a screenshot).
- The setting takes LiveDoc's own ways out away; it says nothing more than that, in the dialog and in help.
  Google says the same of its setting.
- It never hides content: a PDF's bytes still reach a Viewer's browser to be drawn
  ([Blob store](../006-document/blob-store.md)).

## The api

- **Stored** in `documents.viewers_copy_out` (`INTEGER NOT NULL DEFAULT 1`); the migration that adds it leaves every
  existing document on.
- **Sent** on the document read as `viewersCopyOut: boolean`, so a visitor's editor knows what to draw; the share
  list (`GET /api/documents/:id/share`) carries it too.
- **Set** with `PUT /api/documents/:id/share-copy-out` and `{ "open": boolean }`, by whoever may share the document
  (`requireManagedDocument`); anything but a boolean is `400 bad_request` "invalid open".
- **Enforced** on every route that serves a document's content as a file or a copy: the text document and
  spreadsheet downloads, the sheet's CSV and TSV, and the document copy (`POST /api/documents/:id/copy`).
  A Viewer or Participant asking while the setting is off is refused `403 { "error": "copy_out_closed" }`.
- One shared check decides it, for the api and the editor alike: `mayCopyOut(level, viewersCopyOut)` in
  `@livedoc/api-schema`.
- An API token acts as its person, so the person's level decides: a token whose person reaches a document as a Viewer
  is refused the same way.
- Reading the document's state for its own display (a tab, a room, a blob, a page preview) is never refused: that is
  looking, not copying out.

## The CLI and the MCP server

- A token acts as its person, and reaches a document as its owner or a team member: an Editor, never refused.
- **The CLI's share links:** `livedoc pull` through a share link writes the document to a file, so it is copying out.
  While the document's sharing turns it off, a link below Editor is refused before anything is read: exit 1,
  `copy_out_closed`, "‹name› is shared with you without download, print or copy". The CLI's downloads ask the api's
  doors, which refuse on their own.
- **The MCP server** sends no share code, so it never reaches a document as a Viewer or a Participant.

## Data and lifecycle

- The setting is part of the document's row: it survives the Trash and a restore, and an ownership move keeps it.
- A copy (Make a copy, Duplicate) starts with the setting on, as any new document: the copy is its maker's, and its
  sharing starts afresh.
- An offline-only document ([Offline Mode](../006-document/offline-mode.md)) is shared with nobody, so it has none.

## The Share dialog

- A switch row (`SettingsToggleRow`) under Password: **Viewers and Participants Can Download, Print and Copy**, with
  the hint "Turn off to hide download, print, make a copy and copy from them. What they can see, they can still read."
- Switching it saves at once; a failed save puts the switch back and says "Could not change the setting. Try again.".
- Telemetry: `Document·Shared·CopyOutOn` / `CopyOutOff`, fired before the write, as every settings flip is.
- A change holds on the api at once; a visitor's open document draws its controls by it the next time it loads (CO4).

## Observability

- `[copy-out] set documentId=<id> open=<bool>` on every change, the audit line.
- `[copy-out] refused documentId=<id> route=<route> level=<level>` on every refusal.

## Testing

- The shared check: every level against the setting on and off.
- The api: the setting's default, its write by an owner, its refusal for anyone who may not share, and each enforced
  route refusing a Viewer and a Participant with the setting off and serving them with it on.
- The editor: `can.copyOut` per level and setting, and each kind's controls drawn or not by it.
- e2e: a Viewer link on one kind of each surface family (canvas, office) with the setting off.

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **CO1** Who may change the setting: Whoever may share the document (its owner or a joined team member), as with the
  share password; Google lets editors too, but an Editor through a link manages no sharing here (default).
- **CO2** Whether a copy keeps the setting: No: a copy starts on, its sharing its maker's (default).
- **CO3** Which status a refusal carries: `403 copy_out_closed`, a permission refusal, not a missing document (default).
- **CO4** When an open visitor's controls follow a change: At their next load; the api's doors refuse at once, so no
  file or copy is served meanwhile from a door the api answers (default).
