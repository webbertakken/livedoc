import { beforeEach, describe, expect, it } from 'vitest';
import type { AbuseReportFiling } from '@livedoc/api-schema';
import { listItems } from '../db';
import { listDueAbuseReports, storeAbuseReport } from '../db/abuse-reports';
import { seedAbuseBoard, seedBugTracker } from '../bug-reports/test-bug-tracker';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { runAbuseReportRefile } from './refile';

// docs/specs/016-platform/abuse-reports.md "Filing" step 6: stored abuse reports filed again on the bug reports' schedule.

let db: SqliteD1;
const filing = (documentName: string): AbuseReportFiling => ({
  documentId: 'doc_1',
  documentName,
  location: 'https://docs.nu/document/doc_1',
  reason: 'scam',
  explanation: 'This document asks for bank details to claim a prize.',
  name: 'Ada',
  email: 'ada@example.com',
  identity: { kind: 'anonymous', id: null },
});
const store = (name: string, at: number) =>
  storeAbuseReport(db.env, { filing: filing(name), reason: 'unconfigured' }, at);
const configure = (tabId = 'abuse-board') =>
  Object.assign(db.env, { ABUSE_REPORT_DOCUMENT_ID: 'abuse', ABUSE_REPORT_TAB_ID: tabId });

beforeEach(() => {
  db = sqliteD1();
  seedBugTracker(db);
  seedAbuseBoard(db);
});

describe('runAbuseReportRefile', () => {
  it('files stored reports oldest first on the Abuse Reports board and deletes their rows', async () => {
    await store('Second', 2);
    await store('First', 1);
    configure();
    expect(await runAbuseReportRefile(db.env, 100)).toEqual({ due: 2, filed: 2, stored: 0 });
    expect((await listItems(db.env, 'abuse')).map((c) => [c.key, c.fields['title']])).toEqual([
      [1, 'Scam or fraud: First'],
      [2, 'Scam or fraud: Second'],
    ]);
    expect(await listDueAbuseReports(db.env, 10)).toEqual([]);
  });

  it('keeps a report the board still refuses, with the new reason and an attempt', async () => {
    await store('x', 1);
    configure('gone');
    expect(await runAbuseReportRefile(db.env, 100)).toEqual({ due: 1, filed: 0, stored: 1 });
    expect((await listDueAbuseReports(db.env, 10))[0]).toMatchObject({
      reason: 'board_missing',
      attempts: 1,
    });
  });

  it('does nothing, not even a read, where the deployment takes no abuse reports', async () => {
    await store('x', 1);
    db.sql.exec('DROP TABLE abuse_reports');
    expect(await runAbuseReportRefile(db.env, 100)).toEqual({ due: 0, filed: 0, stored: 0 });
  });
});
