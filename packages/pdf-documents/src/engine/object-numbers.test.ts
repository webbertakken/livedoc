// docs/specs/035-pdf-documents/saving.md "Addition or rewrite": a rewrite keeps every object's number, so what is named
// by its object (a page; a mark or link the file gives no name) is the same one in the file written, whatever the
// rewrite leaves out. The writer's own save counted objects anew, which the repo's patch of it changes.
import { PDF, PdfName } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { madeWithout } from '../comments-taken';
import type { OfficeComment } from '@livedoc/document';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { PdfThreads } from '../threads';
import {
  fileAnnotationsOf,
  pageTextsOf,
  pageTurnsOf,
  rawPdf,
  readerWasm,
  spoiled,
  stream,
} from '../testing/fixtures';
import { createPdfEngine } from './index';

const words = (said: string) => stream('', `BT /F 20 Tf 72 700 Td (${said}) Tj ET`);
const page = (contents: number, marks = '') =>
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 8 0 R >> >> /Contents ${contents} 0 R ${marks} >>`;

/** Two pages after an object nothing reaches, the first with a drawing, a rectangle and a link the file does not name:
 *  left out and counted anew, each would take the number of the one before it. */
const unnamedPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R 5 0 R] /Count 2 >>',
    '<< /Unreached true >>',
    page(6, '/Annots [9 0 R 10 0 R 11 0 R]'),
    page(7),
    words('First'),
    words('Second'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Annot /Subtype /Ink /Rect [96 546 304 564] /InkList [[100 550 200 560 300 550]] /C [1 0 0] /F 4 >>',
    '<< /Type /Annot /Subtype /Square /Rect [100 600 250 700] /C [0 0 1] /F 4 >>',
    '<< /Type /Annot /Subtype /Link /Rect [100 300 250 320] /Border [0 0 0] /A << /S /URI /URI (https://example.com) >> >>',
  ]);

const DRAWING = 'o:9';
const ada = { key: 'k-ada', name: 'Ada', colour: '#112233' };
const comment: OfficeComment = { id: 'c-1', text: 'Is this right?', at: 1, author: ada };

type Live = ReturnType<typeof PdfLiveChanges.load>;

/** The file opened, and what `change` makes of it baked in; `change` is given the first page's name. */
async function baked(
  stored: Uint8Array<ArrayBuffer>,
  change: (doc: Live, first: string) => void,
): Promise<{ engine: PdfEngine; bytes: Uint8Array<ArrayBuffer>; kind: string }> {
  const engine = await createPdfEngine({ wasm: readerWasm(), log: () => {} });
  const opened = await engine.open(stored);
  if (!opened.ok) throw new Error('the fixture did not open');
  const doc = PdfLiveChanges.load();
  change(doc, opened.pages[0]!.name);
  const result = await engine.bake(PdfLiveChanges.encode(doc));
  if (!result.ok) throw new Error(result.refusal);
  return { engine, bytes: result.bytes, kind: result.kind };
}

const turn = (doc: Live, first: string) =>
  PdfChange.apply(doc, PdfChange.turnPage(first as never, null, 90)!);

const kinds = async (bytes: Uint8Array) => (await fileAnnotationsOf(bytes)).map(({ kind }) => kind);

/** The kind of mark LiveDoc's comment answers, and its object's number. */
async function answered(bytes: Uint8Array) {
  const [first] = (await PDF.load(bytes.slice())).getPages();
  const annotations = first!.getAnnotations();
  const irt = annotations.find(({ name }) => name === comment.id)?.dict.getRef('IRT');
  const mark = annotations.find(({ ref }) => ref?.objectNumber === irt?.objectNumber);
  return mark && `${mark.dict.getName('Subtype')?.value} o:${mark.ref?.objectNumber}`;
}

/** The file written whole: its catalogue set again, since the writer hands back a file nothing changed as it read it. */
async function writtenWhole(bytes: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDF.load(bytes.slice());
  pdf.getCatalog().set('Type', PdfName.of('Catalog'));
  return pdf.save();
}

describe("a rewrite keeps every object's number", () => {
  it('so a mark with no name is the one deleted, a page turned in the same bake', async () => {
    const { bytes, kind } = await baked(unnamedPdf(), (doc, first) => {
      turn(doc, first);
      PdfChange.apply(doc, PdfChange.removeFromFile(DRAWING, 'mark'));
    });
    expect(kind).toBe('rewrite');
    expect(await kinds(bytes)).toEqual(['Square', 'Link']);
  });

  it('so a comment answers the mark it was made on, a page turned in the same bake', async () => {
    const { bytes } = await baked(unnamedPdf(), (doc, first) => {
      turn(doc, first);
      PdfThreads.begin(doc, DRAWING, comment, null);
    });
    expect(await answered(bytes)).toBe(`Ink ${DRAWING}`);
  });

  it('so a thread finds its mark once the form is flattened', async () => {
    const { engine, bytes } = await baked(unnamedPdf(), (doc) =>
      PdfThreads.begin(doc, DRAWING, comment, null),
    );
    const flat = madeWithout(await engine.flatten(bytes, 'fields'));
    if (!flat) throw new Error('not flattened');
    expect(await answered(flat.bytes)).toBe(`Ink ${DRAWING}`);
  });

  it('so the page turned is the one asked, a page inserted in a file no addition can be made to', async () => {
    const { bytes } = await baked(spoiled(unnamedPdf()), (doc, first) => {
      PdfChange.apply(
        doc,
        PdfChange.insertPage('n:abcdefgh', { rank: 'zz', from: { size: [612, 792] } }),
      );
      turn(doc, first);
    });
    expect(await pageTextsOf(bytes)).toEqual(['First', 'Second', '']);
    expect(await pageTurnsOf(bytes)).toEqual([90, 0, 0]);
  });

  it('listing the numbers left between them as free, in one table from 0', async () => {
    const saved = Buffer.from(await writtenWhole(unnamedPdf())).toString('latin1');
    const [, first, count] = /xref\n(\d+) (\d+)\n/.exec(saved)!;
    expect([first, count]).toEqual(['0', '12']);
    const rows = saved.slice(saved.indexOf('xref\n')).split('\n').slice(2, 14);
    expect(rows.map((row) => row.trim().at(-1)).join('')).toBe('fnnfnnnnnnnn');
  });

  it('listing none free where the numbers lie far apart, so a small file asks for no large table', async () => {
    const apart = Buffer.from(unnamedPdf()).toString('latin1');
    const far = apart.replace('9 0 R 10', '900000 0 R 10').replace('9 0 obj', '900000 0 obj');
    const saved = await writtenWhole(Buffer.from(far, 'latin1'));
    expect(saved.byteLength).toBeLessThan(10_000);
    const again = await PDF.load(saved.slice());
    expect(
      again
        .getPages()[0]!
        .getAnnotations()
        .map(({ ref }) => ref?.objectNumber),
    ).toEqual([900_000, 10, 11]);
  });
});
