// document-tools.md "Light, in the file": duplicate pictures and font files made one, a picture whose soft mask was a
// duplicate compared after it; what nothing reaches left out; uncompressed streams compressed; a protected file kept
// protected; the bytes handed in never touched; a file that cannot be read none.
import { PdfDict, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { REDUCE_PRESET_SETTINGS } from '../reduce-settings';
import { describe, expect, it } from 'vitest';
import { duplicatesPdf, protectedPdf, textPdf } from '../testing/fixtures';
import { joinDuplicates, reduceSize } from './reduce-size';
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
