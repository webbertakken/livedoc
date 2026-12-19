// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": in Editing, ⌥ with the arrows moves the bookmark
// focused (up, down, indent, outdent), focus staying on it and its new parent unfolding; the menu offers the four
// moves, dimmed where one has nowhere to go; a drop on another goes before, after or under it; Expand all and Collapse
// all fold every bookmark, in every mode; outside Editing a bookmark neither moves nor drags.
import { act, createEvent, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';
import { pdfBookmarkDropSide } from '@/lib/pdf-document/usePdfBookmarkDrag';
import { shown, titles } from './PdfBookmarksList.testing';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
});
afterEach(() => vi.unstubAllGlobals());

const row = (name: string) => screen.getByRole('treeitem', { name: new RegExp(name) });

/** A drag's carrier as the browser hands it: the kinds set, and the effects. */
const carrier = () => {
  const types: string[] = [];
  return {
    types,
    effectAllowed: '',
    dropEffect: '',
    setData: (kind: string) => types.push(kind),
  };
};

/** A drag over, or a drop on, a row 20 px high, the pointer `y` px down it. */
const dragAt = (
  kind: 'dragOver' | 'drop',
  element: HTMLElement,
  dataTransfer: ReturnType<typeof carrier>,
  y: number,
) => {
  element.getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect;
  const event = createEvent[kind](element, { dataTransfer });
  Object.defineProperty(event, 'clientY', { value: y });
  fireEvent(element, event);
};

describe('moving bookmarks by their keys', () => {
  it('moves the bookmark focused up, focus staying on it', async () => {
    const { doc } = await shown();
    fireEvent.focus(row('Website'));
    fireEvent.keyDown(row('Website'), { key: 'ArrowUp', altKey: true });
    expect(titles()).toEqual(['Website', 'Chapter 1']);
    expect(document.activeElement?.textContent).toBe('Website');
    expect(PdfLiveChanges.bookmarks(doc).get('o:8')).toMatchObject({ parent: null });
  });

  it('indents under the bookmark before, which unfolds, and outdents back', async () => {
    const { doc } = await shown();
    fireEvent.focus(row('Website'));
    fireEvent.keyDown(row('Website'), { key: 'ArrowRight', altKey: true });
    expect(titles()).toEqual(['Chapter 1', 'Section 1.1', 'Website']);
    expect(row('Website').getAttribute('aria-level')).toBe('2');
    expect(PdfLiveChanges.bookmarks(doc).get('o:8')).toMatchObject({ parent: 'o:6' });
    fireEvent.keyDown(row('Website'), { key: 'ArrowLeft', altKey: true });
    expect(titles()).toEqual(['Chapter 1', 'Section 1.1', 'Website']);
    expect(row('Website').getAttribute('aria-level')).toBe('1');
  });

  it('does nothing where the move has nowhere to go, and nothing outside Editing', async () => {
    const { doc } = await shown();
    fireEvent.focus(row('Chapter 1'));
    fireEvent.keyDown(row('Chapter 1'), { key: 'ArrowUp', altKey: true });
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(0);
    const reading = await shown(null);
    const website = screen.getAllByRole('treeitem', { name: /Website/ }).at(-1)!;
    fireEvent.focus(website);
    fireEvent.keyDown(website, { key: 'ArrowUp', altKey: true });
    expect(PdfLiveChanges.bookmarks(reading.doc).size).toBe(0);
    expect(website.getAttribute('draggable')).toBeNull();
  });
});

describe('moving bookmarks by the menu', () => {
  it('dims the moves with nowhere to go, and runs the others', async () => {
    await shown();
    fireEvent.contextMenu(row('Chapter 1'));
    expect(screen.getByRole('menuitem', { name: /Move up/ }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(screen.getByRole('menuitem', { name: /Outdent/ }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /Move down/ }));
    expect(titles()).toEqual(['Website', 'Chapter 1']);
  });
});

describe('dragging a bookmark', () => {
  it('drops on the middle of another, under it, and on its top quarter, before it', async () => {
    const { doc } = await shown();
    const dataTransfer = carrier();
    fireEvent.dragStart(row('Website'), { dataTransfer });
    dragAt('dragOver', row('Chapter 1'), dataTransfer, 10);
    expect(row('Chapter 1').className).toContain('ring-2');
    dragAt('drop', row('Chapter 1'), dataTransfer, 10);
    expect(titles()).toEqual(['Chapter 1', 'Section 1.1', 'Website']);
    expect(PdfLiveChanges.bookmarks(doc).get('o:8')).toMatchObject({ parent: 'o:6' });

    fireEvent.dragStart(row('Website'), { dataTransfer });
    dragAt('dragOver', row('Chapter 1'), dataTransfer, 2);
    expect(document.querySelector('[data-pdf-bookmark-drop="before"]')).not.toBeNull();
    dragAt('drop', row('Chapter 1'), dataTransfer, 2);
    expect(titles()[0]).toBe('Website');
  });

  it('refuses a drop on itself, and one from elsewhere', async () => {
    const { doc } = await shown();
    const dataTransfer = carrier();
    fireEvent.dragStart(row('Chapter 1'), { dataTransfer });
    dragAt('drop', row('Chapter 1'), dataTransfer, 10);
    dragAt('drop', row('Website'), carrier(), 10);
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(0);
  });

  it('takes the top and bottom quarters for before and after', () => {
    expect(pdfBookmarkDropSide(4, 0, 20)).toBe('before');
    expect(pdfBookmarkDropSide(10, 0, 20)).toBe('inside');
    expect(pdfBookmarkDropSide(16, 0, 20)).toBe('after');
  });
});

describe('expanding and collapsing all', () => {
  it('unfolds every bookmark, then folds them, outside Editing too', async () => {
    await shown(null);
    expect(titles()).toEqual(['Chapter 1', 'Website']);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: PDF_BOOKMARK_COPY.expandAll }));
    });
    expect(titles()).toEqual(['Chapter 1', 'Section 1.1', 'Website']);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: PDF_BOOKMARK_COPY.collapseAll }));
    });
    expect(titles()).toEqual(['Chapter 1', 'Website']);
  });
});
