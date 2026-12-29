import { beforeAll, describe, expect, it } from 'vitest';
import { ADDED_LOOK } from '../added-text-box';
import { BoxText } from '../box-text';
import type { PageBitmap, TextBoxEdit } from '../engine-contract';
import { PageView } from '../page-view';
import { columnsPdf, FIXTURE_LINE, markFaceFiles, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// editing-text.md "Typing": a box typed in is laid out against its fragments' own fonts and drawn by the engine, its
// fragments taken out of the engine's copy of the page; the stored file is never touched by drawing.

let reader: PdfReader;

beforeAll(async () => {
  reader = new PdfReader(await startReader(readerWasm()));
});

const edited = (
  lines: readonly (readonly number[])[],
  text: string,
  look: number,
): TextBoxEdit => ({
  page: 0,
  lines,
  text: BoxText.of([{ text, look }]),
});

/** How many pixels differ between two pictures of one page, inside and outside a rectangle of view points. */
function differences(
  before: PageBitmap,
  after: PageBitmap,
  [left, top, right, bottom]: readonly [number, number, number, number],
): { inside: number; outside: number } {
  let inside = 0;
  let outside = 0;
  for (let y = 0; y < before.height; y += 1)
    for (let x = 0; x < before.width; x += 1) {
      const at = (y * before.width + x) * 4;
      if ([0, 1, 2].every((n) => before.rgba[at + n] === after.rgba[at + n])) continue;
      if (x >= left && x <= right && y >= top && y <= bottom) inside += 1;
      else outside += 1;
    }
  return { inside, outside };
}

describe('a text box typed in', () => {
  it('is laid out in its fragment’s font and drawn in its place, nothing else of the page changed', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    expect(box.text).toBe(FIXTURE_LINE);
    const before = reader.drawPage(0, 1)!;
    const [laid] = reader.showTextEdits([edited(box.lines, 'Hello there', box.fragments[0]!)]);
    expect(laid!.missing).toBe(0);
    expect(laid!.layout.lines).toHaveLength(1);
    const line = laid!.layout.lines[0]!;
    // Helvetica's own advances at 12 points: 'H' is 0.722 of an em.
    expect(line.x[1]! - line.x[0]!).toBeCloseTo(0.722 * 12, 2);
    const after = reader.drawPage(0, 1)!;
    const corners = box.corners.map((corner) => PageView.toView(after.toView, corner));
    const xs = corners.map((point) => point.x);
    const ys = corners.map((point) => point.y);
    const changed = differences(before, after, [
      Math.min(...xs) - 2,
      Math.min(...ys) - 2,
      Math.max(...xs) + 2,
      Math.max(...ys) + 2,
    ]);
    expect(changed.inside).toBeGreaterThan(50);
    expect(changed.outside).toBe(0);
    // The file is as it was: its text reads as before, and no edit draws it as stored.
    expect(reader.pageTextBoxes(0)!.boxes[0]!.text).toBe(FIXTURE_LINE);
    reader.showTextEdits([]);
    expect(differences(before, reader.drawPage(0, 1)!, [0, 0, 0, 0]).outside).toBe(0);
    reader.close();
  });

  it('reflows within the box’s width, each line a leading below the last', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const [laid] = reader.showTextEdits([
      edited(box.lines, `${FIXTURE_LINE} ${FIXTURE_LINE}`, box.fragments[0]!),
    ]);
    const { lines } = laid!.layout;
    expect(lines).toHaveLength(2);
    expect(lines[0]!.baseline - lines[1]!.baseline).toBeCloseTo(12 * 1.2, 3);
    expect(lines[0]!.x.at(-1)! - lines[0]!.x[0]!).toBeLessThanOrEqual(laid!.shape.width + 4);
    reader.close();
  });

  it('lays a box’s own words out again on the lines they were read from', async () => {
    reader.open(await columnsPdf());
    const box = reader.pageTextBoxes(0)!.boxes[1]!;
    const [laid] = reader.showTextEdits([{ page: 0, lines: box.lines, text: box.runs }]);
    const starts = laid!.layout.lines.map((line) => box.text.slice(line.start, line.start + 19));
    expect(starts).toEqual(
      box.lines.map((_, at) => `Left column line ${at + 1}`.padEnd(19).slice(0, 19)),
    );
    expect(laid!.shape.align).toBe('left');
    reader.close();
  });

  it('counts a character the font has no glyph for, and never draws it', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const [laid] = reader.showTextEdits([edited(box.lines, 'aΩb', box.fragments[0]!)]);
    expect(laid!.missing).toBe(1);
    const { x } = laid!.layout.lines[0]!;
    expect(x[2]).toBe(x[1]);
    reader.close();
  });

  it('sets a list item’s tab at its stop and draws nothing for it, its lines after its first hanging', async () => {
    // editing-text.md "Lists": a tab moves the pen to the next stop, PDF_TEXT_TAB_EM of the box’s 12 points.
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const look = box.fragments[0]!;
    const text = `\t• ${FIXTURE_LINE} ${FIXTURE_LINE}`;
    const [laid] = reader.showTextEdits([{ page: 0, lines: box.lines, text: [{ text, look }] }]);
    expect(laid!.missing).toBe(0);
    expect(laid!.substitutes ?? []).toEqual([]);
    const [first, second] = laid!.layout.lines;
    expect(first!.x[1]! - first!.x[0]!).toBeCloseTo(1.5 * 12, 3);
    // The second line starts under the text after the marker: the tab, the bullet and its space in.
    expect(second!.x[0]).toBeCloseTo(first!.x[3]!, 3);
    reader.close();
  });

  it('lays a box out for the caret without drawing it', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const before = reader.drawPage(0, 1)!;
    const laid = reader.layTextBox({ page: 0, lines: box.lines, text: box.runs });
    expect(laid!.layout.lines).toHaveLength(1);
    expect(differences(before, reader.drawPage(0, 1)!, [0, 0, 0, 0]).outside).toBe(0);
    expect(reader.layTextBox(edited([[99]], 'x', 99))).toBeNull();
    reader.close();
  });

  it('answers null for a box whose fragments are not on the page', async () => {
    reader.open(await textPdf(1));
    expect(reader.showTextEdits([edited([[99]], 'x', 99)])).toEqual([null]);
    reader.close();
  });

  it('is logged by the engine, and forgotten when another file opens', async () => {
    const logs: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logs.push(line) });
    await engine.open(await textPdf(1));
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    const plain = (await engine.drawPage(0, 1))!;
    await engine.showTextEdits([
      edited(box.lines, 'Hello', box.fragments[0]!),
      edited([[99]], 'x', 99),
    ]);
    expect(logs).toContain('[pdf] text-edits count=2 gone=1 missing=0');
    const typed = (await engine.drawPage(0, 1))!;
    expect(differences(plain, typed, [0, 0, 0, 0]).outside).toBeGreaterThan(0);
    await engine.open(await textPdf(1));
    expect(differences(plain, (await engine.drawPage(0, 1))!, [0, 0, 0, 0]).outside).toBe(0);
    await engine.close();
  });
});

// editing-text.md "Formatting": what each format is, drawn by the engine in the fragment's own font.
describe('a formatted text box', () => {
  const formatted = (
    box: { lines: readonly (readonly number[])[]; fragments: readonly number[] },
    words: string,
    format: Parameters<typeof BoxText.format>[3],
    boxFormat?: TextBoxEdit['format'],
  ): TextBoxEdit => ({
    page: 0,
    lines: box.lines,
    text: BoxText.format(
      BoxText.of([{ text: words, look: box.fragments[0]! }]),
      0,
      words.length,
      format,
    ),
    ...(boxFormat ? { format: boxFormat } : {}),
  });

  const advanceOf = async (format: Parameters<typeof BoxText.format>[3]) => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const [laid] = reader.showTextEdits([formatted(box, 'HH', format)]);
    reader.close();
    const line = laid!.layout.lines[0]!;
    return { advance: line.x[1]! - line.x[0]!, size: line.size, sizes: laid!.sizes };
  };

  it('sets a run at its size, its scale and its spacing, from the fragment’s own 12 points', async () => {
    const plain = await advanceOf({});
    expect(plain.advance).toBeCloseTo(0.722 * 12, 2);
    expect(Object.values(plain.sizes)).toContain(12);
    const sized = await advanceOf({ size: 24 });
    expect(sized.advance).toBeCloseTo(0.722 * 24, 2);
    expect(sized.size).toBe(24);
    expect((await advanceOf({ scale: 50 })).advance).toBeCloseTo(0.722 * 6, 2);
    expect((await advanceOf({ spacing: 100 })).advance).toBeCloseTo(0.722 * 12 + 1.2, 2);
  });

  it('draws a run in its colour', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    reader.showTextEdits([formatted(box, 'Hello there', { colour: '#ff0000', size: 30 })]);
    const page = reader.drawPage(0, 1)!;
    reader.close();
    let red = 0;
    for (let at = 0; at < page.rgba.length; at += 4)
      if (page.rgba[at]! > 200 && page.rgba[at + 1]! < 80 && page.rgba[at + 2]! < 80) red += 1;
    expect(red).toBeGreaterThan(50);
  });

  it('draws an underline as a band below the baseline, and a strikethrough not there', async () => {
    const inkBelow = async (format: Parameters<typeof BoxText.format>[3]) => {
      reader.open(await textPdf(1));
      const box = reader.pageTextBoxes(0)!.boxes[0]!;
      const [laid] = reader.showTextEdits([formatted(box, 'xxxx', { ...format, size: 40 })]);
      const page = reader.drawPage(0, 1)!;
      reader.close();
      const line = laid!.layout.lines[0]!;
      // The view row a little below the baseline, where an x draws nothing of its own, across the run alone.
      const y = line.baseline - 0.12 * 40;
      const from = PageView.toView(page.toView, { x: line.x[0]!, y });
      const to = PageView.toView(page.toView, { x: line.x[4]!, y });
      const row = Math.round(from.y);
      let dark = 0;
      for (let x = Math.ceil(from.x); x < Math.floor(to.x); x += 1)
        if (page.rgba[(row * page.width + x) * 4]! < 128) dark += 1;
      return dark;
    };
    // The page's own number may lie on that row: the underline adds a band across the run's width.
    const plain = await inkBelow({});
    expect((await inkBelow({ underline: true })) - plain).toBeGreaterThan(40);
    expect(await inkBelow({ strike: true })).toBe(plain);
  });

  it('lays a box out with its own alignment and line spacing', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const words =
      'one two three four five six seven eight nine ten eleven twelve thirteen fourteen';
    const [plain] = reader.showTextEdits([formatted(box, words, { size: 30 })]);
    const [spaced] = reader.showTextEdits([
      formatted(box, words, { size: 30 }, { lineSpacing: 2, align: 'right' }),
    ]);
    reader.close();
    const step = (laid: typeof plain) =>
      laid!.layout.lines[0]!.baseline - laid!.layout.lines[1]!.baseline;
    expect(step(spaced)).toBeCloseTo(2 * 1.2 * 30, 3);
    expect(step(spaced)).toBeGreaterThan(step(plain));
    const right = spaced!.layout.lines[0]!;
    expect(right.x[0]).toBeGreaterThan(plain!.layout.lines[0]!.x[0]!);
  });
});

// editing-text.md "Missing glyphs": a character the file's font has no glyph for is set in a face of LiveDoc's, said
// with its notice, and drawn; where no face holds it, or its face does not load, it is left out and counted.
describe('a character the file’s font lacks', () => {
  it('is set in the font standing in for the file’s, said, and drawn', async () => {
    const logs: string[] = [];
    const engine = await createPdfEngine({
      wasm: readerWasm(),
      log: (line) => logs.push(line),
      faces: markFaceFiles,
    });
    await engine.open(await textPdf(1));
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    await engine.showTextEdits([edited(box.lines, 'a b', box.fragments[0]!)]);
    const spaced = (await engine.drawPage(0, 1))!;
    const [laid] = await engine.showTextEdits([edited(box.lines, 'aőb', box.fragments[0]!)]);
    expect(laid!.missing).toBe(0);
    expect(laid!.answered).toEqual({ substitute: 1 });
    expect(laid!.substitutes).toEqual([{ font: 'Helvetica', family: 'Arimo' }]);
    const { x } = laid!.layout.lines[0]!;
    // Arimo's ő is as wide as Helvetica's o: 0.556 of an em at 12 points.
    expect(x[2]! - x[1]!).toBeCloseTo(0.556 * 12, 1);
    expect(logs).toContain('[pdf] glyph-missing count=1 answered=substitute');
    expect(
      differences(spaced, (await engine.drawPage(0, 1))!, [0, 0, 0, 0]).outside,
    ).toBeGreaterThan(0);
    // The caret's layout answers alike, a Greek letter from the mark faces.
    const greek = await engine.layTextBox(edited(box.lines, 'aΩb', box.fragments[0]!));
    expect(greek!.answered).toEqual({ script: 1 });
    expect(greek!.substitutes).toEqual([{ font: 'Helvetica', family: 'Noto Sans' }]);
    await engine.close();
  });

  // A later set of edits is never overtaken by an earlier one still reading its faces: the page shows the last.
  it('shows the edits asked for last, though an earlier set waits on a face', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const engine = await createPdfEngine({
      wasm: readerWasm(),
      faces: async (file) => {
        await held;
        return markFaceFiles(file);
      },
    });
    await engine.open(await textPdf(1));
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    const plain = (await engine.drawPage(0, 1))!;
    const typed = engine.showTextEdits([edited(box.lines, 'aőb', box.fragments[0]!)]);
    const undone = engine.showTextEdits([]);
    release();
    await Promise.all([typed, undone]);
    expect(differences(plain, (await engine.drawPage(0, 1))!, [0, 0, 0, 0]).outside).toBe(0);
    await engine.close();
  });

  it('is left out and counted where no face holds it or its face does not load', async () => {
    const logs: string[] = [];
    const engine = await createPdfEngine({
      wasm: readerWasm(),
      log: (line) => logs.push(line),
      faces: async () => {
        throw new Error('offline');
      },
    });
    await engine.open(await textPdf(1));
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    const [laid] = await engine.showTextEdits([edited(box.lines, 'aőb中', box.fragments[0]!)]);
    expect(laid!.missing).toBe(2);
    expect(laid!.answered).toEqual({ none: 2 });
    expect(laid!.substitutes).toEqual([{ font: 'Helvetica', family: null }]);
    expect(logs).toContain('[pdf] faces-failed face=arimo/files/arimo-latin-ext-400-normal.woff2');
    expect(logs).toContain('[pdf] glyph-missing count=2 answered=none');
    await engine.close();
  });
});

// editing-text.md "Formatting" (Font): a run in a chosen family is set in its face, every character, no stand-in said;
// a character the family lacks follows Missing glyphs, named after the family.
describe('a run in a chosen font', () => {
  const inFont = (
    lines: readonly (readonly number[])[],
    words: string,
    look: number,
    font: string,
  ): TextBoxEdit => ({
    page: 0,
    lines,
    text: BoxText.format(BoxText.of([{ text: words, look }]), 0, words.length, { font }),
  });

  it('is drawn in the family’s face, saying nothing, and its look’s own font is known', async () => {
    const logs: string[] = [];
    const engine = await createPdfEngine({
      wasm: readerWasm(),
      log: (line) => logs.push(line),
      faces: markFaceFiles,
    });
    await engine.open(await textPdf(1));
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    const look = box.fragments[0]!;
    const [own] = await engine.showTextEdits([edited(box.lines, 'Hello', look)]);
    const plain = (await engine.drawPage(0, 1))!;
    const [lora] = await engine.showTextEdits([inFont(box.lines, 'Hello', look, 'Lora')]);
    expect(lora!.missing).toBe(0);
    expect(lora!.answered).toBeUndefined();
    expect(lora!.substitutes).toBeUndefined();
    expect(lora!.fonts).toEqual({ [look]: 'Helvetica' });
    expect(lora!.layout.lines[0]!.x).not.toEqual(own!.layout.lines[0]!.x);
    expect(
      differences(plain, (await engine.drawPage(0, 1))!, [0, 0, 0, 0]).outside,
    ).toBeGreaterThan(0);
    expect(logs.filter((line) => line.startsWith('[pdf] glyph-missing'))).toEqual([]);
    // A Greek letter Lora's Latin faces lack falls to the mark faces, said as Lora's.
    const greek = await engine.layTextBox(inFont(box.lines, 'aΩ', look, 'Lora'));
    expect(greek!.answered).toEqual({ script: 1 });
    expect(greek!.substitutes).toEqual([{ font: 'Lora', family: 'Noto Sans' }]);
    await engine.close();
  });
});

// editing-text.md "Boxes as objects": Add. An added box has no fragments: its words are laid out in its family's face
// within its width, where it was added, and drawn there.
describe('an added text box', () => {
  it('is laid out in its family within its width, turned by its format, and drawn', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
    await engine.open(await textPdf(1));
    const before = (await engine.drawPage(0, 1))!;
    const look = { at: { x: 72, y: 300 }, width: 60, size: 12, font: 'Arimo' };
    const text = [{ text: 'one two three four', look: ADDED_LOOK }];
    const [laid] = await engine.showTextEdits([{ page: 0, lines: [], text, added: look }]);
    expect(laid!.missing).toBe(0);
    expect(laid!.layout.lines.length).toBeGreaterThan(1);
    expect(laid!.layout.lines[0]!.baseline).toBe(300);
    expect(laid!.sizes[ADDED_LOOK]).toBe(12);
    expect(laid!.fonts[ADDED_LOOK]).toBe('Arimo');
    expect(laid!.substitutes).toBeUndefined();
    const after = (await engine.drawPage(0, 1))!;
    // Its first line's top, 12 points over its baseline 300 points up a page 792 points high, in view points.
    const top = 792 - 300 - 12;
    const changed = differences(before, after, [70, top - 2, 136, top + 60]);
    expect(changed.inside).toBeGreaterThan(50);
    expect(changed.outside).toBe(0);
    const turned = await engine.layTextBox({
      page: 0,
      lines: [],
      text,
      added: look,
      format: { turn: 90 },
    });
    expect(turned!.shape.angle).toBe(90);
    await engine.close();
  });
});
