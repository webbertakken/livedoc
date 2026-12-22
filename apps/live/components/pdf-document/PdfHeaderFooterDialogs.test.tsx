// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "The dialog", "Keyboard and accessibility": the six boxes named by
// their place, Insert token at the caret of the box last in focus, Add dimmed while every box is empty, a problem said
// as an alert, the preview's text equal; which set to update or remove, Remove offering All; another program's
// ("Another program's headers and footers") listed after LiveDoc's, and replaced by a set made in the fields.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  HEADER_FOOTER_OTHERS,
  HeaderFooter,
  PageName,
  type HeaderFooterSet,
} from '@livedoc/pdf-documents';
import { PdfHeaderFooterCopy, PdfHeaderFooterForm } from '@/lib/pdf-document/pdf-header-footer';
import type { PdfHeaderFooters } from '@/lib/pdf-document/usePdfHeaderFooters';
import { PdfHeaderFooterDialogs } from './PdfHeaderFooterDialogs';

// The person's presets are read from LiveDoc; none here (PdfHeaderFooterPresets.test.tsx reads some).
vi.mock('@/lib/api/header-footer-presets', () => ({
  apiListHeaderFooterPresets: vi.fn(async () => []),
  apiCreateHeaderFooterPreset: vi.fn(),
  apiDeleteHeaderFooterPreset: vi.fn(),
}));

const PAGES = [3, 5].map((n) => ({
  name: PageName.ofObject(n),
  rotation: 0 as const,
  width: 595,
  height: 842,
  label: null,
}));

const set = (over: Partial<HeaderFooterSet> = {}): HeaderFooterSet => ({
  ...HeaderFooter.defaults('Arimo'),
  boxes: { footerCentre: 'Page <<page>> of <<pages>>' },
  date: '2026-12-20',
  name: 'Report',
  title: '',
  added: 1,
  ...over,
});

function headerFootersOf(patch: Partial<PdfHeaderFooters>): PdfHeaderFooters {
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
    write: vi.fn(),
    choose: vi.fn(),
    editAnyway: vi.fn(),
    close: vi.fn(),
    add: vi.fn(),
    ...patch,
  };
}

const engine = {
  drawPage: vi.fn(async () => null),
  drawShrunkPage: vi.fn(async () => null),
};

const shown = (headerFooters: PdfHeaderFooters) =>
  render(
    <PdfHeaderFooterDialogs
      ownerId="ada"
      headerFooters={headerFooters}
      engine={engine}
      pages={PAGES}
      page={1}
      keepsVersions
    />,
  );

describe('the header and footer fields', () => {
  it('name each box, dim Add while all are empty, and insert a token at the caret', () => {
    const change = vi.fn();
    const form = PdfHeaderFooterForm.of(null, 'Arimo');
    shown(
      headerFootersOf({
        view: {
          phase: 'editing',
          id: null,
          form,
          problem: null,
          date: '2026-12-20',
          numbered: false,
          replacing: false,
        },
        change,
      }),
    );
    expect(screen.getByRole('dialog', { name: PdfHeaderFooterCopy.addTitle })).toBeTruthy();
    for (const box of ['Header, left', 'Header, centre', 'Footer, right'])
      expect(screen.getByRole('textbox', { name: box })).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: PdfHeaderFooterCopy.add }).disabled,
    ).toBe(true);
    const box = screen.getByRole('textbox', { name: 'Header, right' });
    fireEvent.focus(box);
    fireEvent.change(screen.getByRole('combobox', { name: PdfHeaderFooterCopy.insertToken }), {
      target: { value: 'pages' },
    });
    expect(change).toHaveBeenLastCalledWith(
      expect.objectContaining({ boxes: expect.objectContaining({ headerRight: '<<pages>>' }) }),
    );
  });

  it('says a problem as an alert, and the preview what the set draws on the page in view', () => {
    const form = PdfHeaderFooterForm.of(set(), 'Arimo');
    shown(
      headerFootersOf({
        view: {
          phase: 'editing',
          id: 'f1',
          form,
          problem: PdfHeaderFooterCopy.notASize,
          date: '2026-12-20',
          numbered: false,
          replacing: false,
        },
        draft: set(),
      }),
    );
    expect(screen.getByRole('dialog', { name: PdfHeaderFooterCopy.updateTitle })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(PdfHeaderFooterCopy.notASize);
    expect(screen.getByRole('img', { name: PdfHeaderFooterCopy.previewOf(2) })).toBeTruthy();
    expect(screen.getByText('Footer, centre: Page 2 of 2')).toBeTruthy();
    expect(engine.drawPage).toHaveBeenCalledWith(1, expect.any(Number));
  });
});

describe('page numbers and even pages in the fields', () => {
  it('inserts a page number pattern at the caret, and shows the even six on their own tab', () => {
    const change = vi.fn();
    const form = { ...PdfHeaderFooterForm.of(null, 'Arimo'), differs: true };
    shown(
      headerFootersOf({
        view: {
          phase: 'editing',
          id: null,
          form,
          problem: null,
          date: '2026-12-20',
          numbered: false,
          replacing: false,
        },
        change,
      }),
    );
    expect(
      screen.getByRole('tab', { name: PdfHeaderFooterCopy.oddPages }).getAttribute('aria-selected'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: PdfHeaderFooterCopy.evenPages }));
    const box = screen.getByRole('textbox', { name: 'Footer, left' });
    fireEvent.focus(box);
    fireEvent.change(screen.getByRole('combobox', { name: PdfHeaderFooterCopy.insertPattern }), {
      target: { value: 'Page <<page>> of <<pages>>' },
    });
    expect(change).toHaveBeenLastCalledWith(
      expect.objectContaining({
        evenBoxes: expect.objectContaining({ footerLeft: 'Page <<page>> of <<pages>>' }),
      }),
    );
    expect(screen.getByRole('combobox', { name: PdfHeaderFooterCopy.style })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: PdfHeaderFooterCopy.start })).toBeTruthy();
  });
});

describe('choosing a set', () => {
  it('names each by its first words, Remove offering All', () => {
    const choose = vi.fn();
    shown(
      headerFootersOf({
        view: { phase: 'choosing', op: 'remove' },
        sets: [
          { id: 'f1', set: set() },
          { id: 'n1', set: set({ boxes: { headerLeft: 'Draft' } }) },
        ],
        choose,
      }),
    );
    expect(
      screen.getByRole('radio', { name: 'Footer, centre: Page <<page>> of <<pages>>' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: PdfHeaderFooterCopy.all }));
    fireEvent.click(screen.getByRole('button', { name: PdfHeaderFooterCopy.remove }));
    expect(choose).toHaveBeenCalledWith(null);
  });
});

describe("another program's headers and footers", () => {
  it('are one more choice, after the sets', () => {
    const choose = vi.fn();
    shown(
      headerFootersOf({
        view: { phase: 'choosing', op: 'update' },
        sets: [{ id: 'f1', set: set() }],
        others: true,
        choose,
      }),
    );
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.closest('label')?.textContent)).toEqual([
      'Footer, centre: Page <<page>> of <<pages>>',
      PdfHeaderFooterCopy.others,
    ]);
    fireEvent.click(screen.getByRole('radio', { name: PdfHeaderFooterCopy.others }));
    fireEvent.click(screen.getByRole('button', { name: PdfHeaderFooterCopy.update }));
    expect(choose).toHaveBeenCalledWith(HEADER_FOOTER_OTHERS);
  });

  it('are replaced by the fields, said so, the button Replace', () => {
    const write = vi.fn();
    shown(
      headerFootersOf({
        view: {
          phase: 'editing',
          id: null,
          form: {
            ...PdfHeaderFooterForm.of(null, 'Arimo'),
            boxes: { ...PdfHeaderFooterForm.of(null, 'Arimo').boxes, headerLeft: 'Draft' },
          },
          problem: null,
          date: '2026-12-20',
          numbered: false,
          replacing: true,
        },
        write,
      }),
    );
    expect(screen.getByRole('dialog', { name: PdfHeaderFooterCopy.updateTitle })).toBeTruthy();
    expect(screen.getByText(PdfHeaderFooterCopy.replaceNote)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: PdfHeaderFooterCopy.replace }));
    expect(write).toHaveBeenCalled();
  });

  // "Shrinking the page to make room": Add's alone, off, saying what it does, and the preview shrunk with it.
  describe('Shrink the page to make room', () => {
    const editing = (
      over: Partial<PdfHeaderFooterForm>,
      id: string | null = null,
      replacing = false,
    ) => ({
      view: {
        phase: 'editing' as const,
        id,
        form: { ...PdfHeaderFooterForm.of(set(), 'Arimo'), ...over },
        problem: null,
        replacing,
        date: '2026-12-20',
        numbered: false,
      },
      draft: set(),
    });
    const tick = () =>
      screen.queryByRole<HTMLInputElement>('checkbox', { name: PdfHeaderFooterCopy.shrink });

    it('is a tick of Add, off, that shrinks the preview once ticked', () => {
      const headerFooters = headerFootersOf(editing({}));
      const { unmount } = shown(headerFooters);
      expect(tick()?.checked).toBe(false);
      expect(screen.queryByText(PdfHeaderFooterCopy.shrinkNote)).toBeNull();
      fireEvent.click(tick()!);
      expect(headerFooters.change).toHaveBeenCalledWith(expect.objectContaining({ shrink: true }));
      unmount();
      shown(headerFootersOf(editing({ shrink: true })));
      expect(screen.getByText(PdfHeaderFooterCopy.shrinkNote)).toBeTruthy();
      const room = HeaderFooter.room(
        set(),
        { box: [0, 0, 595, 842], turn: 0 },
        { page: 2, pages: 2 },
      );
      expect(engine.drawShrunkPage).toHaveBeenCalledWith(1, expect.any(Number), 'draft', room);
    });

    it('is not offered by an update, or in place of another program’s', () => {
      const { unmount } = shown(headerFootersOf(editing({ shrink: true }, 's1')));
      expect(tick()).toBeNull();
      unmount();
      shown(headerFootersOf(editing({ shrink: true }, null, true)));
      expect(tick()).toBeNull();
    });

    it('waits for the pages to be written, never closed over them', () => {
      const headerFooters = headerFootersOf({ ...editing({ shrink: true }), busy: true });
      shown(headerFooters);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Adding…' }).disabled).toBe(
        true,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(headerFooters.close).not.toHaveBeenCalled();
    });
  });
});
