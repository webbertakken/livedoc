import { describe, expect, it } from 'vitest';
import {
  PdfPageLabelsCopy,
  pdfLabelsLine,
  readPdfLabelsFields,
  type PdfLabelsFields,
} from './pdf-page-labels-ask';

// docs/specs/035-pdf-documents/organising-pages.md "Page labels", "Errors".

const fields = (over: Partial<PdfLabelsFields> = {}): PdfLabelsFields => ({
  all: false,
  from: '2',
  to: '4',
  style: 'i',
  prefix: '',
  start: '1',
  ...over,
});

describe('readPdfLabelsFields', () => {
  it('reads the pages typed and the range', () => {
    expect(readPdfLabelsFields(fields({ prefix: 'A-', start: ' 3 ' }), 10)).toEqual({
      ok: true,
      applied: { first: 1, last: 3, range: { style: 'i', prefix: 'A-', start: 3 } },
    });
  });

  it('reads All pages as every page, whatever the pages typed', () => {
    expect(readPdfLabelsFields(fields({ all: true, from: 'x' }), 10)).toMatchObject({
      ok: true,
      applied: { first: 0, last: 9 },
    });
  });

  it('refuses a Start at that is no whole number from 1 to 99,999', () => {
    for (const start of ['0', '', '1.5', '100000', '-2', 'iv'])
      expect(readPdfLabelsFields(fields({ start }), 10)).toEqual({
        ok: false,
        reason: 'not-a-number',
        said: 'Start at a whole number from 1 to 99,999.',
      });
  });

  it('refuses a page the PDF has not, and a first page after the last', () => {
    expect(readPdfLabelsFields(fields({ to: '40' }), 14)).toEqual({
      ok: false,
      reason: 'no-page',
      said: 'There is no page 40. This PDF has 14 pages.',
    });
    expect(readPdfLabelsFields(fields({ from: '5', to: '3' }), 14)).toEqual({
      ok: false,
      reason: 'backwards',
      said: PdfPageLabelsCopy.backwards,
    });
  });
});

describe('pdfLabelsLine', () => {
  it('shows the first three labels, then …', () => {
    expect(pdfLabelsLine(fields({ prefix: 'A-', style: '1' }), 10)).toBe('Labels: A-1, A-2, A-3');
    expect(pdfLabelsLine(fields({ to: '9' }), 10)).toBe('Labels: i, ii, iii, …');
  });

  it('says the pages are called by their numbers where they take no label', () => {
    expect(pdfLabelsLine(fields({ style: 'none' }), 10)).toBe(PdfPageLabelsCopy.numbered);
  });

  it('tells nothing of fields it cannot read', () => {
    expect(pdfLabelsLine(fields({ start: '0' }), 10)).toBeNull();
  });
});

describe('PdfPageLabelsCopy.labelled', () => {
  it('says what was labelled, one page or several', () => {
    expect(PdfPageLabelsCopy.labelled(1, 4, 'i', 'iv')).toBe('Pages 1 to 4 labelled i to iv.');
    expect(PdfPageLabelsCopy.labelled(3, 3, 'A-1', 'A-1')).toBe('Page 3 labelled A-1.');
  });
});
