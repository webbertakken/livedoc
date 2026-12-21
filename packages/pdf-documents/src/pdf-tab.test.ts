import { describe, expect, it } from 'vitest';
import { NAME_MAX_LENGTH } from '@livedoc/document';
import { newPdfTab, pdfNameFromFile, UNTITLED_PDF } from './pdf-tab';

// files-print-and-sync.md "Opening"; agents.md "Importing": a new PDF document is named after its file.
describe('pdfNameFromFile', () => {
  it('names a document after its file, without the extension', () => {
    expect(pdfNameFromFile('Lease 2026.pdf')).toBe('Lease 2026');
    expect(pdfNameFromFile('Q3 report.final.pdf')).toBe('Q3 report.final');
    expect(pdfNameFromFile('.pdf')).toBe(UNTITLED_PDF);
  });

  it("keeps the name within a name's length, on one line", () => {
    expect([...pdfNameFromFile(`${'x'.repeat(400)}.pdf`)]).toHaveLength(NAME_MAX_LENGTH);
    expect(pdfNameFromFile('Lease \n 2026.pdf')).toBe('Lease 2026');
  });
});

describe('newPdfTab', () => {
  it('names the stored file and its size, and holds nothing else', () => {
    const blob = 'a'.repeat(64) as Parameters<typeof newPdfTab>[2];
    expect(newPdfTab('t1', 'Lease', blob, 42)).toEqual({
      id: 't1',
      name: 'Lease',
      kind: 'pdf',
      elements: [],
      blob,
      size: 42,
    });
  });
});
