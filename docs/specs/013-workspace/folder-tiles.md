# Folder tiles

Status: shipped

## What

In the Explorer's card grid ([Document SVG snapshots](../006-document/document-snapshots.md)) a folder is a **tile**:
a compact bar with a folder glyph and the folder's name, about a quarter of a document card's height, so four
folders fit in the space of one document card.

## Why

- A folder drawn as a document card, with a preview of what it held, read as one more document: folders did not look
  like folders, and they took a document's room each (Webber, 2026-12-06).
- File managers people already know (Google Drive, Dropbox, OneDrive) show folders as short tiles above the files;
  recognising a folder needs its shape and name, not a picture.
- The card grid keeps its pictures for documents, which are recognised by sight.

## The tile

- **One bar**: the folder glyph in the brand colour, the name (cut with an ellipsis), the count of what it holds
  directly, the default-folder and sync markers, and the ⋯ menu at its end. It is 52 px tall (default): four tiles
  and the three gaps between them make about one document card (default).
- **Where**: folders come first, in the same columns as the cards (1, 2 or 3 by width, every breakpoint); the first
  document always starts a new row, so short tiles and tall cards never share one.
- **Opening**: a click anywhere on the tile but the menu opens the folder; it is one button, named "Open folder
  <name>" (the visible name included, WCAG 2.5.3).
- **Renaming**: the name becomes the inline rename field in place.
- **Focus and hover**: the button shows the focus ring on keyboard focus; hover tints the border, as a card's does.
- **A drop target**: a document or files dragged onto any part of the tile drop into the folder, with the drop ring
  around the whole tile ([Folders](folders.md) "Drag-and-drop"). At 52 px tall and a column wide it stays an easy
  target, far above the 24 px minimum (WCAG 2.5.8).
- **Dragging**: one of the reader's own folders drags from the tile to the sidebar's Trash, as before.
- **Contrast**: the name keeps the body text colours and the glyph the brand colour on the card surface, both above
  3:1 for the glyph and 4.5:1 for the name in light and dark.

## Scope

- The **list view** and the **details view** keep their folder rows.
- The **team library** grid renders the same `CardView`, so its folders are tiles too.
- The **editor's Explorer** keeps its own folder cards ([Explorer structure](explorer-structure.md)).

## Where it lives

- `FolderCard` (`apps/live/app/explorer/explorer-folder-cards.tsx`) draws the tile; `CardView` lays folders and
  documents out in one grid and starts the first document on a new row.
