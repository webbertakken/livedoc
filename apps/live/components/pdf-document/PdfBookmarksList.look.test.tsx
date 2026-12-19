// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": Look… opens "Bookmark look" with the bookmark's
// own look ticked; Apply writes only what changed, one step; Cancel writes nothing; a bold title shows bold, an italic
// one italic, and a colour as a dot named by its colour word, in every mode.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfChange, PdfChangeset, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';
import { shown } from './PdfBookmarksList.testing';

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

const openLook = (name: string) => {
  fireEvent.contextMenu(row(name));
  fireEvent.click(screen.getByRole('menuitem', { name: /Look/ }));
  return screen.getByRole('dialog', { name: PDF_BOOKMARK_COPY.lookTitle });
};

describe('a bookmark’s look', () => {
  it('applies bold and italic as one change, writing only what changed', async () => {
    const { doc } = await shown();
    const dialog = openLook('Chapter 1');
    const bold = within(dialog).getByRole<HTMLInputElement>('checkbox', {
      name: PDF_BOOKMARK_COPY.bold,
    });
    expect(bold.checked).toBe(false);
    fireEvent.click(bold);
    fireEvent.click(within(dialog).getByRole('checkbox', { name: PDF_BOOKMARK_COPY.italic }));
    act(() => {
      fireEvent.click(within(dialog).getByRole('button', { name: PDF_BOOKMARK_COPY.apply }));
    });
    expect(PdfLiveChanges.bookmarks(doc).get('o:6')).toEqual({ bold: true, italic: true });
    const title = within(row('Chapter 1')).getByText('Chapter 1');
    expect(title.className).toContain('font-semibold');
    expect(title.className).toContain('italic');
  });

  it('writes nothing on Cancel, nor where nothing changed', async () => {
    const { doc } = await shown();
    let dialog = openLook('Website');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: PDF_BOOKMARK_COPY.bold }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    dialog = openLook('Website');
    expect(
      within(dialog).getByRole<HTMLInputElement>('checkbox', { name: PDF_BOOKMARK_COPY.bold })
        .checked,
    ).toBe(false);
    act(() => {
      fireEvent.click(within(dialog).getByRole('button', { name: PDF_BOOKMARK_COPY.apply }));
    });
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(0);
  });

  it('shows a colour as a dot named by its word, outside Editing too', async () => {
    const { doc } = await shown(null);
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.bookmark('o:8', false, { colour: '#1e90ff' })]);
    });
    const dot = within(row('Website')).getByRole('img');
    expect(dot.getAttribute('aria-label')).toBe('Colour: #1e90ff');
    expect(dot.getAttribute('data-pdf-bookmark-colour')).toBe('#1e90ff');
  });
});
