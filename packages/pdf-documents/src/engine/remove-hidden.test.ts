// redaction-and-protection.md "What each row reads and removes": the search and the removal over a whole file, the
// rows the writer reads and the rows drawn on pages (hidden layers, hidden text, recognised text, cropped-off content,
// overlapping objects), each counted with its pages and taken away only where ticked.
import { PDF, PdfArray, PdfDict, PdfRef } from '@libpdf/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HiddenInformation, type HiddenKind, type HiddenRemoval } from '../hidden-information';
import {
  HIDDEN_PAGE_WORDS as WORDS,
  hiddenInformationPdf,
  hiddenPagesPdf,
  pageContentsOf,
  pageTextsOf,
  readerWasm,
} from '../testing/fixtures';
import { LAYER_OFF_KEY } from './hidden-layers-file';
import { startReader, type Pdfium } from './reader';
import { ReaderFile } from './reader-file';
import { findHidden, removeHidden } from './remove-hidden';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Each annotation of page one, by its subtype. */
function subtypesOf(pdf: PDF): (string | undefined)[] {
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const list = pdf.getPages()[0]!.dict.getArray('Annots', resolve) ?? new PdfArray([]);
  return list
    .toArray()
    .map((each) => (resolve(each as PdfRef) as PdfDict).getName('Subtype')?.value);
}

const removal = (kinds: readonly HiddenKind[]): HiddenRemoval => ({
  kinds: new Set(kinds),
  marks: 'remove',
  keepTitle: true,
});

/** `hiddenPagesPdf` with `kinds` removed, its pages' text and content, and the file's bytes as text. */
async function removedFrom(kinds: readonly HiddenKind[]) {
  const written = HiddenInformation.file(
    await removeHidden(pdfium, hiddenPagesPdf(), removal(kinds), null),
  );
  if (!written) throw new Error('not written');
  return {
    written,
    texts: await pageTextsOf(written.bytes),
    contents: await pageContentsOf(written.bytes),
    pdf: await PDF.load(written.bytes),
  };
}

describe('findHidden', () => {
  it('counts each row drawn on pages, with its pages', async () => {
    const found = await findHidden(pdfium, hiddenPagesPdf(), null);
    // Notes, which is off, and the membership "not Plan".
    expect(found?.hiddenLayers).toEqual({ count: 2, pages: [0] });
    // Invisible, white over nothing, off the shown page, wholly under a later picture.
    expect(found?.hiddenText).toEqual({ count: 4, pages: [0] });
    expect(found?.recognisedText).toEqual({ count: 1, pages: [1] });
    expect(found?.croppedContent).toEqual({ count: 3, pages: [0] });
    expect(found?.overlapping).toEqual({ count: 1, pages: [0] });
  });

  it('finds none of them in a file whose pages hide nothing', async () => {
    const found = await findHidden(pdfium, hiddenInformationPdf(), null);
    expect(found?.hiddenText).toEqual({ count: 0, pages: [] });
    expect(found?.hiddenLayers).toEqual({ count: 0, pages: [] });
    expect(found?.marks.count).toBe(2);
  });

  it('answers none for bytes it cannot read', async () => {
    expect(await findHidden(pdfium, new Uint8Array([1, 2]), null)).toBeNull();
  });
});

describe('removeHidden', () => {
  it('removes hidden text, and keeps the shown and overlapped text and the recognised text', async () => {
    const { texts, written } = await removedFrom(['hiddenText']);
    for (const word of [WORDS.invisible, WORDS.white, WORDS.offPage, WORDS.covered])
      expect(texts[0]).not.toContain(word);
    expect(texts[0]).toContain(WORDS.shown);
    expect(texts[0]).toContain(WORDS.overlapped);
    expect(texts[1]).toContain(WORDS.recognised);
    expect(written.kinds).toEqual(['hiddenText', 'earlierSaves']);
  });

  it('keeps every layer and its marking where hidden layers are not ticked', async () => {
    const { contents, pdf } = await removedFrom(['hiddenText']);
    expect(contents[0]).toContain('/OC');
    expect(pdf.getLayers().map((layer) => [layer.name, layer.visible])).toEqual([
      ['Plan', true],
      ['Notes', false],
    ]);
  });

  it('removes recognised text only where ticked', async () => {
    const { texts } = await removedFrom(['recognisedText']);
    expect(texts[1]).not.toContain(WORDS.recognised);
    expect(texts[0]).toContain(WORDS.invisible);
  });

  it('removes what layers off draw, then every layer, leaving no word of its own', async () => {
    const { contents, pdf, written } = await removedFrom(['hiddenLayers']);
    // The blue square of Notes and the red one of "not Plan" are gone; Plan's green one stays.
    expect(contents[0]).not.toMatch(/(40|60) 180 10 10 re/);
    expect(contents[0]).toMatch(/20 180 10 10 re/);
    expect(pdf.getLayers()).toEqual([]);
    expect(subtypesOf(pdf)).toEqual(['Circle']);
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    const xobjects = pdf.getPages()[0]!.getResources().getDict('XObject', resolve)!;
    // The picture in Notes is drawn as an empty form: nothing drawn names a layer.
    const drawn = [...xobjects].map(([, ref]) => resolve(ref as PdfRef) as PdfDict);
    expect(drawn.map((each) => each.getName('Subtype')?.value).toSorted()).toEqual([
      'Form',
      'Image',
    ]);
    expect(drawn.some((each) => each.has('OC'))).toBe(false);
    expect(new TextDecoder('latin1').decode(written.bytes)).not.toContain(LAYER_OFF_KEY);
  });

  it('removes content wholly off the shown page, and never overlapping objects', async () => {
    const { contents, texts } = await removedFrom(['croppedContent', 'overlapping']);
    expect(contents[0]).not.toMatch(/(160 160 20 20|50 120 20 20|155 150 10 10) re/);
    expect(texts[0]).toContain(WORDS.overlapped);
  });

  it('draws the marks into the pages where they are flattened, and writes the file whole', async () => {
    const written = HiddenInformation.file(
      await removeHidden(
        pdfium,
        hiddenInformationPdf(),
        { kinds: new Set(['marks']), marks: 'flatten', keepTitle: true },
        null,
      ),
    );
    if (!written) throw new Error('not written');
    expect(written.kinds).toEqual(['marks', 'earlierSaves']);
    expect(written.flattened.length).toBeGreaterThan(0);
  });

  it('answers none for bytes it cannot read', async () => {
    expect(
      await removeHidden(pdfium, new Uint8Array([1, 2]), removal(['metadata']), null),
    ).toBeNull();
    expect(
      await removeHidden(
        pdfium,
        new Uint8Array([1, 2]),
        removal(['hiddenLayers', 'hiddenText']),
        null,
      ),
    ).toBeNull();
  });

  it('answers none where a step cannot be written', async () => {
    const ticked = removal(['hiddenLayers', 'hiddenText']);
    const generate = vi.spyOn(pdfium, 'FPDFPage_GenerateContent').mockReturnValue(false);
    expect(await removeHidden(pdfium, hiddenPagesPdf(), ticked, null)).toBeNull();
    generate.mockRestore();
    vi.spyOn(ReaderFile.prototype, 'writtenWhole').mockImplementation(() => {
      throw new Error('unwritten');
    });
    expect(await removeHidden(pdfium, hiddenPagesPdf(), ticked, null)).toBeNull();
    vi.restoreAllMocks();
    vi.spyOn(PDF.prototype, 'save').mockRejectedValue(new Error('unsaved'));
    expect(await removeHidden(pdfium, hiddenPagesPdf(), ticked, null)).toBeNull();
    expect(await findHidden(pdfium, hiddenPagesPdf(), null)).toBeNull();
  });
});
