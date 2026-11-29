// A room's keeper of its spreadsheet's notice windows (docs/specs/029-sheets/settings.md "Notification rules", When
// the email goes). Every sheet writer relays an ordered op once its write is stored; after each, a frequency with no
// open notice window whose cursor is behind the history's newest write opens one: right away for
// SHEET_NOTICE_WINDOW_MS, daily until the next SHEET_NOTICE_DIGEST_HOUR_UTC. On the room's alarm an ended one moves
// its cursor to the newest write and emails what lies between. The history is the record, so nothing is held but two
// numbers a frequency; whether anyone has a rule is read only as a window closes. Only where email is configured;
// nothing here ever stands in a write's way.
import { SHEET_NOTICE_DIGEST_HOUR_UTC, SHEET_NOTICE_WINDOW_MS } from '@livedoc/sheets';
import { emailEnabled } from '../email/client';
import type { DocumentEnv } from '../types';
import { newestWriteSeq } from './read-writes';
import { sendSheetNotices, type NoticeFrequency } from './send';

type Kv = Pick<SyncKvStorage, 'get' | 'put' | 'delete'> | undefined;

export const NOTICE_FREQUENCIES: readonly NoticeFrequency[] = ['right-away', 'daily'];

/** When a frequency's open notice window ends, kept where the room's alarm reads it after a restart. */
export const noticeEndsKey = (f: NoticeFrequency) => `sheet-notices:${f}:endsAt`;
/** The last write a frequency's notice window read: the next one reads after it. */
export const noticeCursorKey = (f: NoticeFrequency) => `sheet-notices:${f}:through`;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The next SHEET_NOTICE_DIGEST_HOUR_UTC after `now` (D566). */
export function nextDigestAt(now: number): number {
  const today = Math.floor(now / DAY_MS) * DAY_MS + SHEET_NOTICE_DIGEST_HOUR_UTC * HOUR_MS;
  return today > now ? today : today + DAY_MS;
}

export type RoomSheetNoticesDeps = {
  readonly env: DocumentEnv;
  readonly kv: () => Kv;
  /** The room's document; null before it holds one. */
  readonly documentId: () => string | null;
  readonly now?: () => number;
  readonly send?: typeof sendSheetNotices;
};

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

export class RoomSheetNotices {
  private readonly deps: RoomSheetNoticesDeps;
  private readonly now: () => number;

  constructor(deps: RoomSheetNoticesDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
  }

  private cursor(f: NoticeFrequency): number {
    const at = this.deps.kv()?.get(noticeCursorKey(f));
    return typeof at === 'number' ? at : 0;
  }

  /** After a write is relayed: opens each frequency's notice window the history has moved past. Never throws. */
  async afterWrite(): Promise<void> {
    const { env } = this.deps;
    const kv = this.deps.kv();
    const documentId = this.deps.documentId();
    if (!kv || !documentId || !emailEnabled(env)) return;
    const shut = NOTICE_FREQUENCIES.filter((f) => typeof kv.get(noticeEndsKey(f)) !== 'number');
    if (shut.length === 0) return;
    try {
      const newest = await newestWriteSeq(env, documentId);
      if (newest === null) return;
      const now = this.now();
      for (const f of shut) {
        if (newest <= this.cursor(f)) continue;
        kv.put(noticeEndsKey(f), f === 'daily' ? nextDigestAt(now) : now + SHEET_NOTICE_WINDOW_MS);
        console.info(`[sheet-notices] window opened doc=${documentId} frequency=${f}`);
      }
    } catch (error) {
      console.warn(`[sheet-notices] window failed doc=${documentId} error=${errorName(error)}`);
    }
  }

  /** When the first open notice window ends, for the room's one alarm; null with none open. */
  deadline(): number | null {
    const kv = this.deps.kv();
    const ends = NOTICE_FREQUENCIES.map((f) => kv?.get(noticeEndsKey(f))).filter(
      (at): at is number => typeof at === 'number',
    );
    return ends.length === 0 ? null : Math.min(...ends);
  }

  /** From the room's alarm: each notice window that has ended is closed and emailed. Never throws. */
  async alarm(now: number): Promise<void> {
    const kv = this.deps.kv();
    if (!kv) return;
    const documentId = this.deps.documentId();
    for (const f of NOTICE_FREQUENCIES) {
      const at = kv.get(noticeEndsKey(f));
      if (typeof at !== 'number' || at > now) continue;
      kv.delete(noticeEndsKey(f));
      if (!documentId) continue;
      try {
        const after = this.cursor(f);
        const through = (await newestWriteSeq(this.deps.env, documentId)) ?? after;
        // Moved before the send: a send that fails loses this window's email, logged, and never sends one twice.
        kv.put(noticeCursorKey(f), Math.max(after, through));
        await (this.deps.send ?? sendSheetNotices)(
          { env: this.deps.env, documentId, frequency: f, now },
          after,
          through,
        );
      } catch (error) {
        console.warn(
          `[sheet-notices] send failed doc=${documentId} frequency=${f} error=${errorName(error)}`,
        );
      }
    }
  }
}
