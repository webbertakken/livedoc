// docs/specs/035-pdf-documents/document-tools.md "Comparing": the engine's worker compares the pages' texts the
// reader reads, and logs `[pdf] compare`.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { readerWasm, textPdf } from '../testing/fixtures';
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

  it('logs PDFs too different to compare', async () => {
    const compared = await engine.compareTexts(['alpha beta gamma'], ['delta epsilon']);
    expect(compared).toEqual({ ok: false, matched: 0, pages: 1 });
    expect(logged.at(-1)).toBe('[pdf] compare-too-different matched=0 pages=1');
  });
});
