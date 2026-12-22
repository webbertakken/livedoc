// marks.md "Making a mark": An Area highlight; "In the file". It darkens what is under it, on the page and in the file,
// so what stands there stays readable; and it is a Square with no border to any other reader.
import { beforeAll, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark } from '../mark';
import { PageName } from '../page-name';
import { rawPdf, readerWasm, stream } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { openWriter } from './writer';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});

it('leaves black black under an opaque highlight, and tints the paper around it', async () => {
  // A page of 100 points, its lower half black.
  const stored = rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 4 0 R >>',
    stream('', '0 0 0 rg 0 0 100 50 re f'),
  ]);
  await engine.open(stored);
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.addMark(
    doc,
    Mark.area({
      id: 'a1',
      page: PageName.ofObject(3),
      rect: [20, 20, 80, 80],
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
    })!,
  );
  const baked = await engine.bake(PdfLiveChanges.encode(doc));
  if (!baked.ok) throw new Error(baked.refusal);
  await engine.open(baked.bytes);
  const drawn = (await engine.drawPage(0, 1))!;
  const at = (x: number, y: number) => [
    ...drawn.rgba.subarray((y * drawn.width + x) * 4, (y * drawn.width + x) * 4 + 3),
  ];
  // Rows run from the top: the upper half is paper.
  // A channel is written to three places, a step of a byte either way.
  [0xfd, 0xf1, 0xa9].forEach((channel, n) =>
    expect(Math.abs(at(50, 30)[n]! - channel)).toBeLessThanOrEqual(1),
  );
  expect(at(50, 70)).toEqual([0, 0, 0]);
  expect(at(10, 30)).toEqual([255, 255, 255]);
  const [annotation] = (await openWriter(baked.bytes, null))!.getPages()[0]!.getAnnotations();
  expect(annotation!.dict.getName('Subtype')?.value).toBe('Square');
  expect(annotation!.dict.getDict('BS')?.getNumber('W')?.value).toBe(0);
});
