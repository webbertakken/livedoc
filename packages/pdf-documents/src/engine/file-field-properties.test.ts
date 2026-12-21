// building-fields.md "A field of the file": Look, read from the file first (its widget's MK and BS or Border, the DA
// that holds for it, its own, its field's or the form's), written onto its own keys and drawn again; on a form written
// by hand with the shapes files hold: a widget apart from its field, a DA on the widget, a Border with no BS, a field
// read-only by its parent.
import { PDF, PdfDict, PdfRef } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { rawPdf } from '../testing/fixtures';
import { drawAgain, writeLook } from './file-field-look-file';
import { writeOptions } from './file-field-options-file';
import { readFileFieldProperties } from './file-field-properties';

const widget = (rest: string) =>
  `<< /Type /Annot /Subtype /Widget /Rect [10 10 110 30] /P 3 0 R ${rest} >>`;

/** A form of the shapes files hold, its page's annotations an array of their own. */
const handWritten = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 7 0 R 8 0 R 12 0 R] /DR << /Font << /F1 9 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots 10 0 R >>',
    // A field and its widget as one: a Border, no BS; a BC not of numbers; its own DA in the form's font.
    widget(
      '/FT /Tx /T (a) /Border [0 0 2] /MK << /BC [(x)] /BG [1 0 0] /R 180 >> /DA (/F1 9 Tf 0 0 1 rg)',
    ),
    '<< /Type /Annot /Subtype /Link /Rect [0 0 1 1] >>',
    // A widget apart from its field, with a DA of its own.
    widget('/Parent 7 0 R /MK << /BC [0] >> /BS << /W 1 /S /U >> /DA (/F1 8 Tf 0 g)'),
    '<< /FT /Tx /T (b) /Kids [6 0 R 11 0 R] /DA (/Missing 12 Tf 0 g) >>',
    // No DA anywhere: neither its own nor the form's.
    widget('/FT /Tx /T (c)'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>',
    '[4 0 R 5 0 R 6 0 R 8 0 R 11 0 R 13 0 R << /Subtype /Widget >>]',
    // A widget apart from its field, its DA its field's.
    widget('/Parent 7 0 R'),
    // A field read-only by its parent.
    '<< /T (g) /Ff 1 /Kids [13 0 R] >>',
    widget('/FT /Tx /T (h) /Parent 12 0 R /V (Held)'),
  ]);

const dictAt = (pdf: PDF, object: number) => pdf.getObject(PdfRef.of(object, 0)) as PdfDict;

describe('readFileFieldProperties', () => {
  it('reads every widget by its object, its DA its own, its field’s or none', async () => {
    const looks = readFileFieldProperties(await PDF.load(handWritten()));
    expect([...looks.keys()]).toEqual(['o:4', 'o:6', 'o:8', 'o:11', 'o:13']);
    expect(looks.get('o:4')?.look).toMatchObject({
      border: 'none',
      lineWidth: 2,
      fill: '#ff0000',
      rotation: 180,
      font: 'Courier-Bold',
      fontSize: 9,
      textColour: '#0000ff',
    });
    expect(looks.get('o:6')?.look).toMatchObject({
      border: '#000000',
      borderStyle: 'underline',
      fontSize: 8,
    });
    // The DA its field's, naming a font the form does not hold.
    expect(looks.get('o:11')).toMatchObject({
      look: { fontSize: 12 },
      theFiles: { font: 'Missing' },
    });
    expect(looks.get('o:8')?.look).toMatchObject({ font: 'Helvetica', fontSize: 0 });
  });

  it('reads none with no file, or a file with no form', async () => {
    expect(readFileFieldProperties(null).size).toBe(0);
    const formless = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    ]);
    expect(readFileFieldProperties(await PDF.load(formless)).size).toBe(0);
  });
});

describe('writeLook', () => {
  it('writes a widget apart from its field: the field’s DA, and the widget’s own where it holds one', async () => {
    const pdf = await PDF.load(handWritten());
    expect(writeLook(pdf, dictAt(pdf, 6), { fontSize: 14, textColour: '#ff0000' })).toBe(true);
    expect(dictAt(pdf, 7).getString('DA')?.asString()).toBe('/Missing 14 Tf 1 0 0 rg');
    expect(dictAt(pdf, 6).getString('DA')?.asString()).toBe('/F1 14 Tf 1 0 0 rg');
    // A widget whose DA is its field's takes none of its own.
    expect(writeLook(pdf, dictAt(pdf, 11), { fontSize: 10 })).toBe(true);
    expect(dictAt(pdf, 11).has('DA')).toBe(false);
  });

  it('writes a colour, takes a rotation of 0 and a style not dashed away, and the Border once BS is written', async () => {
    const pdf = await PDF.load(handWritten());
    const a = dictAt(pdf, 4);
    writeLook(pdf, a, { border: '#00ff00', rotation: 0, borderStyle: 'solid', lineWidth: 3 });
    const mk = a.getDict('MK')!;
    expect(mk.has('R')).toBe(false);
    expect(mk.getArray('BC')?.length).toBe(3);
    expect(a.getDict('BS')?.getName('S')?.value).toBe('S');
    expect(a.getDict('BS')?.has('D')).toBe(false);
    expect(a.has('Border')).toBe(false);
    // A field with no DA anywhere takes Helvetica, Auto, black, as readers take it.
    const c = dictAt(pdf, 8);
    writeLook(pdf, c, { textColour: '#0000ff', fill: '#ffffff' });
    expect(c.getString('DA')?.asString()).toBe('/Helv 0 Tf 0 0 1 rg');
    expect(writeLook(pdf, c, { tooltip: 'x' })).toBe(false);
  });
});

describe('drawAgain', () => {
  it('draws a field read-only by its parent, leaving it so', async () => {
    const pdf = await PDF.load(handWritten());
    writeLook(pdf, dictAt(pdf, 13), { fill: '#ffff00' });
    expect(drawAgain(pdf, new Set([13]))).toBe(1);
    expect(dictAt(pdf, 13).has('Ff')).toBe(false);
    expect(dictAt(pdf, 13).getDict('AP')?.has('N')).toBe(true);
  });

  it('draws nothing with nothing asked, or no form', async () => {
    const pdf = await PDF.load(handWritten());
    expect(drawAgain(pdf, new Set())).toBe(0);
    const formless = await PDF.load(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
      ]),
    );
    expect(drawAgain(formless, new Set([4]))).toBe(0);
  });
});

/** A form of every kind of field, with the Options keys files hold in their odder shapes. */
const kinds = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R] >>',
    widget('/FT /Btn /Ff 65536 /T (push)'),
    widget('/FT /Sig /T (sig)'),
    widget('/FT /Foo /T (odd)'),
    // Opt with a pair cut short and one not of words; its default held by reference.
    widget('/FT /Ch /T (list) /Opt [(A) [(b)] [(c) 3] 5] /DV 11 0 R'),
    // A radio button with no state when on.
    widget('/FT /Btn /Ff 32768 /T (r) /AP << /N << /Off << >> >> >>'),
    // A tick box with no MK.
    widget('/FT /Btn /T (t)'),
    // A widget with neither a name nor a field above it.
    widget(''),
    '(A)',
  ]);

describe('readFileFieldProperties, by kind', () => {
  it('reads each kind’s Options, an Opt’s malformed entries passed over', async () => {
    const read = readFileFieldProperties(await PDF.load(kinds()));
    expect(read.size).toBe(7);
    expect(read.get('o:7')).toMatchObject({
      choices: [{ text: 'A', value: 'A' }],
      options: { defaultOption: 'A' },
    });
    expect(read.get('o:8')?.options).toMatchObject({ glyph: 'circle', ticked: false });
    expect(read.get('o:9')?.options.glyph).toBe('tick');
    expect(read.get('o:4')?.choices).toEqual([]);
  });
});

describe('writeOptions, by kind', () => {
  it('makes an MK for a glyph, reads a default from the file’s options, and writes a widget alone', async () => {
    const pdf = await PDF.load(kinds());
    writeOptions(pdf, dictAt(pdf, 9), { glyph: 'star' });
    expect(dictAt(pdf, 9).getDict('MK')?.getString('CA')?.asString()).toBe('H');
    writeOptions(pdf, dictAt(pdf, 7), { defaultOption: 'A' });
    expect(dictAt(pdf, 7).getString('DV')?.asString()).toBe('A');
    // A radio button with no state when on has no default to take.
    writeOptions(pdf, dictAt(pdf, 8), { ticked: true });
    expect(dictAt(pdf, 8).has('DV')).toBe(false);
    writeOptions(pdf, dictAt(pdf, 10), { alignment: 'centre' });
    expect(dictAt(pdf, 10).getNumber('Q')?.value).toBe(1);
    expect(writeOptions(pdf, dictAt(pdf, 10), { tooltip: 'x' })).toBe(false);
  });
});
