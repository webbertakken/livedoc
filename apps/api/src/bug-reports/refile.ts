// The bug reports' scheduled refile (docs/specs/016-platform/bug-reports.md "Filing"), on the shared refile.
import { deleteBugReport, listDueBugReports, noteBugReportAttempt } from '../db/bug-reports';
import { refileStoredReports, type RefileRun } from '../reports/refile';
import type { Env } from '../types';

export function runBugReportRefile(env: Env, now: number): Promise<RefileRun> {
  return refileStoredReports(
    env,
    'bug',
    {
      due: async (e, limit) =>
        (await listDueBugReports(e, limit)).map((r) => ({
          id: r.id,
          report: { kind: 'bug', filing: r.filing },
        })),
      remove: deleteBugReport,
      note: noteBugReportAttempt,
    },
    now,
  );
}
