import { beforeAll, describe, expect, it } from 'vitest';
import { columnsPdf, FIXTURE_LINE, readerWasm, taggedPdf, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// editing-text.md "Text boxes": entering Editing reads each page's fragments and groups them, by the file's tags where
// they cover the page, else by geometry; reading them changes nothing of the file.

let reader: PdfReader;

beforeAll(async () => {
  reader = new PdfReader(await startReader(readerWasm()));
});

describe("a page's text boxes", () => {
  it('reads each line of a page apart where they lie too far apart to be one paragraph', async () => {
    reader.open(await textPdf(1));
    const read = reader.pageTextBoxes(0)!;
    expect(read.source).toBe('geometry');
    expect(read.boxes.map((box) => [box.text, box.readable, box.angle])).toEqual([
      [FIXTURE_LINE, true, 0],
      ['Page 1', true, 0],
    ]);
    const [bottomLeft, , topRight] = read.boxes[0]!.corners;
    expect(bottomLeft.x).toBeCloseTo(72, 0);
    expect(bottomLeft.y).toBeLessThan(720);
    expect(topRight.y).toBeGreaterThan(720 + 6);
    reader.close();
  });

  it('reads a heading and two columns as three boxes, each column one paragraph of twelve lines', async () => {
    reader.open(await columnsPdf());
    const { boxes } = reader.pageTextBoxes(0)!;
    expect(boxes.map((box) => box.lines.length)).toEqual([1, 12, 12]);
    expect(boxes[1]!.text.startsWith('Left column line 1 reads on and on Left column line 2')).toBe(
      true,
    );
    expect(boxes[2]!.text.startsWith('Right column line 1 reads on too Right column line 2')).toBe(
      true,
    );
    reader.close();
  });

  it('gives each box the language of the element drawing it, else the file’s own', () => {
    // editing-text.md "Typing": Spelling, in the language the file gives for the text.
    reader.open(taggedPdf());
    const read = reader.pageTextBoxes(0)!;
    expect(read.language).toBe('en-GB');
    const langOf = (text: string) => read.boxes.find((box) => box.text === text)?.lang;
    expect(langOf('Annual report')).toBe('en-GB');
    expect(langOf('Ada')).toBe('de-DE');
    expect(langOf('Page 1')).toBe('en-GB');
    reader.close();
  });

  it('reads a page its tags cover by its tags, in their order, its artifacts after', () => {
    reader.open(taggedPdf());
    const read = reader.pageTextBoxes(0)!;
    expect(read.source).toBe('tags');
    expect(read.boxes.map((box) => box.text)).toEqual([
      'Annual report',
      'The year began quietly and ended with a record.',
      '1. Plant more trees',
      'Name',
      'Score',
      'Ada',
      '9',
      'Page 1',
    ]);
    reader.close();
  });

  it('reads a page its tags do not cover by its geometry', () => {
    reader.open(taggedPdf());
    const read = reader.pageTextBoxes(1)!;
    expect(read.source).toBe('geometry');
    expect(read.boxes.map((box) => box.text)).toEqual(['Tagged words', 'Words no tag reaches']);
    reader.close();
  });

  // editing-text.md "Split and Join": the boxes grouped by hand, and edited, are read as their claims say.
  it('reads a page as its claims group it, the rest as read', async () => {
    reader.open(await columnsPdf());
    const [, left] = reader.pageTextBoxes(0)!.boxes;
    const top = left!.lines.slice(0, 4);
    expect(reader.pageTextBoxes(0, [top])!.boxes.map((box) => box.lines.length)).toEqual([
      1, 4, 8, 12,
    ]);
    reader.close();
    const engine = await createPdfEngine({ wasm: readerWasm() });
    await engine.open(await columnsPdf());
    const read = await engine.pageTextBoxes(0, [top, left!.lines.slice(4)]);
    expect(read!.boxes.map((box) => box.lines.length)).toEqual([1, 4, 8, 12]);
    await engine.close();
  });

  it('cuts a page past the most fragments it reads, and answers null where there is no such page', async () => {
    reader.open(await columnsPdf());
    const read = reader.pageTextBoxes(0, [], 3)!;
    expect([read.boxes.flatMap((box) => box.fragments).length, read.cut]).toEqual([3, true]);
    expect(reader.takeClamped()).toEqual(new Map([['list', 1]]));
    expect(reader.pageTextBoxes(5)).toBeNull();
    reader.close();
  });

  it('logs where the boxes came from and how many, never the text', async () => {
    const logged: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    await engine.open(taggedPdf());
    await engine.pageTextBoxes(0);
    expect(logged).toContain('[pdf] boxes source=tags page=1 count=8');
    await engine.close();
  });
});
