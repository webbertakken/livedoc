# Explorer selection

**Status: specified; being built.** The Explorer's main pane holds one selection of documents: several can be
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
- It is of the place in view: changing the place, the view's filters or the search clears it.
- A document that leaves the list (moved, deleted, filtered out) leaves the selection.
- Each selected row or card says so: `aria-selected="true"` on its grid row and a brand-tinted background with a ring
  (WCAG 2.2 AA against both schemes; the ring never relies on colour alone, it is 2 px).
- The views are a multi-selectable grid (`aria-multiselectable="true"`): rows and cards are its rows, so
  `aria-selected` is valid on them and interactive content stays inside. The grid pattern and its keyboard come with
  the gestures ([Selecting](#selecting)); until then the rows are list items, where `aria-selected` is not allowed,
  and a selected one is marked by `data-selected`, its tint and its ring.

## Selecting

| Gesture                                          | Does                                                             |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| A drop of files                                  | The documents it made become the selection ([File drop][drop])   |
| Click on a document's selection area             | Selects it alone; it becomes the anchor                          |
| Ctrl-click (Cmd-click on a Mac)                  | Adds it to or takes it from the selection; it becomes the anchor |
| Shift-click                                      | Selects from the anchor to it, in list order                     |
| Space on the focused document                    | Toggles it; it becomes the anchor                                |
| Shift+Up, Shift+Down (Shift+Left, Right in Grid) | Moves focus and extends the selection from the anchor to it      |
| Ctrl+A (Cmd+A) in the list                       | Selects every listed document                                    |
| Escape, or a click on empty space                | Clears the selection                                             |

- Opening stays where it is: a double-click, Enter, or a click on the document's name or thumbnail opens it, as today.
- The selection area is the row or card outside its name and thumbnail, plus a check mark that shows on hover, on
  focus and whenever anything is selected; on touch, a long press selects and the check marks then show.

[drop]: explorer-file-drop.md

## Acting on the selection

When more than one document is selected, a **selection bar** replaces the pane's filter row: "3 selected", then the
actions, then **Clear**.

- **Move to…**: the move picker, once, for all; the same path as one document's Move.
- **Move to Trash**: every selected document the person may delete; asked once when more than one.
- **Drag**: dragging any selected document drags them all; a folder target takes them all, as it takes one.
- An action is offered only when the person may do it to every selected document (their own, or a team's where
  their role allows, as for one document); otherwise it is shown disabled with the reason as its description.
- Each action reports once for the batch: "3 documents moved to Trash", with Undo where one document's has it.

## Telemetry

- `Explorer · Selected · <Selection.Drop|Selection.Pointer|Selection.Keyboard>` once per selection that reaches two or
  more documents; the filters' own `Explorer · Selected` types name facets, never `Selection.`.
- The actions count as they do for one document, once per document.

## Logs

- `[explorer-selection] action=<move|trash|drag> count=<n> refused=<n>`.
