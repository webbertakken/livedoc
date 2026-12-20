// document-tools.md "Smallest, in the file": thumbnails taken away; other programs' private data taken out of every
// page-piece dictionary, LiveDoc's own kept; named destinations nothing names taken away, those named kept.
import { PdfArray, PdfDict, PdfStream, PdfString, type PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { smallestPdf, textPdf } from '../testing/fixtures';
import { dropPrivateData, dropThumbnails, dropUnusedDestinations } from './reduce-discards';
import { reduceSize } from './reduce-size';
import { openWriter } from './writer';

const opened = async (bytes = smallestPdf()) => (await openWriter(bytes, null))!;
const keysOf = (dict: PdfDict | undefined) =>
  [...(dict ?? new PdfDict())].map(([key]) => key.value);
const pieceOf = (pdf: PDF, owner: PdfDict) =>
  owner.get('PieceInfo', (ref) => pdf.getObject(ref)) as PdfDict;

describe('what Smallest takes away', () => {
  it('takes every page’s thumbnail away', async () => {
    const pdf = await opened();
    expect(dropThumbnails(pdf)).toBe(1);
    expect(pdf.getPages()[0]!.dict.has('Thumb')).toBe(false);
  });

  it('takes other programs’ private data out, keeping LiveDoc’s own', async () => {
    const pdf = await opened();
    expect(dropPrivateData(pdf)).toBe(3);
    const page = pdf.getPages()[0]!.dict;
    const form = pdf.getObject(
      (page.get('Resources', (ref) => pdf.getObject(ref)) as PdfDict)
        .getDict('XObject')!
        .get('F') as never,
    ) as PdfStream;
    for (const owner of [pdf.getCatalog(), page, form])
      expect(keysOf(pieceOf(pdf, owner))).toEqual(['LiveDoc']);
  });

  it('takes away the named destinations nothing names', async () => {
    const pdf = await opened();
    expect(dropUnusedDestinations(pdf)).toBe(2);
    const names = pdf
      .getCatalog()
      .getDict('Names')!
      .getDict('Dests')!
      .getArray('Names') as PdfArray;
    const listed = names.toArray().filter((each) => each instanceof PdfString);
    expect(listed.map((each) => new TextDecoder().decode((each as PdfString).bytes))).toEqual([
      'chapter',
      'link',
    ]);
    expect(keysOf(pdf.getCatalog().getDict('Dests'))).toEqual(['opening']);
  });

  it('takes nothing from a file with none of them', async () => {
    const pdf = await opened(await textPdf(1));
    expect([dropThumbnails(pdf), dropPrivateData(pdf), dropUnusedDestinations(pdf)]).toEqual([
      0, 0, 0,
    ]);
  });

  it('counts each in the rewrite, and leaves them out of it', async () => {
    const reduced = (await reduceSize(smallestPdf(), 'smallest', null))!;
    expect(reduced).toMatchObject({ thumbnails: 1, private: 3, destinations: 2 });
    const text = new TextDecoder('latin1').decode(reduced.bytes);
    expect(text).not.toContain('stale');
    expect(text).toContain('/LiveDoc');
    const light = (await reduceSize(smallestPdf(), 'light', null))!;
    expect(light).toMatchObject({ thumbnails: 0, private: 0, destinations: 0 });
  });
});
