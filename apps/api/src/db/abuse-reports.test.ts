import { beforeEach, describe, expect, it } from 'vitest';
import type { AbuseReportFiling } from '@livedoc/api-schema';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import {
  deleteAbuseReport,
  listDueAbuseReports,
  noteAbuseReportAttempt,
  storeAbuseReport,
} from './abuse-reports';

// docs/specs/016-platform/abuse-reports.md "Filing" step 6: the reports the board could not take, kept for the refile.

let db: SqliteD1;
beforeEach(() => {
  db = sqliteD1();
});

const filing = (extra: Partial<AbuseReportFiling> = {}): AbuseReportFiling => ({
  documentId: 'doc_1',
  documentName: 'Quarterly notes',
  location: 'https://docs.nu/document/doc_1#t=tab-1',
  tabId: 'tab-1',
  selection: { from: 4, to: 19 },
  reason: 'privacy',
  explanation: 'This page publishes my home address and phone number.',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  identity: { kind: 'guest', id: 'g-1' },
  ...extra,
});

describe('abuse report store', () => {
  it('keeps a report whole and lists the oldest first', async () => {
    const anonymous = filing({
      reason: 'child-abuse',
      name: undefined,
      email: undefined,
      tabId: undefined,
      selection: undefined,
      identity: { kind: 'anonymous', id: null },
    });
    await storeAbuseReport(db.env, { filing: filing(), reason: 'unconfigured' }, 2);
    await storeAbuseReport(db.env, { filing: anonymous, reason: 'board_busy' }, 1);
    const due = await listDueAbuseReports(db.env, 10);
    expect(due.map((r) => [r.filing, r.reason, r.attempts, r.createdAt])).toEqual([
      [anonymous, 'board_busy', 0, 1],
      [filing(), 'unconfigured', 0, 2],
    ]);
    expect(await listDueAbuseReports(db.env, 1)).toHaveLength(1);
  });

  it('keeps the identity in its own columns, an account included', async () => {
    await storeAbuseReport(
      db.env,
      { filing: filing({ identity: { kind: 'account', id: 'acct_1' } }), reason: 'unconfigured' },
      1,
    );
    const row = db.sql
      .prepare('SELECT owner_id, notifier_kind, filing FROM abuse_reports')
      .get() as {
      owner_id: string;
      notifier_kind: string;
      filing: string;
    };
    expect([row.owner_id, row.notifier_kind]).toEqual(['acct_1', 'account']);
    expect(JSON.parse(row.filing)).not.toHaveProperty('identity');
    expect((await listDueAbuseReports(db.env, 1))[0]?.filing.identity).toEqual({
      kind: 'account',
      id: 'acct_1',
    });
  });

  it('notes an attempt and deletes a filed row', async () => {
    const id = await storeAbuseReport(db.env, { filing: filing(), reason: 'unconfigured' }, 1);
    await noteAbuseReportAttempt(db.env, id, 'type_missing', 5);
    expect((await listDueAbuseReports(db.env, 1))[0]).toMatchObject({
      reason: 'type_missing',
      attempts: 1,
    });
    await deleteAbuseReport(db.env, id);
    expect(await listDueAbuseReports(db.env, 1)).toEqual([]);
  });

  it('skips a row whose filing no longer reads, logged', async () => {
    db.sql.exec(
      `INSERT INTO abuse_reports (id, owner_id, notifier_kind, filing, reason, attempts, created_at, last_attempt_at)
       VALUES ('bad', NULL, 'anonymous', '{"documentId":"x"}', 'unconfigured', 0, 1, 1),
              ('worse', NULL, 'anonymous', 'not json', 'unconfigured', 0, 1, 1)`,
    );
    await storeAbuseReport(db.env, { filing: filing(), reason: 'unconfigured' }, 2);
    expect((await listDueAbuseReports(db.env, 10)).map((r) => r.filing.documentName)).toEqual([
      'Quarterly notes',
    ]);
  });
});
