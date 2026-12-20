// redaction-and-protection.md "What each row reads and removes": metadata, marks and comments, field values,
// embedded files, scripts and actions, earlier saves, thumbnails and private data, and links, each counted with its
// pages and taken away as its row says; what no row was ticked for is kept.
import { PDF, PdfArray, PdfDict, PdfRef } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import type { HiddenKind } from '../hidden-information';
import { hiddenInformationPdf, textPdf } from '../testing/fixtures';
import { readSecurity } from './properties-tabs-file';
import {
  findFileHidden,
  findHidden,
  removeFileHidden,
  removeHidden,
} from './hidden-information-file';
import { openWriter } from './writer';

const busyPdf = hiddenInformationPdf;

const opened = async (bytes: Uint8Array) => (await openWriter(bytes, null))!;

/** Every annotation of page one, by its subtype, as the file lists them. */
const subtypesOf = (pdf: PDF) => {
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const list = pdf.getPages()[0]!.dict.getArray('Annots', resolve)?.toArray() ?? [];
  return list.map((each) => {
    const dict = (each instanceof PdfRef ? pdf.getObject(each) : each) as PdfDict;
    return dict.getName('Subtype')?.value;
  });
};

/** The file after `kinds` were taken away and it was written whole, read again. */
async function removed(
  kinds: readonly HiddenKind[],
  options: { marks?: 'remove' | 'flatten'; keepTitle?: boolean } = {},
) {
  const pdf = await opened(busyPdf());
  removeFileHidden(pdf, new Set(kinds), {
    marks: options.marks ?? 'remove',
    keepTitle: options.keepTitle ?? true,
  });
  return opened(await pdf.save());
}

describe('findFileHidden', () => {
  it('counts each row the writer reads, with the pages its marks and links are on', async () => {
    const bytes = busyPdf();
    const found = findFileHidden(await opened(bytes), bytes);
    expect(found.metadata).toEqual({ count: 4, pages: [] });
    // The highlight and the pinned file: not the link, the field nor the highlight's pop-up.
    expect(found.marks).toEqual({ count: 2, pages: [0] });
    expect(found.fieldValues).toEqual({ count: 2, pages: [] });
    expect(found.embeddedFiles).toEqual({ count: 2, pages: [0] });
    expect(found.links).toEqual({ count: 2, pages: [0] });
    expect(found.privateData).toEqual({ count: 2, pages: [] });
    expect(found.earlierSaves).toEqual({ count: 0, pages: [] });
    expect(found.scripts.count).toBeGreaterThanOrEqual(4);
  });

  it('finds nothing in a plain file', async () => {
    const bytes = await textPdf(1);
    const found = findFileHidden(await opened(bytes), bytes);
    for (const kind of ['marks', 'fieldValues', 'embeddedFiles', 'scripts', 'links'] as const)
      expect(found[kind].count).toBe(0);
  });

  it('counts each update appended after the first save', async () => {
    const pdf = await PDF.load(await textPdf(1));
    pdf.setTitle('Once');
    const once = await pdf.save({ incremental: true });
    const again = await PDF.load(once);
    again.setTitle('Twice');
    const twice = await again.save({ incremental: true });
    expect(findFileHidden(await opened(twice), twice).earlierSaves.count).toBe(2);
  });
});

describe('removeFileHidden', () => {
  it('empties the metadata but the title where kept, and takes the XMP away', async () => {
    const kept = await removed(['metadata']);
    expect(kept.getTitle()).toBe('Lease');
    expect(kept.getAuthor()).toBeUndefined();
    expect(kept.getCatalog().has('Metadata')).toBe(false);
    const all = await removed(['metadata'], { keepTitle: false });
    expect(all.getTitle()).toBeUndefined();
  });

  it('takes the marks away with their pop-ups, keeping fields and links', async () => {
    expect(subtypesOf(await removed(['marks']))).toEqual(['Link', 'Link', 'Widget']);
  });

  it('leaves the marks where they are flattened elsewhere', async () => {
    expect(subtypesOf(await removed(['marks'], { marks: 'flatten' }))).toContain('Highlight');
  });

  it('takes the links away where ticked', async () => {
    expect(subtypesOf(await removed(['links']))).not.toContain('Link');
  });

  it('takes the embedded files away, pinned files with their marks', async () => {
    const pdf = await removed(['embeddedFiles']);
    expect(subtypesOf(pdf)).not.toContain('FileAttachment');
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    expect(pdf.getCatalog().getDict('Names', resolve)?.has('EmbeddedFiles')).toBe(false);
  });

  it('empties every value and default value, and takes the XFA away', async () => {
    const pdf = await removed(['fieldValues']);
    const field = pdf.getForm()!.getFields()[0]!;
    expect(field.getValue()).toBe('');
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    expect(pdf.getCatalog().getDict('AcroForm', resolve)?.has('XFA')).toBe(false);
  });

  it('takes away every script and every action LiveDoc never performs, keeping the ones it follows', async () => {
    const pdf = await removed(['scripts']);
    const read = readSecurity(pdf, false);
    expect(read.scripts).toBe(0);
    expect([...read.wanted]).toEqual([]);
    const links = pdf
      .getPages()[0]!
      .getAnnotations()
      .filter((annotation) => annotation.type === 'Link')
      .map((annotation) => annotation.dict.has('A'));
    expect(links).toEqual([true, false]);
  });

  it('takes the thumbnails and other programs’ private data away, keeping LiveDoc’s own', async () => {
    const pdf = await removed(['privateData']);
    expect(pdf.getPages()[0]!.dict.has('Thumb')).toBe(false);
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    const pieces = pdf.getCatalog().getDict('PieceInfo', resolve);
    expect([...(pieces ?? new PdfDict())].map(([key]) => key.value)).toEqual(['LiveDoc']);
  });

  it('keeps everything no row was ticked for', async () => {
    const pdf = await removed([]);
    expect(subtypesOf(pdf)).toHaveLength(6);
    expect(pdf.getTitle()).toBe('Lease');
    expect(pdf.getPages()[0]!.dict.get('Annots')).toBeInstanceOf(PdfArray);
  });
});

describe('removeHidden', () => {
  it('draws the marks into the pages where they are flattened, and writes the file whole', async () => {
    const written = await removeHidden(
      busyPdf(),
      { kinds: new Set(['marks']), marks: 'flatten', keepTitle: true },
      null,
    );
    if (!written) throw new Error('not written');
    expect(written.kinds).toEqual(['marks', 'earlierSaves']);
    expect(subtypesOf(await opened(written.bytes))).not.toContain('Highlight');
  });

  it('answers none for bytes it cannot read', async () => {
    const removal = {
      kinds: new Set<HiddenKind>(['metadata']),
      marks: 'remove',
      keepTitle: true,
    } as const;
    expect(await removeHidden(new Uint8Array([1, 2]), removal, null)).toBeNull();
    expect(await findHidden(new Uint8Array([1, 2]), null)).toBeNull();
  });

  it('reads every row, those of the pages none until they are read', async () => {
    const found = await findHidden(busyPdf(), null);
    expect(found?.hiddenText).toEqual({ count: 0, pages: [] });
    expect(found?.marks.count).toBe(2);
  });
});
