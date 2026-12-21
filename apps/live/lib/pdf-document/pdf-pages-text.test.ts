// docs/specs/035-pdf-documents/files-print-and-sync.md "Text": every page's text as Find and copying read it, each page
// under a line naming it, its label where that is no number of its own; a page with no text says so.
import { describe, expect, it, vi } from 'vitest';
import type { PageText } from '@livedoc/pdf-documents';
import { NO_TEXT, pagesTextFile, readPagesText } from './pdf-pages-text';

const text = (words: string): PageText =>
  ({ text: words, boxes: new Float32Array(), unmapped: [], cut: false }) as unknown as PageText;

describe('pagesTextFile', () => {
  it('writes each page under its number, a blank line after', () => {
    expect(
      pagesTextFile([
        { number: 1, label: null, text: 'First' },
        { number: 2, label: null, text: 'Second' },
      ]),
    ).toBe('Page 1\nFirst\n\nPage 2\nSecond\n');
  });

  it('names a page by its label in brackets, where that is not its number', () => {
    expect(
      pagesTextFile([
        { number: 1, label: '1', text: 'a' },
        { number: 4, label: 'iv', text: 'b' },
      ]),
    ).toBe('Page 1\na\n\nPage 4 (iv)\nb\n');
  });

  it('ends lines with a line feed, and trims a page of blank lines at its ends', () => {
    expect(
      pagesTextFile([{ number: 1, label: null, text: '\r\n one\r\ntwo\rthree \r\n\r\n' }]),
    ).toBe('Page 1\n one\ntwo\nthree\n');
  });

  it('says a page holds no text', () => {
    expect(pagesTextFile([{ number: 1, label: null, text: ' \r\n ' }])).toBe(
      `Page 1\n${NO_TEXT}\n`,
    );
  });
});

describe('readPagesText', () => {
  it('reads each page in order from the reading engine', async () => {
    const pageText = vi.fn(async (index: number) => (index === 1 ? null : text(`Words ${index}`)));
    const file = await readPagesText({ pageText }, [
      { label: null },
      { label: 'ii' },
      { label: null },
    ]);
    expect(pageText.mock.calls.map(([index]) => index)).toEqual([0, 1, 2]);
    expect(file).toBe(`Page 1\nWords 0\n\nPage 2 (ii)\n${NO_TEXT}\n\nPage 3\nWords 2\n`);
  });
});
