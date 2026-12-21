import { describe, expect, it } from 'vitest';
import { isClipboardChord, sheetKey, type KeyLike } from './sheet-keys';

const k = (key: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('the grid keys (sheet.md "Keyboard")', () => {
  it.each([
    [k('ArrowDown'), { kind: 'move', dir: 'down', jump: false, extend: false }],
    [k('ArrowLeft', { shiftKey: true }), { kind: 'move', dir: 'left', jump: false, extend: true }],
    [k('ArrowUp', { metaKey: true }), { kind: 'move', dir: 'up', jump: true, extend: false }],
    [
      k('ArrowRight', { ctrlKey: true, shiftKey: true }),
      { kind: 'move', dir: 'right', jump: true, extend: true },
    ],
    [k('Tab'), { kind: 'tab', back: false }],
    [k('Tab', { shiftKey: true }), { kind: 'tab', back: true }],
    [k('Enter'), { kind: 'enter', back: false }],
    [k('Enter', { shiftKey: true }), { kind: 'enter', back: true }],
    [k('Enter', { ctrlKey: true }), { kind: 'fillRange' }],
    [k('Enter', { metaKey: true }), { kind: 'fillRange' }],
    [k('Enter', { ctrlKey: true, shiftKey: true }), null],
    [k('F2'), { kind: 'edit' }],
    // data-validation.md "Using a dropdown": Alt+Down opens the active cell's dropdown.
    [k('ArrowDown', { altKey: true }), { kind: 'dropdown' }],
    [k('Home'), { kind: 'home', toSheet: false, extend: false }],
    [k('End', { ctrlKey: true }), { kind: 'end', toSheet: true, extend: false }],
    // grid-and-editing.md "Moving around": Shift grows the selection to where the move lands.
    [k('Home', { shiftKey: true }), { kind: 'home', toSheet: false, extend: true }],
    [k('End', { ctrlKey: true, shiftKey: true }), { kind: 'end', toSheet: true, extend: true }],
    [k('PageUp'), { kind: 'page', up: true, sideways: false, extend: false }],
    [k('PageDown'), { kind: 'page', up: false, sideways: false, extend: false }],
    [k('PageDown', { shiftKey: true }), { kind: 'page', up: false, sideways: false, extend: true }],
    [k('PageUp', { altKey: true }), { kind: 'page', up: true, sideways: true, extend: false }],
    [k('Backspace', { ctrlKey: true }), { kind: 'reveal' }],
    [k('Backspace', { metaKey: true }), { kind: 'reveal' }],
    [k('ArrowUp', { altKey: true }), { kind: 'sheet', step: -1 }],
    [k('PageUp', { ctrlKey: true, shiftKey: true }), { kind: 'sheet', step: -1 }],
    [k('PageDown', { ctrlKey: true, shiftKey: true }), { kind: 'sheet', step: 1 }],
    [k('Q', { altKey: true, shiftKey: true, code: 'KeyQ' }), { kind: 'summary' }],
    // spreadsheet.md "Sheets in the sheet bar": Alt+1 renames the open sheet.
    [k('1', { altKey: true, code: 'Digit1' }), { kind: 'renameSheet' }],
    // surface.md "Sheet bar": Alt+Shift+K opens All Sheets.
    [k('K', { altKey: true, shiftKey: true, code: 'KeyK' }), { kind: 'listSheets' }],
    [k(' ', { ctrlKey: true, shiftKey: true }), { kind: 'selectAll' }],
    [k('M', { ctrlKey: true, altKey: true, shiftKey: true, code: 'KeyM' }), { kind: 'leave' }],
    [k('a', { metaKey: true }), { kind: 'selectAll' }],
    [k(' ', { shiftKey: true }), { kind: 'selectRow' }],
    [k(' ', { ctrlKey: true }), { kind: 'selectCol' }],
    [k('Delete'), { kind: 'clear' }],
    [k('Backspace'), { kind: 'clear' }],
    [k('b', { metaKey: true }), { kind: 'toggle', flag: 'b' }],
    [k('i', { ctrlKey: true }), { kind: 'toggle', flag: 'i' }],
    [k('u', { ctrlKey: true }), { kind: 'toggle', flag: 'u' }],
    [k('X', { ctrlKey: true, shiftKey: true }), { kind: 'toggle', flag: 'st' }],
    [k(';', { ctrlKey: true }), { kind: 'now', what: 'date' }],
    [k(':', { ctrlKey: true, shiftKey: true }), { kind: 'now', what: 'time' }],
    [k('f', { metaKey: true }), { kind: 'find', replace: false }],
    [k('h', { ctrlKey: true }), { kind: 'find', replace: true }],
    [k('H', { metaKey: true, shiftKey: true }), { kind: 'find', replace: true }],
    [k('d', { ctrlKey: true }), { kind: 'fill', dir: 'down' }],
    [k('r', { metaKey: true }), { kind: 'fill', dir: 'right' }],
    [
      k('!', { ctrlKey: true, shiftKey: true, code: 'Digit1' }),
      { kind: 'numberFormat', nf: 'number' },
    ],
    [
      k('$', { ctrlKey: true, shiftKey: true, code: 'Digit4' }),
      { kind: 'numberFormat', nf: 'currency' },
    ],
    [
      k('%', { ctrlKey: true, shiftKey: true, code: 'Digit5' }),
      { kind: 'numberFormat', nf: 'percent' },
    ],
    [k('Escape'), { kind: 'escape' }],
    [k('ContextMenu'), { kind: 'menu' }],
    [k('F10', { shiftKey: true }), { kind: 'menu' }],
    // keyboard-shortcuts.md: Context menu, Paste values only, Move focus out on a Mac.
    [k('|', { ctrlKey: true, shiftKey: true, code: 'Backslash' }), { kind: 'menu' }],
    [k('|', { metaKey: true, shiftKey: true, code: 'Backslash' }), { kind: 'menu' }],
    [k('V', { ctrlKey: true, shiftKey: true }), { kind: 'pasteValues' }],
    [k('v', { metaKey: true, shiftKey: true }), { kind: 'pasteValues' }],
    [k('M', { ctrlKey: true, metaKey: true, shiftKey: true, code: 'KeyM' }), { kind: 'leave' }],
    [k('x'), { kind: 'type', text: 'x' }],
    [k('='), { kind: 'type', text: '=' }],
  ])('%j', (e, cmd) => {
    expect(sheetKey(e)).toEqual(cmd);
  });
  it('leaves undo, redo and copy to others', () => {
    expect(sheetKey(k('z', { metaKey: true }))).toBeNull();
    expect(sheetKey(k('y', { ctrlKey: true }))).toBeNull();
    expect(sheetKey(k('c', { ctrlKey: true }))).toBeNull();
    expect(sheetKey(k('Backspace', { ctrlKey: true, shiftKey: true }))).toBeNull();
    // The browser's own: switching its tabs.
    expect(sheetKey(k('PageDown', { ctrlKey: true }))).toBeNull();
    expect(
      sheetKey(k('Q', { altKey: true, shiftKey: true, metaKey: true, code: 'KeyQ' })),
    ).toBeNull();
    expect(sheetKey(k('Shift'))).toBeNull();
    expect(sheetKey(k('x', { altKey: true }))).toBeNull();
    expect(sheetKey(k('!', { altKey: true, shiftKey: true, code: 'Digit1' }))).not.toEqual({
      kind: 'renameSheet',
    });
    expect(sheetKey(k('¡', { altKey: true, code: 'Digit1' }), 'mac')).toEqual({
      kind: 'type',
      text: '¡',
    });
  });

  it('types a character composed with Alt, and still not a bare Alt+letter', () => {
    // A Mac's Option: ⌥3 is £ on a UK layout, ⌥⇧2 is €, ⌥e then a vowel is é. They were dropped as shortcuts.
    expect(sheetKey(k('£', { altKey: true, code: 'Digit3' }))).toEqual({ kind: 'type', text: '£' });
    expect(sheetKey(k('€', { altKey: true, shiftKey: true, code: 'Digit2' }))).toEqual({
      kind: 'type',
      text: '€',
    });
    // AltGr on Windows comes as Ctrl+Alt: € is AltGr+E and @ is AltGr+Q on a German layout.
    const altGr = {
      ctrlKey: true,
      altKey: true,
      getModifierState: (m: 'AltGraph') => m === 'AltGraph',
    };
    expect(sheetKey(k('€', { ...altGr, code: 'KeyE' }))).toEqual({ kind: 'type', text: '€' });
    expect(sheetKey(k('@', { ...altGr, code: 'KeyQ' }))).toEqual({ kind: 'type', text: '@' });
    // AltGr's Ctrl is not a Ctrl: AltGr+B types (a { on some layouts), it does not bold.
    expect(sheetKey(k('{', { ...altGr, code: 'KeyB' }))).toEqual({ kind: 'type', text: '{' });
    // A bare Alt+letter or Alt+digit keeps its own character: a chord, not typing.
    expect(sheetKey(k('d', { altKey: true, code: 'KeyD' }))).toBeNull();
    expect(sheetKey(k('3', { altKey: true, code: 'Digit3' }))).toBeNull();
  });
});

// grid-and-editing.md "Accessibility": Read Row and Read Column, by the key's place, as Option+Shift types a symbol.
describe('Read Row and Read Column', () => {
  it('reads with Ctrl+Alt+Shift, or Option+Shift on a Mac, R a row and C a column', () => {
    const mods = { ctrlKey: true, altKey: true, shiftKey: true };
    expect(sheetKey({ ...k('R', mods), code: 'KeyR' })).toEqual({ kind: 'read', axis: 'r' });
    expect(sheetKey({ ...k('Ç', { altKey: true, shiftKey: true }), code: 'KeyC' })).toEqual({
      kind: 'read',
      axis: 'c',
    });
  });

  it('reads ⌘+Option+Shift on a Mac too, as Google gives it', () => {
    expect(
      sheetKey({ ...k('‰', { metaKey: true, altKey: true, shiftKey: true }), code: 'KeyR' }),
    ).toEqual({ kind: 'read', axis: 'r' });
  });

  it('leaves AltGr and other keys alone', () => {
    const altGr = { getModifierState: (m: 'AltGraph') => m === 'AltGraph' };
    expect(
      sheetKey({
        ...k('®', { ctrlKey: true, altKey: true, shiftKey: true }),
        code: 'KeyR',
        ...altGr,
      }),
    ).not.toEqual({ kind: 'read', axis: 'r' });
    expect(sheetKey({ ...k('X', { altKey: true, shiftKey: true }), code: 'KeyX' })?.kind).not.toBe(
      'read',
    );
  });
});

// keyboard-shortcuts.md "Navigate the spreadsheet": a MacBook's Option+Left and Option+Right step sheets; on a PC
// Alt+Left and Alt+Right are the browser's Back and Forward, left to it.
describe('rows and columns (grid-and-editing.md "Rows, columns and cells")', () => {
  const ctrlAlt = { ctrlKey: true, altKey: true };
  const cmdOpt = { metaKey: true, altKey: true };

  it('inserts with Ctrl+Alt+= and deletes with Ctrl+Alt+-, ⌘+Option on a Mac', () => {
    expect(sheetKey(k('=', { ...ctrlAlt, code: 'Equal' }))).toEqual({
      kind: 'lines',
      op: 'insert',
    });
    expect(sheetKey(k('–', { ...cmdOpt, code: 'Minus' }), 'mac')).toEqual({
      kind: 'lines',
      op: 'delete',
    });
  });

  it('hides with Ctrl+Alt+9 and 0, and shows with Ctrl+Shift+9 and 0', () => {
    expect(sheetKey(k('9', { ...ctrlAlt, code: 'Digit9' }))).toEqual({
      kind: 'hide',
      axis: 'r',
      hidden: true,
    });
    expect(sheetKey(k('º', { ...cmdOpt, code: 'Digit0' }), 'mac')).toEqual({
      kind: 'hide',
      axis: 'c',
      hidden: true,
    });
    expect(sheetKey(k('(', { ctrlKey: true, shiftKey: true, code: 'Digit9' }))).toEqual({
      kind: 'hide',
      axis: 'r',
      hidden: false,
    });
    expect(sheetKey(k(')', { metaKey: true, shiftKey: true, code: 'Digit0' }), 'mac')).toEqual({
      kind: 'hide',
      axis: 'c',
      hidden: false,
    });
  });

  it('leaves AltGr, Ctrl+Alt+Shift and other digits alone', () => {
    const altGr = { ...ctrlAlt, getModifierState: (m: 'AltGraph') => m === 'AltGraph' };
    expect(sheetKey(k(']', { ...altGr, code: 'Digit9' }))?.kind).toBe('type');
    expect(sheetKey(k('9', { ...ctrlAlt, shiftKey: true, code: 'Digit9' }))).toBeNull();
    expect(sheetKey(k('8', { ...ctrlAlt, code: 'Digit8' }))).toBeNull();
    expect(sheetKey(k('9', { altKey: true, code: 'Digit9' }))?.kind).not.toBe('hide');
    expect(sheetKey(k('*', { ctrlKey: true, shiftKey: true, code: 'Digit8' }))).toBeNull();
  });
});

// grid-and-editing.md "Groups and the outline": Alt+Shift (Option+Shift on a Mac) and an arrow.
describe('Alt+Shift and the arrows', () => {
  const as = { altKey: true, shiftKey: true };
  // grid-and-editing.md "Formulas" (D820): Collapse an expanded array formula selects the whole spill.
  it('selects a spill by Ctrl+E, ⌘+E on a Mac', () => {
    const ctrl = k('e', { ctrlKey: true, code: 'KeyE' });
    const cmd = k('e', { metaKey: true, code: 'KeyE' });
    expect(sheetKey(ctrl, 'pc')).toEqual({ kind: 'selectSpill' });
    expect(sheetKey(ctrl, 'chromeos')).toEqual({ kind: 'selectSpill' });
    expect(sheetKey(cmd, 'mac')).toEqual({ kind: 'selectSpill' });
    expect(sheetKey(ctrl, 'mac')).not.toEqual({ kind: 'selectSpill' });
    expect(sheetKey(k('E', { ctrlKey: true, shiftKey: true, code: 'KeyE' }), 'pc')).not.toEqual({
      kind: 'selectSpill',
    });
  });

  // surface.md "Sheet bar" (D818): the Sheet menu, Alt+Shift+S, Option+Shift+S on a Mac, Ctrl+Shift+S on ChromeOS.
  it('opens the open sheet’s tab menu by each platform’s keys, and no other', () => {
    const alt = k('S', { altKey: true, shiftKey: true, code: 'KeyS' });
    const ctrl = k('S', { ctrlKey: true, shiftKey: true, code: 'KeyS' });
    expect(sheetKey(alt, 'pc')).toEqual({ kind: 'sheetMenu' });
    expect(sheetKey(alt, 'mac')).toEqual({ kind: 'sheetMenu' });
    expect(sheetKey(ctrl, 'chromeos')).toEqual({ kind: 'sheetMenu' });
    expect(sheetKey(ctrl, 'pc')).not.toEqual({ kind: 'sheetMenu' });
    expect(sheetKey(alt, 'chromeos')).not.toEqual({ kind: 'sheetMenu' });
  });

  it.each(['pc', 'mac'] as const)('group, ungroup, collapse and expand on %s', (platform) => {
    expect(sheetKey(k('ArrowRight', as), platform)).toEqual({ kind: 'group', op: 'group' });
    expect(sheetKey(k('ArrowLeft', as), platform)).toEqual({ kind: 'group', op: 'ungroup' });
    expect(sheetKey(k('ArrowUp', as), platform)).toEqual({ kind: 'fold', collapse: true });
    expect(sheetKey(k('ArrowDown', as), platform)).toEqual({ kind: 'fold', collapse: false });
  });

  it('leave Ctrl, ⌘ and AltGr alone', () => {
    expect(sheetKey(k('ArrowRight', { ...as, ctrlKey: true }))).toBeNull();
    expect(sheetKey(k('ArrowUp', { ...as, metaKey: true }))).toBeNull();
    const altGr = { ...as, getModifierState: (m: 'AltGraph') => m === 'AltGraph' };
    expect(sheetKey(k('ArrowRight', altGr))).toBeNull();
  });
});

describe('Option+Left and Option+Right', () => {
  it('step sheets on a Mac only', () => {
    expect(sheetKey(k('ArrowRight', { altKey: true }), 'mac')).toEqual({ kind: 'sheet', step: 1 });
    expect(sheetKey(k('ArrowLeft', { altKey: true }), 'mac')).toEqual({ kind: 'sheet', step: -1 });
    expect(sheetKey(k('ArrowRight', { altKey: true }), 'pc')).toBeNull();
    expect(sheetKey(k('ArrowRight', { altKey: true }))).toBeNull();
    expect(sheetKey(k('ArrowLeft', { altKey: true, shiftKey: true }), 'mac')?.kind).toBe('group');
    expect(sheetKey(k('ArrowLeft', { altKey: true, metaKey: true }), 'mac')).toBeNull();
  });
});

// grid-and-editing.md "Formulas": F4 outside an edit redoes, as Google's does; Alt+F4 is the window's.
describe('F4', () => {
  it('redoes, bare only', () => {
    expect(sheetKey(k('F4'))).toEqual({ kind: 'redo' });
    expect(sheetKey(k('F4', { altKey: true }))).toBeNull();
    expect(sheetKey(k('F4', { ctrlKey: true }))).toBeNull();
    expect(sheetKey(k('F4', { shiftKey: true }))).toBeNull();
  });
});

// sheet.md "Clipboard": the browser's clipboard keys, kept from the editor's chords.
describe('isClipboardChord', () => {
  it('reads Ctrl or ⌘ with C, X or V, and nothing else', () => {
    expect(isClipboardChord(k('c', { ctrlKey: true }))).toBe(true);
    expect(isClipboardChord(k('X', { metaKey: true }))).toBe(true);
    expect(isClipboardChord(k('v', { ctrlKey: true }))).toBe(true);
    expect(isClipboardChord(k('v', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isClipboardChord(k('c', { ctrlKey: true, altKey: true }))).toBe(false);
    expect(isClipboardChord(k('c'))).toBe(false);
    expect(isClipboardChord(k('b', { ctrlKey: true }))).toBe(false);
  });
});

// keyboard-shortcuts.md "Common actions", "Format cells", "Navigate"; grid-and-editing.md "Moving around" (D810, D811).
describe('the date and time, the current region and Go to range', () => {
  it('inserts the date and time on Ctrl+Alt+Shift+;, ⌘+Option+Shift+; on a Mac', () => {
    const at = (mods: Partial<KeyLike>) =>
      k(';', { code: 'Semicolon', shiftKey: true, altKey: true, ...mods });
    expect(sheetKey(at({ ctrlKey: true }), 'pc')).toEqual({ kind: 'now', what: 'datetime' });
    expect(sheetKey(at({ metaKey: true }), 'mac')).toEqual({ kind: 'now', what: 'datetime' });
  });

  it('selects the current region on a Mac’s ⌘+Shift+8 or Ctrl+Shift+8, and nowhere else', () => {
    const eight = (mods: Partial<KeyLike>) => k('*', { code: 'Digit8', shiftKey: true, ...mods });
    expect(sheetKey(eight({ metaKey: true }), 'mac')).toEqual({ kind: 'selectRegion' });
    expect(sheetKey(eight({ ctrlKey: true }), 'mac')).toEqual({ kind: 'selectRegion' });
    expect(sheetKey(eight({ ctrlKey: true }), 'pc')).toBeNull();
  });

  it('shows Go to range on a Mac’s Ctrl+G, and nowhere else', () => {
    expect(sheetKey(k('g', { code: 'KeyG', ctrlKey: true }), 'mac')).toEqual({ kind: 'goToRange' });
    expect(sheetKey(k('g', { code: 'KeyG', metaKey: true }), 'mac')).toBeNull();
    expect(sheetKey(k('g', { code: 'KeyG', ctrlKey: true }), 'pc')).toBeNull();
  });
});
