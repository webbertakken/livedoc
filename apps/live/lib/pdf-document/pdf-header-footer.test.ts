// docs/specs/035-pdf-documents/document-tools.md "A set", "The dialog": the dialog's fields, every number as typed and
// its margins in millimetres, and the set they make or the first problem with them.
import { describe, expect, it } from 'vitest';
import { HeaderFooter, type HeaderFooterSet } from '@livedoc/pdf-documents';
import { PdfHeaderFooterCopy, PdfHeaderFooterForm, tokenText } from './pdf-header-footer';

const STAMP = { date: '2026-12-20', name: 'Report', title: '', added: 5 };
const form = (patch: Partial<PdfHeaderFooterForm> = {}): PdfHeaderFooterForm => ({
  ...PdfHeaderFooterForm.of(null, 'Arimo'),
  ...patch,
});
const withFooter = (patch: Partial<PdfHeaderFooterForm> = {}) => {
  const base = form(patch);
  return { ...base, boxes: { ...base.boxes, footerCentre: 'Page <<page>>' } };
};

describe('a new set’s fields', () => {
  it('start empty with the defaults, the margins in millimetres', () => {
    const fields = form();
    expect(Object.values(fields.boxes).every((words) => words === '')).toBe(true);
    expect(fields.size).toBe('8');
    expect(fields.margins).toEqual({ top: '12.7', bottom: '12.7', left: '25.4', right: '25.4' });
    expect(fields.pages).toBe('all');
    expect(PdfHeaderFooterForm.hasWords(fields)).toBe(false);
  });

  it('show an update’s own set', () => {
    const set: HeaderFooterSet = {
      ...HeaderFooter.defaults('Roboto'),
      boxes: { headerLeft: 'Draft' },
      underline: true,
      pages: { from: 2, to: 4, only: 'odd', notFirst: true },
      ...STAMP,
    };
    const fields = PdfHeaderFooterForm.of(set, 'Arimo');
    expect(fields).toMatchObject({
      font: 'Roboto',
      underline: true,
      pages: 'range',
      from: '2',
      to: '4',
      parity: 'odd',
      notFirst: true,
    });
    expect(fields.boxes.headerLeft).toBe('Draft');
  });
});

describe('page numbers and even pages in the set the fields make', () => {
  it('writes a style and start, and the even six where the set differs', () => {
    const base = withFooter({ numberStyle: 'i', start: '3', differs: true });
    const read = PdfHeaderFooterForm.read(
      { ...base, evenBoxes: { ...base.evenBoxes, headerLeft: 'Even' } },
      4,
      STAMP,
    );
    expect(read).toMatchObject({
      ok: true,
      set: { numbers: { style: 'i', start: 3 }, evenBoxes: { headerLeft: 'Even' } },
    });
    expect(PdfHeaderFooterForm.of(read.ok ? read.set : null, 'Arimo')).toMatchObject({
      numberStyle: 'i',
      start: '3',
      differs: true,
    });
  });

  it('says a start that is no whole number in its range, and writes figures from 1 as none', () => {
    expect(PdfHeaderFooterForm.read(withFooter({ start: '0' }), 1, STAMP)).toEqual({
      ok: false,
      problem: PdfHeaderFooterCopy.notAStart,
    });
    const plain = PdfHeaderFooterForm.read(withFooter(), 1, STAMP);
    expect(plain.ok && plain.set.numbers).toBeUndefined();
  });

  it('counts words in the even six only where the set differs', () => {
    const base = form();
    const even = { ...base, evenBoxes: { ...base.evenBoxes, footerLeft: 'x' } };
    expect(PdfHeaderFooterForm.hasWords(even)).toBe(false);
    expect(PdfHeaderFooterForm.hasWords({ ...even, differs: true })).toBe(true);
  });
});

describe('the set the fields make', () => {
  it('is the words with the look, margins in points and pages chosen', () => {
    const read = PdfHeaderFooterForm.read(
      withFooter({ pages: 'range', from: '2', to: '3', parity: 'even', notFirst: true }),
      5,
      STAMP,
    );
    expect(read).toEqual({
      ok: true,
      set: {
        boxes: { footerCentre: 'Page <<page>>' },
        font: 'Arimo',
        size: 8,
        colour: '#000000',
        margins: [36, 36, 72, 72],
        pages: { from: 2, to: 3, only: 'even', notFirst: true },
        dateFormat: 'dd/mm/yyyy',
        ...STAMP,
      },
    });
  });

  it('says a margin that is no number, or too large', () => {
    const margins = (top: string) => withFooter({ margins: { ...form().margins, top } });
    expect(PdfHeaderFooterForm.read(margins('x'), 1, STAMP)).toEqual({
      ok: false,
      problem: PdfHeaderFooterCopy.notAMargin,
    });
    expect(PdfHeaderFooterForm.read(margins('-1'), 1, STAMP)).toMatchObject({ ok: false });
    expect(PdfHeaderFooterForm.read(margins('200'), 1, STAMP)).toEqual({
      ok: false,
      problem: PdfHeaderFooterCopy.marginTooLarge,
    });
    expect(PdfHeaderFooterForm.read(margins('5,5'), 1, STAMP)).toMatchObject({ ok: true });
  });

  it('says a size outside its limits, and a range that is none', () => {
    expect(PdfHeaderFooterForm.read(withFooter({ size: '100' }), 1, STAMP)).toEqual({
      ok: false,
      problem: PdfHeaderFooterCopy.notASize,
    });
    const range = (from: string, to: string) =>
      PdfHeaderFooterForm.read(withFooter({ pages: 'range', from, to }), 4, STAMP);
    expect(range('3', '2')).toEqual({ ok: false, problem: PdfHeaderFooterCopy.notARange(4) });
    expect(range('1', '5')).toMatchObject({ ok: false });
    expect(range('', '2')).toMatchObject({ ok: false });
  });

  it('shows each date format as the set’s own date', () => {
    expect(PdfHeaderFooterForm.dateFormats('2026-12-20').map(({ shown }) => shown)).toEqual([
      '20/12/2026',
      '20 December 2026',
      '2026-12-20',
      '12/20/2026',
      'December 20, 2026',
    ]);
    expect(tokenText('pages')).toBe('<<pages>>');
  });
});
