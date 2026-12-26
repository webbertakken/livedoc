// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Its dialog": "Looking…" while searching; a row a kind with
// how many and where; rows found ticked but links; nothing found dimmed; earlier saves always; Marks' Remove or Flatten
// and Metadata's Keep the title; the consequences; Remove whatever is ticked, focus on Cancel; warnings first.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HiddenInformation, type HiddenFound } from '@livedoc/pdf-documents';
import { HIDDEN_COPY, HIDDEN_ROWS } from '@/lib/pdf-document/pdf-hidden-information';
import type { HiddenPhase, PdfHiddenRemoving } from '@/lib/pdf-document/usePdfHiddenInformation';
import { PdfHiddenInformationDialog } from './PdfHiddenInformationDialog';

afterEach(cleanup);

const FOUND: HiddenFound = {
  ...HiddenInformation.none(),
  metadata: { count: 3, pages: [] },
  marks: { count: 2, pages: [0, 2] },
  links: { count: 1, pages: [1] },
  earlierSaves: { count: 1, pages: [] },
  hiddenText: { count: 4, pages: [0] },
  recognisedText: { count: 9, pages: [1] },
  overlapping: { count: 2, pages: [0, 3] },
};

function shown(phase: HiddenPhase | null, found: HiddenFound | null = FOUND) {
  const removing: PdfHiddenRemoving = {
    phase,
    found,
    invalidating: null,
    editAnyway: vi.fn(),
    keepSigned: vi.fn(),
    remove: vi.fn(),
    cancel: vi.fn(),
  };
  render(<PdfHiddenInformationDialog removing={removing} />);
  return removing;
}

const tick = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });

describe('PdfHiddenInformationDialog', () => {
  it('says it is looking while the engine searches', () => {
    shown('finding', null);
    expect(screen.getByRole('status').textContent).toBe(HIDDEN_COPY.finding);
  });

  it('lists each row with how many and where, ticked as the spec starts them, focus on Cancel', () => {
    shown('choosing');
    expect(screen.getByText(/3 found\. Emptied/)).toBeTruthy();
    expect(screen.getByText(/2 found\. On pages 1 and 3\./)).toBeTruthy();
    expect(tick(HIDDEN_ROWS.metadata.name).checked).toBe(true);
    expect(tick(HIDDEN_ROWS.links.name).checked).toBe(false);
    const nothing = tick(HIDDEN_ROWS.scripts.name);
    expect([nothing.checked, nothing.disabled]).toEqual([false, true]);
    const saves = tick(HIDDEN_ROWS.earlierSaves.name);
    expect([saves.checked, saves.disabled]).toEqual([true, true]);
    expect(screen.getByText(HIDDEN_COPY.consequence)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('lists the rows drawn on pages, recognised text not ticked, overlapping objects with no tick', () => {
    shown('choosing');
    expect(tick(HIDDEN_ROWS.hiddenText.name).checked).toBe(true);
    expect(tick(HIDDEN_ROWS.recognisedText.name).checked).toBe(false);
    expect(screen.queryByRole('checkbox', { name: HIDDEN_ROWS.overlapping.name })).toBeNull();
    expect(screen.getByText(HIDDEN_ROWS.overlapping.name).tagName).toBe('SPAN');
    expect(screen.getByText(/2 found\. On pages 1 and 4\. Listed only/)).toBeTruthy();
  });

  it('removes what is ticked, with the marks flattened and the title gone where chosen', () => {
    const removing = shown('choosing');
    fireEvent.click(screen.getByRole('radio', { name: HIDDEN_COPY.flatten }));
    fireEvent.click(tick(HIDDEN_COPY.keepTitle));
    fireEvent.click(tick(HIDDEN_ROWS.links.name));
    fireEvent.click(screen.getByRole('button', { name: HIDDEN_COPY.remove }));
    expect(removing.remove).toHaveBeenCalledWith({
      kinds: new Set(['metadata', 'marks', 'hiddenText', 'earlierSaves', 'links']),
      marks: 'flatten',
      keepTitle: false,
    });
  });

  it('writes the file anew though nothing but what is always removed is ticked', () => {
    const removing = shown('choosing');
    fireEvent.click(tick(HIDDEN_ROWS.metadata.name));
    fireEvent.click(tick(HIDDEN_ROWS.marks.name));
    fireEvent.click(tick(HIDDEN_ROWS.hiddenText.name));
    expect(screen.queryByRole('radio', { name: HIDDEN_COPY.flatten })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: HIDDEN_COPY.remove }));
    expect(removing.remove).toHaveBeenCalledWith({
      kinds: new Set(['earlierSaves']),
      marks: 'remove',
      keepTitle: true,
    });
  });

  it('warns first of what cannot be taken away, and only where there is any', () => {
    shown('choosing');
    expect(screen.queryByText(HIDDEN_ROWS.unread.name)).toBeNull();
    cleanup();
    shown('choosing', { ...FOUND, unread: { count: 1, pages: [2] } });
    const rows = document.querySelectorAll('[data-pdf-hidden-row]');
    expect(rows[0]!.getAttribute('data-pdf-hidden-row')).toBe('unread');
    expect(rows[0]!.querySelector('input')).toBeNull();
  });

  it('asks Editing’s question first on a signed file, and shows nothing when closed', () => {
    const removing: PdfHiddenRemoving = {
      phase: null,
      found: null,
      invalidating: 'This ends 1 signature.',
      editAnyway: vi.fn(),
      keepSigned: vi.fn(),
      remove: vi.fn(),
      cancel: vi.fn(),
    };
    render(<PdfHiddenInformationDialog removing={removing} />);
    expect(screen.getByText('This ends 1 signature.')).toBeTruthy();
    cleanup();
    shown(null, null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
