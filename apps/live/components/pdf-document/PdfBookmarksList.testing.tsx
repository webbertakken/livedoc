// What the tests of changing bookmarks share: two pages, the file's outline (Chapter 1 holding Section 1.1, then
// Website), the tab shown over fresh live changes in Editing or not, and the titles of the bookmarks shown.
import { act, render, screen, type RenderResult } from '@testing-library/react';
import type * as Y from 'yjs';
import { vi } from 'vitest';
import {
  PageName,
  PdfLiveChanges,
  type OutlineItem,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { PdfBookmarksList, type PdfBookmarkChanging } from './PdfBookmarksList';

const page = (object: number): PageInfo => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
});
export const PAGES = [3, 4].map(page);
export const ITEMS: OutlineItem[] = [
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

/** The tab over fresh live changes: in Editing with `changing` (each part defaulted), or not with null. */
/** What a test reaches of the tab shown: its live changes, engine, changing, and the render to rerender. */
export type ShownBookmarks = {
  readonly doc: Y.Doc;
  readonly engine: Pick<PdfEngine, 'outline'>;
  readonly full: PdfBookmarkChanging | null;
  readonly rerender: RenderResult['rerender'];
};

export async function shown(
  changing: Partial<PdfBookmarkChanging> | null = {},
): Promise<ShownBookmarks> {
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
  return { doc, engine, full, rerender: view.rerender };
}

/** The titles of the bookmarks shown, in order. */
export const titles = () => screen.getAllByRole('treeitem').map((item) => item.textContent);
