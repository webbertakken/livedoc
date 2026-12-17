import { beforeAll, describe, expect, it } from 'vitest';
import { BoxText } from '../box-text';
import type { RunFormatPatch } from '../text-format';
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
    const regular = { bold: false, italic: false };
    expect(laid!.pageFonts).toEqual([
      { family: 'Helvetica', faces: [regular] },
      {
        family: 'Lora',
        glyphs: Math.max(LORA_GLYPHS, LORA_BOLD_GLYPHS),
        faces: [regular, { bold: true, italic: false }],
      },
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
    editable: true,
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

// editing-text.md "Formatting" (Bold and italic): a run set bold or italic is drawn in its family's face of that weight
// and slant, the page's own where the page holds it, else the document fonts' face of the family or its stand-in.
describe('a run set bold or italic', () => {
  /** The box whose words read `text`, its words set to `words` with the format given. */
  const boxOf = async (
    engine: PdfEngine,
    text: string,
    words: string,
    format: RunFormatPatch,
  ): Promise<TextBoxEdit> => {
    const box = (await engine.pageTextBoxes(0))!.boxes.find((each) => each.text === text)!;
    const plain = BoxText.of([{ text: words, look: box.fragments[0]! }]);
    return { page: 0, lines: box.lines, text: BoxText.format(plain, 0, words.length, format) };
  };
  const LORA_LINE = 'A heading in Helvetica, set in Lora';

  /** The faces a rewrite of the edit embeds. */
  const embedded = async (edit: TextBoxEdit) => {
    const [page] = await pageNamesOf(stored);
    const written = await rewriteTextBoxes(
      pdfium,
      stored,
      [{ page: page!, edit: TextBoxEntry.of(edit.lines, edit.text) }],
      { password: null, faces: markFaceFiles },
    );
    return (written as { faces: readonly string[] }).faces;
  };

  it('reads each look’s weight and slant', async () => {
    const engine = await opened();
    const edit = await boxOf(engine, LORA_LINE, 'Lot', {});
    const bolder = await boxOf(engine, 'Lora Bold sets this one', 'Lot', {});
    expect((await engine.layTextBox(edit))!.styles[edit.text[0]!.look]).toEqual({
      bold: false,
      italic: false,
    });
    expect((await engine.layTextBox(bolder))!.styles[bolder.text[0]!.look]).toEqual({
      bold: true,
      italic: false,
    });
    await engine.close();
  });

  it('draws bold in the page’s own bold face, saying nothing and embedding nothing new', async () => {
    const engine = await opened();
    const own = await engine.layTextBox(await boxOf(engine, LORA_LINE, 'Lot', {}));
    const edit = await boxOf(engine, LORA_LINE, 'Lot', { bold: true });
    const bold = await engine.layTextBox(edit);
    await engine.close();
    expect(bold!.missing).toBe(0);
    expect(bold!.answered).toBeUndefined();
    expect(bold!.layout.lines[0]!.x).not.toEqual(own!.layout.lines[0]!.x);
    expect(await embedded(edit)).toEqual([]);
  });

  it('draws italic the page lacks in the document fonts’ face of the family, saying nothing', async () => {
    const engine = await opened();
    const edit = await boxOf(engine, LORA_LINE, 'Lot', { italic: true });
    const italic = await engine.layTextBox(edit);
    await engine.close();
    expect(italic!.answered).toBeUndefined();
    expect(await embedded(edit)).toEqual(['lora/files/lora-latin-400-italic.woff']);
  });

  it('draws bold of a family LiveDoc cannot ship in its stand-in’s bold', async () => {
    const engine = await opened();
    const edit = await boxOf(engine, 'A heading in Helvetica', 'Bold', { bold: true });
    expect((await engine.layTextBox(edit))!.answered).toBeUndefined();
    await engine.close();
    expect(await embedded(edit)).toEqual(['arimo/files/arimo-latin-700-normal.woff']);
  });

  it('draws a bold fragment set regular in the page’s regular face', async () => {
    const engine = await opened();
    const own = await engine.layTextBox(await boxOf(engine, 'Lora Bold sets this one', 'Lot', {}));
    const edit = await boxOf(engine, 'Lora Bold sets this one', 'Lot', { bold: false });
    const regular = await engine.layTextBox(edit);
    expect(regular!.answered).toBeUndefined();
    expect(regular!.layout.lines[0]!.x).not.toEqual(own!.layout.lines[0]!.x);
    await engine.close();
    expect(await embedded(edit)).toEqual([]);
  });

  it('draws bold of a chosen family that has none in its regular face, never faked', async () => {
    const engine = await opened();
    const edit = await boxOf(engine, LORA_LINE, 'Lot', { font: 'Lobster', bold: true });
    await engine.close();
    expect(await embedded(edit)).toEqual(['lobster/files/lobster-latin-400-normal.woff']);
  });
});
