import { describe, expect, it } from 'vitest';
import { PdfChange, PdfLiveChanges, type PageName, type TextBoxEdit } from '@livedoc/pdf-documents';
import { pageClaimsOf } from './pdf-text-claims';

// editing-text.md "Split and Join": a page's boxes are its edits' boxes first, then those grouped by hand.
const PAGES: readonly { name: PageName }[] = [{ name: 'p:3' }, { name: 'p:6' }];
const edit = (page: number, lines: number[][], added = false): TextBoxEdit => ({
  page,
  lines,
  text: [],
  ...(added ? { added: { at: { x: 0, y: 0 }, width: 100, size: 12, font: 'Arimo' } } : {}),
});

describe('each page’s claims', () => {
  it('names each page with edits or groupings: its edits’ boxes, then its groupings', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.groupTextBox('p:6', [[2], [3]]));
    PdfChange.apply(doc, PdfChange.groupTextBox('p:99', [[1]]));
    const edits = new Map([
      ['1:9', edit(1, [[9]])],
      ['1:4', edit(1, [[4]])],
      ['0:n:a', edit(0, [], true)],
    ]);
    expect([...pageClaimsOf(doc, PAGES, edits)]).toEqual([[1, [[[4]], [[9]], [[2], [3]]]]]);
  });

  it('names no page with neither', () => {
    expect(pageClaimsOf(PdfLiveChanges.load(), PAGES, new Map()).size).toBe(0);
  });
});
