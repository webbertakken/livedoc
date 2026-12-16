import { beforeAll, describe, expect, it } from 'vitest';
import { BoxText } from '../box-text';
import type { PdfEngine, TextBoxEdit } from '../engine-contract';
import { TextBoxEntry } from '../text-box-entry';
import { markFaceFiles, pageFontsPdf, pageNamesOf, readerWasm } from '../testing/fixtures';
import { nearestPageFace, type PageFont } from './page-fonts';
import { createPdfEngine } from './index';
import { startReader } from './reader';
import type { Pdfium } from './reader-file';
import { rewriteTextBoxes } from './text-rewrite';

// editing-text.md "Formatting" (Font): the menu lists the page's own fonts, each family once with how many glyphs its
// fullest face holds; a run set in one is drawn in the page's face nearest its weight and slant, never embedded again,
// and a character that face lacks follows Missing glyphs named after the family.

let pdfium: Pdfium;
let stored: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
  stored = await pageFontsPdf();
});

/** An engine with the file open. */
async function opened(): Promise<PdfEngine> {
  const engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
  await engine.open(stored);
  return engine;
}

/** The texts of the first page's boxes. */
async function textsOf(bytes: Uint8Array<ArrayBuffer>): Promise<string[]> {
  const engine = await createPdfEngine({ wasm: readerWasm() });
  await engine.open(bytes);
  const texts = (await engine.pageTextBoxes(0))!.boxes.map((box) => box.text);
  await engine.close();
  return texts;
}

/** The heading, its words set in `font`. */
const heading = async (engine: PdfEngine, words: string, font?: string): Promise<TextBoxEdit> => {
  const box = (await engine.pageTextBoxes(0))!.boxes.find(
    (each) => each.text === 'A heading in Helvetica',
  )!;
  const text = BoxText.of([{ text: words, look: box.fragments[0]! }]);
  return {
    page: 0,
    lines: box.lines,
    text: font ? BoxText.format(text, 0, words.length, { font }) : text,
  };
};

// Each subset holds its line's letters, .notdef, and the two parts Lora's composite i is built of.
const LORA_GLYPHS = 21;
const LORA_BOLD_GLYPHS = 16;

describe('a page’s own fonts', () => {
  it('lists each family once, its fullest face’s glyphs counted, none for a font the file does not embed', async () => {
    const engine = await opened();
    const laid = await engine.layTextBox(await heading(engine, 'A heading'));
    expect(laid!.pageFonts).toEqual([
      { family: 'Helvetica' },
      { family: 'Lora', glyphs: Math.max(LORA_GLYPHS, LORA_BOLD_GLYPHS) },
    ]);
    await engine.close();
  });

  it('draws a run set in one in the page’s regular face, saying nothing', async () => {
    const engine = await opened();
    const own = await engine.layTextBox(await heading(engine, 'Lot'));
    const [lora] = await engine.showTextEdits([await heading(engine, 'Lot', 'Lora')]);
    expect(lora!.missing).toBe(0);
    expect(lora!.answered).toBeUndefined();
    expect(lora!.substitutes).toBeUndefined();
    expect(lora!.layout.lines[0]!.x).not.toEqual(own!.layout.lines[0]!.x);
    await engine.close();
  });

  it('sets a character the page’s face lacks as Missing glyphs does, named after the family', async () => {
    const engine = await opened();
    const laid = await engine.layTextBox(await heading(engine, 'Lz', 'Lora'));
    expect(laid!.answered).toEqual({ family: 1 });
    expect(laid!.substitutes).toEqual([{ font: 'Lora', family: 'Lora' }]);
    await engine.close();
  });

  it('writes a run in a page’s font with that font, embedding nothing new', async () => {
    const engine = await opened();
    const edit = await heading(engine, 'Lot', 'Lora');
    await engine.close();
    const [page] = await pageNamesOf(stored);
    const written = await rewriteTextBoxes(
      pdfium,
      stored,
      [{ page: page!, edit: TextBoxEntry.of(edit.lines, edit.text) }],
      { password: null, faces: markFaceFiles },
    );
    expect(written).toMatchObject({ count: 1, lost: 0, faces: [] });
    expect(await textsOf((written as { bytes: Uint8Array<ArrayBuffer> }).bytes)).toContain('Lot');
  });
});

describe('a page family’s nearest face', () => {
  const face = (look: number, bold: boolean, italic: boolean) => ({
    look,
    name: { family: 'Lora', bold, italic },
  });
  const lora: PageFont = {
    family: 'Lora',
    faces: [face(1, false, false), face(2, true, false), face(3, false, true)],
    glyphs: null,
  };

  it('takes the weight and slant alike, then the weight, then the first', () => {
    expect(nearestPageFace(lora, true, false).look).toBe(2);
    expect(nearestPageFace(lora, false, true).look).toBe(3);
    expect(nearestPageFace(lora, true, true).look).toBe(2);
    expect(nearestPageFace(lora, false, false).look).toBe(1);
  });
});

// editing-text.md "Missing glyphs": a subset answers a character it lacks with its .notdef, which has an outline; the
// character is still the file's font's to lack.
describe('a character an embedded subset lacks', () => {
  it('is set in a document font, though the subset draws it as its .notdef', async () => {
    const engine = await opened();
    const box = (await engine.pageTextBoxes(0))!.boxes.find(
      (each) => each.text === 'A heading in Helvetica, set in Lora',
    )!;
    const laid = await engine.layTextBox({
      page: 0,
      lines: box.lines,
      text: BoxText.of([{ text: 'Loz', look: box.fragments[0]! }]),
    });
    expect(laid!.answered).toEqual({ family: 1 });
    expect(laid!.substitutes).toEqual([{ font: 'Lora', family: 'Lora' }]);
    await engine.close();
  });
});
