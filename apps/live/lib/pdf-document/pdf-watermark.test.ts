// docs/specs/035-pdf-documents/document-tools.md "A watermark": the dialog's fields, every number as typed, and the
// watermark they make or the problem said under them.
import { describe, expect, it } from 'vitest';
import { Watermark, type WatermarkSet } from '@livedoc/pdf-documents';
import { PdfHeaderFooterCopy } from './pdf-header-footer';
import { PdfWatermarkCopy, PdfWatermarkForm, type PdfWatermarkForm as Form } from './pdf-watermark';

const set = (over: Partial<WatermarkSet> = {}): WatermarkSet => ({
  ...Watermark.defaults('Arimo'),
  text: 'DRAFT',
  added: 7,
  ...over,
});

const formOf = (over: Partial<Form> = {}): Form => ({
  ...PdfWatermarkForm.of(null, 'Arimo'),
  text: 'DRAFT',
  ...over,
});

describe('PdfWatermarkForm', () => {
  it('opens a new watermark on the defaults, with no words', () => {
    const form = PdfWatermarkForm.of(null, 'Arimo');
    expect(form).toMatchObject({
      text: '',
      size: '72',
      turn: '45',
      opacity: '50',
      right: '0',
      up: '0',
      behind: false,
      pages: 'all',
    });
    expect(PdfWatermarkForm.hasWords(form)).toBe(false);
    expect(PdfWatermarkForm.hasWords(formOf({ text: '  x ' }))).toBe(true);
  });

  it('reads back the watermark it opened on', () => {
    for (const each of [
      set(),
      set({ turn: 0 }),
      set({ turn: -45, behind: true, pages: { from: 1, to: 2, only: 'odd' } }),
      set({ turn: 30, offset: [28.35, -14.17] }),
    ]) {
      const read = PdfWatermarkForm.read(PdfWatermarkForm.of(each, 'Arimo'), 3, 7);
      expect(read).toEqual({ ok: true, set: each });
    }
  });

  it('takes Custom’s degrees, and the named turns their own', () => {
    expect(PdfWatermarkForm.read(formOf({ turn: 'custom', degrees: '-120' }), 1, 1)).toMatchObject({
      set: { turn: -120 },
    });
    expect(PdfWatermarkForm.read(formOf({ turn: 'none', degrees: '9' }), 1, 1)).toMatchObject({
      set: { turn: 0 },
    });
  });

  it('says the first problem with the fields', () => {
    const problem = (over: Partial<Form>) =>
      (PdfWatermarkForm.read(formOf(over), 3, 1) as { problem: string }).problem;
    expect(problem({ size: '200' })).toBe(PdfWatermarkCopy.notASize);
    expect(problem({ size: 'big' })).toBe(PdfWatermarkCopy.notASize);
    expect(problem({ turn: 'custom', degrees: '200' })).toBe(PdfWatermarkCopy.notATurn);
    expect(problem({ turn: 'custom', degrees: '4.5' })).toBe(PdfWatermarkCopy.notATurn);
    expect(problem({ opacity: '101' })).toBe(PdfWatermarkCopy.notAnOpacity);
    expect(problem({ right: 'x' })).toBe(PdfWatermarkCopy.notAnOffset);
    expect(problem({ up: '600' })).toBe(PdfWatermarkCopy.notAnOffset);
    expect(problem({ pages: 'range', from: '3', to: '2' })).toBe(PdfHeaderFooterCopy.notARange(3));
    expect(problem({ text: ' ' })).toBe('');
  });

  it('says what was done, counting', () => {
    expect(PdfWatermarkCopy.removed(1)).toBe('Watermark removed.');
    expect(PdfWatermarkCopy.removed(3)).toBe('3 watermarks removed.');
    expect(PdfWatermarkCopy.draws('DRAFT')).toBe('Watermark: DRAFT');
  });
});
