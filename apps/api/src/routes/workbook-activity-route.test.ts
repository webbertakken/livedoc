import { beforeEach, describe, expect, it } from 'vitest';
import type { SheetActivityDto } from '@livedoc/api-schema';
import { workbookKit, type WorkbookKit } from './workbook-test-kit';

// docs/specs/029-sheets/settings.md "Activity Dashboard"; sheet-store.md "The history's api" (Editors only).

let kit: WorkbookKit;
let r0: string, c0: string;
const activity = (owner?: string) =>
  kit.call({ method: 'GET', path: '/book/workbook/activity', ...(owner ? { owner } : {}) });
const read = async () => (await activity()).json<SheetActivityDto>();
const exec = (sql: string) => kit.sql.sql.exec(sql);
// The log emptied of the making's own write.
const clearLog = () => exec("DELETE FROM sheet_history_writes WHERE document_id = 'book';");

// A write the log holds, by a writer (null: one the room could not name), at a time.
const logWrite = (seq: number, at: number, by: { key: string; name: string | null } | null) =>
  exec(
    `INSERT INTO sheet_history_writes (document_id, seq, at, by_key, by_name, by_color)
     VALUES ('book', ${seq}, ${at}, ${by ? `'${by.key}'` : 'NULL'}, ${
       by?.name ? `'${by.name}'` : 'NULL'
     }, ${by ? "'#10b981'" : 'NULL'});`,
  );

beforeEach(async () => {
  kit = workbookKit();
  [r0] = kit.layout.rows as [string];
  [c0] = kit.layout.cols as [string];
  await kit.call({ path: '', body: kit.document('book', true) });
});

describe('a spreadsheet’s activity over the api', () => {
  it('lists the maker once the spreadsheet is made', async () => {
    const res = await activity();
    expect(res.status).toBe(200);
    expect(await res.json<SheetActivityDto>()).toEqual({
      editors: [
        {
          key: expect.any(String),
          name: 'Webber',
          color: '#3b82f6',
          lastEditedAt: expect.any(Number),
        },
      ],
      keptFrom: null,
    });
  });

  it('lists none when no write is recorded', async () => {
    clearLog();
    expect(await read()).toEqual({ editors: [], keptFrom: null });
  });

  it('lists each writer once, by their last edit, the most recent first', async () => {
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 1 } }] });
    const {
      editors: [me],
    } = await read();
    logWrite(1000, 1, { key: 'ada', name: 'Ada' });
    logWrite(1001, me!.lastEditedAt + 60_000, { key: 'grace', name: 'Grace' });
    logWrite(1002, 2, { key: 'ada', name: 'Ada L.' });

    const { editors, keptFrom } = await read();
    expect(editors).toEqual([
      { key: 'grace', name: 'Grace', color: '#10b981', lastEditedAt: me!.lastEditedAt + 60_000 },
      { key: me!.key, name: 'Webber', color: '#3b82f6', lastEditedAt: me!.lastEditedAt },
      { key: 'ada', name: 'Ada L.', color: '#10b981', lastEditedAt: 2 },
    ]);
    expect(keptFrom).toBeNull();
  });

  it('orders writers who last edited at the same time by key', async () => {
    clearLog();
    logWrite(1, 10, { key: 'zoe', name: 'Zoe' });
    logWrite(2, 10, { key: 'ada', name: 'Ada' });
    expect((await read()).editors.map((e) => e.key)).toEqual(['ada', 'zoe']);
  });

  it('leaves out a write the room could not name', async () => {
    clearLog();
    logWrite(1, 10, null);
    expect((await read()).editors).toEqual([]);
  });

  it('names a writer whose writes were trimmed from the newest version naming them', async () => {
    clearLog();
    exec(`INSERT INTO sheet_versions (document_id, seq, id, kind, name, taken_at, editors, shape)
          VALUES ('book', 3, 'v1', 'automatic', NULL, 100,
                  '[{"key":"ada","name":"Ada","color":"#ef4444"},{"key":null,"name":null,"color":null}]', '[]'),
                 ('book', 7, 'v2', 'automatic', NULL, 200,
                  '[{"key":"ada","name":"Ada","color":"#ef4444"},{"key":"grace","name":"Grace","color":null}]',
                  '[]');`);
    logWrite(8, 300, { key: 'grace', name: 'Grace' });
    exec(`INSERT INTO sheet_history_trim (document_id, at, why) VALUES ('book', 50, 'cap');`);

    expect(await read()).toEqual({
      editors: [
        { key: 'grace', name: 'Grace', color: '#10b981', lastEditedAt: 300 },
        { key: 'ada', name: 'Ada', color: '#ef4444', lastEditedAt: 200 },
      ],
      keptFrom: 300,
    });
  });

  it('dates a trimmed history from the trim when no write is kept', async () => {
    clearLog();
    exec(
      `INSERT INTO sheet_history_trim (document_id, at, why) VALUES ('book', 50, 'write_too_large');`,
    );
    expect(await read()).toEqual({ editors: [], keptFrom: 50 });
  });

  it('is an Editor’s alone', async () => {
    expect((await activity('stranger')).status).toBeGreaterThanOrEqual(403);
  });

  it('is a spreadsheet’s alone', async () => {
    await kit.call({ path: '', body: kit.document('plan', false) });
    const res = await kit.call({ method: 'GET', path: '/plan/workbook/activity' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'workbook_not_found' });
  });

  it('answers a read alone', async () => {
    const res = await kit.call({ method: 'POST', path: '/book/workbook/activity', body: {} });
    expect(res.status).toBe(405);
  });
});
