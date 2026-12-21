// building-fields.md "A field of the file": each change written onto the field and the widget the file holds, in
// place, never as a new field; everything else of the field kept; a place the file holds no widget for counted lost.
import { PDF, PdfDict, PdfRef } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { FieldValue } from '../field-value';
import { PdfChange } from '../pdf-change';
import { fillablePdf, markFaceFiles, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({
    wasm: readerWasm(),
    faces: markFaceFiles,
    log: (line) => logged.push(line),
  });
});

afterAll(() => engine.close());

async function baked(...changes: PdfChange[]) {
  const opened = await engine.open(fillablePdf());
  if (!opened.ok) throw new Error('not opened');
  const doc = PdfLiveChanges.load();
  for (const change of changes) expect(PdfChange.apply(doc, change)).toBeNull();
  const result = await engine.bake(PdfLiveChanges.encode(doc), new Map());
  if (!result.ok) throw new Error(`not baked: ${JSON.stringify(result)}`);
  return result;
}

const objectOf = async (bytes: Uint8Array, object: number): Promise<PdfDict> => {
  const pdf = await PDF.load(bytes);
  const held = pdf.getObject(PdfRef.of(object, 0));
  if (!(held instanceof PdfDict)) throw new Error(`no object ${object}`);
  return held;
};

describe("a file's fields changed, in the file", () => {
  it('reads each place by its widget object name, and its visibility', async () => {
    // live-editing-and-storage.md "The layout": `o:<object number>` in the stored file.
    expect((await engine.open(fillablePdf())).ok).toBe(true);
    const places = await engine.fields(0);
    expect(places.find(({ name }) => name === 'name')).toMatchObject({
      id: 'o:4',
      visibility: 'visible',
      label: 'Your name',
    });
    expect(places.filter(({ name }) => name === 'size').map(({ id }) => id)).toEqual([
      'o:9',
      'o:10',
    ]);
  });

  it('writes the tooltip, read-only, required and visibility onto its own keys, as an addition', async () => {
    // "the tooltip its TU, taken away where emptied; read-only and required its Ff flags 1 and 2, its other flags
    // kept; the visibility its widget's F flags Hidden, Print and NoView, its other flags kept".
    logged.length = 0;
    const result = await baked(
      PdfChange.changeFileField('o:4', { tooltip: '', required: true }, false)!,
      PdfChange.changeFileField('o:5', { readOnly: true, visibility: 'print-only' }, false)!,
      PdfChange.changeFileField('o:9', { tooltip: 'Pick a size', locked: true }, false)!,
    );
    expect(result.kind).toBe('addition');
    const name = await objectOf(result.bytes, 4);
    expect(name.has('TU')).toBe(false);
    expect(name.getNumber('Ff')?.value).toBe(2);
    const notes = await objectOf(result.bytes, 5);
    // Multi-line (4096) kept beside read-only.
    expect(notes.getNumber('Ff')?.value).toBe(4096 | 1);
    expect(notes.getNumber('F')?.value).toBe(32 | 4);
    // A radio button's field is its parent, the group.
    const group = await objectOf(result.bytes, 8);
    expect(group.getString('TU')?.asString()).toBe('Pick a size');
    expect((await objectOf(result.bytes, 9)).has('TU')).toBe(false);
    // Nothing else changed: the stored file's bytes stand first, and no field was added.
    const stored = fillablePdf();
    expect([...result.bytes.subarray(0, stored.length)]).toEqual([...stored]);
    const pdf = await PDF.load(result.bytes);
    expect(pdf.getForm()?.getFields().length).toBe(7);
    expect(logged).toContain('[pdf] file-fields-written count=3 removed=0 lost=0 drawn=0');
  });

  it('writes a place moved or resized as its widget’s Rect, its appearance kept', async () => {
    // building-fields.md "Arranging fields": "its box its widget's Rect, written onto it; its appearance kept".
    const result = await baked(
      PdfChange.changeFileField('o:10', { rect: [300, 470, 330, 500] }, false)!,
    );
    const widget = await objectOf(result.bytes, 10);
    expect(
      widget
        .getArray('Rect')
        ?.toArray()
        .map((n) => (n as { value: number }).value),
    ).toEqual([300, 470, 330, 500]);
    expect(widget.has('AP')).toBe(true);
    expect((await objectOf(result.bytes, 9)).getArray('Rect')?.toArray().length).toBe(4);
  });

  it('takes a place deleted off its page and its field, the field off the form once none is left', async () => {
    // building-fields.md "A field of the file": "a place deleted leaves its page and its field, the field the form once
    // no place of it is left"; its value then takes no place and is not counted lost.
    logged.length = 0;
    const result = await baked(
      PdfChange.removeFromFile('o:9', 'field'),
      PdfChange.removeFromFile('o:4', 'field'),
      PdfChange.fill(FieldValue.parse({ field: 'name', value: 'Ada', by: 'Ada', at: 1 })!),
    );
    const pdf = await PDF.load(result.bytes);
    const annots = pdf.getPage(0)!.dict.getArray('Annots')!.toArray();
    const numbers = annots.map((entry) => (entry as PdfRef).objectNumber);
    expect(numbers).not.toContain(9);
    expect(numbers).not.toContain(4);
    expect(numbers).toContain(10);
    const names = pdf
      .getForm()!
      .getFields()
      .map((field) => field.name);
    expect(names).not.toContain('name');
    expect(names).toContain('size');
    expect(result.fieldsLost).toBe(0);
    expect(logged).toContain('[pdf] file-fields-written count=0 removed=2 lost=0 drawn=0');
  });

  it('passes over a place the file holds no widget for, counting it lost', async () => {
    logged.length = 0;
    // Object 3 is the page; 999 is none.
    await baked(
      PdfChange.changeFileField('o:3', { readOnly: true }, false)!,
      PdfChange.changeFileField('o:999', { readOnly: true }, false)!,
    );
    expect(logged).toContain('[pdf] file-fields-written count=0 removed=0 lost=2 drawn=0');
  });

  it('shows the file with the changes written, read back from it', async () => {
    // building-fields.md "A field of the file": "a bake, and the file shown, write each change".
    const opened = await engine.open(fillablePdf());
    if (!opened.ok) throw new Error('not opened');
    logged.length = 0;
    const pages = await engine.arrangePages(
      opened.pages.map(({ name }) => name),
      {},
      {
        fileFields: new Map([
          ['o:4', { tooltip: 'Full name', readOnly: true, visibility: 'no-print' as const }],
        ]),
      },
    );
    expect(pages).not.toBeNull();
    const name = (await engine.fields(0)).find((place) => place.name === 'name');
    expect(name).toMatchObject({ label: 'Full name', readOnly: true, visibility: 'no-print' });
    expect(logged).toContain('[pdf] file-fields-shown count=1 removed=0 lost=0 drawn=0');
  });
});

describe('a field built, in the file shown', () => {
  it('is no place of the file’s: past the stored file’s objects, it is named none', async () => {
    // building-fields.md "A field of the file": every place of the file's is named; a field built here is not.
    const opened = await engine.open(fillablePdf());
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    await engine.arrangePages(
      opened.pages.map(({ name }) => name),
      {},
      {
        builtFields: new Map([
          ['n:a', { type: 'text', name: 'Built', page, rect: [72, 100, 172, 120], added: 1 }],
        ]),
      },
    );
    const places = await engine.fields(0);
    expect(places.find(({ name }) => name === 'Built')?.id).toBeNull();
    expect(places.find(({ name }) => name === 'name')?.id).toBe('o:4');
  });
});
