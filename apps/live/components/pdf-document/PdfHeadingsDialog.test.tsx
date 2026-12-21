// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Making bookmarks from headings": Insert > Bookmarks from headings
// reads the headings, says where they came from, lists each ticked with its page; Make bookmarks adds those ticked,
// nested by level, after the bookmarks there are, in one step, and shows the Outline; none found offers only Close;
// a read that fails says so; outside Editing it is not offered.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  Bookmarks,
  PageName,
  PdfLiveChanges,
  type HeadingsRead,
  type OutlineItem,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { INSERT_BOOKMARKS_FROM_HEADINGS } from '@/lib/pdf-document/pdf-menus';
import { usePdfBookmarksFromHeadings } from '@/lib/pdf-document/usePdfBookmarksFromHeadings';
import { PDF_HEADINGS_COPY, PdfHeadingsDialog } from './PdfHeadingsDialog';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const PAGES: PageInfo[] = [3, 4].map((object) => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));
const FILE: OutlineItem[] = [{ id: 'o:9', title: 'Cover', depth: 0, target: null }];
const FOUND: HeadingsRead = {
  source: 'sizes',
  headings: [
    { page: 0, title: 'Introduction', level: 1, top: 740 },
    { page: 0, title: 'Background', level: 2, top: 600 },
    { page: 1, title: 'Not a heading', level: 2, top: 500 },
    { page: 1, title: 'Method', level: 1, top: 740 },
  ],
  cut: false,
};

function Harness({
  headings,
  editing = true,
  doc,
  revealOutline,
}: {
  headings: () => Promise<HeadingsRead>;
  editing?: boolean;
  doc: ReturnType<typeof PdfLiveChanges.load>;
  revealOutline: () => void;
}) {
  const made = usePdfBookmarksFromHeadings({
    ready: {
      engine: { headings, outline: async () => ({ items: FILE, cut: false }) },
      pages: PAGES,
      binding: { doc },
      undo: { step: <Made,>(_place: unknown, run: () => Made) => run() },
    },
    editing,
    revealOutline,
  });
  return (
    <>
      <button
        type="button"
        disabled={!made.actions[INSERT_BOOKMARKS_FROM_HEADINGS]}
        onClick={() => made.actions[INSERT_BOOKMARKS_FROM_HEADINGS]?.run()}
      >
        Insert
      </button>
      <PdfHeadingsDialog headings={made} pages={PAGES} />
    </>
  );
}

async function opened(headings: () => Promise<HeadingsRead>, editing = true) {
  const doc = PdfLiveChanges.load();
  const revealOutline = vi.fn();
  render(<Harness headings={headings} editing={editing} doc={doc} revealOutline={revealOutline} />);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
  });
  return { doc, revealOutline };
}

describe('bookmarks from headings', () => {
  it('lists every heading ticked, and makes those left ticked, nested, after the bookmarks there are', async () => {
    const { doc, revealOutline } = await opened(async () => FOUND);
    const dialog = screen.getByRole('dialog', { name: PDF_HEADINGS_COPY.title });
    expect(dialog.textContent).toContain(PDF_HEADINGS_COPY.fromSizes);
    expect(within(dialog).getByRole('checkbox', { name: /Method.*Page 2/ })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Not a heading/ }));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: PDF_HEADINGS_COPY.make }));
    });
    const shown = Bookmarks.shown(FILE, PdfLiveChanges.bookmarks(doc));
    expect(shown.map(({ title, depth }) => [title, depth])).toEqual([
      ['Cover', 0],
      ['Introduction', 0],
      ['Background', 1],
      ['Method', 0],
    ]);
    expect(revealOutline).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so where none is found, offering no Make bookmarks', async () => {
    await opened(async () => ({ source: 'none', headings: [], cut: false }));
    expect(screen.getByText(PDF_HEADINGS_COPY.none)).toBeTruthy();
    expect(screen.queryByRole('button', { name: PDF_HEADINGS_COPY.make })).toBeNull();
  });

  it('says so where the headings cannot be read', async () => {
    await opened(async () => Promise.reject(new Error('gone')));
    expect(screen.getByRole('alert').textContent).toBe(PDF_HEADINGS_COPY.failed);
  });

  it('dims Make bookmarks with none ticked', async () => {
    await opened(async () => ({ ...FOUND, headings: FOUND.headings.slice(0, 1) }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Introduction/ }));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: PDF_HEADINGS_COPY.make }).disabled,
    ).toBe(true);
  });

  it('is not offered outside Editing', () => {
    const doc = PdfLiveChanges.load();
    render(
      <Harness headings={async () => FOUND} editing={false} doc={doc} revealOutline={vi.fn()} />,
    );
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Insert' }).disabled).toBe(true);
  });
});
