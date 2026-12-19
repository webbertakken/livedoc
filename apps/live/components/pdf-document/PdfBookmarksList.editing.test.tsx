// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": in Editing, Add bookmark puts one last under the
// bookmark focused and opens it to rename; F2 renames, Escape keeps the title; Delete takes a bookmark at once, or asks
// first where bookmarks are under it; the menu offers Set destination only to one going to a place; Insert > Bookmark
// adds through the tab; another person's change shows at once; outside Editing nothing is offered.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type OutlineItem,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';
import { pdfBookmarkTitle } from '@/lib/pdf-document/usePdfBookmarkEditing';
import { PdfBookmarksList, type PdfBookmarkChanging } from './PdfBookmarksList';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const page = (object: number): PageInfo => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
});
const PAGES = [3, 4].map(page);
const ITEMS: OutlineItem[] = [
  {
    id: 'o:6',
    title: 'Chapter 1',
    depth: 0,
    target: { kind: 'place', page: PAGES[0]!.name, x: null, y: null },
  },
  {
    id: 'o:7',
    title: 'Section 1.1',
    depth: 1,
    target: { kind: 'place', page: PAGES[1]!.name, x: null, y: null },
  },
  { id: 'o:8', title: 'Website', depth: 0, target: { kind: 'address', address: 'https://a.b' } },
];

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
});
afterEach(() => vi.unstubAllGlobals());

async function shown(changing: Partial<PdfBookmarkChanging> | null = {}) {
  const doc = PdfLiveChanges.load();
  const engine = { outline: async () => ({ items: ITEMS, cut: false }) };
  const full: PdfBookmarkChanging | null = changing
    ? {
        undo: null,
        spotInView: async () => ({
          page: PAGES[1]!.name,
          pageTitle: 'Page 2',
          top: 700,
          zoom: 1.5,
        }),
        selectedText: () => '',
        addAsked: 0,
        onSaid: vi.fn(),
        ...changing,
      }
    : null;
  const view = render(
    <PdfBookmarksList
      engine={engine}
      pages={PAGES}
      page={0}
      doc={doc}
      changing={full}
      onFollow={vi.fn()}
    />,
  );
  await act(async () => {});
  return { doc, engine, full, ...view };
}

const titles = () => screen.getAllByRole('treeitem').map((item) => item.textContent);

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

  it('offers Set destination only to a bookmark going to a place, and says where it leads', async () => {
    const { doc, full } = await shown();
    const website = screen.getByRole('treeitem', { name: /Website/ });
    fireEvent.contextMenu(website);
    expect(screen.queryByRole('menuitem', { name: 'Set destination' })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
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
