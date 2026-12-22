// docs/specs/035-pdf-documents/keyboard-shortcuts.md "Rules": Settings > Keyboard off, no key of one character with
// neither ⌘, ⌃ nor ⌥ held fires, ⇧ or not; Space, the page keys, Escape, Delete and every ⌘ key still work.
import { describe, expect, it } from 'vitest';
import { isSingleKey } from './pdf-shortcuts';

const key = (
  name: string,
  held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey', boolean>> = {},
) => ({
  key: name,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...held,
});

describe('isSingleKey', () => {
  it('is a letter, a digit or a sign, ⇧ or not', () => {
    for (const name of ['h', 'Z', 'Y', '1', '+', '?']) expect(isSingleKey(key(name))).toBe(true);
  });

  it('is never a key with ⌘, ⌃ or ⌥ held', () => {
    expect(isSingleKey(key('c', { metaKey: true }))).toBe(false);
    expect(isSingleKey(key('c', { ctrlKey: true }))).toBe(false);
    expect(isSingleKey(key('c', { altKey: true }))).toBe(false);
  });

  it('is never Space or a named key', () => {
    for (const name of [' ', 'Escape', 'Delete', 'ArrowDown', 'PageDown', 'Home', 'Enter', 'Tab'])
      expect(isSingleKey(key(name))).toBe(false);
  });
});
