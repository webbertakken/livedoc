// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to redact": Words, A list or Patterns with
// Match case and Whole words; Search; the results by page, ticked, a press going to one; Tick all, Tick none and Mark N.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName, type PageInfo } from '@livedoc/pdf-documents';
import type { RedactionFound } from '@/lib/pdf-document/pdf-redaction-find';
import type { PdfRedactFind } from '@/lib/pdf-document/usePdfRedactFind';
import { PdfRedactFindPanel } from './PdfRedactFindPanel';

afterEach(cleanup);

const PAGES: PageInfo[] = [3, 5].map((object) => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));

const result = (id: string, page: number, marked = false): RedactionFound => ({
  id,
  page,
  span: [0, 3],
  quads: [],
  text: 'Ada',
  snippet: { before: 'Dear ', match: 'Ada', after: ',' },
  marked,
});

function panel(over: Partial<PdfRedactFind> = {}) {
  const finding: PdfRedactFind = {
    open: true,
    close: vi.fn(),
    progress: null,
    ticked: new Set(),
    marked: new Set(),
    search: vi.fn(),
    tick: vi.fn(),
    tickAll: vi.fn(),
    tickNone: vi.fn(),
    mark: vi.fn(),
    go: vi.fn(),
    focusNonce: 0,
    ...over,
  };
  render(<PdfRedactFindPanel finding={finding} pages={PAGES} />);
  return finding;
}

describe('PdfRedactFindPanel', () => {
  it('searches words with Match case and Whole words', () => {
    const finding = panel();
    fireEvent.change(screen.getByLabelText('Words to redact'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whole words' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(finding.search).toHaveBeenCalledWith({
      by: 'words',
      words: 'Ada',
      options: { matchCase: false, wholeWords: true },
    });
  });

  it('searches a list, and patterns ticked', () => {
    const finding = panel();
    fireEvent.click(screen.getByRole('radio', { name: 'A list' }));
    fireEvent.change(screen.getByLabelText('Words to redact, one a line'), {
      target: { value: 'Ada\nByron' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(finding.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ by: 'list', list: 'Ada\nByron' }),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Patterns' }));
    expect(screen.queryByRole('checkbox', { name: 'Match case' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Email addresses' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dates' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(finding.search).toHaveBeenLastCalledWith({
      by: 'patterns',
      patterns: ['email', 'date'],
    });
  });

  it('lists the results by page, ticked, marked ones without a tick, and marks the ticked', () => {
    const results = [result('0:0', 0), result('0:9', 0), result('1:0', 1, true)];
    const finding = panel({
      progress: { results, searched: 2, more: false },
      ticked: new Set(['0:0', '0:9']),
    });
    expect(screen.getByRole('status').textContent).toBe('3 results');
    expect(screen.getByRole('region', { name: 'Page 1' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Page 2' }).textContent).toContain('Marked');
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Mark ‘Ada’ on page 1' })[1]!);
    expect(finding.tick).toHaveBeenCalledWith('0:9', false);
    fireEvent.click(screen.getByRole('button', { name: 'Tick none' }));
    expect(finding.tickNone).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tick all' }));
    expect(finding.tickAll).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mark 2' }));
    expect(finding.mark).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Dear Ada,' })[2]!);
    expect(finding.go).toHaveBeenCalledWith(results[2]);
  });

  it('dims Mark while nothing is ticked', () => {
    panel({ progress: { results: [result('0:0', 0)], searched: 2, more: false } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Mark' }).disabled).toBe(true);
  });
});
