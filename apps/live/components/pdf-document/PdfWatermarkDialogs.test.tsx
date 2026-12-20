// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "A watermark": the fields named, Custom's degrees shown only when
// chosen, Add dimmed while there are no words, a problem said as an alert, the preview's text equal; which to update
// or remove, another program's after LiveDoc's.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
    change: vi.fn(),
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
