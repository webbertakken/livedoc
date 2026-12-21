// document-tools.md "Making bookmarks from headings": a tagged file's headings by its heading elements, with the top of
// their text; an untagged file's by the size of its text against the body, levelled by size; none in a file of body
// text alone.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { headingsPdf, outlinePdf, readerWasm } from '../testing/fixtures';
import { taggedPdf } from '../testing/tagged';
import { createPdfEngine } from './index';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});

const headingsOf = async (bytes: Uint8Array<ArrayBuffer>) => {
  const opened = await engine.open(bytes);
  if (!opened.ok) throw new Error('did not open');
  return engine.headings();
};

describe('the headings of a file', () => {
  it('are a tagged file’s heading elements, with the top of their text', async () => {
    const read = await headingsOf(taggedPdf());
    expect(read.source).toBe('tags');
    expect(read.headings).toHaveLength(1);
    expect(read.headings[0]).toMatchObject({ page: 0, title: 'Annual report', level: 1 });
    expect(read.headings[0]!.top).toBeGreaterThan(720);
  });

  it('are an untagged file’s text set larger than its body, levelled by size', async () => {
    const read = await headingsOf(headingsPdf());
    expect(read.source).toBe('sizes');
    expect(read.headings.map(({ page, title, level }) => [page, title, level])).toEqual([
      [0, 'Introduction', 1],
      [0, 'Background', 2],
      [1, 'Method', 1],
      [1, 'Sample', 2],
    ]);
    expect(read.headings[0]!.top).toBeGreaterThan(720);
    expect(read.cut).toBe(false);
  });

  it('are none in a file without text set larger than its body', async () => {
    expect(await headingsOf(outlinePdf())).toEqual({ source: 'none', headings: [], cut: false });
  });
});
