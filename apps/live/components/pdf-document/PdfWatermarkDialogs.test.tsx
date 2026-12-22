// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "A watermark": the fields named, Custom's degrees shown only when
// chosen, Add dimmed while there are no words, a problem said as an alert, the preview's text equal; which to update
// or remove, another program's after LiveDoc's.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PageName, WATERMARK_OTHERS, Watermark } from '@livedoc/pdf-documents';
import { PdfWatermarkCopy, PdfWatermarkForm } from '@/lib/pdf-document/pdf-watermark';
import type { PdfWatermarks } from '@/lib/pdf-document/usePdfWatermarks';
import { PdfWatermarkDialogs } from './PdfWatermarkDialogs';

const PAGES = [3, 5].map((n) => ({
  name: PageName.ofObject(n),
  rotation: 0 as const,
  width: 595,
  height: 842,
  label: null,
}));

function watermarksOf(patch: Partial<PdfWatermarks>): PdfWatermarks {
  return {
    actions: {},
    view: { phase: 'closed' },
    sets: [],
    others: false,
    drawn: 0,
    draft: null,
    invalidating: null,
    said: '',
    busy: false,
    change: vi.fn(),
    amend: vi.fn(),
    source: null,
    write: vi.fn(),
    choose: vi.fn(),
    editAnyway: vi.fn(),
    close: vi.fn(),
    add: vi.fn(),
    ...patch,
  };
}

const engine = { drawPage: vi.fn(async () => null) };

const shown = (watermarks: PdfWatermarks) =>
  render(<PdfWatermarkDialogs watermarks={watermarks} engine={engine} pages={PAGES} page={0} />);

describe('the watermark fields', () => {
  it('dim Add without words, show Custom’s degrees, and say a problem', () => {
    const change = vi.fn();
    const form = PdfWatermarkForm.of(null, 'Arimo');
    shown(
      watermarksOf({
        view: {
          phase: 'editing',
          id: null,
          form,
          problem: PdfWatermarkCopy.notASize,
          replacing: false,
        },
        change,
      }),
    );
    expect(screen.getByRole('dialog', { name: PdfWatermarkCopy.addTitle })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: PdfWatermarkCopy.add }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.queryByRole('textbox', { name: PdfWatermarkCopy.degrees })).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(PdfWatermarkCopy.notASize);
    fireEvent.change(screen.getByRole('textbox', { name: PdfWatermarkCopy.text }), {
      target: { value: 'DRAFT' },
    });
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'DRAFT' }));
    fireEvent.click(screen.getByRole('radio', { name: PdfWatermarkCopy.behind }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ behind: true }));
    // Scale waits for Relative to the page; Size is the words' own until then.
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: /Scale/ }).disabled).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: PdfWatermarkCopy.size }).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByRole('checkbox', { name: PdfWatermarkCopy.relative }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ textRelative: true }));
    fireEvent.click(screen.getByRole('checkbox', { name: PdfWatermarkCopy.screen }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ screen: false }));
  });

  it('keep one of Show when printing and Show on screen ticked', () => {
    const form = { ...PdfWatermarkForm.of(null, 'Arimo'), text: 'DRAFT', screen: false };
    shown(
      watermarksOf({ view: { phase: 'editing', id: null, form, problem: null, replacing: false } }),
    );
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: PdfWatermarkCopy.print }).disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: PdfWatermarkCopy.screen }).disabled,
    ).toBe(false);
  });

  it('show Custom’s degrees once chosen, and the preview’s words', () => {
    const form = { ...PdfWatermarkForm.of(null, 'Arimo'), text: 'DRAFT', turn: 'custom' as const };
    shown(
      watermarksOf({
        view: { phase: 'editing', id: 'w1', form, problem: null, replacing: false },
        draft: { ...Watermark.defaults('Arimo'), text: 'DRAFT', added: 1 },
      }),
    );
    expect(screen.getByRole('textbox', { name: PdfWatermarkCopy.degrees })).toBeTruthy();
    expect(screen.getByText(PdfWatermarkCopy.draws('DRAFT'))).toBeTruthy();
    expect(screen.getByRole('button', { name: PdfWatermarkCopy.update })).toBeTruthy();
  });
});

describe('a picture or page watermark’s fields', () => {
  const picker = {
    reading: false,
    problem: null,
    locked: null,
    larger: null,
    choosePicture: vi.fn(async () => {}),
    scaleDown: vi.fn(async () => {}),
    choosePdf: vi.fn(async () => {}),
    unlock: vi.fn(async () => {}),
  };

  it('offer the source where files are kept, and words alone where not', () => {
    const change = vi.fn();
    const form = PdfWatermarkForm.of(null, 'Arimo');
    const view = { phase: 'editing', id: null, form, problem: null, replacing: false } as const;
    const { unmount } = shown(watermarksOf({ view, change }));
    expect(screen.queryByRole('radio', { name: PdfWatermarkCopy.sources.picture })).toBeNull();
    unmount();
    shown(watermarksOf({ view, change, source: picker }));
    fireEvent.click(screen.getByRole('radio', { name: PdfWatermarkCopy.sources.page }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'page' }));
  });

  it('dim Add until a picture is chosen, and take its scale', () => {
    const change = vi.fn();
    const form = { ...PdfWatermarkForm.of(null, 'Arimo'), source: 'picture' as const };
    shown(
      watermarksOf({
        view: { phase: 'editing', id: null, form, problem: null, replacing: false },
        change,
        source: { ...picker, problem: 'That picture couldn’t be read.' },
      }),
    );
    expect(
      screen.getByRole('button', { name: PdfWatermarkCopy.add }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.queryByRole('textbox', { name: PdfWatermarkCopy.text })).toBeNull();
    expect(screen.getByText(/Choose a picture/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('That picture couldn’t be read.');
    fireEvent.change(screen.getByRole('textbox', { name: /Scale/ }), {
      target: { value: '80' },
    });
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ scale: '80' }));
    fireEvent.click(screen.getByRole('checkbox', { name: PdfWatermarkCopy.relative }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ relative: false }));
  });

  it('show a PDF’s name and its Page of how many', () => {
    const form = {
      ...PdfWatermarkForm.of(null, 'Arimo'),
      source: 'page' as const,
      file: { key: 'd'.repeat(64) as BlobKey, name: 'letterhead.pdf', pages: 4 },
    };
    shown(
      watermarksOf({
        view: { phase: 'editing', id: null, form, problem: null, replacing: false },
        source: picker,
      }),
    );
    expect(screen.getByText('letterhead.pdf')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: PdfWatermarkCopy.page })).toBeTruthy();
    expect(screen.getByText(PdfWatermarkCopy.ofPages(4))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: PdfWatermarkCopy.add }).hasAttribute('disabled'),
    ).toBe(false);
  });
});

describe('choosing a watermark', () => {
  it('names each by its words, another program’s after, Remove offering All', () => {
    const choose = vi.fn();
    shown(
      watermarksOf({
        view: { phase: 'choosing', op: 'remove' },
        sets: [{ id: 'w1', set: { ...Watermark.defaults('Arimo'), text: 'DRAFT', added: 1 } }],
        others: true,
        choose,
      }),
    );
    expect(
      screen.getAllByRole('radio').map((radio) => radio.closest('label')?.textContent),
    ).toEqual(['DRAFT', PdfWatermarkCopy.others, PdfWatermarkCopy.all]);
    fireEvent.click(screen.getByRole('radio', { name: PdfWatermarkCopy.others }));
    fireEvent.click(screen.getByRole('button', { name: PdfWatermarkCopy.remove }));
    expect(choose).toHaveBeenCalledWith(WATERMARK_OTHERS);
  });
});
