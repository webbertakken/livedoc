// docs/specs/035-pdf-documents/document-tools.md "Flattening": marks, fields or both written into the page content,
// so they are no longer marks or fields; what is written is what the page shows, a copy, the bytes handed in untouched.
import { PDF, PdfNumber } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { madeWithout } from '../comments-taken';
import {
  fieldNamesOf,
  fieldsPdf,
  fillablePdf,
  flattenablePdf,
  fileAnnotationsOf,
  fileMarksPdf,
  linksPdf,
  marksPdf,
  pageTextsOf,
  protectedPdf,
  stream,
} from '../testing/fixtures';
import { allSaid, hidingPage } from '../testing/hidden-ways';
import { flatten as made } from './flatten';

const flatten = async (...asked: Parameters<typeof made>) => madeWithout(await made(...asked));

const fieldsOf = async (bytes: Uint8Array) => (await fieldNamesOf(bytes)).length;

/** The form to fill with "name" filled as Ada and "notes" as Kept, drawn as a reader draws them; notes hidden if asked. */
async function filledForm(hideNotes = false): Promise<Uint8Array> {
  const pdf = await PDF.load(fillablePdf());
  const form = pdf.getForm()!;
  form.getTextField('name')!.setValue('Ada');
  const notes = form.getTextField('notes')!;
  notes.setValue('Kept');
  if (hideNotes) for (const widget of notes.getWidgets()) widget.dict.set('F', PdfNumber.of(2));
  return pdf.save();
}

describe('flatten', () => {
  it('writes each field with its value into the page, and leaves no field', async () => {
    const file = await filledForm();
    const before = file.slice();
    const flattened = (await flatten(file, 'fields', null))!;
    expect(flattened.fields).toBe(7);
    expect(flattened.marks).toBe(0);
    expect(await fieldsOf(flattened.bytes)).toBe(0);
    expect(await fileAnnotationsOf(flattened.bytes)).toEqual([]);
    const [text] = await pageTextsOf(flattened.bytes);
    expect(text).toContain('Ada');
    expect(text).toContain('Kept');
    expect(file).toEqual(before);
  });

  it('writes what the page shows: a hidden field is removed, not drawn', async () => {
    const flattened = (await flatten(await filledForm(true), 'fields', null))!;
    const [text] = await pageTextsOf(flattened.bytes);
    expect(text).toContain('Ada');
    expect(text).not.toContain('Kept');
    expect(await fieldsOf(flattened.bytes)).toBe(0);
  });

  it('draws each mark, and leaves no mark', async () => {
    const flattened = (await flatten(fileMarksPdf(), 'marks', null))!;
    expect(await fileAnnotationsOf(flattened.bytes)).toEqual([]);
    // The box has a drawing of its own; the stroke has none, and is removed (a file's own mark with no drawing).
    expect(flattened.marks).toBe(1);
  });

  it('takes a mark’s replies and pop-up note with it, never drawn', async () => {
    const flattened = (await flatten(marksPdf(), 'marks', null))!;
    expect(await fileAnnotationsOf(flattened.bytes)).toEqual([]);
    // The highlight alone is drawn: replies and states leave with their thread.
    expect(flattened.marks).toBe(1);
  });

  it('draws what a file’s own kind of mark shows, and takes a recorded one out', async () => {
    const file = hidingPage('', {
      annots: '6 0 R',
      more: [
        '<< /Type /Annot /Subtype /Sound /NM (sound) /Rect [0 0 9 9] /AP << /N 7 0 R >> /Sound 8 0 R >>',
        stream('/Type /XObject /Subtype /Form /BBox [0 0 9 9]', '1 0 0 rg 0 0 9 9 re f'),
        stream('/Type /Sound /R 8000', 'aloud'),
      ],
    });
    const flattened = (await flatten(file, 'marks', null))!;
    expect(flattened).toMatchObject({ marks: 1, markIds: ['sound'] });
    expect(await fileAnnotationsOf(flattened.bytes)).toEqual([]);
    expect(allSaid(flattened.bytes)).not.toContain('aloud');
  });

  it('leaves a redaction not yet applied, with its replies', async () => {
    const file = hidingPage('', {
      annots: '6 0 R 7 0 R',
      more: [
        '<< /Type /Annot /Subtype /Redact /NM (red) /Rect [0 0 9 9] /Contents (Why) >>',
        '<< /Type /Annot /Subtype /Text /NM (re) /Rect [0 0 9 9] /IRT 6 0 R /Contents (Because) >>',
      ],
    });
    const flattened = (await flatten(file, 'marks', null))!;
    expect(flattened).toMatchObject({ marks: 0, markIds: [] });
    expect(allSaid(flattened.bytes)).toMatch(/Why[\s\S]*Because/u);
  });

  it('leaves the marks as they are when only fields are flattened, and the fields when only marks', async () => {
    const marked = (await flatten(marksPdf(), 'fields', null))!;
    expect((await fileAnnotationsOf(marked.bytes)).length).toBe(
      (await fileAnnotationsOf(marksPdf())).length,
    );
    const filled = (await flatten(fieldsPdf(), 'marks', null))!;
    expect(await fieldsOf(filled.bytes)).toBe(1);
  });

  it('keeps links as links', async () => {
    const flattened = (await flatten(linksPdf(), 'both', null))!;
    const kinds = (await fileAnnotationsOf(flattened.bytes)).map((a) => a.kind);
    expect(kinds.length).toBeGreaterThan(0);
    expect(new Set(kinds)).toEqual(new Set(['Link']));
  });

  it('opens a protected file with its password, and is none for a file it cannot read', async () => {
    const file = await protectedPdf({ userPassword: 'open sesame' });
    expect(await flatten(file, 'both', 'open sesame')).not.toBeNull();
    expect(await flatten(file, 'both', 'wrong')).toBeNull();
    expect(await flatten(new Uint8Array([1, 2, 3]), 'both', null)).toBeNull();
  });

  describe('a choice of pages, and only what prints', () => {
    const namesOf = async (bytes: Uint8Array) =>
      (await fileAnnotationsOf(bytes)).map((annotation) => annotation.name).filter(Boolean);

    it('flattens the pages chosen alone, by their place in the order; a field also shown elsewhere stays', async () => {
      const flattened = (await flatten(flattenablePdf(), 'both', null, { pages: [1] }))!;
      expect(await fieldNamesOf(flattened.bytes)).toEqual(['one', 'quiet', 'both']);
      expect(await namesOf(flattened.bytes)).toEqual([
        'box-one',
        'box-quiet',
        're-one',
        're-quiet',
      ]);
      expect(flattened).toMatchObject({ marks: 1, fields: 1, markIds: ['box-two'] });
      expect((await pageTextsOf(flattened.bytes))[1]).toContain('Field two');
    });

    it('leaves what does not print as it is, with its replies, where only what prints is asked', async () => {
      const flattened = (await flatten(flattenablePdf(), 'both', null, { onlyPrinting: true }))!;
      expect(await fieldNamesOf(flattened.bytes)).toEqual(['quiet']);
      expect(await namesOf(flattened.bytes)).toEqual(['box-quiet', 're-quiet']);
      expect(flattened).toMatchObject({
        marks: 2,
        fields: 3,
        markIds: ['box-one', 're-one', 'box-two'],
      });
      const [one, two] = await pageTextsOf(flattened.bytes);
      expect(one).toContain('Field one');
      expect(one).not.toContain('Field quiet');
      expect(two).toContain('Field two');
    });

    it('flattens what does not print too where not asked otherwise', async () => {
      const flattened = (await flatten(flattenablePdf(), 'both', null))!;
      expect(await fieldNamesOf(flattened.bytes)).toEqual([]);
      expect(await namesOf(flattened.bytes)).toEqual([]);
      expect(flattened).toMatchObject({ marks: 3, fields: 4 });
      expect((await pageTextsOf(flattened.bytes))[0]).toContain('Field quiet');
    });

    it('is none for a page the file does not have', async () => {
      expect(await flatten(flattenablePdf(), 'both', null, { pages: [2] })).toBeNull();
      expect(await flatten(flattenablePdf(), 'both', null, { pages: [] })).toBeNull();
    });
  });
});
