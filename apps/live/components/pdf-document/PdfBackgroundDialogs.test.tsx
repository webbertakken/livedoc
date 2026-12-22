// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "A background": a colour from the one colour picker with Opacity
// alone; a picture's or page's file, scale, rotation and position where files are kept; Add dimmed without a file;
// the preview's text equal.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Background, PageName } from '@livedoc/pdf-documents';
import { PdfBackgroundCopy, PdfBackgroundForm } from '@/lib/pdf-document/pdf-background';
import { PdfWatermarkCopy } from '@/lib/pdf-document/pdf-watermark';
import type { PdfBackgrounds } from '@/lib/pdf-document/usePdfBackgrounds';
import { PdfBackgroundDialogs } from './PdfBackgroundDialogs';

const PAGES = [3].map((n) => ({
  name: PageName.ofObject(n),
  rotation: 0 as const,
  width: 595,
  height: 842,
  label: null,
}));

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

function backgroundsOf(patch: Partial<PdfBackgrounds>): PdfBackgrounds {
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

const shown = (backgrounds: PdfBackgrounds) =>
  render(
    <PdfBackgroundDialogs
      backgrounds={backgrounds}
      engine={{ drawPage: vi.fn(async () => null) }}
      pages={PAGES}
      page={0}
    />,
  );

describe('the background fields', () => {
  it('ask a colour’s opacity alone, and say what the preview draws', () => {
    const form = PdfBackgroundForm.of(null);
    shown(
      backgroundsOf({
        view: { phase: 'editing', id: null, form, problem: null, replacing: false },
        draft: { ...Background.defaults(), added: 1 },
        source: picker,
      }),
    );
    expect(screen.getByRole('dialog', { name: PdfBackgroundCopy.addTitle })).toBeTruthy();
    expect(screen.getByRole('button', { name: PdfBackgroundCopy.colour })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: PdfWatermarkCopy.opacity })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: PdfWatermarkCopy.rotation })).toBeNull();
    expect(screen.getByText(PdfBackgroundCopy.draws(Background.defaults().colour))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: PdfBackgroundCopy.add }).hasAttribute('disabled'),
    ).toBe(false);
  });

  it('ask a picture’s file, scale, rotation and place, Add dimmed until it is chosen', () => {
    const change = vi.fn();
    const form = { ...PdfBackgroundForm.of(null), source: 'picture' as const };
    shown(
      backgroundsOf({
        view: { phase: 'editing', id: null, form, problem: null, replacing: false },
        change,
        source: picker,
      }),
    );
    expect(screen.getByText(/Choose a picture/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: PdfWatermarkCopy.rotation })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: PdfBackgroundCopy.add }).hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: PdfBackgroundCopy.sources.colour }));
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'colour' }));
  });
});
