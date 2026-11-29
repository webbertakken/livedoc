import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHEET_NOTICE_WINDOW_MS } from '@livedoc/sheets';
import { workbookKit, type WorkbookKit } from '../routes/workbook-test-kit';
import { newestWriteSeq } from './read-writes';
import {
  nextDigestAt,
  noticeCursorKey,
  noticeEndsKey,
  RoomSheetNotices,
  type RoomSheetNoticesDeps,
} from './room-sheet-notices';

// docs/specs/029-sheets/settings.md "Notification rules" (When the email goes): a write opens each frequency's notice
// window, the room's alarm closes it, and the history between the cursors is emailed, whole and never twice.

const T = Date.UTC(2026, 10, 29, 10, 0, 0);
let kit: WorkbookKit;
let kv: Map<string, unknown>;
let now: number;
let r0: string, c0: string;
const send = vi.fn<NonNullable<RoomSheetNoticesDeps['send']>>(async () => 1);
const info = vi.spyOn(console, 'info').mockImplementation(() => {});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
afterAll(() => {
  info.mockRestore();
  warn.mockRestore();
});

const keeper = (over: Partial<RoomSheetNoticesDeps> = {}) =>
  new RoomSheetNotices({
    env: kit.sql.env,
    kv: () =>
      ({
        get: (key: string) => kv.get(key),
        put: (key: string, value: unknown) => void kv.set(key, value),
        delete: (key: string) => kv.delete(key),
      }) as unknown as SyncKvStorage,
    documentId: () => 'book',
    now: () => now,
    send,
    ...over,
  });

const write = (n: number) =>
  kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n } }] });

beforeEach(async () => {
  kit = workbookKit();
  kit.sql.env.RESEND_API_KEY = 're_test';
  [r0] = kit.layout.rows as [string];
  [c0] = kit.layout.cols as [string];
  await kit.call({ path: '', body: kit.document('book', true, [{ r: r0, c: c0, i: { n: 1 } }]) });
  kv = new Map();
  now = T;
  send.mockClear();
  send.mockResolvedValue(1);
  info.mockClear();
  warn.mockClear();
});

describe('a spreadsheet’s notice windows', () => {
  it('open on a write: right away for a while, daily until the digest hour', async () => {
    const k = keeper();
    await write(2);
    await k.afterWrite();
    expect(kv.get(noticeEndsKey('right-away'))).toBe(T + SHEET_NOTICE_WINDOW_MS);
    expect(kv.get(noticeEndsKey('daily'))).toBe(Date.UTC(2026, 10, 30, 7));
    expect(k.deadline()).toBe(T + SHEET_NOTICE_WINDOW_MS);
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] window opened doc=book frequency=right-away',
    );
  });

  it('stay open as more writes come, ending when first set', async () => {
    const k = keeper();
    await k.afterWrite();
    now += 1000;
    await write(3);
    await k.afterWrite();
    expect(kv.get(noticeEndsKey('right-away'))).toBe(T + SHEET_NOTICE_WINDOW_MS);
  });

  it('close on the alarm, emailing what lies between the cursors, and move the cursor', async () => {
    const k = keeper();
    await k.afterWrite();
    const through = (await newestWriteSeq(kit.sql.env, 'book'))!;
    await k.alarm(T + SHEET_NOTICE_WINDOW_MS - 1);
    expect(send).not.toHaveBeenCalled();
    await k.alarm(T + SHEET_NOTICE_WINDOW_MS);
    expect(send).toHaveBeenCalledWith(
      {
        env: kit.sql.env,
        documentId: 'book',
        frequency: 'right-away',
        now: T + SHEET_NOTICE_WINDOW_MS,
      },
      0,
      through,
    );
    expect(kv.get(noticeCursorKey('right-away'))).toBe(through);
    expect(kv.has(noticeEndsKey('right-away'))).toBe(false);
    expect(k.deadline()).toBe(Date.UTC(2026, 10, 30, 7));
  });

  it('open no window the history has not moved past', async () => {
    const k = keeper();
    kv.set(noticeCursorKey('right-away'), (await newestWriteSeq(kit.sql.env, 'book'))!);
    kv.set(noticeCursorKey('daily'), (await newestWriteSeq(kit.sql.env, 'book'))!);
    await k.afterWrite();
    expect(k.deadline()).toBeNull();
    await write(4);
    await k.afterWrite();
    expect(k.deadline()).toBe(T + SHEET_NOTICE_WINDOW_MS);
  });

  it('keep the cursor moved when the send fails: one window’s email lost, logged, never sent twice', async () => {
    const k = keeper();
    await k.afterWrite();
    send.mockRejectedValueOnce(new TypeError('boom'));
    await k.alarm(T + SHEET_NOTICE_WINDOW_MS);
    expect(kv.get(noticeCursorKey('right-away'))).toBe(
      (await newestWriteSeq(kit.sql.env, 'book'))!,
    );
    expect(warn).toHaveBeenCalledWith(
      '[sheet-notices] send failed doc=book frequency=right-away error=TypeError',
    );
  });

  it('do nothing where email is not configured, or the document keeps no history', async () => {
    kit.sql.env.RESEND_API_KEY = undefined;
    await keeper().afterWrite();
    expect(kv.size).toBe(0);
    kit.sql.env.RESEND_API_KEY = 're_test';
    await kit.call({ path: '', body: kit.document('plan', false) });
    await keeper({ documentId: () => 'plan' }).afterWrite();
    expect(kv.size).toBe(0);
  });
});

describe('the digest hour', () => {
  it('is the next 07:00 UTC', () => {
    expect(nextDigestAt(Date.UTC(2026, 0, 1, 6, 59))).toBe(Date.UTC(2026, 0, 1, 7));
    expect(nextDigestAt(Date.UTC(2026, 0, 1, 7))).toBe(Date.UTC(2026, 0, 2, 7));
    expect(nextDigestAt(Date.UTC(2026, 0, 1, 23))).toBe(Date.UTC(2026, 0, 2, 7));
  });
});
