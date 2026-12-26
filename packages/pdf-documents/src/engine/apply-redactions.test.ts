// redaction-and-protection.md "Applying", "What applying does to the content", "The test of a redaction": every
// redaction applied over a bake, what lay under each gone from the page and from the file, the look when applied drawn,
// and text left under a mark refusing the file.
import { PDF, PdfArray, PdfDict, PdfRef, PdfStream } from '@libpdf/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PdfEngine, PdfOpened } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark, type Box } from '../mark';
import { PdfChange, PdfChangeset } from '../pdf-change';
import {
  markFaceFiles,
  pageContentsOf,
  pageTextsOf,
  readerWasm,
  textPdf,
} from '../testing/fixtures';
import { REDACTABLE as R, redactablePdf } from '../testing/redaction-fixtures';
import { redactionWays, WAY_BOX } from '../testing/redaction-ways';
import { applyRedactions } from './apply-redactions';
import { createPdfEngine } from './index';
import { startReader, type Pdfium } from './reader';

let engine: PdfEngine;
let pdfium: Pdfium;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
  pdfium = await startReader(readerWasm());
});

afterEach(() => {
  vi.restoreAllMocks();
});

const opened = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

const at = Date.UTC(2026, 11, 21, 9, 0, 0);

/** `stored` baked with a redaction mark over each box, each with the look given; the bake's bytes. */
async function bakedWith(
  stored: Uint8Array<ArrayBuffer>,
  looks: readonly { readonly box: Box; readonly [key: string]: unknown }[],
): Promise<Uint8Array> {
  const page = opened(await engine.open(stored))[0]!.name;
  const marks = looks.map(({ box, ...look }, n) =>
    Mark.parse({
      id: `r${n}`,
      kind: 'redaction',
      page,
      colour: '#d93025',
      opacity: 1,
      author: 'Ada Lovelace',
      createdAt: at,
      modifiedAt: at,
      quads: [Mark.quadOf(box)],
      text: '',
      ...look,
    }),
  );
  if (!marks.every(Boolean)) throw new Error('a mark did not parse');
  const doc = PdfLiveChanges.load();
  const made = PdfChangeset.apply(
    doc,
    marks.map((mark) => PdfChange.addMark(mark!)),
  );
  if (!made.ok) throw new Error(made.refusal);
  const baked = await engine.bake(PdfLiveChanges.encode(doc));
  if (!baked.ok) throw new Error(baked.refusal);
  return baked.bytes;
}

/** Every object a file holds, by its number up to its trailer's `Size`. */
function objectsOf(pdf: PDF, bytes: Uint8Array) {
  const sizes = [...new TextDecoder('latin1').decode(bytes).matchAll(/\/Size (\d+)/g)];
  const size = Number(sizes.at(-1)?.[1] ?? 0);
  return Array.from({ length: size }, (_, n) => pdf.getObject(PdfRef.of(n + 1, 0)));
}

/** Every stream of a file decoded, as Latin-1 text, and its dictionaries' strings: what a search of the file finds. */
async function everythingIn(bytes: Uint8Array): Promise<string> {
  const raw = new TextDecoder('latin1').decode(bytes);
  const pdf = await PDF.load(bytes.slice());
  const streams = objectsOf(pdf, bytes)
    .filter((object): object is PdfStream => object instanceof PdfStream)
    .map((each) => {
      try {
        return new TextDecoder('latin1').decode(each.getDecodedData());
      } catch {
        return '';
      }
    });
  return [raw, ...streams].join('\n');
}

/** Page one's annotations, each resolved. */
function annotationsOf(pdf: PDF): PdfDict[] {
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const list = pdf.getPages()[0]!.dict.getArray('Annots', resolve) ?? new PdfArray([]);
  return list.toArray().map((each) => resolve(each as PdfRef) as PdfDict);
}

const LOOKS = [
  { box: R.secretBox, text: R.secret, fill: '#000000' },
  {
    box: R.formBox,
    fill: '#000000',
    overlay: { words: 'Exemption 6', size: 9, colour: '#ffffff' },
  },
  { box: R.pictureBox },
  {
    box: R.areaBox,
    fill: '#1a73e8',
    overlay: { words: 'Withheld', font: 'Lora', size: 10, colour: '#ffffff', repeat: true },
  },
] as const;

describe('applyRedactions', () => {
  it('removes the words under a mark, keeps the rest of the line, and cuts a form’s words', async () => {
    const applied = await applyRedactions(pdfium, await bakedWith(redactablePdf(), LOOKS), null);
    if (!applied.ok) throw new Error(applied.why);
    expect(applied).toMatchObject({ applied: 4, pages: 1, widened: 0 });
    // The four redactions by their ids, the square under one by its name, the link and widget by their objects.
    expect(applied.markIds.slice(0, 4)).toEqual(['r0', 'r1', 'r2', 'r3']);
    expect(applied.markIds).toContain('under');
    expect(applied.markIds).toHaveLength(9);
    const [one, two] = await pageTextsOf(applied.bytes);
    expect(one).toContain('Alpha');
    expect(one).toContain('Omega');
    expect(one).toContain('kept');
    expect(one).not.toContain(R.secret);
    expect(one).not.toContain('FORMWORD');
    expect(two).toBe(R.pageTwo);
    const all = await everythingIn(applied.bytes);
    for (const gone of [R.secret, 'FORMWORD', R.link, R.fieldValue, R.twoValue])
      expect(all, gone).not.toContain(gone);
  });

  it('draws each mark’s look when applied: its fill, and its overlay words in their font', async () => {
    const applied = await applyRedactions(pdfium, await bakedWith(redactablePdf(), LOOKS), null);
    if (!applied.ok) throw new Error(applied.why);
    const [one] = await pageTextsOf(applied.bytes);
    expect(one).toContain('Exemption 6');
    expect(one).toContain('Withheld');
    const all = await everythingIn(applied.bytes);
    // Black, and #1a73e8, as the file writes a colour channel.
    expect(all).toContain('0.002 0.002 0.002 rg');
    expect(all).toContain('0.104 0.453 0.912 rg');
    expect(all).toMatch(/\/BaseFont ?\/[A-Z]{6}\+Lora-Regular/);
  });

  it('changes the picture’s own pixels under a mark, not beside it', async () => {
    const applied = await applyRedactions(pdfium, await bakedWith(redactablePdf(), LOOKS), null);
    if (!applied.ok) throw new Error(applied.why);
    const pdf = await PDF.load(applied.bytes);
    const pictures = objectsOf(pdf, applied.bytes).filter(
      (each): each is PdfStream =>
        each instanceof PdfStream && each.getName('Subtype')?.value === 'Image',
    );
    expect(pictures).toHaveLength(1);
    // Written again by the reader, in whatever channels it chose: half its pixels, the column under the mark, changed.
    const pixels = [...pictures[0]!.getDecodedData()];
    expect(pixels.filter((n) => n === 0x7a)).toHaveLength(pixels.length / 2);
  });

  it('removes the link, mark, reply and field values under a mark and no Redact is left', async () => {
    const applied = await applyRedactions(pdfium, await bakedWith(redactablePdf(), LOOKS), null);
    if (!applied.ok) throw new Error(applied.why);
    const pdf = await PDF.load(applied.bytes);
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    const left = annotationsOf(pdf);
    expect(left.map((dict) => dict.getName('Subtype')?.value).toSorted()).toEqual([
      'Link',
      'Widget',
    ]);
    const fields = pdf
      .getCatalog()
      .getDict('AcroForm', resolve)!
      .getArray('Fields', resolve)!
      .toArray()
      .map((each) => resolve(each as PdfRef) as PdfDict);
    expect(fields.map((field) => field.getString('T')?.asString())).toEqual(['two']);
    expect(fields[0]!.has('V')).toBe(false);
    const kids = fields[0]!.getArray('Kids', resolve)!.toArray();
    expect(kids).toHaveLength(1);
    expect((resolve(kids[0] as PdfRef) as PdfDict).has('AP')).toBe(false);
  });

  it('cuts a line under a mark into its runs either side, and a fill into its area outside', async () => {
    const applied = await applyRedactions(
      pdfium,
      await bakedWith(redactablePdf(), [{ box: R.shapeBox }, { box: [220, 220, 300, 300] }]),
      null,
    );
    if (!applied.ok) throw new Error(applied.why);
    const [content] = await pageContentsOf(applied.bytes);
    // The line, in its colour, width and dashes: from 10 to 100 and from 160 to 220, between and past the marks nothing.
    expect(content).toMatch(/0 1 0 RG 2 w \[6 3\] 1 d 10 240 m 100 240 l 160 240 m 220 240 l S/);
    expect(content).not.toContain('290 240');
    // The square, in its colour: only what is left of 220.
    expect(content).toContain('1 0 0 rg 0 G 200 230 20 50 re f');
    expect(content).not.toContain('80 50 re');
    // A curve no mark meets is left as it is.
    expect(content).toContain('200 10 m 220 30 260 30 280 10 c S');
  });

  it('takes the words under a mark out of bookmarks and alternative text, and removes recognised text', async () => {
    const applied = await applyRedactions(
      pdfium,
      await bakedWith(redactablePdf(), [
        LOOKS[0],
        { box: R.recognisedBox },
        { box: [20, 199, 26, 211] },
      ]),
      null,
    );
    if (!applied.ok) throw new Error(applied.why);
    const pdf = await PDF.load(applied.bytes);
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    const outlines = pdf.getCatalog().getDict('Outlines', resolve)!;
    const bookmark = outlines.getDict('First', resolve)!;
    // The A a mark covered alone is too short to take out anywhere else.
    expect(bookmark.getString('Title')?.asString()).toBe('About  plans');
    const root = pdf.getCatalog().getDict('StructTreeRoot', resolve)!;
    const figure = resolve(root.getArray('K', resolve)!.toArray()[0] as PdfRef) as PdfDict;
    expect(figure.getString('Alt')?.asString()).toBe('A chart of  numbers');
    expect(figure.getString('ActualText')?.asString()).toBe('');
    const all = await everythingIn(applied.bytes);
    expect(all).not.toContain(R.secret);
    expect(all).not.toContain(R.recognised);
  });

  it('counts a mark that removed more than it covered as widened', async () => {
    // Over the right of S and the left of E in SECRET: neither glyph's middle is under it.
    const applied = await applyRedactions(
      pdfium,
      await bakedWith(redactablePdf(), [{ box: [59, 197, 63, 209], fill: '#000000' }]),
      null,
    );
    if (!applied.ok) throw new Error(applied.why);
    expect(applied.widened).toBe(1);
    expect((await pageTextsOf(applied.bytes))[0]).not.toContain(R.secret);
  });

  it('answers none for a file with no redaction, and unreadable for bytes it cannot read', async () => {
    expect(await applyRedactions(pdfium, await textPdf(1), null)).toEqual({
      ok: false,
      why: 'none',
    });
    expect(await applyRedactions(pdfium, new Uint8Array([1, 2]), null)).toEqual({
      ok: false,
      why: 'unreadable',
    });
  });

  it('refuses the file where text is left under a mark, counting it', async () => {
    const baked = await bakedWith(redactablePdf(), [LOOKS[0]]);
    vi.spyOn(pdfium, 'EPDFPage_ApplyRedactions').mockReturnValue(true);
    expect(await applyRedactions(pdfium, baked, null)).toEqual({
      ok: false,
      why: 'text-left',
      textLeft: R.secret.length,
    });
  });

  it('refuses the file where the reader left the pixels of a picture under a mark', async () => {
    const { pdf } = redactionWays(WAY_BOX)['picture on the page']!;
    vi.spyOn(pdfium, 'EPDFPage_ApplyRedactions').mockReturnValue(true);
    const log = vi.fn();
    const refused = await applyRedactions(pdfium, pdf, null, log);
    expect(refused).toEqual({ ok: false, why: 'content-left' });
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[pdf\] redaction-left .*picture=1/));
  });

  it('counts a character its font maps to a code that is no character’s', async () => {
    const baked = await bakedWith(redactablePdf(), [LOOKS[0]]);
    const read = pdfium.FPDFText_GetUnicode.bind(pdfium);
    for (const code of [0xdf_ff_e0, -257382528]) {
      vi.spyOn(pdfium, 'FPDFText_GetUnicode').mockImplementation((text, at) =>
        at === 0 ? code : read(text, at),
      );
      expect(await applyRedactions(pdfium, baked, null)).toMatchObject({ ok: true });
    }
  });

  it('refuses the file where a page would no longer draw what stands beside a mark', async () => {
    const baked = await bakedWith(redactablePdf(), [LOOKS[0]]);
    // The reader writes the page without its last object: what it lost is seen, whatever it is.
    const generate = pdfium.FPDFPage_GenerateContent.bind(pdfium);
    vi.spyOn(pdfium, 'FPDFPage_GenerateContent').mockImplementation((page) => {
      pdfium.FPDFPage_RemoveObject(page, pdfium.FPDFPage_GetObject(page, 0));
      return generate(page);
    });
    const log = vi.fn();
    expect(await applyRedactions(pdfium, baked, null, log)).toEqual({
      ok: false,
      why: 'drawing-lost',
    });
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] page-lost page=1 share=0\.\d+$/),
    );
  });

  it('answers unwritten where the reader cannot apply a page', async () => {
    const baked = await bakedWith(redactablePdf(), [LOOKS[0]]);
    vi.spyOn(pdfium, 'EPDFPage_ApplyRedactions').mockReturnValue(false);
    expect(await applyRedactions(pdfium, baked, null)).toEqual({ ok: false, why: 'unwritten' });
  });
});

// redaction-and-protection.md "A redaction mark": In the file, its `RO` its look when applied.
describe('a redaction mark baked', () => {
  it('carries its look when applied as RO, an artifact; none where it draws nothing', async () => {
    const baked = await bakedWith(redactablePdf(), [LOOKS[1], LOOKS[2]]);
    const pdf = await PDF.load(baked);
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    const [worded, bare] = annotationsOf(pdf).filter(
      (dict) => dict.getName('Subtype')?.value === 'Redact',
    );
    const overlay = resolve(worded!.get('RO') as PdfRef) as PdfStream;
    const drawn = new TextDecoder('latin1').decode(overlay.getDecodedData());
    expect(drawn).toMatch(/^\/Artifact << \/LDr true >> BDC\n/);
    expect(drawn).toContain('(Exemption 6) Tj');
    expect(bare!.has('RO')).toBe(false);
  });
});

describe('the engine’s applyRedactions', () => {
  it('answers the file applied, read again as a file with no redaction marks', async () => {
    const applied = await engine.applyRedactions(
      await bakedWith(redactablePdf(), [LOOKS[0], LOOKS[3]]),
    );
    if (!applied.ok) throw new Error(applied.why);
    opened(await engine.open(applied.bytes));
    const marks = await engine.fileMarks(0);
    expect(marks.filter((mark) => mark.mark?.kind === 'redaction')).toEqual([]);
  });
});
