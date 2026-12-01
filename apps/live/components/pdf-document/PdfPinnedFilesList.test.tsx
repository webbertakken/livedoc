// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Embedded files": the panel lists each Pinned file with its page and
// Save; marks.md "Making a mark": saved by its key, a file that runs carrying the warning; "Errors": a save that fails.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Mark, PageName, type PageInfo } from '@livedoc/pdf-documents';
import type { PdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import { PINNED_FILE_COPY } from '@/lib/pdf-document/pdf-pinned-file';
import { PdfStampPicturesContext } from '@/lib/pdf-document/pdf-stamp-pictures';
import { EMBEDDED_COPY } from './PdfEmbeddedFilesPanel';
import { PdfPinnedFilesList, pinnedFilesOf } from './PdfPinnedFilesList';

vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));

const PAGES: PageInfo[] = [PageName.ofObject(3), PageName.ofObject(7)].map((name) => ({
  name,
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));
const pinned = (id: string, page: PageName, name: string) =>
  Mark.pinned({
    id,
    page,
    rect: [0, 0, 20, 20],
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
    file: { key: 'b'.repeat(64) as BlobKey, name, size: 2048, type: 'text/plain' },
  })!;
const note = Mark.note({
  id: 'n',
  page: PAGES[0]!.name,
  rect: [0, 0, 20, 20],
  colour: '#fdf1a9',
  opacity: 1,
  author: 'Ada',
  createdAt: 1,
})!;
const store = (marks: readonly Mark[]): PdfMarksStore => {
  const byPage = new Map(
    PAGES.map((page) => [page.name, marks.filter((m) => m.page === page.name)]),
  );
  return { get: () => byPage, subscribe: () => () => {} };
};

afterEach(() => vi.clearAllMocks());

describe('pinnedFilesOf', () => {
  it('lists the Pinned files alone, in page order, with their pages', () => {
    const marks = store([
      pinned('b', PAGES[1]!.name, 'b.txt'),
      note,
      pinned('a', PAGES[0]!.name, 'a.txt'),
    ]);
    expect(pinnedFilesOf(marks.get(), PAGES).map(({ mark, page }) => [mark.id, page])).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });
});

describe('PdfPinnedFilesList', () => {
  const list = (marks: readonly Mark[], read = vi.fn(() => Promise.resolve(new Uint8Array(4)))) => {
    render(
      <PdfStampPicturesContext.Provider value={read}>
        <PdfPinnedFilesList marks={store(marks)} pages={PAGES} />
      </PdfStampPicturesContext.Provider>,
    );
    return read;
  };

  it('shows each with its size, type and page, and saves it by its key', async () => {
    const read = list([pinned('a', PAGES[1]!.name, 'terms.txt')]);
    expect(screen.getByText('2 kB · text/plain · Pinned on page 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save terms.txt' }));
    await waitFor(() => expect(read).toHaveBeenCalledWith('b'.repeat(64)));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('warns of a file that runs, and says so where it could not be saved', async () => {
    list(
      [pinned('a', PAGES[0]!.name, 'setup.exe')],
      vi.fn(() => Promise.reject(new Error('gone'))),
    );
    expect(screen.getByText(EMBEDDED_COPY.runs)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save setup.exe' }));
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      PINNED_FILE_COPY.not_saved,
    );
  });

  it('shows nothing where no mark is a Pinned file', () => {
    const { container } = render(<PdfPinnedFilesList marks={store([note])} pages={PAGES} />);
    expect(container.innerHTML).toBe('');
  });
});
