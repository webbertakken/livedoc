// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoxText, TextBox } from '@livedoc/pdf-documents';
import { textEditKey } from '@/lib/pdf-document/pdf-text-edit-changes';
import { box, editsOf, press, shown } from './PdfPageTextEditing.testing';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/hooks/ui/useConfirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

// editing-text.md "Lists": in a list item Enter continues the list, ⇥ and ⇧⇥ indent and outdent, each one edit of the
// box with the caret placed after it; elsewhere ⇥ leaves the box. "Typing": Spelling, in the language the file gives.

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 612,
    height: 792,
  } as DOMRect);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const listed = (words: string, lang?: string): TextBox => ({
  ...box(3),
  text: words,
  runs: [{ text: words, look: 3 }],
  ...(lang ? { lang } : {}),
});

/** The box open with the caret at `at`; its edits kept as the document keeps them. */
async function openAt(words: string, at: number) {
  const texts = new Map<string, BoxText>();
  const edits = editsOf({
    texts,
    edit: vi.fn((page: number, typedIn: TextBox, next: BoxText) => {
      texts.set(textEditKey(page, typedIn), next);
    }),
  });
  const view = await shown([listed(words)], edits);
  await press(view.outline(3), 121, 702);
  view.field.setSelectionRange(at, at);
  return view;
}

describe('a list in a text box', () => {
  it('continues at Enter: the next marker, the caret after it, logged', async () => {
    const { field, edits } = await openAt('1. aa\n2. bb', 5);
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    expect(edits.edit).toHaveBeenCalledWith(2, listed('1. aa\n2. bb'), [
      { text: '1. aa\n2. \n3. bb', look: 3 },
    ]);
    expect(field.value).toBe('1. aa\n2. \n3. bb');
    expect([field.selectionStart, field.selectionEnd]).toEqual([9, 9]);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-list page=3 change=continued');
  });

  it('indents at ⇥ and outdents at ⇧⇥, the caret kept on its words', async () => {
    const { field, edits } = await openAt('• aa\n• bb', 8);
    expect(fireEvent.keyDown(field, { key: 'Tab' })).toBe(false);
    expect(field.value).toBe('• aa\n\t• bb');
    expect(field.selectionStart).toBe(9);
    fireEvent.keyDown(field, { key: 'Tab', shiftKey: true });
    expect(field.value).toBe('• aa\n• bb');
    expect(edits.edit).toHaveBeenCalledTimes(2);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-list page=3 change=outdented');
  });

  it('leaves Enter and ⇥ to the field outside a list item, and while an input method composes', async () => {
    const { field, edits } = await openAt('plain words', 5);
    expect(fireEvent.keyDown(field, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true);
    const item = await openAt('• aa', 4);
    expect(fireEvent.keyDown(item.field, { key: 'Enter', isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(item.field, { key: 'Enter', shiftKey: true })).toBe(true);
    expect(edits.edit).not.toHaveBeenCalled();
    expect(item.edits.edit).not.toHaveBeenCalled();
  });

  it('takes the words and the caret a format put in the box, as Format > List does', async () => {
    const { field, edits } = await openAt('aa', 1);
    act(() => {
      edits.edit(2, listed('aa'), [{ text: '• aa', look: 3 }]);
      edits.caret.refocus({ value: '• aa', start: 3, end: 3 });
    });
    expect(field.value).toBe('• aa');
    expect([field.selectionStart, field.selectionEnd]).toEqual([3, 3]);
    expect(document.activeElement).toBe(field);
  });
});

describe('a text box’s spelling', () => {
  it('is checked in the language the file gives its words, else the file’s own, else the person’s', async () => {
    const own = await shown([listed('Guten Tag', 'de-DE')], editsOf(), undefined, [], 'en-GB');
    await press(own.outline(3), 121, 702);
    expect(own.field.getAttribute('lang')).toBe('de-DE');
    expect(own.field.getAttribute('spellcheck')).toBe('true');
    own.view.unmount();
    const file = await shown([listed('Good day')], editsOf(), undefined, [], 'en-GB');
    await press(file.outline(3), 121, 702);
    expect(file.field.getAttribute('lang')).toBe('en-GB');
    file.view.unmount();
    const none = await shown([listed('Good day')]);
    await press(none.outline(3), 121, 702);
    expect(none.field.hasAttribute('lang')).toBe(false);
  });
});
