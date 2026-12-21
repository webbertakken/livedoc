// scans.md "What recognition gives": Tesseract's words, each box taken back to page points, lines kept.
import { describe, expect, it } from 'vitest';
import { wordsOfTsv, wordsOnPage } from './pdf-recognition-words';

const row = (cells: readonly (string | number)[]) => cells.join('\t');
const TSV = [
  'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
  row([1, 1, 0, 0, 0, 0, 0, 0, 2550, 3300, -1, '']),
  row([5, 1, 1, 1, 1, 1, 300, 300, 200, 50, 96.5, 'Dear']),
  row([5, 1, 1, 1, 1, 2, 520, 300, 300, 50, 41.25, 'reader,']),
  row([5, 1, 1, 1, 1, 3, 900, 300, 10, 50, 90, ' ']),
  row([5, 1, 1, 1, 2, 1, 300, 400, 250, 50, -1, 'Thanks']),
  row([5, 1, 1, 1, 2, 2, 'x', 400, 250, 50, 80, 'Broken']),
  row([5, 1, 1]),
  '',
].join('\n');

describe('recognised words', () => {
  it('reads Tesseract’s words in order, a line starting where its line changes', () => {
    expect(wordsOfTsv(TSV)).toEqual([
      { text: 'Dear', left: 300, top: 300, width: 200, height: 50, confidence: 96.5, line: true },
      {
        text: 'reader,',
        left: 520,
        top: 300,
        width: 300,
        height: 50,
        confidence: 41.25,
        line: false,
      },
      { text: 'Thanks', left: 300, top: 400, width: 250, height: 50, confidence: -1, line: true },
    ]);
  });

  it('takes each box back to page points through where the page was drawn', () => {
    // A Letter page drawn upright at 300 dpi: view y runs down from the page's top.
    const [dear, , thanks] = wordsOnPage(wordsOfTsv(TSV), [1, 0, 0, -1, 0, 792], 300 / 72);
    expect(dear!.box.map((side) => Math.round(side * 100) / 100)).toEqual([72, 708, 120, 720]);
    expect(dear!.confidence).toBe(0.965);
    expect(thanks!.confidence).toBe(0);
    expect(thanks!.line).toBe(true);
  });

  it('gives no words where the place cannot be taken back', () => {
    expect(wordsOnPage(wordsOfTsv(TSV), [0, 0, 0, 0, 0, 0], 1)).toEqual([]);
    expect(wordsOnPage(wordsOfTsv(TSV), [1, 0, 0, -1, 0, 792], 0)).toEqual([]);
  });
});
