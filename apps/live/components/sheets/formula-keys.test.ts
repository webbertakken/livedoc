import { describe, expect, it } from 'vitest';
import { formulaKey } from './formula-keys';

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

// grid-and-editing.md "Editing", "Formulas"; keyboard-shortcuts.md "Formulas".
describe('formulaKey', () => {
  it('breaks the line with Alt+Enter everywhere, and Ctrl+Enter on a Mac', () => {
    expect(formulaKey(key('Enter', { altKey: true }), 'pc')).toBe('lineBreak');
    expect(formulaKey(key('Enter', { altKey: true }), 'mac')).toBe('lineBreak');
    expect(formulaKey(key('Enter', { ctrlKey: true }), 'mac')).toBe('lineBreak');
    expect(formulaKey(key('Enter', { ctrlKey: true }), 'pc')).toBeNull();
    expect(formulaKey(key('Enter', { metaKey: true }), 'mac')).toBeNull();
  });

  it('reads Ctrl+Shift+Enter, ⌘+Shift+Enter on a Mac, as array entry', () => {
    expect(formulaKey(key('Enter', { ctrlKey: true, shiftKey: true }), 'pc')).toBe('arrayEntry');
    expect(formulaKey(key('Enter', { metaKey: true, shiftKey: true }), 'mac')).toBe('arrayEntry');
    expect(formulaKey(key('Enter', { shiftKey: true }), 'pc')).toBeNull();
  });

  it('reads F2 and Ctrl+E as range selection, on every platform (grid-and-editing.md D814)', () => {
    for (const p of ['pc', 'mac', 'chromeos'] as const) {
      expect(formulaKey(key('F2'), p)).toBe('rangeSelection');
      expect(formulaKey(key('e', { ctrlKey: true }), p)).toBe('rangeSelection');
      expect(formulaKey(key('E', { ctrlKey: true, shiftKey: true }), p)).toBeNull();
      expect(formulaKey(key('e', { metaKey: true }), p)).toBeNull();
      expect(formulaKey(key('F2', { shiftKey: true }), p)).toBeNull();
    }
  });

  it('reads the formula bar’s resize keys as the platform gives them (surface.md D815)', () => {
    expect(formulaKey(key('ArrowUp', { ctrlKey: true }), 'pc')).toBe('barShorter');
    expect(formulaKey(key('ArrowDown', { ctrlKey: true }), 'pc')).toBe('barTaller');
    expect(formulaKey(key('ArrowDown', { ctrlKey: true, altKey: true }), 'mac')).toBe('barTaller');
    expect(formulaKey(key('ArrowUp', { ctrlKey: true, shiftKey: true }), 'chromeos')).toBe(
      'barShorter',
    );
    expect(formulaKey(key('ArrowUp', { ctrlKey: true }), 'mac')).toBeNull();
    expect(formulaKey(key('ArrowUp', { ctrlKey: true, shiftKey: true }), 'pc')).toBeNull();
    expect(formulaKey(key('ArrowUp'), 'pc')).toBeNull();
  });

  it('reads a bare F9 as the result preview (grid-and-editing.md D816)', () => {
    expect(formulaKey(key('F9'), 'pc')).toBe('previews');
    expect(formulaKey(key('F9', { shiftKey: true }), 'pc')).toBeNull();
    expect(formulaKey(key('F9', { ctrlKey: true }), 'mac')).toBeNull();
  });

  it('reads a bare F4 as the anchors, and leaves every other key', () => {
    expect(formulaKey(key('F4'), 'pc')).toBe('anchors');
    expect(formulaKey(key('F4', { altKey: true }), 'pc')).toBeNull();
    expect(formulaKey(key('F4', { ctrlKey: true }), 'pc')).toBeNull();
    expect(formulaKey(key('Enter'), 'pc')).toBeNull();
    expect(formulaKey(key('a'), 'pc')).toBeNull();
  });
});
