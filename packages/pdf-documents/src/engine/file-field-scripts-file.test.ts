// building-fields.md "A field of the file": Format, Validate and Calculate read from the field's own `AA`, written into
// it in place of the file's, None taking keys away, the calculation order joined or left; a place whose Format changed
// drawn again, its value shown in its format and held as typed. On forms written by hand with the shapes files hold.
import { PDF, PdfDict, PdfRef, PdfStream, PdfString } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { fillablePdf, markFaceFiles, rawPdf, readerWasm } from '../testing/fixtures';
import { drawAgain } from './file-field-look-file';
import { readFileFieldProperties } from './file-field-properties';
import { writeScripts } from './file-field-scripts-file';
import { createPdfEngine } from './index';

const js = (script: string) => `<< /S /JavaScript /JS (${script}) >>`;
const widget = (rest: string) =>
  `<< /Type /Annot /Subtype /Widget /Rect [10 10 110 30] /P 3 0 R ${rest} >>`;

/** A form of the shapes files hold: a field and its widget as one, and a widget apart from its field. */
const handWritten = () =>
  rawPdf([
    `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 6 0 R] /CO [6 0 R] /DA (/Helv 10 Tf 0 g) /DR << /Font << /Helv 7 0 R >> >> >> >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R 5 0 R] >>',
    // A field and its widget as one: a custom keystroke, an understood format, a mouse-up action.
    widget(
      `/FT /Tx /T (price) /V (1234.5) /AA << /K ${js('if (event.willCommit) app.alert(1);')} /F ${js(
        'AFNumber_Format(2, 0, 0, 0, "", true);',
      )} /U ${js('app.beep(0);')} >>`,
    ),
    // A widget apart from its field, its field calculated.
    widget('/Parent 6 0 R'),
    `<< /FT /Tx /T (total) /Kids [5 0 R] /AA << /C ${js('AFSimple_Calculate("SUM", new Array("price"));')} >> >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

const dictAt = (pdf: PDF, object: number): PdfDict => {
  const held = pdf.getObject(PdfRef.of(object, 0));
  if (!(held instanceof PdfDict)) throw new Error(`no object ${object}`);
  return held;
};
const actionsOf = (pdf: PDF, field: PdfDict): PdfDict | undefined => {
  const held = field.get('AA');
  const resolved = held instanceof PdfRef ? pdf.getObject(held) : held;
  return resolved instanceof PdfDict ? resolved : undefined;
};
const scriptOf = (pdf: PDF, field: PdfDict, key: string): string | undefined =>
  actionsOf(pdf, field)?.getDict(key)?.getString('JS')?.asString();
const orderOf = (pdf: PDF): number[] | undefined =>
  pdf
    .getCatalog()
    .getDict('AcroForm')
    ?.getArray('CO')
    ?.toArray()
    .map((ref) => (ref as PdfRef).objectNumber);

describe("a file's field's scripts, read", () => {
  it('reads each place’s Format, Validate and Calculate from its field’s AA, a custom one kept by its tab', async () => {
    const read = readFileFieldProperties(await PDF.load(handWritten()));
    expect(read.get('o:4')?.scripts).toMatchObject({
      format: { kind: 'number', decimals: 2 },
      custom: { format: ['if (event.willCommit) app.alert(1);'] },
    });
    // A widget apart from its field reads its field's scripts.
    expect(read.get('o:5')?.scripts.calculation).toEqual({
      kind: 'simple',
      fn: 'SUM',
      fields: ['price'],
    });
  });
});

describe('writeScripts', () => {
  it('writes nothing where a change holds no Format, Validate or Calculate', async () => {
    const pdf = await PDF.load(handWritten());
    expect(writeScripts(pdf, dictAt(pdf, 4), 4, { tooltip: 'x' })).toEqual({
      written: false,
      formatted: false,
    });
  });

  it('takes Format’s scripts away together, keeping the field’s other actions', async () => {
    // "Remove script takes the tab's scripts away ... Format's format and keystroke scripts together"; "its other
    // actions are kept".
    const pdf = await PDF.load(handWritten());
    const field = dictAt(pdf, 4);
    expect(writeScripts(pdf, field, 4, { format: null })).toEqual({
      written: true,
      formatted: true,
    });
    expect(scriptOf(pdf, field, 'K')).toBeUndefined();
    expect(scriptOf(pdf, field, 'F')).toBeUndefined();
    expect(scriptOf(pdf, field, 'U')).toBe('app.beep(0);');
  });

  it('writes a format, a range and a calculation as Acrobat’s calls, the field joining the order', async () => {
    // "a Format, Validate or Calculate chosen goes into the field's AA F and K, V or C ... A field calculated now joins
    // the end of the form's CO".
    const pdf = await PDF.load(handWritten());
    const field = dictAt(pdf, 4);
    writeScripts(pdf, field, 4, {
      format: { kind: 'percent', decimals: 1, separator: 0 },
      range: { least: 0, most: null },
      calculation: { kind: 'formula', formula: 'total * 2' },
    });
    expect(scriptOf(pdf, field, 'F')).toBe('AFPercent_Format(1, 0);');
    expect(scriptOf(pdf, field, 'K')).toBe('AFPercent_Keystroke(1, 0);');
    expect(scriptOf(pdf, field, 'V')).toBe('AFRange_Validate(true, 0, false, 0);');
    expect(scriptOf(pdf, field, 'C')).toContain('BVCALC total * 2 EVCALC');
    expect(orderOf(pdf)).toEqual([6, 4]);
    // Joined once, however many places write it.
    writeScripts(pdf, field, 4, { calculation: { kind: 'formula', formula: 'total * 3' } });
    expect(orderOf(pdf)).toEqual([6, 4]);
  });

  it('writes a date’s pattern as its date calls', async () => {
    const pdf = await PDF.load(handWritten());
    const field = dictAt(pdf, 4);
    writeScripts(pdf, field, 4, { datePattern: 'dd.mm.yyyy' });
    expect(scriptOf(pdf, field, 'F')).toBe('AFDate_FormatEx("dd.mm.yyyy");');
  });

  it('writes onto a widget’s field apart from it, its field leaving the order and its empty AA taken away', async () => {
    // "None takes those keys away, and AA where nothing is left in it ... one calculated no more leaves it".
    const pdf = await PDF.load(handWritten());
    expect(writeScripts(pdf, dictAt(pdf, 5), 5, { calculation: null })).toEqual({
      written: true,
      formatted: false,
    });
    expect(dictAt(pdf, 6).has('AA')).toBe(false);
    expect(orderOf(pdf)).toBeUndefined();
    // A field with no actions yet takes an AA of its own.
    writeScripts(pdf, dictAt(pdf, 5), 5, { range: { least: null, most: 5 } });
    expect(scriptOf(pdf, dictAt(pdf, 6), 'V')).toBe('AFRange_Validate(false, 0, true, 5);');
  });
});

describe('drawAgain, formatted', () => {
  it('draws a text field’s value in its format, the value held kept as typed', async () => {
    // "every text field of the file drawn again shows its value in its format".
    const pdf = await PDF.load(handWritten());
    expect(drawAgain(pdf, new Set([4]))).toBe(1);
    const field = dictAt(pdf, 4);
    expect(field.getString('V')?.asString()).toBe('1234.5');
    const normal = field.getDict('AP')?.get('N');
    const stream = normal instanceof PdfRef ? pdf.getObject(normal) : normal;
    if (!(stream instanceof PdfStream)) throw new Error('no appearance');
    expect(new TextDecoder().decode(stream.getDecodedData())).toContain('1,234.50');
  });
});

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

describe("a file's field's Format, in a bake", () => {
  it('writes the Format onto the file’s own field and draws the place again', async () => {
    expect((await engine.open(fillablePdf())).ok).toBe(true);
    const doc = PdfLiveChanges.load();
    const change = PdfChange.changeFileField(
      'o:4',
      { format: { kind: 'special', special: 'zip' } },
      false,
    )!;
    expect(PdfChange.apply(doc, change)).toBeNull();
    logged.length = 0;
    const result = await engine.bake(PdfLiveChanges.encode(doc), new Map());
    if (!result.ok) throw new Error('not baked');
    const pdf = await PDF.load(result.bytes);
    const keystroke = actionsOf(pdf, dictAt(pdf, 4))?.getDict('K')?.get('JS');
    expect(keystroke instanceof PdfString ? keystroke.asString() : null).toBe(
      'AFSpecial_Keystroke(0);',
    );
    expect(logged).toContain('[pdf] file-fields-written count=1 removed=0 lost=0 drawn=1');
  });
});
