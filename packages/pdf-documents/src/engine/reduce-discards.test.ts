// document-tools.md "Smallest, in the file": thumbnails taken away; other programs' private data taken out of every
// page-piece dictionary, LiveDoc's own kept; named destinations nothing names taken away, those named kept.
import { PdfArray, PdfDict, PdfStream, PdfString, type PDF } from '@libpdf/core';
import { REDUCE_PRESET_SETTINGS } from '../reduce-settings';
import { describe, expect, it } from 'vitest';
import {
  embeddedFilesPdf,
  outlinePdf,
  scriptedPdf,
  smallestPdf,
  rawPdf,
  textPdf,
} from '../testing/fixtures';
import { taggedPdf } from '../testing/tagged';
import {
  dropBookmarks,
  dropScripts,
  dropTags,
  dropEmbeddedFiles,
  dropPrivateData,
  dropThumbnails,
  dropUnusedDestinations,
} from './reduce-discards';
import { reduceSize } from './reduce-size';
import { openWriter } from './writer';

const opened = async (bytes: Uint8Array = smallestPdf()) => (await openWriter(bytes, null))!;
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
    expect(listed.map((each) => new TextDecoder().decode(each.bytes))).toEqual(['chapter', 'link']);
    expect(keysOf(pdf.getCatalog().getDict('Dests'))).toEqual(['opening']);
  });

  it('takes nothing from a file with none of them', async () => {
    const pdf = await opened(await textPdf(1));
    expect([dropThumbnails(pdf), dropPrivateData(pdf), dropUnusedDestinations(pdf)]).toEqual([
      0, 0, 0,
    ]);
  });

  it('counts each in the rewrite, and leaves them out of it', async () => {
    const reduced = (await reduceSize(smallestPdf(), REDUCE_PRESET_SETTINGS.smallest, null))!;
    expect(reduced).toMatchObject({ thumbnails: 1, private: 3, destinations: 2 });
    const text = new TextDecoder('latin1').decode(reduced.bytes);
    expect(text).not.toContain('stale');
    expect(text).toContain('/LiveDoc');
    const light = (await reduceSize(smallestPdf(), REDUCE_PRESET_SETTINGS.light, null))!;
    expect(light).toMatchObject({ thumbnails: 0, private: 0, destinations: 0 });
  });
});

// document-tools.md "Advanced": bookmarks, embedded files, form scripts and tags, each taken away where asked.
describe('what Advanced takes away', () => {
  const advanced = (discard: Partial<typeof REDUCE_PRESET_SETTINGS.advanced.discard>) => ({
    ...REDUCE_PRESET_SETTINGS.advanced,
    colour: { dpi: null, quality: 'high' as const },
    grey: { dpi: null, quality: 'high' as const },
    discard: { ...REDUCE_PRESET_SETTINGS.advanced.discard, ...discard },
  });
  const textOf = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

  it('takes the bookmarks away', async () => {
    const pdf = await opened(outlinePdf());
    expect(dropBookmarks(pdf)).toBe(true);
    expect(pdf.getCatalog().has('Outlines')).toBe(false);
    expect((await reduceSize(outlinePdf(), advanced({ bookmarks: true }), null))!.removed).toEqual([
      'bookmarks',
    ]);
  });

  it('takes the embedded files away', async () => {
    const pdf = await opened(embeddedFilesPdf());
    expect(dropEmbeddedFiles(pdf)).toBe(true);
    expect(pdf.getCatalog().getDict('Names')?.has('EmbeddedFiles') ?? false).toBe(false);
  });

  it('takes every field’s scripts and the calculation order away', async () => {
    const reduced = (await reduceSize(scriptedPdf(), advanced({ scripts: true }), null))!;
    expect(reduced.removed).toEqual(['scripts']);
    const text = textOf(reduced.bytes);
    for (const gone of ['/AA', '/CO', 'AFNumber_Format']) expect(text).not.toContain(gone);
    expect(text).toContain('(qty)');
  });

  it('takes the tags away', async () => {
    const reduced = (await reduceSize(taggedPdf(), advanced({ tags: true }), null))!;
    expect(reduced.removed).toEqual(['tags']);
    const text = textOf(reduced.bytes);
    for (const gone of ['/StructTreeRoot', '/MarkInfo', '/StructParents'])
      expect(text).not.toContain(gone);
  });

  it('takes nothing the file does not hold, and nothing unasked', async () => {
    expect(
      (await reduceSize(
        await textPdf(1),
        advanced({ bookmarks: true, scripts: true, tags: true }),
        null,
      ))!.removed,
    ).toEqual([]);
    expect((await reduceSize(taggedPdf(), advanced({}), null))!.removed).toEqual([]);
  });
});

// A file of the cases the presets meet only rarely: a form drawn twice and drawing itself, a picture beside it, a
// name tree read through repeated kids with a key that is no string, named destinations named by a name, a string
// and an open action, a field with kids and scripts on both it and its widget, and the document's own scripts.
function edgesPdf(): Uint8Array<ArrayBuffer> {
  const stream = (dict: string, body: string) =>
    `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Names 4 0 R /Dests 5 0 R /OpenAction (start) /AcroForm 6 0 R /PieceInfo << /Other << /Data 1 >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /F 7 0 R /G 7 0 R /I 8 0 R >> >> /Annots [11 0 R 12 0 R 10 0 R 13 0 R] /PieceInfo << /LiveDoc << /Data 1 >> >> >>',
    '<< /Dests 9 0 R /JavaScript << /Names [] >> >>',
    '<< /start [3 0 R /Fit] /unused [3 0 R /Fit] >>',
    '<< /Fields [14 0 R] /CO [14 0 R] >>',
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 10 10] /Resources << /XObject << /H 7 0 R >> >> /PieceInfo << /Other << /Data 1 >> >>',
      '',
    ),
    stream(
      '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8',
      'x',
    ),
    '<< /Kids [15 0 R 15 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /Parent 14 0 R /Rect [0 0 10 10] /AA << /K 16 0 R >> >>',
    '<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] /Dest /a >>',
    '<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] /A << /S /GoTo /D (b) >> >>',
    '<< /Type /Annot /Subtype /Text /Rect [0 0 10 10] >>',
    '<< /T (f) /FT /Tx /AA << /K 16 0 R >> /Kids [10 0 R] >>',
    '<< /Names [(a) [3 0 R /Fit] (b) [3 0 R /Fit] (c) [3 0 R /Fit] 42 [3 0 R /Fit]] >>',
    '<< /S /JavaScript /JS (1) >>',
  ]);
}

// An entry of `owner`, its reference followed.
const entryOf = (pdf: PDF, owner: PdfDict, key: string) =>
  owner.get(key, (ref) => pdf.getObject(ref)) as PdfDict | undefined;

describe('the rare cases', () => {
  it('takes private data from a form drawn twice once, and the catalogue’s emptied entry away', async () => {
    const pdf = await opened(edgesPdf());
    expect(dropPrivateData(pdf)).toBe(2);
    expect(pdf.getCatalog().has('PieceInfo')).toBe(false);
    expect(keysOf(pieceOf(pdf, pdf.getPages()[0]!.dict))).toEqual(['LiveDoc']);
  });

  it('keeps the names a name, a string and an open action go to, and rewrites the tree of the rest', async () => {
    const pdf = await opened(edgesPdf());
    expect(dropUnusedDestinations(pdf)).toBe(2);
    const tree = entryOf(pdf, entryOf(pdf, pdf.getCatalog(), 'Names')!, 'Dests')!.getArray(
      'Names',
    )!;
    const listed = tree.toArray().filter((each) => each instanceof PdfString);
    expect(listed.map((each) => new TextDecoder().decode(each.bytes))).toEqual(['a', 'b']);
    expect(keysOf(entryOf(pdf, pdf.getCatalog(), 'Dests'))).toEqual(['start']);
  });

  it('takes a field’s, its widget’s and the document’s scripts away, keeping the other names', async () => {
    const pdf = await opened(edgesPdf());
    expect(dropScripts(pdf)).toBe(true);
    expect(dropScripts(pdf)).toBe(false);
    expect(keysOf(entryOf(pdf, pdf.getCatalog(), 'Names'))).toEqual(['Dests']);
    expect(dropEmbeddedFiles(pdf)).toBe(false);
    expect(pdf.getCatalog().has('Names')).toBe(true);
    expect(dropTags(pdf)).toBe(false);
  });
});
