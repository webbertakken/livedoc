import { describe, expect, it, vi } from 'vitest';
import {
  AddedLink,
  BoxLayout,
  BoxText,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_DESCENT_EM,
  type TextBox,
  type TextBoxLaidOut,
  type TextBoxShape,
} from '@livedoc/pdf-documents';
import { pdfBoxSelected, pdfTextLinkLines } from './pdf-text-link';

// objects.md "Links": Linking text, a selection in a text box or on the page linked a line at a time.

const shape: TextBoxShape = {
  angle: 0,
  left: 100,
  width: 50,
  indent: 0,
  firstBaseline: 700,
  leading: 12,
  align: 'left',
  size: 10,
};
const TEXT = 'aa bb cc';
const laid: TextBoxLaidOut = {
  shape,
  layout: BoxLayout.lay(
    TEXT,
    [...TEXT].map(() => ({ advance: 10, size: 10 })),
    shape,
  ),
  missing: 0,
  sizes: {},
  fonts: {},
  styles: {},
  pageFonts: [],
};
const WORDS = BoxText.of([{ text: TEXT, look: 0 }]);
const at = (start: number, end: number) => ({
  page: 2,
  box: {} as TextBox,
  start,
  end,
  laid,
});
const [FOOT, HEAD] = [700 - PDF_TEXT_DESCENT_EM * 10, 700 + PDF_TEXT_ASCENT_EM * 10];

describe('a text box’s selection to link', () => {
  it('is a quad a line on the page, where the laid-out characters lie', () => {
    const selected = pdfBoxSelected(at(0, 2), WORDS)!;
    expect(selected.page).toBe(2);
    expect(AddedLink.lines(selected.quads, [0, 0, 612, 792])).toEqual([[100, FOOT, 120, HEAD]]);
  });

  it('is none with only a caret', () => {
    expect(pdfBoxSelected(at(1, 1), WORDS)).toBeNull();
  });
});

describe('the lines’ rectangles', () => {
  it('are held on the page’s box as its matrix places it, and none without the page', async () => {
    const engine = { pageMatrix: vi.fn(async () => [1, 0, 0, -1, 0, 792] as const) };
    const quads = [[600, 712, 640, 712, 600, 700, 640, 700] as const];
    const page = { width: 612, height: 792 };
    expect(await pdfTextLinkLines(engine, page, 0, quads)).toEqual([[600, 700, 612, 712]]);
    expect(await pdfTextLinkLines(engine, undefined, 0, quads)).toEqual([]);
  });
});
