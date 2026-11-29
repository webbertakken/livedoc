import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLayout, SHEET_NOTICE_WINDOW_MS, WorkbookRecord } from '@livedoc/sheets';
import type { DocumentSeed } from '../document-room/document-create';
import { testDocumentRoom } from '../test-document-room';
import { sqliteD1 } from '../test-sqlite-d1';
import { noticeCursorKey, noticeEndsKey } from './room-sheet-notices';

// docs/specs/029-sheets/settings.md "Notification rules" (When the email goes): in a room, a stored write's ordered
// relay opens the notice windows and holds the room's alarm for them; the alarm closes them.

const T0 = 1_800_000_000_000;
const D = 'book';

function seed(): DocumentSeed {
  let n = 3;
  const layout = emptyLayout(() => (n = (n * 16807 + 11) % 2147483647) / 2147483647, 4, 2);
  return {
    identity: {
      sessionAccountId: null,
      verifiedAccountId: null,
      accountEmail: null,
      sessionAuthTime: null,
      owner: 'o',
      token: null,
      workbench: null,
    },
    owner: 'o',
    recommit: false,
    savedAt: T0,
    createdAt: T0,
    presentation: null,
    itemTypes: null,
    tabs: [{ id: 't', name: 'Sheet1', kind: 'sheet', elements: [] }],
    items: [],
    sheets: [{ id: 's', tabId: 't', title: 'Sheet1', layout, cells: [] }],
    workbook: WorkbookRecord.create({ locale: 'en-GB', timeZone: 'Europe/London' }),
  } as DocumentSeed;
}

const relay = (room: { fetch: (r: Request) => Promise<Response> }) =>
  room.fetch(
    new Request('https://room/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ordered: true,
        op: { kind: 'sheets', sheetId: 's', tabId: 't', rev: 2 },
      }),
    }),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a spreadsheet room’s notice windows', () => {
  it('open on a relayed write, hold the alarm, and close on it', async () => {
    const d1 = sqliteD1({ RESEND_API_KEY: 're_test' }, { keepD1Content: true });
    d1.sql.exec(
      `INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES ('${D}', 'o', 'Budget', 1, 1)`,
    );
    const { room, kv, alarms, sql } = testDocumentRoom(d1.env);
    await room.create(D, seed());
    // A stored write, as a stamped batch leaves the history.
    sql.exec(
      `INSERT INTO sheet_history_writes (document_id, seq, at, by_key) VALUES ('${D}', 7, ${T0}, 'k')`,
    );
    sql.exec(`UPDATE sheet_history_stamp SET seq = 8 WHERE document_id = '${D}'`);
    await relay(room);
    expect(kv.get(noticeEndsKey('right-away'))).toBe(T0 + SHEET_NOTICE_WINDOW_MS);
    // The room's one alarm, at the earliest of its deadlines (the outbox's may come first).
    expect(alarms()).toBeLessThanOrEqual(T0 + SHEET_NOTICE_WINDOW_MS);
    vi.setSystemTime(T0 + SHEET_NOTICE_WINDOW_MS);
    await room.alarm();
    expect(kv.get(noticeCursorKey('right-away'))).toBe(7);
    expect(kv.has(noticeEndsKey('right-away'))).toBe(false);
    expect(alarms()).toBeLessThanOrEqual(kv.get(noticeEndsKey('daily')) as number);
  });
});
