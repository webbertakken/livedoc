// building-fields.md "A field of the file": Options, written onto its own keys (Q, DV, Ff, MaxLen, Opt, MK CA), its
// other flags kept, each place drawn again.
import { PDF, PdfArray, PdfDict, PdfName, PdfRef, PdfString } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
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
  return PDF.load(result.bytes);
}

const dictAt = (pdf: PDF, object: number) => pdf.getObject(PdfRef.of(object, 0)) as PdfDict;
const words = (value: unknown) =>
  value instanceof PdfString ? value.asString() : value instanceof PdfName ? value.value : value;
const opt = (dict: PdfDict) =>
  (dict.get('Opt') as PdfArray)
    .toArray()
    .map((each) => (each instanceof PdfArray ? each.toArray().map(words) : words(each)));

describe("a file's field's Options, in the file", () => {
  it('writes a text field’s alignment, default value, limit and flags, its other flags kept', async () => {
    logged.length = 0;
    const pdf = await baked(
      PdfChange.changeFileField(
        'o:5',
        { alignment: 'right', defaultValue: 'Ada', limit: 10, scrolls: false },
        false,
      )!,
      PdfChange.changeFileField('o:6', { comb: false, limit: 0 }, false)!,
    );
    const notes = dictAt(pdf, 5);
    expect(notes.getNumber('Q')?.value).toBe(2);
    expect(words(notes.get('DV'))).toBe('Ada');
    expect(notes.getNumber('MaxLen')?.value).toBe(10);
    // Multi-line (4096) kept beside Do not scroll.
    expect(notes.getNumber('Ff')?.value).toBe(4096 | (1 << 23));
    const postcode = dictAt(pdf, 6);
    expect(postcode.has('MaxLen')).toBe(false);
    expect(postcode.getNumber('Ff')?.value).toBe(0);
    expect(logged).toContain('[pdf] file-fields-written count=2 removed=0 lost=0 drawn=2');
  });

  it('writes a tick box’s glyph and its default, and a radio button chosen as its group’s default', async () => {
    const pdf = await baked(
      PdfChange.changeFileField('o:7', { glyph: 'cross', ticked: true }, false)!,
      PdfChange.changeFileField('o:9', { ticked: true }, false)!,
      // Not chosen by default, the other button leaves the group's default its own.
      PdfChange.changeFileField('o:10', { ticked: false }, false)!,
    );
    const agree = dictAt(pdf, 7);
    expect(agree.getDict('MK')?.getString('CA')?.asString()).toBe('8');
    expect(words(agree.get('DV'))).toBe('Yes');
    expect(words(dictAt(pdf, 8).get('DV'))).toBe('Small');
  });

  it('takes a tick box’s default away, and a radio button’s where it was its own', async () => {
    const pdf = await baked(
      PdfChange.changeFileField('o:7', { ticked: true }, false)!,
      PdfChange.changeFileField('o:7', { ticked: false }, true)!,
      PdfChange.changeFileField('o:9', { ticked: true }, false)!,
      PdfChange.changeFileField('o:9', { ticked: false }, true)!,
    );
    expect(dictAt(pdf, 7).has('DV')).toBe(false);
    expect(dictAt(pdf, 8).has('DV')).toBe(false);
  });

  it('writes a dropdown’s options, its default by its stored value, and its flags', async () => {
    const pdf = await baked(
      PdfChange.changeFileField(
        'o:11',
        {
          choices: [
            { text: 'Netherlands', value: 'nl' },
            { text: 'Norway', value: 'Norway' },
          ],
          defaultOption: 'Netherlands',
          sorted: true,
          typing: true,
        },
        false,
      )!,
      // A list's default from the options the file holds; Several allowed taken off.
      PdfChange.changeFileField('o:12', { defaultOption: 'English', several: false }, false)!,
    );
    const country = dictAt(pdf, 11);
    expect(opt(country)).toEqual([['nl', 'Netherlands'], 'Norway']);
    expect(words(country.get('DV'))).toBe('nl');
    // The combo flag (131072) kept beside Sort and Edit.
    expect(country.getNumber('Ff')?.value).toBe(131072 | (1 << 19) | (1 << 18));
    const languages = dictAt(pdf, 12);
    expect(words(languages.get('DV'))).toBe('English');
    expect(languages.getNumber('Ff')?.value).toBe(0);
  });

  it('takes a default option of none away', async () => {
    const pdf = await baked(
      PdfChange.changeFileField('o:11', { defaultOption: 'Norway' }, false)!,
      PdfChange.changeFileField('o:11', { defaultOption: '' }, true)!,
    );
    expect(dictAt(pdf, 11).has('DV')).toBe(false);
  });
});
