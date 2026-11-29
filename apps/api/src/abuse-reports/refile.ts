// The abuse reports' scheduled refile (docs/specs/016-platform/abuse-reports.md "Filing" step 6), on the shared refile
// and the bug reports' schedule.
import {
  deleteAbuseReport,
  listDueAbuseReports,
  noteAbuseReportAttempt,
} from '../db/abuse-reports';
import { refileStoredReports, type RefileRun } from '../reports/refile';
import type { Env } from '../types';

export function runAbuseReportRefile(env: Env, now: number): Promise<RefileRun> {
  return refileStoredReports(
    env,
    'abuse',
    {
      due: async (e, limit) =>
        (await listDueAbuseReports(e, limit)).map((r) => ({
          id: r.id,
          report: { kind: 'abuse', filing: r.filing },
        })),
      remove: deleteAbuseReport,
      note: noteAbuseReportAttempt,
    },
    now,
  );
}
