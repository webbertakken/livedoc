import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  workerIssueFiling,
  type AbuseReportFiling,
  type BugReportFiling,
} from '@livedoc/api-schema';
import { ITEMS_MAX, statusColumn, type PlanBoardSetup } from '@livedoc/items';
import { listItems } from '../db';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { withTestDocumentRooms } from '../test-document-room';
import {
  abuseBoard,
  seedAbuseBoard,
  seedBugTracker,
  trackerBoard,
  writeBoardsOnTab,
  writeTrackerBoards,
  type Relayed,
} from '../bug-reports/test-bug-tracker';
import { fileReport } from './file';
import type { RoomReport } from './report-kinds';

let roomFails = false;
vi.mock('../document-room/document-client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../document-room/document-client')>();
  return {
    ...real,
    documentRoom: (...args: Parameters<typeof real.documentRoom>) => {
      const room = real.documentRoom(...args);
      return roomFails
        ? { ...room, fileReport: () => Promise.reject(new Error('room down')) }
        : room;
    },
  };
});

// docs/specs/016-platform/bug-reports.md "Filing" steps 5-6 and "The Bug Tracker board", and
// docs/specs/016-platform/abuse-reports.md "Filing" steps 5-6 and "The Abuse Reports board": a card of the kind's type
// in the first column of the first board that takes it, through the item store, or the reason the board did not take it.

let db: SqliteD1;
let relayed: Relayed[];
const writeBoards = (...setups: PlanBoardSetup[]) => writeTrackerBoards(db, ...setups);
const board = trackerBoard;

const filing: BugReportFiling = {
  title: 'Save fails',
  details: 'Spins forever',
  reporter: { kind: 'guest', id: 'g-1' },
};

// The env itself, never a copy: its rooms are bound to it.
const env = (vars: Partial<Env> = {}) =>
  Object.assign(
    db.env,
    {
      BUG_REPORT_DOCUMENT_ID: 'tracker',
      BUG_REPORT_TAB_ID: 'board',
      ABUSE_REPORT_DOCUMENT_ID: 'abuse',
      ABUSE_REPORT_TAB_ID: 'abuse-board',
    },
    vars,
  );

const fileAny = (vars: Partial<Env>, report: RoomReport) => {
  const pending: Promise<unknown>[] = [];
  const vared = env(vars);
  withTestDocumentRooms(vared, undefined, (p) => void pending.push(p));
  return fileReport(vared, report).then(async (out) => {
    await Promise.all(pending);
    return out;
  });
};

const file = (vars: Partial<Env> = {}, what: BugReportFiling = filing) =>
  fileAny(vars, { kind: 'bug', filing: what });

beforeEach(() => {
  db = sqliteD1();
  roomFails = false;
  relayed = seedBugTracker(db);
  seedAbuseBoard(db);
});

describe('fileReport of a bug report', () => {
  it('makes a Bug Report card in the first column and relays it', async () => {
    expect(await file()).toEqual({ filed: true, number: 1 });
    const [card] = await listItems(db.env, 'tracker');
    expect(card).toMatchObject({
      type: 'bug-report',
      key: 1,
      fields: {
        title: 'Save fails',
        description: 'Spins forever',
        status: 'reported',
        'f-rep': 'Guest `g-1`',
      },
    });
    expect(card?.fields['f-sev']).toBeUndefined();
    expect(relayed.map((r) => r.op.upserts.map((i) => i.id))).toEqual([[card!.id]]);
  });

  // docs/specs/016-platform/worker-issues.md "The issue card": a security issue goes to the Security column.
  it('files a security issue in the Security column, else in the first', async () => {
    const scan = workerIssueFiling({ trigger: 'first_sight', issueType: 'security' });
    const crash = workerIssueFiling({ trigger: 'first_sight', issueType: 'exception' });
    const status = async (n: number) =>
      (await listItems(db.env, 'tracker')).find((i) => i.key === n)?.fields['status'];
    expect(await file({}, scan)).toEqual({ filed: true, number: 1 });
    expect(await status(1)).toBe('reported');
    writeBoards(
      board({
        columns: [statusColumn('reported', 'Reported'), statusColumn('security', 'Security')],
      }),
    );
    expect(await file({}, scan)).toEqual({ filed: true, number: 2 });
    expect(await status(2)).toBe('security');
    expect(await file({}, crash)).toEqual({ filed: true, number: 3 });
    expect(await status(3)).toBe('reported');
  });

  it('numbers each card after the last', async () => {
    await file();
    expect(await file()).toEqual({ filed: true, number: 2 });
  });

  it('skips an Archive board and one that does not take the type', async () => {
    writeBoards(
      board({ archive: true }),
      board({ addTypes: ['task'], columns: [statusColumn('todo', 'To Do')] }),
      board({ columns: [statusColumn('new', 'New')] }),
    );
    expect(await file()).toEqual({ filed: true, number: 1 });
    expect((await listItems(db.env, 'tracker'))[0]?.fields['status']).toBe('new');
  });

  it.each([
    ['unconfigured', { BUG_REPORT_DOCUMENT_ID: '' }],
    ['unconfigured', { BUG_REPORT_TAB_ID: undefined }],
    ['document_missing', { BUG_REPORT_DOCUMENT_ID: 'nope' }],
    ['board_missing', { BUG_REPORT_TAB_ID: 'notes' }],
    ['board_missing', { BUG_REPORT_TAB_ID: 'gone' }],
  ] as const)('stores the report as %s', async (reason, vars) => {
    expect(await file(vars)).toEqual({ filed: false, reason });
    expect(await listItems(db.env, 'tracker')).toEqual([]);
  });

  it('stores it as document_missing when the document is in the Trash', async () => {
    db.sql.exec(`UPDATE documents SET trashed_at = 5 WHERE id = 'tracker'`);
    expect(await file()).toEqual({ filed: false, reason: 'document_missing' });
  });

  it('stores it as type_missing without a Bug Report type', async () => {
    db.sql.exec(`UPDATE document SET item_types = '{"version":1,"types":[]}' WHERE id = 'tracker'`);
    expect(await file()).toEqual({ filed: false, reason: 'type_missing' });
  });

  it('stores it as board_missing when the tab holds only an Archive board', async () => {
    writeBoards(board({ archive: true }));
    expect(await file()).toEqual({ filed: false, reason: 'board_missing' });
  });

  it('stores it as type_not_on_board when no board takes the type', async () => {
    writeBoards(board({ addTypes: ['task'] }));
    expect(await file()).toEqual({ filed: false, reason: 'type_not_on_board' });
  });

  it('stores it as board_full when the item store is full', async () => {
    const insert = db.sql.prepare(
      `INSERT INTO items (document_id, id, type, item_key, rank, fields, rev, created_at, updated_at, created_by, updated_by)
       VALUES ('tracker', ?, 'bug-report', ?, 'a', '{}', 1, 1, 1, '{}', '{}')`,
    );
    for (let i = 1; i <= ITEMS_MAX; i += 1) insert.run(`i${i}`, i);
    expect(await file()).toEqual({ filed: false, reason: 'board_full' });
  });

  it('stores it as room_unavailable when the room fails', async () => {
    roomFails = true;
    expect(await file()).toEqual({ filed: false, reason: 'room_unavailable' });
  });
});

describe('fileReport of an abuse report', () => {
  const abuse: AbuseReportFiling = {
    documentId: 'doc_1',
    documentName: 'Quarterly notes',
    location: 'https://docs.nu/document/doc_1',
    reason: 'privacy',
    explanation: 'This page publishes my home address and phone number.',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    identity: { kind: 'anonymous', id: null },
  };
  const fileAbuse = (vars: Partial<Env> = {}) => fileAny(vars, { kind: 'abuse', filing: abuse });

  it('makes an Abuse Report card in the first column of the Abuse Reports board, never the Bug Tracker', async () => {
    expect(await fileAbuse()).toEqual({ filed: true, number: 1 });
    const [card] = await listItems(db.env, 'abuse');
    expect(card).toMatchObject({
      type: 'abuse-report',
      key: 1,
      fields: {
        title: 'Privacy or personal data: Quarterly notes',
        status: 'received',
        'f-reason': 'Privacy or personal data',
        'f-loc': 'https://docs.nu/document/doc_1',
        'f-mail': 'ada@example.com',
      },
    });
    expect(card?.createdBy).toMatchObject({ id: 'abuse-reports', name: 'Abuse reports' });
    expect(await listItems(db.env, 'tracker')).toEqual([]);
  });

  it('files in the first column whatever the others are named', async () => {
    writeBoardsOnTab(db, 'abuse-board', [
      abuseBoard({ columns: [statusColumn('new', 'New'), statusColumn('security', 'Security')] }),
    ]);
    await fileAbuse();
    expect((await listItems(db.env, 'abuse'))[0]?.fields['status']).toBe('new');
  });

  it.each([
    ['unconfigured', { ABUSE_REPORT_DOCUMENT_ID: '' }],
    ['unconfigured', { ABUSE_REPORT_TAB_ID: undefined }],
    ['document_missing', { ABUSE_REPORT_DOCUMENT_ID: 'nope' }],
    ['type_missing', { ABUSE_REPORT_DOCUMENT_ID: 'tracker', ABUSE_REPORT_TAB_ID: 'board' }],
  ] as const)('stores the report as %s', async (reason, vars) => {
    expect(await fileAbuse(vars)).toEqual({ filed: false, reason });
  });

  it('stores it as room_unavailable when the room fails', async () => {
    roomFails = true;
    expect(await fileAbuse()).toEqual({ filed: false, reason: 'room_unavailable' });
  });
});
