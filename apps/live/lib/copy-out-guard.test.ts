// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isCopyOutKey, isOwnField } from './copy-out-guard';

// docs/specs/013-workspace/copy-out.md "Hide, never dead-end": ⌘P and ⌘S are held; a field of one's own still copies.
describe('copy out guard', () => {
  const key = (k: string, mods: Partial<KeyboardEvent> = {}) =>
    ({ key: k, metaKey: false, ctrlKey: false, altKey: false, ...mods }) as KeyboardEvent;

  it('holds print and save, with Cmd or Ctrl, and nothing else', () => {
    expect(isCopyOutKey(key('p', { metaKey: true }))).toBe(true);
    expect(isCopyOutKey(key('P', { ctrlKey: true }))).toBe(true);
    expect(isCopyOutKey(key('s', { ctrlKey: true }))).toBe(true);
    expect(isCopyOutKey(key('p'))).toBe(false);
    expect(isCopyOutKey(key('p', { ctrlKey: true, altKey: true }))).toBe(false);
    expect(isCopyOutKey(key('c', { ctrlKey: true }))).toBe(false);
  });

  it('tells a field of the person own from the document', () => {
    expect(isOwnField(document.createElement('input'))).toBe(true);
    expect(isOwnField(document.createElement('textarea'))).toBe(true);
    expect(isOwnField(document.createElement('div'))).toBe(false);
    expect(isOwnField(null)).toBe(false);
  });
});
