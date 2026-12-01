// docs/specs/029-sheets/files-and-print.md "Show Notes" (D599).
import { describe, expect, it } from 'vitest';
import { resolvePrint } from '@livedoc/sheets';
import type { LaidOutText } from '@livedoc/pdf-documents/laid-out';
import { noteLines, notePageItems, NOTES_HEADING, splitNotePages } from './print-notes';

// Each character 5 px wide.
const measure = (text: string) => text.length * 5;

describe('noteLines', () => {
  it('heads the notes, then each address in bold and its words wrapped, a blank line between', () => {
    const lines = noteLines(
      [
        { r: 0, c: 1, text: 'short' },
        { r: 11, c: 27, text: 'one two three four\nfive' },
      ],
      60,
      measure,
    );
    expect(lines).toEqual([
      { text: NOTES_HEADING, bold: true },
      { text: '', bold: false },
      { text: 'B1', bold: true },
      { text: 'short', bold: false },
      { text: '', bold: false },
      { text: 'AB12', bold: true },
      { text: 'one two', bold: false },
      { text: 'three four', bold: false },
      { text: 'five', bold: false },
    ]);
  });

  it('breaks a word longer than the line', () => {
    const lines = noteLines([{ r: 0, c: 0, text: 'abcdefghijklmn' }], 30, measure);
    expect(lines.slice(3).map((l) => l.text)).toEqual(['abcdef', 'ghijkl', 'mn']);
  });

  it('lists nothing without notes', () => {
    expect(noteLines([], 60, measure)).toEqual([]);
  });
});

describe('splitNotePages', () => {
  it('fills each page, never starting one on a blank line', () => {
    const line = (text: string) => ({ text, bold: false });
    expect(splitNotePages([line('a'), line('b'), line(''), line('c')], 2)).toEqual([
      [line('a'), line('b')],
      [line('c')],
    ]);
    expect(splitNotePages([], 2)).toEqual([]);
  });
});

describe('notePageItems', () => {
  it('draws a page’s lines from the top margin, with its header and footer', () => {
    const resolved = resolvePrint({ paper: 'a4', foot: { r: '{page} of {pages}' } }, 'en-GB');
    const drawn = notePageItems({
      lines: [
        { text: 'B1', bold: true },
        { text: 'short', bold: false },
      ],
      resolved,
      font: 'Arial',
      measure,
      number: 3,
      count: 3,
      fields: { title: 'T', sheet: 'S', date: '', time: '' },
    });
    const words = drawn.page.items.filter((i): i is LaidOutText => i.kind === 'text');
    expect(words.map((w) => w.text)).toEqual(['B1', 'short', '3 of 3']);
    expect(words[0]!.x).toBeCloseTo(0.7 * 72);
    expect(words[1]!.baseline).toBeGreaterThan(words[0]!.baseline);
    expect(drawn.faces.some((face) => face.bold)).toBe(true);
    expect(drawn.page).toMatchObject({ width: 595, height: 842 });
  });
});
