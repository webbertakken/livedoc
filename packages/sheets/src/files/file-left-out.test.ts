// docs/specs/029-sheets/formulas.md "Left-out functions" (D578): an ODF file's left-out function keeps its formula and
// the value the file cached, as Google's own export of it to XLSX does.
// The file is the e2e's too (spreadsheet-left-out.spec.ts): A1 a GOOGLEFINANCE price cached as 123.45, B1 twice it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readOds } from './ods-read';
import { sheetsFromFile } from './workbook-file';

describe('a file’s left-out function', () => {
  it('opens with its formula and the value the file cached, its report line said', async () => {
    const read = await readOds(
      new Uint8Array(readFileSync(new URL('../testing/left-out.fods', import.meta.url))),
    );
    if (!read.ok) throw new Error(read.rejection);
    expect(read.file.sheets[0]!.cells[0]).toMatchObject({
      formula: '=GOOGLEFINANCE("GOOG")',
      value: { k: 'n', v: 123.45 },
    });
    let n = 0;
    const made = sheetsFromFile(
      read.file,
      'en-GB',
      () => (n = (n * 9301 + 49297) % 233280) / 233280,
    );
    expect(made.sheets[0]!.cells[0]!.i).toEqual({
      f: { t: 'GOOGLEFINANCE("GOOG")', r: [], c: { n: 123.45 } },
    });
    expect(made.losses).toContainEqual({
      k: 'functions_left_out',
      sheet: 'Prices',
      count: 1,
      functions: ['GOOGLEFINANCE'],
    });
  });
});
