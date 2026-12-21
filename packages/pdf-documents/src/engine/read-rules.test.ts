import { beforeAll, describe, expect, it } from 'vitest';
import { FillMark } from '../fill-mark';
import { combFormPdf, flatFormPdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// fields.md "The page's lines and boxes": the paths a page draws read as its level and upright lines and its boxes,
// through the forms it draws; curves, slanted and short strokes are none; past the most a page reads, cut.

let reader: PdfReader;

beforeAll(async () => {
  reader = new PdfReader(await startReader(readerWasm()));
});

describe("a page's lines and boxes", () => {
  it('reads each rectangle drawn as one as a box, its own and its forms’, and a closed four-sided one', () => {
    reader.open(flatFormPdf());
    const { boxes, cut } = reader.pageRules(0)!;
    expect(cut).toBe(false);
    expect(boxes).toEqual([
      [72, 600, 172, 700],
      [300, 600, 314, 614],
      [300, 450, 320, 470],
      [100, 100, 120, 120],
    ]);
    reader.close();
  });

  it('reads level and upright strokes as lines, a thin filled rectangle along its middle, and nothing else', () => {
    reader.open(flatFormPdf());
    const { lines } = reader.pageRules(0)!;
    expect(lines).toEqual([
      [72, 500, 272, 500],
      [72, 450.25, 272, 450.25],
      [500, 100, 500, 200],
    ]);
    reader.close();
  });

  it('cuts a page past the most it reads', () => {
    reader.open(flatFormPdf());
    const read = reader.pageRules(0, 2)!;
    expect([read.boxes.length + read.lines.length, read.cut]).toEqual([2, true]);
    expect(reader.takeClamped()).toEqual(new Map([['list', 1]]));
    reader.close();
  });

  // fields.md "Comb spacing": a row of boxes drawn side by side is read as its boxes, and a press in one opens combed.
  it('reads a comb row as its boxes, a fill Text pressed in one opening combed at its pitch', () => {
    reader.open(combFormPdf());
    const rules = reader.pageRules(0)!;
    expect(rules.boxes).toHaveLength(6);
    const opened = FillMark.textAt(rules, null, { x: 100, y: 610 }, [0, 0, 612, 792]);
    expect(opened).toMatchObject({ at: 'comb', left: 90, comb: 18 });
    reader.close();
  });

  it('reads none on a page of text alone, and null where there is no such page', async () => {
    reader.open(await textPdf(1));
    expect(reader.pageRules(0)).toEqual({ lines: [], boxes: [], circles: [], cut: false });
    expect(reader.pageRules(3)).toBeNull();
    reader.close();
  });
});

describe("the engine's page rules", () => {
  it('answers a page’s lines and boxes and logs what it read', async () => {
    const logged: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    const opened = await engine.open(flatFormPdf());
    expect(opened.ok).toBe(true);
    const rules = await engine.pageRules(0);
    expect([rules?.lines.length, rules?.boxes.length]).toEqual([3, 4]);
    expect(await engine.pageRules(5)).toBeNull();
    expect(logged.filter((line) => line.startsWith('[pdf] page-rules'))).toEqual([
      '[pdf] page-rules page=1 lines=3 boxes=4 cut=false',
    ]);
  });
});
