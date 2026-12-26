// A row's part in the selection, in Split's list (docs/specs/013-workspace/explorer-designs.md "Split"). A press shows a
// document and selects it alone, for a range or a further tick to start from; its check box is ticked by picking alone.
import type { EntrySelection } from '../../entry-selection';

export function rowSelection(
  selection: EntrySelection,
  /** Whether the selection was picked: by a check box, a key or a modifier, never by a press alone. */
  picked: boolean,
): EntrySelection {
  if (picked) return selection;
  return {
    ...selection,
    selected: false,
    anySelected: false,
    // The document a press selected starts any range: the range from it to itself picks it and keeps it selected.
    toggle: selection.selected ? selection.range : selection.toggle,
  };
}
