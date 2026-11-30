import { beforeEach, describe, expect, it } from 'vitest';
import { itemPersonId } from '@livedoc/items';
import { workbookKit, type WorkbookKit } from '../routes/workbook-test-kit';
import { newestWriteSeq, readActivity, sheetNames, writeSeqAt } from './read-writes';

// docs/specs/029-sheets/settings.md "Notification rules" (What each rule hears): the history's writes after a notice
// window's cursor, gathered by writer.

let kit: WorkbookKit;
let r0: string, r1: string, c0: string;
const env = () => kit.sql.env;

beforeEach(async () => {
  kit = workbookKit();
  [r0, r1] = kit.layout.rows as [string, string];
  [c0] = kit.layout.cols as [string];
  await kit.call({ path: '', body: kit.document('book', true, [{ r: r0, c: c0, i: { n: 1 } }]) });
});

describe('the writes a notice window reads', () => {
  it('gathers each writer’s cells by sheet, after the cursor', async () => {
    const before = (await newestWriteSeq(env(), 'book'))!;
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] });
    await kit.write('book', {
      kind: 'cells',
      cells: [
        { r: r0, c: c0, i: { n: 3 } },
        { r: r1, c: c0, i: { n: 4 } },
      ],
    });
    const through = (await newestWriteSeq(env(), 'book'))!;
    expect(through).toBeGreaterThan(before);
    const activity = await readActivity(env(), 'book', before, through);
    expect(activity).toEqual([
      {
        key: await itemPersonId('owner'),
        name: 'Webber',
        first: expect.any(Number),
        writes: 2,
        cells: new Map([['bookSheet', 3]]),
        sheets: new Set(),
        workbook: false,
      },
    ]);
    expect(await readActivity(env(), 'book', through, through)).toEqual([]);
  });

  it('tells a sheet’s layout, the settings, and records no write names as no one’s', async () => {
    const before = (await newestWriteSeq(env(), 'book'))!;
    const db = kit.sql.sql;
    db.prepare(
      `INSERT INTO sheet_history_writes (document_id, seq, at, by_key, by_name) VALUES ('book', ?, 5, 'form:abcd1234', 'Survey form')`,
    ).run(before + 1);
    db.prepare(
      `INSERT INTO sheet_history_cells (document_id, seq, sheet_id, row_id, col_id, existed) VALUES ('book', ?, 'bookSheet', 'r', 'c', 0)`,
    ).run(before + 1);
    db.prepare(
      `INSERT INTO sheet_history_sheets (document_id, window, sheet_id, existed, seq) VALUES ('book', 99, 'gone', 1, ?)`,
    ).run(before + 2);
    db.prepare(
      `INSERT INTO sheet_history_workbook (document_id, window, settings, seq) VALUES ('book', 99, '{}', ?)`,
    ).run(before + 2);
    const activity = await readActivity(env(), 'book', before, before + 2);
    expect(activity).toEqual([
      {
        key: 'form:abcd1234',
        name: 'Survey form',
        first: before + 1,
        writes: 1,
        cells: new Map([['bookSheet', 1]]),
        sheets: new Set(),
        workbook: false,
      },
      {
        key: null,
        name: null,
        first: Number.MAX_SAFE_INTEGER,
        writes: 0,
        cells: new Map(),
        sheets: new Set(['gone']),
        workbook: true,
      },
    ]);
  });

  it('finds where a rule saved at a time starts hearing', async () => {
    const db = kit.sql.sql;
    const base = (await newestWriteSeq(env(), 'book'))!;
    db.prepare(
      `INSERT INTO sheet_history_writes (document_id, seq, at) VALUES ('book', ?, 100), ('book', ?, 200)`,
    ).run(base + 1, base + 2);
    expect(await writeSeqAt(env(), 'book', 150)).toBe(base + 1);
    expect(await writeSeqAt(env(), 'book', 0)).toBe(0);
  });

  it('reads no history where the document keeps none', async () => {
    await kit.call({ path: '', body: kit.document('plan', false) });
    expect(await newestWriteSeq(env(), 'plan')).toBeNull();
  });

  it('names the sheets by title and tab', async () => {
    expect(await sheetNames(env(), 'book')).toEqual(
      new Map([['bookSheet', { title: 'Sheet1', tabId: 'bookt' }]]),
    );
  });
});
