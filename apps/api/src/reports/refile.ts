// The scheduled refile (docs/specs/016-platform/bug-reports.md "Filing", docs/specs/016-platform/abuse-reports.md
// "Filing" step 6): every 15 minutes, the oldest stored reports of a kind are filed again once its board is
// configured; a filed row goes, a refused one keeps its row with the new reason.
import type { Env } from '../types';
import { fileReport } from './file';
import { REPORT_KINDS, type ReportStoreReason, type RoomReport } from './report-kinds';

export const REPORT_REFILE_EVERY_MINUTES = 15;
export const REPORT_REFILE_BATCH = 20;

// Whether the every-minute cron's run at `scheduledTime` refiles.
export function isReportRefileMinute(scheduledTime: number): boolean {
  return new Date(scheduledTime).getUTCMinutes() % REPORT_REFILE_EVERY_MINUTES === 0;
}

// A kind's stored reports: read the oldest, delete one filed, note one refused again.
export type StoredReports = {
  due: (env: Env, limit: number) => Promise<{ id: string; report: RoomReport }[]>;
  remove: (env: Env, id: string) => Promise<void>;
  note: (env: Env, id: string, reason: ReportStoreReason, now: number) => Promise<void>;
};

export type RefileRun = { due: number; filed: number; stored: number };

export async function refileStoredReports(
  env: Env,
  kind: RoomReport['kind'],
  stored: StoredReports,
  now: number,
): Promise<RefileRun> {
  const { log, board } = REPORT_KINDS[kind];
  if (!board(env)) return { due: 0, filed: 0, stored: 0 };
  const due = await stored.due(env, REPORT_REFILE_BATCH);
  let filed = 0;
  for (const { id, report } of due) {
    const outcome = await fileReport(env, report);
    if (outcome.filed) {
      await stored.remove(env, id);
      filed += 1;
      console.info(`${log} report.filed`, { number: outcome.number, refiled: true });
    } else {
      await stored.note(env, id, outcome.reason, now);
    }
  }
  const result = { due: due.length, filed, stored: due.length - filed };
  console.info(`${log} refile.run`, result);
  return result;
}
