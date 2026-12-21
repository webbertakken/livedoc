// building-fields.md "A field of the file": Look, read from the file first; written onto its own keys; each place
// whose look changed drawn again in it, a read-only field too, a tick box's states keeping their names.
import { PDF, PdfArray, PdfBool, PdfDict, PdfNumber, PdfRef, PdfStream } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { fillablePdf, markFaceFiles, readerWasm } from '../testing/fixtures';
import { changedDa, drawAgain } from './file-field-look-file';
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

const dictAt = (pdf: PDF, object: number): PdfDict => {
  const held = pdf.getObject(PdfRef.of(object, 0));
  if (!(held instanceof PdfDict)) throw new Error(`no object ${object}`);
  return held;
};
const sub = (pdf: PDF, dict: PdfDict, key: string): PdfDict => {
  const held = dict.get(key);
  const resolved = held instanceof PdfRef ? pdf.getObject(held) : held;
  if (!(resolved instanceof PdfDict)) throw new Error(`no ${key}`);
  return resolved;
};
const numbers = (array: PdfArray | undefined) =>
  array?.toArray().map((n) => Number((n as PdfNumber).value.toFixed(3)));
const drawing = (pdf: PDF, widget: PdfDict, state?: string): string => {
  const normal = sub(pdf, sub(pdf, widget, 'AP'), 'N');
  const held = state ? normal.get(state) : null;
  const stream = held instanceof PdfRef ? pdf.getObject(held) : (held ?? normal);
  if (!(stream instanceof PdfStream)) throw new Error('no appearance');
  return new TextDecoder().decode(stream.getDecodedData());
};

describe("a file's field's look", () => {
  it('reads each place’s look from the stored file, by its widget’s object name', async () => {
    // "read from the file first: its border colour, fill and rotation from its widget's MK ... its font, size and
    // text colour from its DA, its own or its field's or the form's".
    expect((await engine.open(fillablePdf())).ok).toBe(true);
    logged.length = 0;
    const looks = await engine.fileFieldProperties();
    expect(looks.get('o:4')).toMatchObject({
      look: {
        border: '#808080',
        lineWidth: 1,
        borderStyle: 'solid',
        fill: 'none',
        font: 'Helvetica',
        fontSize: 11,
        textColour: '#000000',
        rotation: 0,
      },
      theFiles: {},
    });
    // The radio buttons, apart from their group, are places too; the tick box's DA is its own.
    expect(looks.get('o:9')?.look.font).toBe('Helvetica');
    expect(looks.get('o:7')?.look.fontSize).toBe(0);
    expect(looks.size).toBe(8);
    // Options: the postcode's comb and limit, the tick box's glyph, the country's options.
    expect(looks.get('o:6')?.options).toMatchObject({ comb: true, limit: 6 });
    expect(looks.get('o:7')?.options).toMatchObject({ glyph: 'tick', ticked: false });
    expect(looks.get('o:11')?.choices.map(({ text }) => text)).toEqual([
      'Netherlands',
      'Norway',
      'Portugal',
    ]);
    expect(looks.get('o:12')?.options.several).toBe(true);
    expect(logged.some((line) => line.startsWith('[pdf] file-field-properties count=8 '))).toBe(
      true,
    );
  });

  it('writes the look onto MK, BS and DA, and draws the place again in it', async () => {
    // "each place's widget's MK BC, BG and R (a colour None takes its key away), its BS W and S ... the font, size
    // and colour into the field's DA ... A place whose look changed is drawn again in it".
    logged.length = 0;
    const pdf = await baked(
      PdfChange.changeFileField(
        'o:4',
        {
          border: 'none',
          fill: '#ffff00',
          lineWidth: 2,
          borderStyle: 'dashed',
          font: 'Times-Bold',
          fontSize: 14,
          textColour: '#ff0000',
          rotation: 90,
        },
        false,
      )!,
    );
    const widget = dictAt(pdf, 4);
    const mk = sub(pdf, widget, 'MK');
    expect(mk.has('BC')).toBe(false);
    expect(numbers(mk.getArray('BG'))).toEqual([1, 1, 0]);
    expect(mk.getNumber('R')?.value).toBe(90);
    const bs = sub(pdf, widget, 'BS');
    expect(bs.getNumber('W')?.value).toBe(2);
    expect(bs.getName('S')?.value).toBe('D');
    expect(widget.getString('DA')?.asString()).toBe('/TiBo 14 Tf 1 0 0 rg');
    // The face the form lacked is added under its standard name.
    const fonts = sub(pdf, sub(pdf, sub(pdf, pdf.getCatalog(), 'AcroForm'), 'DR'), 'Font');
    expect(fonts.has('TiBo')).toBe(true);
    const drawn = drawing(pdf, widget);
    expect(drawn).toContain('1 1 0 rg');
    expect(drawn).toContain('/TiBo 14 Tf');
    expect(logged).toContain('[pdf] file-fields-written count=1 removed=0 lost=0 drawn=1');
  });

  it('draws a read-only field again, and keeps it read-only', async () => {
    // "A read-only field is drawn again too".
    const pdf = await baked(
      PdfChange.changeFileField('o:5', { readOnly: true }, false)!,
      PdfChange.changeFileField('o:5', { fill: '#00ff00' }, true)!,
    );
    const notes = dictAt(pdf, 5);
    expect(notes.getNumber('Ff')?.value).toBe(4096 | 1);
    expect(drawing(pdf, notes)).toContain('0 1 0 rg');
  });

  it('keeps a tick box’s states by their names, each drawn in the look', async () => {
    // "a tick box's and a radio button's states keep their names".
    const pdf = await baked(PdfChange.changeFileField('o:7', { fill: '#0000ff' }, false)!);
    const agree = dictAt(pdf, 7);
    const normal = sub(pdf, sub(pdf, agree, 'AP'), 'N');
    expect([...normal.keys()].map(({ value }) => value).sort()).toEqual(['Off', 'Yes']);
    expect(drawing(pdf, agree, 'Yes')).toContain('0 0 1 rg');
    expect(drawing(pdf, agree, 'Off')).toContain('0 0 1 rg');
    // Its glyph is the file's own.
    expect(sub(pdf, agree, 'MK').getString('CA')?.asString()).toBe('4');
  });

  it('keeps the form’s NeedAppearances as it was', async () => {
    // Drawing a place again leaves the form's other fields as readers drew them.
    const pdf = await PDF.load(fillablePdf());
    const form = sub(pdf, pdf.getCatalog(), 'AcroForm');
    form.set('NeedAppearances', PdfBool.of(true));
    expect(drawAgain(pdf, new Set([4]))).toBe(1);
    expect(form.get('NeedAppearances')).toEqual(PdfBool.of(true));
  });
});

describe('changedDa', () => {
  it('changes the font, size and colour asked, keeping the rest of the DA', () => {
    // "the rest of the DA kept".
    expect(changedDa('/Helv 11 Tf 0 g', { size: 14 })).toBe('/Helv 14 Tf 0 g');
    expect(changedDa('/Helv 11 Tf 0 g', { colour: '#ff0000' })).toBe('/Helv 11 Tf 1 0 0 rg');
    expect(changedDa('0 0 0 1 k /F1 9 Tf 2 Tz', { font: 'TiRo' })).toBe(
      '/TiRo 9 Tf 2 Tz 0 0 0 1 k',
    );
    expect(changedDa('', { size: 10 })).toBe('/Helv 10 Tf 0 g');
  });
});
