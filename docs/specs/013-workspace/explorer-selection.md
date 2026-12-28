# Explorer selection

**Status: built.** The Explorer's main pane holds one selection of documents: several can be
selected together, by pointer or keyboard, and acted on at once; a drop of files selects what it made.

## Why

- A file manager selects what it just received, and acts on several things at once.
- The Explorer could act on one document at a time only: moving ten documents was ten drags.

## Vocabulary

- **Selection**: the set of documents selected in the main pane, by id. Folders are never selected.
- **Anchor**: the document a range starts from: the last one clicked or toggled alone.
- **Focus**: the document row or card keyboard focus is on.

## The model

- The selection is held by the Explorer page, by document id, in the order the documents are listed.
- A team's own page has the same one over the documents in its card, with the bar at the top of the card.
  What it moves or deletes there, or what the Explorer moves from elsewhere, the card shows at once.
- It is of the place in view: changing the place, the view's filters or the search clears it.
- A document that leaves the list (moved, deleted, filtered out) leaves the selection.
- Each row and card carries a **check box** named "Select <name>": a real `<input type="checkbox">`, checked when the
  document is selected. A selected one also shows a brand-tinted background with a 2 px ring (WCAG 2.2 AA against both
  schemes; never colour alone), and `data-selected`.
- The views stay what they are, lists and a table, so their links, menus and reading order stay as people know them.
- Its target is at least 24 by 24 px (WCAG 2.5.8), 44 by 44 px on touch, and it shows a focus ring.

## Selecting

| Gesture                                          | Does                                                             |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| A drop of files                                  | The documents it made become the selection ([File drop][drop])   |
| Click on a document's selection area             | Selects it alone; it becomes the anchor                          |
| Its check box (click, or Space on it)            | Adds it to or takes it from the selection; it becomes the anchor |
| Ctrl-click (Cmd-click on a Mac)                  | Adds it to or takes it from the selection; it becomes the anchor |
| Shift-click                                      | Selects from the anchor to it, in list order                     |
| Space on the focused document's name             | Toggles it; it becomes the anchor                                |
| Shift+Up, Shift+Down (Shift+Left, Right in Grid) | Moves focus and extends the selection from the anchor to it      |
| Ctrl+A (Cmd+A) in the list                       | Selects every listed document                                    |
| Escape, or a click on empty space                | Clears the selection                                             |

- Opening stays where it is: a double-click, Enter, or a click on the document's name or thumbnail opens it, as today.
- The selection area is the row or card outside its name, thumbnail, check box and menu.
- The check box shows on hover, on focus within the row or card, whenever anything is selected, and always on touch.
- Shift-click on the check box, or on the name, selects the range; Ctrl/Cmd-click on the name toggles, opening nothing.
- Ctrl/Cmd+A selects every listed document while focus is in the pane and not in a field; with none listed it stays
  the browser's own.

[drop]: explorer-file-drop.md

## Acting on the selection

When more than one document is selected, a **selection bar** replaces the pane's filter row: "3 selected", then the
actions, then **Clear**.

- The count is announced politely (`aria-live="polite"`) as it changes.
- The bar is drawn in the same frame as the selection that shows it, never loaded on demand: a bar drawn later moves
  the list down under the pointer of someone already dragging, and the drop misses its folder.
- **Clear** empties the selection and puts focus on the first document that was selected, so the keyboard stays in the
  list.

- **Move to…**: the move picker, once, for all; the same path as one document's Move.
- **Move to Trash**: every selected document, with no question, as one document goes
  ([Trash](trash.md) "Deleting"): one toast for all, "3 documents moved to Trash", whose Undo restores them all.
- **Drag**: dragging any selected document drags them all; a folder target takes them all, as it takes one.
  The Trash in the sidebar takes them all as Move to Trash does.
  The drag shows a count, "3 documents", in place of one row's picture (default).
  With a document shared with them in the selection, a drag carries only the document dragged, as before (default).
  Dragging a document outside the selection drags it alone; the selection stays.
- A move by Move to… or by a drag says the batch once: "3 documents moved to <place>", with one Undo that moves each
  back where it was, "3 documents moved back"; any refused are counted in one toast of their own.
- An action is offered only when the person may do it to every selected document: their own or a team's, as for one
  document. A document shared with them can be neither moved nor deleted, so with one in the selection the two
  actions are disabled, and the reason is their description: "Documents shared with you can't be moved or deleted."
- Each action reports once for the batch: "3 documents moved to Trash", with Undo where one document's has it.

## Telemetry

- `Explorer · Selected · <Selection.Drop|Selection.Pointer|Selection.Keyboard>` once per selection that reaches two or
  more documents; the filters' own `Explorer · Selected` types name facets, never `Selection.`.
- The actions count as they do for one document, once per document.

## Decisions

- **Check boxes, not a grid** (2026-11-29): a grid with `aria-selected` needs arrow-key navigation across rows and
  cells in three views that have none, a new model for screen-reader users to learn. A check box per row is the
  pattern mail and file apps use, valid inside an ordinary list, reached by Tab and toggled by Space.
- **Trash without a question**: one document goes without one and comes back by Undo; several do the same.

## Logs

- `[explorer-selection] action=<move|trash|drag> count=<n> refused=<n>`.
