// scans.md "Knowing a scanned page": a picture covering the page with no visible text is a scan; one already carrying
// invisible text has nothing to recognise; a page with text, or a picture covering less, is none.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PageScan } from '../page-scan';
import { readerWasm, scansPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  expect((await engine.open(scansPdf())).ok).toBe(true);
});

describe('a page judged as a scan', () => {
  it('reads each page: a scan, typed words, a scan with words, half a page of picture, none', async () => {
    const [scan, typed, carrying, half, none] = await engine.pageScans([0, 1, 2, 3, 9]);
    expect(scan).toEqual({ scan: true, text: false, dpi: 150 });
    expect(typed).toEqual({ scan: false, text: true, dpi: 0 });
    expect(carrying).toEqual({ scan: true, text: true, dpi: 150 });
    expect(half).toEqual({ scan: false, text: false, dpi: 0 });
    expect(none).toBeNull();
    expect(
      [scan, typed, carrying, half, none].map((read) => PageScan.asksRecognition(read ?? null)),
    ).toEqual([true, false, false, false, false]);
    expect(logged).toContain('[pdf] page-scans count=5 scans=2 recognisable=1');
  });
});
