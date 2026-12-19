// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import type { PdfExtractAsking, PdfPageExtracts } from '@/lib/pdf-document/usePdfPageExtracts';
import { PdfPageExtractDialogs } from './PdfPageExtractDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Extract pages.

function extractsOf(asking: Partial<PdfExtractAsking> = {}, busy = false): PdfPageExtracts {
  return {
    actions: {},
    asking: {
      indexes: [2],
      names: [PageName.ofObject(3)],
      all: false,
      deletable: true,
      ...asking,
    },
    busy,
    said: '4 PDF documents made, beside this one.',
    ask: vi.fn(),
    extract: vi.fn(async () => {}),
    cancel: vi.fn(),
  };
}

const tick = () =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: 'Delete pages after extracting' });

describe('Extract pages', () => {
  it('asks how the page leaves, one PDF document chosen first, nothing deleted', () => {
    const extracts = extractsOf();
    render(<PdfPageExtractDialogs extracts={extracts} />);
    expect(screen.getByRole('dialog', { name: 'Extract page 3' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Extract as' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'One PDF document', exact: true })).toHaveProperty(
      'checked',
      true,
    );
    expect(tick().checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }));
    expect(extracts.extract).toHaveBeenCalledWith('one', false);
    expect(screen.getByText('4 PDF documents made, beside this one.')).toBeTruthy();
  });

  it('extracts one a page, deleting them after, as chosen', () => {
    const extracts = extractsOf({ indexes: [0, 1, 4] });
    render(<PdfPageExtractDialogs extracts={extracts} />);
    expect(screen.getByRole('dialog', { name: 'Extract 3 pages' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'One PDF document a page' }));
    fireEvent.click(tick());
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }));
    expect(extracts.extract).toHaveBeenCalledWith('each', true);
  });

  it('dims Delete pages after extracting where every page is extracted, saying why', () => {
    render(<PdfPageExtractDialogs extracts={extractsOf({ all: true })} />);
    expect(tick().disabled).toBe(true);
    expect(tick().getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('A PDF needs at least one page.')).toBeTruthy();
  });

  it('offers no delete to a Participant', () => {
    render(<PdfPageExtractDialogs extracts={extractsOf({ deletable: false })} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('reads Extracting… and waits while the documents are made', () => {
    render(<PdfPageExtractDialogs extracts={extractsOf({}, true)} />);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Extracting…' });
    expect(button.disabled).toBe(true);
    expect(
      screen.getByRole('radio', { name: 'One PDF document', exact: true }).matches(':disabled'),
    ).toBe(true);
  });
});
