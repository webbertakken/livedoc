// document-tools.md "Light, in the file": duplicate pictures and font files made one, a picture whose soft mask was a
// duplicate compared after it; what nothing reaches left out; uncompressed streams compressed; a protected file kept
// protected; the bytes handed in never touched; a file that cannot be read none.
import { PdfDict, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { REDUCE_PRESET_SETTINGS } from '../reduce-settings';
import { describe, expect, it } from 'vitest';
import { duplicatesPdf, protectedPdf, rawPdf, textPdf } from '../testing/fixtures';
import { pictureKey } from './reduce-pictures';
import { joinDuplicates, reduceSize, rewritePictures } from './reduce-size';
import { openWriter } from './writer';

const dictOf = (pdf: PDF, value: unknown): PdfDict =>
  (value instanceof PdfRef ? pdf.getObject(value) : value) as PdfDict;

/** Each page's picture, its mask and its font program, by object number. */
const usedOf = (pdf: PDF) =>
  pdf.getPages().map((each) => {
    const resources = dictOf(pdf, each.dict.get('Resources'));
    const picture = dictOf(pdf, resources.get('XObject')).get('P') as PdfRef;
    const mask = dictOf(pdf, picture).get('SMask') as PdfRef;
    const font = dictOf(pdf, dictOf(pdf, resources.get('Font')).get('F'));
    const file = dictOf(pdf, font.get('FontDescriptor')).get('FontFile2') as PdfRef;
    return [picture.objectNumber, mask.objectNumber, file.objectNumber];
  });

describe('reducing a file, Light', () => {
  it('makes duplicate pictures, their masks and font files one, every reference pointing at the first', async () => {
    const pdf = (await openWriter(duplicatesPdf(), null))!;
    expect(joinDuplicates(pdf)).toBe(3);
    const [first, second] = usedOf(pdf);
    expect(second).toEqual(first);
  });

  it('joins pictures whose dictionaries hold every kind of value alike, and keeps those that differ apart', async () => {
    const deep = (depth: number): string => (depth === 0 ? '0' : `[${deep(depth - 1)}]`);
    const picture = (name: string, nested: number) => {
      const dict = `/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Decode [0 1] /Name (${name}) /Interpolate true /Extra null /Deep ${deep(nested)}`;
      return `<< ${dict} /Length 1 >>\nstream\nx\nendstream`;
    };
    const pdf = (await openWriter(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /A 4 0 R /B 5 0 R /C 6 0 R /D 7 0 R >> >> >>',
        picture('same', 40),
        picture('same', 40),
        picture('other', 1),
        picture('same', 2),
      ]),
      null,
    ))!;
    expect(joinDuplicates(pdf)).toBe(1);
  });

  it('rewrites a picture smaller, but leaves a matted one, a stencil and one no smaller as they are', async () => {
    const body = 'x'.repeat(64);
    const picture = (extra: string) =>
      `<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8 ${extra} /Length 64 >>\nstream\n${body}\nendstream`;
    const bytes = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /A 4 0 R /B 5 0 R /C 6 0 R >> >> >>',
      picture('/Mask [0 0] /Decode [1 0]'),
      picture('/SMask 7 0 R /Name /b'),
      picture('/ImageMask true /Name /c'),
      `<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Matte [0] /Length 1 >>\nstream\nm\nendstream`,
    ]);
    const pdf = (await openWriter(bytes, null))!;
    const key = pictureKey(new TextEncoder().encode(body));
    const smaller = {
      data: new Uint8Array(4),
      width: 2,
      height: 2,
      grey: true,
      jpeg: false,
      bits: 8 as const,
    };
    expect(rewritePictures(pdf, new Map())).toBe(0);
    expect(rewritePictures(pdf, new Map([[key, { ...smaller, data: new Uint8Array(64) }]]))).toBe(
      0,
    );
    expect(rewritePictures(pdf, new Map([[key, smaller]]))).toBe(1);
  });

  it('writes the file smaller: the duplicates and what nothing reaches left out, its drawing compressed', async () => {
    const before = duplicatesPdf();
    const reduced = (await reduceSize(before, REDUCE_PRESET_SETTINGS.light, null))!;
    expect(reduced.duplicates).toBe(3);
    expect(reduced.bytes.length).toBeLessThan(before.length / 2);
    const text = new TextDecoder('latin1').decode(reduced.bytes);
    expect(text).not.toContain('an object nothing reaches');
    expect(text).toContain('/FlateDecode');
    const after = (await openWriter(reduced.bytes, null))!;
    expect(after.getPages()).toHaveLength(2);
    const [first, second] = usedOf(after);
    expect(second).toEqual(first);
    const drawing = dictOf(after, after.getPages()[0]!.dict.get('Contents')) as PdfStream;
    expect(new TextDecoder().decode(drawing.getDecodedData())).toContain('/P Do');
  });

  it('never touches the bytes handed in', async () => {
    const before = duplicatesPdf();
    const copy = before.slice();
    await reduceSize(before, REDUCE_PRESET_SETTINGS.light, null);
    expect(before).toEqual(copy);
  });

  it('makes a file it wrote no smaller a second time', async () => {
    const once = (await reduceSize(duplicatesPdf(), REDUCE_PRESET_SETTINGS.light, null))!;
    const twice = (await reduceSize(once.bytes, REDUCE_PRESET_SETTINGS.light, null))!;
    expect(twice.duplicates).toBe(0);
    expect(twice.bytes.length).toBeGreaterThanOrEqual(once.bytes.length);
  });

  it('rewrites a file with nothing to join, as a cross-reference stream from version 1.5', async () => {
    const before = await textPdf(2);
    const reduced = (await reduceSize(before, REDUCE_PRESET_SETTINGS.light, null))!;
    expect(reduced.duplicates).toBe(0);
    expect(reduced.bytes).not.toEqual(before);
    expect(new TextDecoder('latin1').decode(reduced.bytes)).toContain('/XRef');
  });

  it('writes a cross-reference table below version 1.5', async () => {
    const reduced = (await reduceSize(duplicatesPdf('1.4'), REDUCE_PRESET_SETTINGS.light, null))!;
    const text = new TextDecoder('latin1').decode(reduced.bytes);
    expect(text).toContain('\nxref\n');
    expect(text).not.toContain('/Type /XRef');
  });

  it('keeps a protected file protected', async () => {
    const before = await protectedPdf({ userPassword: 'open', ownerPassword: 'owner' });
    const reduced = (await reduceSize(before, REDUCE_PRESET_SETTINGS.light, 'open'))!;
    expect(await openWriter(reduced.bytes, null)).toBeNull();
    expect((await openWriter(reduced.bytes, 'open'))?.getPages()).toHaveLength(2);
  });

  it('answers none for a file it cannot read', async () => {
    expect(
      await reduceSize(new TextEncoder().encode('not a pdf'), REDUCE_PRESET_SETTINGS.light, null),
    ).toBeNull();
  });
});
