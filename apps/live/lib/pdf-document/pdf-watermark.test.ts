// docs/specs/035-pdf-documents/document-tools.md "A watermark": the dialog's fields, every number as typed, and the
// watermark they make or the problem said under them.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Watermark, type WatermarkSet, type WatermarkTextSet } from '@livedoc/pdf-documents';
import { PdfHeaderFooterCopy } from './pdf-header-footer';
import { PdfWatermarkCopy, PdfWatermarkForm, type PdfWatermarkForm as Form } from './pdf-watermark';

const KEY = 'c'.repeat(64) as BlobKey;

const set = (over: Partial<WatermarkTextSet> = {}): WatermarkTextSet => ({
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
    expect(form.source).toBe('text');
    expect(form.scale).toBe('50');
    expect(form.relative).toBe(true);
    expect(PdfWatermarkForm.isComplete(form)).toBe(false);
    expect(PdfWatermarkForm.isComplete(formOf({ text: '  x ' }))).toBe(true);
    expect(PdfWatermarkForm.isComplete(formOf({ source: 'picture' }))).toBe(false);
    expect(PdfWatermarkForm.isComplete(formOf({ source: 'page' }))).toBe(false);
  });

  it('reads back the watermark it opened on', () => {
    for (const each of [
      set(),
      set({ turn: 0 }),
      set({ turn: -45, behind: true, pages: { from: 1, to: 2, only: 'odd' } }),
      set({ turn: 30, offset: [28.35, -14.17] }),
      set({ scale: { percent: 70, relative: true } }),
      set({ print: false }),
      set({ screen: false }),
    ]) {
      const read = PdfWatermarkForm.read(PdfWatermarkForm.of(each, 'Arimo'), 3, 7);
      expect(read).toEqual({ ok: true, set: each });
    }
  });

  it('reads back a picture or page watermark it opened on, the words’ defaults kept aside', () => {
    const { text: _, font: __, size: ___, colour: ____, ...placing } = set();
    const picture: WatermarkSet = {
      ...placing,
      picture: { key: KEY, type: 'jpeg', width: 30, height: 20 },
      name: 'logo.jpg',
      scale: { percent: 120 },
    };
    const page: WatermarkSet = {
      ...placing,
      file: KEY,
      index: 3,
      name: 'letterhead.pdf',
      scale: { percent: 40, relative: true },
    };
    for (const each of [picture, page]) {
      const form = PdfWatermarkForm.of(each, 'Arimo');
      expect(form.text).toBe('');
      expect(PdfWatermarkForm.isComplete(form)).toBe(true);
      expect(PdfWatermarkForm.read(form, 3, 7)).toEqual({ ok: true, set: each });
    }
    expect(PdfWatermarkForm.of(page, 'Arimo')).toMatchObject({
      source: 'page',
      page: '4',
      scale: '40',
    });
  });

  it('makes a picture or page watermark from a file chosen, its page and scale checked', () => {
    const chosen = formOf({
      source: 'page',
      file: { key: KEY, name: 'a.pdf', pages: 5 },
      page: '2',
      scale: '80',
      relative: false,
    });
    expect(PdfWatermarkForm.read(chosen, 3, 1)).toMatchObject({
      ok: true,
      set: { file: KEY, index: 1, name: 'a.pdf', scale: { percent: 80 } },
    });
    const problem = (over: Partial<Form>) =>
      (PdfWatermarkForm.read({ ...chosen, ...over }, 3, 1) as { problem: string }).problem;
    expect(problem({ page: '6' })).toBe(PdfWatermarkCopy.notAPage(5));
    expect(problem({ page: '1.5' })).toBe(PdfWatermarkCopy.notAPage(5));
    expect(problem({ scale: '0' })).toBe(PdfWatermarkCopy.notAScale);
    expect(problem({ scale: '1001' })).toBe(PdfWatermarkCopy.notAScale);
    expect(problem({ file: { key: KEY, name: 'a.pdf', pages: 0 }, page: '0' })).toBe(
      'Page is a whole number, 1 or more.',
    );
    // A size that is none does not matter to a picture.
    expect(problem({ source: 'picture', size: 'big' })).toBe('');
  });

  it('sizes words relative to the page once ticked, its share checked', () => {
    expect(PdfWatermarkForm.of(null, 'Arimo')).toMatchObject({
      textRelative: false,
      textScale: '50',
    });
    expect(
      PdfWatermarkForm.read(formOf({ textRelative: true, textScale: '90' }), 1, 1),
    ).toMatchObject({
      set: { size: 72, scale: { percent: 90, relative: true } },
    });
    expect(
      (
        PdfWatermarkForm.read(formOf({ textRelative: true, textScale: '0' }), 1, 1) as {
          problem: string;
        }
      ).problem,
    ).toBe(PdfWatermarkCopy.notAScale);
    expect(PdfWatermarkForm.read(formOf({ textScale: 'x' }), 1, 1)).toMatchObject({ ok: true });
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
    expect(PdfWatermarkCopy.draws('DRAFT', { screen: false })).toBe(
      'Watermark: DRAFT (printed only)',
    );
    expect(PdfWatermarkCopy.draws('DRAFT', { print: false })).toBe(
      'Watermark: DRAFT (on screen only)',
    );
  });
});
