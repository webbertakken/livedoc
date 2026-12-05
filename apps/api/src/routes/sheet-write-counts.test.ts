import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetJson, SheetWrite } from '@livedoc/sheets';
import { workbookKit, type WorkbookKit } from './workbook-test-kit';

// docs/specs/029-sheets/sheet-store.md "Changing a sheet": a sheet's cell count and bytes stay exact after every
// write, moved by the named cells' share; only a write deleting rows or columns counts the sheet again.

let kit: WorkbookKit;
const R = (i: number) => kit.layout.rows[i]!;
const C = (i: number) => kit.layout.cols[i]!;

const kept = () => ({
  ...kit.sql.sql.prepare("SELECT cell_count, cell_bytes FROM sheets WHERE id = 'bookSheet'").get(),
});
// The sheet counted whole, as the counts must read.
const counted = () => ({
  ...kit.sql.sql
    .prepare(
      `SELECT COUNT(*) AS cell_count,
              COALESCE(SUM(COALESCE(length(c.input), 0)
                + COALESCE(length(COALESCE(c.format, (SELECT s.keys FROM sheet_styles s
                    WHERE s.document_id = c.document_id AND s.id = c.style_id))), 0)
                + COALESCE(length(c.note), 0)), 0) AS cell_bytes
         FROM sheet_cells c WHERE c.sheet_id = 'bookSheet'`,
    )
    .get(),
});

// Whether a write's batch counted the sheet whole.
async function countsWhole(w: SheetWrite): Promise<boolean> {
  const prepare = vi.spyOn(kit.sql.env.DOCUMENT_DB, 'prepare');
  expect((await kit.write('book', w)).status).toBe(200);
  const whole = prepare.mock.calls.some(([sql]) =>
    /cell_count = \(SELECT COUNT\(\*\) FROM sheet_cells WHERE document_id = \?1 AND sheet_id = \?2\)/.test(
      sql,
    ),
  );
  prepare.mockRestore();
  return whole;
}

beforeEach(async () => {
  kit = workbookKit();
  const cells: SheetJson['cells'] = [
    { r: R(0), c: C(0), i: { s: 'Cost' } },
    { r: R(1), c: C(0), i: { n: 3 }, f: { b: true } },
    { r: R(2), c: C(1), i: { n: 7 }, n: 'Checked' },
  ];
  expect((await kit.call({ path: '', body: kit.document('book', true, cells) })).status).toBe(201);
});

describe("a sheet's cell count and bytes", () => {
  it('stay exact through values, formats, notes and clears, never counting the sheet whole', async () => {
    const writes: SheetWrite[] = [
      { kind: 'cells', cells: [{ r: R(3), c: C(2), i: { s: 'A longer value than before' } }] },
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { s: 'Rent' }, f: { i: true } }] },
      { kind: 'cells', cells: [{ r: R(4), c: C(3), f: { b: true, u: true } }] },
      { kind: 'cells', cells: [{ r: R(5), c: C(0), n: 'A note on an empty cell' }] },
      { kind: 'cells', cells: [{ r: R(2), c: C(1), n: null }] },
      { kind: 'cells', cells: [{ r: R(3), c: C(2), i: null }] },
      { kind: 'cells', cells: [{ r: R(4), c: C(3), f: null }] },
      { kind: 'cells', cells: [{ r: R(1), c: C(0), i: null, f: null }] },
    ];
    for (const w of writes) {
      expect(await countsWhole(w)).toBe(false);
      expect(kept()).toEqual(counted());
    }
    expect(kept()).toMatchObject({ cell_count: 3 });
  });

  it('count the sheet again when rows go, whose cells the write does not name', async () => {
    const write: SheetWrite = { kind: 'layout', changes: [{ k: 'deleteRows', ids: [R(1)] }] };
    expect(await countsWhole(write)).toBe(true);
    expect(kept()).toEqual(counted());
    expect(kept()).toMatchObject({ cell_count: 2 });
  });
});
