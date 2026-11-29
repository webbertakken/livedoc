// docs/specs/034-text-documents/standard-mapping.md "Suggested blocks", review.md "Merging and splitting cells": a
// pending merge or split of cells is written as accepted, the merged or split cell plain and a split's new cells
// unmarked; neither ODF nor OOXML has a form for it.
import { describe, expect, it } from 'vitest';
import { readTextDocumentFile, writeTextDocumentFile } from './files';
import type { Block, Paragraph } from './model/blocks';
import type { Table } from './model/tables';
import type { TextDocument } from './model/text-document';
import { TextDocumentState } from './text-document-state';
import { c, suggestMerge, suggestSplit, tableDoc } from './testing/suggested-cells';

const tables = (d: TextDocument) => d.body.filter((b): b is Table => b.type === 'table');

/** Each row's cells as `texts rs×cs`, `*` where the cell carries a suggestion. */
const cellsOf = (table: Table) =>
  table.rows.map((row) =>
    row.cells.map((cell) => {
      const texts = (cell.blocks as Block[])
        .filter((b): b is Paragraph => b.type === 'paragraph')
        .map((p) => p.inlines.map((i) => (i.type === 'run' ? i.text : '')).join(''))
        .join('|');
      const rs = cell.rowSpan ?? 1;
      const cs = cell.colSpan ?? 1;
      return `${texts}${rs > 1 || cs > 1 ? ` ${rs}×${cs}` : ''}${cell.suggested ? '*' : ''}`;
    }),
  );

async function roundTrip(document: TextDocument, type: 'docx' | 'odt'): Promise<TextDocument> {
  const read = await readTextDocumentFile(writeTextDocumentFile(document, type).bytes);
  if (!read.ok) throw new Error(read.rejection);
  return read.document;
}

describe('a pending merge or split of cells in a file', () => {
  for (const type of ['docx', 'odt'] as const) {
    it(`writes a pending merge as merged, plain, in .${type}`, async () => {
      const { doc, table } = tableDoc([
        [c('a'), c('b')],
        [c('c'), c('d')],
      ]);
      suggestMerge(table, { top: 0, left: 0, bottom: 1, right: 2 });
      const document = TextDocumentState.document(doc, type === 'docx' ? 'ooxml' : 'odf');
      expect(cellsOf(tables(document)[0]!)).toEqual([['a|b 1×2'], ['c', 'd']]);
      expect(cellsOf(tables(await roundTrip(document, type))[0]!)).toEqual([
        ['a|b 1×2'],
        ['c', 'd'],
      ]);
    });

    it(`writes a pending split as split, its new cells unmarked, in .${type}`, async () => {
      const { doc, table } = tableDoc([[{ texts: ['a'], cs: 2 }], [c('c'), c('d')]]);
      suggestSplit(table, 0, 0);
      const document = TextDocumentState.document(doc, type === 'docx' ? 'ooxml' : 'odf');
      expect(cellsOf(tables(document)[0]!)).toEqual([
        ['a', ''],
        ['c', 'd'],
      ]);
      expect(cellsOf(tables(await roundTrip(document, type))[0]!)).toEqual([
        ['a', ''],
        ['c', 'd'],
      ]);
    });
  }
});
