import { PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { protectedPdf, textPdf } from '../testing/fixtures';
import { appendPdf } from './append-pdf';

const textOf = async (bytes: Uint8Array) => {
  const pdf = await PDF.load(bytes);
  return pdf.getPages().map((page) => page.extractText().text);
};

// files-print-and-sync.md "Printing": a comments summary's pages follow the pages printed.
describe('appendPdf', () => {
  it('puts the other file’s pages after the first’s, neither touched', async () => {
    const first = await textPdf(2);
    const more = await textPdf(1);
    const [firstBefore, moreBefore] = [first.slice(), more.slice()];
    const joined = (await appendPdf(first, more, null))!;
    expect(await textOf(joined)).toEqual([
      expect.stringContaining('Page 1'),
      expect.stringContaining('Page 2'),
      expect.stringContaining('Page 1'),
    ]);
    expect(first).toEqual(firstBefore);
    expect(more).toEqual(moreBefore);
  });

  it('opens a protected first file with its password', async () => {
    const first = await protectedPdf({ userPassword: 'open sesame' });
    const more = await textPdf(1);
    expect(await appendPdf(first, more, 'open sesame')).not.toBeNull();
    expect(await appendPdf(first, more, 'wrong')).toBeNull();
  });

  it('is none where either file cannot be read', async () => {
    const file = await textPdf(1);
    expect(await appendPdf(new Uint8Array([1, 2, 3]), file, null)).toBeNull();
    expect(await appendPdf(file, new Uint8Array([1, 2, 3]), null)).toBeNull();
  });
});
