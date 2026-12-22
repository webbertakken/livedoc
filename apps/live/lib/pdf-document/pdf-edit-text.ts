// Edit > Edit text, T, O and L (docs/specs/035-pdf-documents/reading-surface.md "Edit"; keyboard-shortcuts.md
// "Tools"): Edit text is Editing's own state, checked while no other tool is in hand; taking it puts each down
// through its own item, so a press in a text box places a caret. O and L run the Object tool's and the Link tool's
// items as their buttons do. Pure: read from the surface's actions, never a tool's store.
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  EDIT_OBJECTS,
  EDIT_TEXT,
  INSERT_LINK,
  INSERT_TEXT_BOX,
  PREPARE_FIELDS,
  TOOL_SELECT,
} from './pdf-menus';

/** The items of the tools Edit text puts down, each run again to put it down while checked. */
const OTHER_TOOLS = [INSERT_TEXT_BOX, INSERT_LINK, EDIT_OBJECTS, PREPARE_FIELDS] as const;

/** Editing's own single keys, by `KeyboardEvent.key` lowered, without ⇧: the item each runs. */
export const PDF_EDITING_KEYS: Readonly<Record<string, string>> = {
  t: EDIT_TEXT,
  o: EDIT_OBJECTS,
  l: INSERT_LINK,
};

/** Edit text's item, in Editing: checked while Select is in hand and no other tool; run, every other put down. */
export function editTextActions(actions: OfficeActions, editing: boolean): OfficeActions {
  if (!editing) return {};
  const held = OTHER_TOOLS.filter((id) => actions[id]?.checked);
  const select = actions[TOOL_SELECT];
  const pointerHeld = select !== undefined && !select.checked;
  return {
    [EDIT_TEXT]: {
      checked: held.length === 0 && !pointerHeld,
      run: () => {
        for (const id of held) actions[id]?.run();
        if (pointerHeld) select.run();
      },
    },
  };
}

/** The item an Editing key runs, or null: a key of one letter, without ⇧, ⌘, ⌃ or ⌥. */
export function editingKeyItem(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'>,
): string | null {
  if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return null;
  return PDF_EDITING_KEYS[event.key.toLowerCase()] ?? null;
}
