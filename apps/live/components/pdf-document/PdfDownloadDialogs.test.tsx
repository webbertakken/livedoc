// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "PDF, pages", "Pages as pictures": PDF, pages… asks which pages,
// opening on a range, with Include recognised text where pages hold recognised words; Pages as pictures… asks which
// pages, PNG or JPEG and the resolution, 150 dpi as it opens; a range or a resolution that is none says so and
// downloads nothing.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfDownloads } from '@/lib/pdf-document/usePdfDownloads';
import { PdfDownloadDialogs } from './PdfDownloadDialogs';
import { DOWNLOAD_PAGES_TITLE } from './PdfDownloadPagesDialog';
import { DOWNLOAD_PICTURES_TITLE, PICTURE_DPI_PROBLEM } from './PdfDownloadPicturesDialog';

const LABELS = [null, null, null, null, null];

function dialogs(open: 'pages' | 'pictures', recognisedOffered = false) {
  const pages = {
    open: open === 'pages',
    recognisedOffered,
    onClose: vi.fn(),
    onDownload: vi.fn(),
  };
  const pictures = { open: open === 'pictures', onClose: vi.fn(), onDownload: vi.fn() };
  const downloads = {
    actions: {},
    download: vi.fn(),
    recognised: { asking: null, download: vi.fn(), answer: vi.fn(), cancel: vi.fn() },
    pages,
    pictures,
  } satisfies PdfDownloads;
  render(<PdfDownloadDialogs downloads={downloads} current={2} labels={LABELS} />);
  const download = () => fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  return { pages, pictures, download };
}

describe('PDF, pages…', () => {
  it('opens on a range and downloads the pages typed', () => {
    const { pages, download } = dialogs('pages');
    expect(screen.getByRole('dialog', { name: DOWNLOAD_PAGES_TITLE })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Pages' })).toHaveProperty('checked', true);
    fireEvent.change(screen.getByRole('textbox', { name: 'Pages to download' }), {
      target: { value: '2-3, 5' },
    });
    download();
    expect(pages.onDownload).toHaveBeenCalledWith([1, 2, 4], false);
  });

  it('says a range that is none, and downloads nothing', () => {
    const { pages, download } = dialogs('pages');
    fireEvent.change(screen.getByRole('textbox', { name: 'Pages to download' }), {
      target: { value: '9' },
    });
    download();
    expect(screen.getByRole('alert').textContent).toBe('Pages like 1-3, 8, from 1 to 5.');
    expect(pages.onDownload).not.toHaveBeenCalled();
  });

  it('offers Include recognised text, unticked, only where pages hold recognised words', () => {
    const { pages, download } = dialogs('pages', true);
    const include = screen.getByRole('checkbox', { name: 'Include recognised text' });
    expect(include).toHaveProperty('checked', false);
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    fireEvent.click(include);
    download();
    expect(pages.onDownload).toHaveBeenCalledWith(null, true);
  });

  it('asks nothing of recognised words where none is held', () => {
    dialogs('pages');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('Pages as pictures…', () => {
  it('downloads every page as PNG at 150 dpi unless told otherwise', () => {
    const { pictures, download } = dialogs('pictures');
    expect(screen.getByRole('dialog', { name: DOWNLOAD_PICTURES_TITLE })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: 'Resolution' })).toHaveProperty('value', '150');
    download();
    expect(pictures.onDownload).toHaveBeenCalledWith({ pages: null, format: 'png', dpi: 150 });
  });

  it('downloads the current page as JPEG at the resolution typed', () => {
    const { pictures, download } = dialogs('pictures');
    fireEvent.click(screen.getByRole('radio', { name: 'Current page' }));
    fireEvent.click(screen.getByRole('radio', { name: 'JPEG' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Resolution' }), {
      target: { value: '300' },
    });
    download();
    expect(pictures.onDownload).toHaveBeenCalledWith({ pages: [2], format: 'jpeg', dpi: 300 });
  });

  it('says a resolution outside 72 to 600, and downloads nothing until it is one', () => {
    const { pictures, download } = dialogs('pictures');
    const field = screen.getByRole('spinbutton', { name: 'Resolution' });
    for (const value of ['', '71', '601', '150.5']) {
      fireEvent.change(field, { target: { value } });
      download();
      expect(screen.getByRole('alert').textContent).toBe(PICTURE_DPI_PROBLEM);
      expect(field.getAttribute('aria-invalid')).toBe('true');
    }
    expect(pictures.onDownload).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '72' } });
    expect(screen.queryByRole('alert')).toBeNull();
    download();
    expect(pictures.onDownload).toHaveBeenCalledWith({ pages: null, format: 'png', dpi: 72 });
  });

  it('draws neither dialog while neither is asked', () => {
    const downloads = dialogs('pages');
    expect(downloads.pictures.open).toBe(false);
    expect(screen.queryByRole('dialog', { name: DOWNLOAD_PICTURES_TITLE })).toBeNull();
  });
});
