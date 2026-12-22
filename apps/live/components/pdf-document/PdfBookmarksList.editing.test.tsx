// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": in Editing, Add bookmark puts one last under the
// bookmark focused and opens it to rename; F2 renames, Escape keeps the title; Delete takes a bookmark at once, or asks
// first where bookmarks are under it; the menu offers Set destination and Set web address… to one going to a place or
// an address, an address read as a link's and a refused one said; Insert > Bookmark
// adds through the tab; another person's change shows at once; outside Editing nothing is offered.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfChange, PdfChangeset, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';
import { pdfBookmarkTitle } from '@/lib/pdf-document/usePdfBookmarkEditing';
import { PdfBookmarksList } from './PdfBookmarksList';
import { PAGES, shown, titles } from './PdfBookmarksList.testing';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('changing bookmarks', () => {
  it('titles a new bookmark by the selection’s first line, else the page', () => {
    expect(pdfBookmarkTitle('\n  Terms of use \nmore', 'Page 2')).toBe('Terms of use');
    expect(pdfBookmarkTitle('', 'Page 2')).toBe('Page 2');
  });

  it('adds one last under the bookmark focused, opened to rename, leading to the view', async () => {
    const { doc } = await shown();
    fireEvent.focus(screen.getByRole('treeitem', { name: /Chapter 1/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: PDF_BOOKMARK_COPY.add }));
    });
    const field = screen.getByRole('textbox', { name: PDF_BOOKMARK_COPY.title });
    expect((field as HTMLInputElement).value).toBe('Page 2');
    fireEvent.change(field, { target: { value: 'Terms' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(titles()).toEqual(['Chapter 1', 'Section 1.1', 'Terms', 'Website']);
    const [, added] = [...PdfLiveChanges.bookmarks(doc)][0]!;
    expect(added).toMatchObject({
      title: 'Terms',
      parent: 'o:6',
      to: { page: PAGES[1]!.name, top: 700, zoom: 1.5 },
    });
  });

  it('renames with F2, and keeps the title on Escape or an empty one', async () => {
    const { doc } = await shown();
    const chapter = screen.getByRole('treeitem', { name: /Chapter 1/ });
    fireEvent.focus(chapter);
    fireEvent.keyDown(chapter, { key: 'F2' });
    let field = screen.getByRole('textbox', { name: PDF_BOOKMARK_COPY.title });
    fireEvent.change(field, { target: { value: 'Ignored' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(0);
    fireEvent.keyDown(screen.getByRole('treeitem', { name: /Chapter 1/ }), { key: 'F2' });
    field = screen.getByRole('textbox', { name: PDF_BOOKMARK_COPY.title });
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.blur(field);
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(0);
    fireEvent.keyDown(screen.getByRole('treeitem', { name: /Chapter 1/ }), { key: 'F2' });
    field = screen.getByRole('textbox', { name: PDF_BOOKMARK_COPY.title });
    fireEvent.change(field, { target: { value: 'Introduction' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(titles()[0]).toBe('Introduction');
  });

  it('asks before deleting one with bookmarks under it, and deletes a leaf at once', async () => {
    const { doc } = await shown();
    const website = screen.getByRole('treeitem', { name: /Website/ });
    fireEvent.focus(website);
    fireEvent.keyDown(website, { key: 'Delete' });
    expect(titles()).toEqual(['Chapter 1']);
    const chapter = screen.getByRole('treeitem', { name: /Chapter 1/ });
    fireEvent.focus(chapter);
    fireEvent.keyDown(chapter, { key: 'Delete' });
    const dialog = screen.getByRole('dialog', { name: PDF_BOOKMARK_COPY.deleteTitle });
    expect(dialog.textContent).toContain('Delete “Chapter 1” and the bookmark under it?');
    fireEvent.click(within(dialog).getByRole('button', { name: PDF_BOOKMARK_COPY.delete }));
    expect(PdfLiveChanges.bookmarks(doc).get('o:6')).toEqual({ deleted: true });
    expect(screen.queryAllByRole('treeitem')).toHaveLength(0);
  });

  it('leads a bookmark to the view with Set destination, and says where it leads', async () => {
    const { doc, full } = await shown();
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Chapter 1/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Set destination' }));
    });
    expect(PdfLiveChanges.bookmarks(doc).get('o:6')?.to).toEqual({
      page: PAGES[1]!.name,
      top: 700,
      zoom: 1.5,
    });
    expect(full!.onSaid).toHaveBeenCalledWith('Bookmark set to page 2.');
  });

  it('leads a bookmark to an address with Set web address…, a refused one said, its own shown first', async () => {
    const { doc, full } = await shown();
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Website/ }));
    expect(screen.getByRole('menuitem', { name: 'Set destination' })).toBeDefined();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set web address…' }));
    const dialog = screen.getByRole('dialog', { name: PDF_BOOKMARK_COPY.addressTitle });
    const field = within(dialog).getByRole('textbox', { name: PDF_BOOKMARK_COPY.address });
    expect((field as HTMLInputElement).value).toBe('https://a.b');
    fireEvent.change(field, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(within(dialog).getByRole('button', { name: PDF_BOOKMARK_COPY.apply }));
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'Links can go to web addresses (http, https) and email addresses.',
    );
    expect(PdfLiveChanges.bookmarks(doc).get('o:8')).toBeUndefined();
    fireEvent.change(field, { target: { value: 'example.com/terms' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(PdfLiveChanges.bookmarks(doc).get('o:8')?.to).toEqual({
      address: 'https://example.com/terms',
    });
    expect(full!.onSaid).toHaveBeenCalledWith('Bookmark set to https://example.com/terms.');
    expect(screen.queryByRole('dialog', { name: PDF_BOOKMARK_COPY.addressTitle })).toBeNull();
    // A bookmark leading to a page starts from an empty field.
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Chapter 1/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set web address…' }));
    expect(
      (screen.getByRole('textbox', { name: PDF_BOOKMARK_COPY.address }) as HTMLInputElement).value,
    ).toBe('');
  });

  it('adds one when Insert > Bookmark asks', async () => {
    const { doc, rerender, engine, full } = await shown();
    await act(async () => {
      rerender(
        <PdfBookmarksList
          engine={engine}
          pages={PAGES}
          page={0}
          doc={doc}
          changing={{ ...full!, addAsked: 1 }}
          onFollow={vi.fn()}
        />,
      );
    });
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(1);
  });

  it('shows another person’s change at once, and offers nothing outside Editing', async () => {
    const { doc } = await shown(null);
    expect(screen.queryByRole('button', { name: PDF_BOOKMARK_COPY.add })).toBeNull();
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.bookmark('o:8', false, { title: 'Site' })]);
    });
    expect(titles()).toEqual(['Chapter 1', 'Site']);
    fireEvent.keyDown(screen.getByRole('treeitem', { name: /Site/ }), { key: 'Delete' });
    expect(titles()).toEqual(['Chapter 1', 'Site']);
  });
});
