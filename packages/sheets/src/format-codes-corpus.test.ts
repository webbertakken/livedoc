// docs/specs/029-sheets/formatting.md "Number formats": a format code draws a number as Google Sheets does. Apache
// POI's NumberFormatTests, converted by Google Sheets (corpus/google), holds `=TEXT(value, code)` on its second sheet
// for every code it tries, each cached with Google's answer; Excel's and LibreOffice's agree. Every one is drawn here
// as Google drew it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatCodeText } from './format-codes';
import { readWorkbookFile } from './files/read-workbook-file';

const FILE = join(import.meta.dirname, '..', 'corpus', 'google', 'NumberFormatTests.xlsx');

type Case = { row: number; kind: string; code: string; value: number; google: string };

async function cases(): Promise<Case[]> {
  const read = await readWorkbookFile(new Uint8Array(readFileSync(FILE)), 'en-GB');
  if (!read.ok) throw new Error(read.rejection);
  const sheet = read.file.sheets[1]!;
  const at = (r: number, c: number) => sheet.cells.find((cell) => cell.r === r && cell.c === c);
  return sheet.cells
    .filter((cell) => cell.c === 0 && /^=TEXT\(C\d+, B\d+\)$/.test(cell.formula ?? ''))
    .map((cell) => ({
      row: cell.r + 1,
      kind: String(at(cell.r, 3)?.value?.v ?? ''),
      code: String(at(cell.r, 1)?.value?.v),
      value: at(cell.r, 2)?.value?.v as number,
      google: String(cell.value?.v),
    }));
}

describe('format codes against Google Sheets (NumberFormatTests)', () => {
  it('draws every code’s case as Google drew it', async () => {
    const all = await cases();
    expect(all.length).toBeGreaterThan(300);
    const drawn = all
      .filter(({ code, value, google }) => formatCodeText(value, code) !== google)
      .map(({ row, kind, code, value, google }) => ({
        row,
        kind,
        code,
        value,
        google,
        ours: formatCodeText(value, code),
      }));
    expect(drawn).toEqual([]);
  });
});
