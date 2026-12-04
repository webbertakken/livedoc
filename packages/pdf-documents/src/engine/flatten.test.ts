// docs/specs/035-pdf-documents/document-tools.md "Flattening": marks, fields or both written into the page content,
// so they are no longer marks or fields; what is written is what the page shows, a copy, the bytes handed in untouched.
import { PDF, PdfNumber } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import {
  fieldNamesOf,
  fieldsPdf,
  fillablePdf,
  fileAnnotationsOf,
  fileMarksPdf,
  linksPdf,
  marksPdf,
  pageTextsOf,
  protectedPdf,
} from '../testing/fixtures';
import { flatten } from './flatten';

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
});
