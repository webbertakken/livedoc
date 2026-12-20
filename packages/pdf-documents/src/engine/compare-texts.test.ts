// docs/specs/035-pdf-documents/document-tools.md "Comparing": the engine's worker compares the pages' texts the
// reader reads, and logs `[pdf] compare`.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { balancedPdf, comparePdfs, marksPdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

async function textsOf(bytes: Uint8Array<ArrayBuffer>): Promise<string[]> {
  const opened = await engine.open(bytes);
  if (!opened.ok) throw new Error('the fixture did not open');
  const texts = await Promise.all(opened.pages.map((_, index) => engine.pageText(index)));
  return texts.map((text) => text?.text ?? '');
}

describe('compareTexts', () => {
  it('compares the texts the reader reads, and logs what it found', async () => {
    const left = await textsOf(await textPdf(3));
    const right = await textsOf(await textPdf(2));
    const compared = await engine.compareTexts(left, right);
    expect(compared).toMatchObject({
      ok: true,
      differences: [{ kind: 'removed', left: 2 }],
    });
    expect(logged.at(-1)).toMatch(/^\[pdf\] compare pages=3 differences=1 ms=\d+$/u);
  });

  it('finds a word replaced and a page inserted between two versions', async () => {
    const { before, after } = await comparePdfs();
    const compared = await engine.compareTexts(await textsOf(before), await textsOf(after));
    expect(compared).toMatchObject({
      ok: true,
      differences: [
        { kind: 'replaced', left: 0, right: 0, leftWords: 'thirty', rightWords: 'sixty' },
        { kind: 'added', right: 1 },
      ],
    });
  });

  it('reads the picture changed and the mark added on the last pages', async () => {
    const { before, after } = await comparePdfs();
    await textsOf(before);
    const left = await engine.comparedObjects(2);
    await textsOf(after);
    const right = await engine.comparedObjects(3);
    expect(left?.pictures).toHaveLength(1);
    expect(right?.pictures).toHaveLength(1);
    expect(left!.pictures[0]!.digest).not.toBe(right!.pictures[0]!.digest);
    expect(left?.marks).toEqual([]);
    expect(right?.marks).toMatchObject([{ kind: 'square', box: [300, 360, 400, 460] }]);
  });

  it('logs PDFs too different to compare', async () => {
    const compared = await engine.compareTexts(['alpha beta gamma'], ['delta epsilon']);
    expect(compared).toEqual({ ok: false, matched: 0, pages: 1 });
    expect(logged.at(-1)).toBe('[pdf] compare-too-different matched=0 pages=1');
  });

  it('compares two PDFs too different to match page by page as text only, and logs it', async () => {
    const compared = await engine.compareWholeTexts(['alpha beta gamma'], ['delta beta']);
    expect(compared).toMatchObject({
      ok: true,
      rows: [{ kind: 'matched', left: 0, right: 0 }],
      differences: [
        { kind: 'replaced', leftWords: 'alpha', rightWords: 'delta' },
        { kind: 'deleted', leftWords: 'gamma' },
      ],
    });
    expect(compared).not.toHaveProperty('words');
    expect(logged.at(-1)).toMatch(/^\[pdf\] compare-text words=5 differences=2 ms=\d+$/u);
  });

  it('reads a page’s pictures with digests of their pixels, and its marks with their kinds and boxes', async () => {
    await textsOf(balancedPdf());
    const pictures = await engine.comparedObjects(0);
    expect(pictures?.pictures.length).toBeGreaterThan(0);
    for (const picture of pictures!.pictures) expect(picture.digest).toMatch(/^\d+x\d+/u);
    await textsOf(marksPdf());
    const marks = await engine.comparedObjects(0);
    expect(marks?.marks.length).toBeGreaterThan(0);
    expect(marks!.marks[0]).toMatchObject({ kind: expect.any(String), box: [72, 700, 172, 720] });
  });
});
