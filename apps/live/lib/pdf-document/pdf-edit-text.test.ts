// docs/specs/035-pdf-documents/reading-surface.md "Edit": Edit text is checked in Editing while no other tool is in hand,
// and taking it puts each down; O and L run the Object tool's and the Link tool's items; keyboard-shortcuts.md "Tools":
// T, O and L, never with ⇧, ⌘, ⌃ or ⌥.
import { describe, expect, it, vi } from 'vitest';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { editingKeyItem, editTextActions } from './pdf-edit-text';
import {
  EDIT_OBJECTS,
  EDIT_TEXT,
  INSERT_LINK,
  INSERT_TEXT_BOX,
  PREPARE_FIELDS,
  TOOL_SELECT,
} from './pdf-menus';

const tools = (held: readonly string[], select = true) => {
  const actions: Record<string, { run: () => void; checked: boolean }> = {};
  for (const id of [INSERT_TEXT_BOX, INSERT_LINK, EDIT_OBJECTS, PREPARE_FIELDS])
    actions[id] = { run: vi.fn(), checked: held.includes(id) };
  actions[TOOL_SELECT] = { run: vi.fn(), checked: select };
  return actions as OfficeActions & typeof actions;
};

describe('editTextActions', () => {
  it('is offered in Editing alone', () => {
    expect(editTextActions(tools([]), false)).toEqual({});
  });

  it('is checked while Select is in hand and no other tool', () => {
    expect(editTextActions(tools([]), true)[EDIT_TEXT]!.checked).toBe(true);
    expect(editTextActions(tools([EDIT_OBJECTS]), true)[EDIT_TEXT]!.checked).toBe(false);
    expect(editTextActions(tools([], false), true)[EDIT_TEXT]!.checked).toBe(false);
  });

  it('puts down every tool in hand, and the Hand, Zoom or snapshot tool', () => {
    const actions = tools([INSERT_LINK, PREPARE_FIELDS], false);
    editTextActions(actions, true)[EDIT_TEXT]!.run();
    expect(actions[INSERT_LINK]!.run).toHaveBeenCalledTimes(1);
    expect(actions[PREPARE_FIELDS]!.run).toHaveBeenCalledTimes(1);
    expect(actions[TOOL_SELECT]!.run).toHaveBeenCalledTimes(1);
    expect(actions[INSERT_TEXT_BOX]!.run).not.toHaveBeenCalled();
    expect(actions[EDIT_OBJECTS]!.run).not.toHaveBeenCalled();
  });

  it('runs nothing while it is already checked, or where no Select is offered', () => {
    const actions = tools([]);
    editTextActions(actions, true)[EDIT_TEXT]!.run();
    expect(actions[TOOL_SELECT]!.run).not.toHaveBeenCalled();
    expect(editTextActions({}, true)[EDIT_TEXT]!.checked).toBe(true);
  });
});

describe('editingKeyItem', () => {
  const key = (name: string, held: Partial<Record<string, boolean>> = {}) => ({
    key: name,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...held,
  });

  it('gives T Edit text, O the Object tool and L the Link tool', () => {
    expect(editingKeyItem(key('t'))).toBe(EDIT_TEXT);
    expect(editingKeyItem(key('O'))).toBe(EDIT_OBJECTS);
    expect(editingKeyItem(key('l'))).toBe(INSERT_LINK);
  });

  it('gives nothing with ⇧, ⌘, ⌃ or ⌥, nor for another key', () => {
    for (const held of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey'])
      expect(editingKeyItem(key('l', { [held]: true }))).toBeNull();
    expect(editingKeyItem(key('q'))).toBeNull();
  });
});
