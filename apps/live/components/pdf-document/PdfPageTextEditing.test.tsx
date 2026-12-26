// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_TEXT_BOX_MAX_CHARS,
  type BoxText,
  type TextBox,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { textEditKey } from '@/lib/pdf-document/pdf-text-edit-changes';
import { track } from '@/lib/telemetry';
import { PDF_TEXT_BOX_FULL, PdfPageTextEditing } from './PdfPageTextEditing';
import { box, editsOf, laidOf, MATRIX, press, shown, WORDS } from './PdfPageTextEditing.testing';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const asked = vi.hoisted(() => ({ confirm: vi.fn(async () => true) }));
vi.mock('@/hooks/ui/useConfirm', () => ({ useConfirm: () => asked.confirm }));

// editing-text.md "Typing", "Keyboard and accessibility": a press in a box places a caret, typing changes the box's
// words in the look at the caret, ↑ ↓ Home End follow its lines as drawn, Escape leaves it; a box is a text field to
// assistive technology, named by its first words and its page.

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
  vi.mocked(track).mockClear();
});

describe('a text box in Editing', () => {
  it('is a text field named by its first words and its page; one that can’t be edited is not', async () => {
    const { outline } = await shown([box(3), box(9, false)]);
    expect(outline(3).getAttribute('role')).toBe('textbox');
    expect(outline(3).getAttribute('aria-label')).toBe('aa bb cc, page 3');
    expect(outline(3).getAttribute('tabindex')).toBe('0');
    expect(outline(9).getAttribute('role')).toBeNull();
    expect(outline(9).getAttribute('aria-hidden')).toBe('true');
  });

  it('opens at a press, the caret before the character nearest it', async () => {
    const { view, engine, field, outline } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    expect(engine.layTextBox).toHaveBeenCalledWith({ page: 2, lines: [[3]], text: box(3).runs });
    expect(field.value).toBe(WORDS);
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-label')).toBe('aa bb cc, page 3');
    expect(
      view.container.querySelector('[data-pdf-text-caret]')?.getAttribute('data-pdf-text-caret'),
    ).toBe('2');
    expect(outline(3).getAttribute('data-pdf-text-box-held')).toBe('true');
  });

  it('selects a word at a double press and the box at a triple press', async () => {
    const { view, field, outline } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    await press(outline(3), 131, 702, 2);
    expect([field.selectionStart, field.selectionEnd]).toEqual([3, 5]);
    expect(view.container.querySelectorAll('[data-pdf-text-selection]')).toHaveLength(1);
    await press(outline(3), 131, 702, 3);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 8]);
  });

  it('changes the box’s words in the look at the caret, counted once while it is open', async () => {
    const { field, outline, edits } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    fireEvent.change(field, { target: { value: 'aaX bb cc' } });
    const typed: BoxText = [{ text: 'aaX bb cc', look: 3 }];
    expect(edits.edit).toHaveBeenCalledWith(2, box(3), typed);
    fireEvent.change(field, { target: { value: 'aaXY bb cc' } });
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Typed');
  });

  // editing-text.md "Typing": keys typed while a box opens are kept and land at its caret once it opens.
  it('keeps the keys typed while the box opens, at its caret once it opens', async () => {
    // The store keeps the words typed, as the document's does.
    const texts = new Map<string, BoxText>();
    const store = editsOf({
      texts,
      edit: vi.fn((page: number, typedIn: TextBox, words: BoxText) => {
        texts.set(textEditKey(page, typedIn), words);
      }),
    });
    const { field, outline, edits, engine } = await shown([box(3)], store);
    let answer: (laid: TextBoxLaidOut) => void = () => undefined;
    vi.mocked(engine.layTextBox).mockReturnValueOnce(
      new Promise<TextBoxLaidOut>((resolve) => {
        answer = resolve;
      }),
    );
    await press(outline(3), 121, 702);
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'X' } });
    fireEvent.change(field, { target: { value: 'Y' } });
    expect(edits.edit).not.toHaveBeenCalled();
    await act(async () => answer(laidOf(WORDS)));
    const typed: BoxText = [{ text: 'aaXY bb cc', look: 3 }];
    expect(edits.edit).toHaveBeenCalledExactlyOnceWith(2, box(3), typed);
    expect([field.selectionStart, field.selectionEnd]).toEqual([4, 4]);
    expect(track).toHaveBeenCalledExactlyOnceWith('Pdf', 'Changed', 'Text.Typed');
  });

  // editing-text.md "Together": Escape while the box still opens leaves it once laid out, the keys typed written.
  it('leaves a box at Escape pressed while it opens, writing the keys typed, the box focused', async () => {
    const store = editsOf();
    const { view, field, outline, engine } = await shown([box(3)], store);
    let answer: (laid: TextBoxLaidOut) => void = () => undefined;
    vi.mocked(engine.layTextBox).mockReturnValueOnce(
      new Promise<TextBoxLaidOut>((resolve) => {
        answer = resolve;
      }),
    );
    await press(outline(3), 121, 702);
    fireEvent.change(field, { target: { value: 'X' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    await act(async () => answer(laidOf(WORDS)));
    expect(store.edit).toHaveBeenCalledExactlyOnceWith(2, box(3), [{ text: 'aaX bb cc', look: 3 }]);
    // Written after the keys reach the box.
    expect(vi.mocked(store.settle).mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      vi.mocked(store.edit).mock.invocationCallOrder[0]!,
    );
    expect(view.container.querySelector('[data-pdf-text-caret]')).toBeNull();
    expect(document.activeElement).toBe(outline(3));
  });

  // editing-text.md "Typing": a box is opening until the page shows it open, so no key falls between the two.
  describe('at a key pressed the moment its layout is answered', () => {
    const openingAt = async (key: (field: HTMLTextAreaElement) => void) => {
      const edits = editsOf();
      const { view, field, outline, engine } = await shown([box(3)], edits);
      let answer: (laid: TextBoxLaidOut) => void = () => undefined;
      vi.mocked(engine.layTextBox).mockReturnValueOnce(
        new Promise<TextBoxLaidOut>((resolve) => {
          answer = resolve;
        }),
      );
      await press(outline(3), 121, 702);
      // React has drawn nothing of the answer yet: what it is told in an act shows once the act is over.
      await act(async () => {
        answer(laidOf(WORDS));
        await new Promise((resolve) => setTimeout(resolve, 0));
        key(field);
      });
      return { view, field, outline, edits };
    };

    it('leaves the box at Escape, the box focused', async () => {
      const { view, outline } = await openingAt((field) =>
        fireEvent.keyDown(field, { key: 'Escape' }),
      );
      expect(view.container.querySelector('[data-pdf-text-caret]')).toBeNull();
      expect(document.activeElement).toBe(outline(3));
    });

    it('puts a letter typed in the box', async () => {
      const { edits } = await openingAt((field) =>
        fireEvent.change(field, { target: { value: 'aaX bb cc' } }),
      );
      expect(edits.edit).toHaveBeenCalledExactlyOnceWith(2, box(3), [
        { text: 'aaX bb cc', look: 3 },
      ]);
    });
  });

  it('moves along the box’s own lines with ↑ ↓ Home End', async () => {
    const { field, outline } = await shown([box(3)]);
    await press(outline(3), 111, 702);
    expect(field.selectionStart).toBe(1);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(field.selectionStart).toBe(7);
    fireEvent.keyDown(field, { key: 'Home', shiftKey: true });
    expect([field.selectionStart, field.selectionEnd, field.selectionDirection]).toEqual([
      6,
      7,
      'backward',
    ]);
    fireEvent.keyDown(field, { key: 'End' });
    expect([field.selectionStart, field.selectionEnd]).toEqual([8, 8]);
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(field.selectionStart).toBe(2);
  });

  // editing-text.md "Together": the words typed are written as the caret leaves the box.
  it('opens at Enter with the caret at its end, and leaves at Escape, the box focused again', async () => {
    const edits = editsOf();
    const { view, field, outline } = await shown([box(3)], edits);
    outline(3).focus();
    await act(async () => {
      fireEvent.keyDown(outline(3), { key: 'Enter' });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect([field.selectionStart, field.selectionEnd]).toEqual([8, 8]);
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(view.container.querySelector('[data-pdf-text-caret]')).toBeNull();
    expect(document.activeElement).toBe(outline(3));
    expect(edits.settle).toHaveBeenCalled();
  });

  it('outlines a box typed in where its lines now lie, and opens it with its words as typed', async () => {
    const typed = 'aa bb cc dd ee';
    const laid = laidOf(typed);
    const edits = editsOf({
      laid: new Map([['2:3', laid]]),
      texts: new Map([['2:3', [{ text: typed, look: 3 }]]]),
    });
    const { engine, field, outline } = await shown([box(3)], edits);
    // Three lines now: its foot two leadings lower than it was read.
    expect(outline(3).getAttribute('points')).toContain(`${792 - (676 - 2 - 2)}`);
    await press(outline(3), 101, 678);
    expect(engine.layTextBox).not.toHaveBeenCalled();
    expect(field.value).toBe(typed);
  });

  it('says a box is full at its limit', async () => {
    const long = 'a'.repeat(PDF_TEXT_BOX_MAX_CHARS);
    const edits = editsOf({ texts: new Map([['2:3', [{ text: long, look: 3 }]]]) });
    const { field, outline } = await shown([box(3)], edits);
    await press(outline(3), 101, 702);
    expect(field.getAttribute('aria-description')).toBe(PDF_TEXT_BOX_FULL);
    expect(field.maxLength).toBe(PDF_TEXT_BOX_MAX_CHARS);
  });

  it('logs a box that is no longer there, and opens nothing', async () => {
    const { view, outline } = await shown([box(3)], editsOf(), null as unknown as TextBoxLaidOut);
    await press(outline(3), 101, 702);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-edit-failed page=3 reason=gone');
    expect(view.container.querySelector('[data-pdf-text-caret]')).toBeNull();
  });

  it('shows nothing outside Editing', () => {
    const view = render(
      <PdfPageTextEditing
        engine={{ pageTextBoxes: vi.fn(), layTextBox: vi.fn() }}
        index={0}
        drawn
        editing={false}
        edits={editsOf()}
        matrix={MATRIX}
        width={612}
        height={792}
        gap={24}
      />,
    );
    expect(view.container.innerHTML).toBe('');
  });
});

// editing-text.md "Formatting": the caret's box told to the toolbar; kept open while the chrome has focus, left by a
// press anywhere else.
describe('a text box as formats reach it', () => {
  it('tells the caret store its box and selection, and lets go as it closes', async () => {
    const { field, outline, edits } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    expect(edits.caret.get()).toMatchObject({ page: 2, start: 2, end: 2 });
    expect(edits.caret.get()!.box.fragments).toEqual([3]);
    act(() => field.blur());
    expect(edits.caret.get()).toBeNull();
  });

  it('stays open while focus is in the toolbar, its field focused again on asking, and leaves at a press outside', async () => {
    const toolbar = document.createElement('div');
    toolbar.setAttribute('role', 'toolbar');
    const button = document.createElement('button');
    toolbar.append(button);
    document.body.append(toolbar);
    const { view, field, outline, edits } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    act(() => button.focus());
    expect(edits.settle).toHaveBeenCalled();
    expect(edits.caret.get()).not.toBeNull();
    act(() => edits.caret.refocus());
    expect(document.activeElement).toBe(field);
    act(() => button.focus());
    // A press on the toolbar keeps the box; one on the page's ground leaves it.
    act(() => {
      fireEvent.pointerDown(button);
    });
    expect(edits.caret.get()).not.toBeNull();
    act(() => {
      fireEvent.pointerDown(document.body);
    });
    expect(edits.caret.get()).toBeNull();
    expect(view.container.querySelector('[data-pdf-text-caret]')).toBeNull();
    toolbar.remove();
  });
});

// editing-text.md "Missing glyphs": a box holding Type 3 text is replaced only when asked first; Replace sets all of
// it in the person's Default font and opens it, Cancel leaves it closed and as written; a box changed is not asked.
describe('a text box holding Type 3 text', () => {
  const drawn: TextBoxLaidOut = { ...laidOf(WORDS), drawings: true };

  it('asks first, and Cancel leaves it closed and as written', async () => {
    asked.confirm.mockResolvedValueOnce(false);
    const { outline, edits, field } = await shown([box(3)], editsOf(), drawn);
    await press(outline(3), 121, 702);
    expect(asked.confirm).toHaveBeenCalledWith({
      title: "Replace this text's font?",
      message:
        "Its font draws each letter as a picture, so it can't be typed in. Replacing sets this text in Arimo; the rest of the page stays as it is.",
      confirmLabel: 'Replace',
      cancelLabel: 'Cancel',
    });
    expect(edits.edit).not.toHaveBeenCalled();
    expect(edits.caret.get()).toBeNull();
    expect(field.value).toBe('');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-replace page=3 answer=cancel');
  });

  it('sets all of it in the Default font on Replace, and opens it', async () => {
    asked.confirm.mockResolvedValueOnce(true);
    const { outline, edits, field } = await shown([box(3)], editsOf(), drawn);
    await press(outline(3), 121, 702);
    expect(edits.edit).toHaveBeenCalledWith(2, box(3), [
      { text: WORDS, look: 3, format: { font: 'Arimo' } },
    ]);
    expect(field.value).toBe(WORDS);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-replace page=3 answer=replace');
  });

  it('does not ask again of a box already changed', async () => {
    asked.confirm.mockClear();
    const edits = editsOf({ texts: new Map([[textEditKey(2, box(3)), box(3).runs]]) });
    const { outline, field } = await shown([box(3)], edits, drawn);
    await press(outline(3), 121, 702);
    expect(asked.confirm).not.toHaveBeenCalled();
    expect(field.value).toBe(WORDS);
  });
});
