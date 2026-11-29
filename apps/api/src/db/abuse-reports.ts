// Abuse reports in D1 (docs/specs/016-platform/abuse-reports.md "Filing" step 6): the reports the Abuse Reports board
// could not take, kept with the reason until the refile files them.
import {
  parseAbuseReportSubmission,
  type AbuseReportFiling,
  type BugReporter,
} from '@livedoc/api-schema';
import type { ReportStoreReason } from '../reports/report-kinds';
import type { Env } from '../types';

export type StoredAbuseReport = {
  id: string;
  filing: AbuseReportFiling;
  reason: ReportStoreReason;
  attempts: number;
  createdAt: number;
};

type Row = {
  id: string;
  owner_id: string | null;
  notifier_kind: string;
  filing: string;
  reason: ReportStoreReason;
  attempts: number;
  created_at: number;
};

function identityOf(row: Row): BugReporter {
  if (row.owner_id === null) return { kind: 'anonymous', id: null };
  return { kind: row.notifier_kind === 'account' ? 'account' : 'guest', id: row.owner_id };
}

// The filing a row keeps, read back through the submission's own parser, or null when it no longer reads.
function filingOf(row: Row): AbuseReportFiling | null {
  let raw: unknown;
  try {
    raw = JSON.parse(row.filing);
  } catch {
    return null;
  }
  const parsed = parseAbuseReportSubmission({ ...(raw as object), goodFaith: true });
  const { documentName, location } = raw as Record<string, unknown>;
  if (!parsed.ok || typeof documentName !== 'string' || typeof location !== 'string') return null;
  const { goodFaith: _statement, ...submission } = parsed.submission;
  return { ...submission, documentName, location, identity: identityOf(row) };
}

function toStored(row: Row): StoredAbuseReport | null {
  const filing = filingOf(row);
  if (!filing) {
    console.error('[abuse-reports] stored.unreadable', { id: row.id });
    return null;
  }
  return {
    id: row.id,
    filing,
    reason: row.reason,
    attempts: row.attempts,
    createdAt: row.created_at,
  };
}

// Answers the new row's id.
export async function storeAbuseReport(
  env: Env,
  report: { filing: AbuseReportFiling; reason: ReportStoreReason },
  now: number,
): Promise<string> {
  const { identity, ...kept } = report.filing;
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO abuse_reports (id, owner_id, notifier_kind, filing, reason, attempts, created_at, last_attempt_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(id, identity.id, identity.kind, JSON.stringify(kept), report.reason, now, now)
    .run();
  return id;
}

// The oldest stored reports, at most `limit`; a row that no longer reads is left out, logged.
export async function listDueAbuseReports(env: Env, limit: number): Promise<StoredAbuseReport[]> {
  const rows = await env.DB.prepare(
    `SELECT id, owner_id, notifier_kind, filing, reason, attempts, created_at
     FROM abuse_reports ORDER BY created_at, id LIMIT ?`,
  )
    .bind(limit)
    .all<Row>();
  return (rows.results ?? []).map(toStored).filter((r): r is StoredAbuseReport => r !== null);
}

export async function noteAbuseReportAttempt(
  env: Env,
  id: string,
  reason: ReportStoreReason,
  now: number,
): Promise<void> {
  await env.DB.prepare(
    'UPDATE abuse_reports SET reason = ?, attempts = attempts + 1, last_attempt_at = ? WHERE id = ?',
  )
    .bind(reason, now, id)
    .run();
}

export async function deleteAbuseReport(env: Env, id: string): Promise<void> {
  await env.DB.prepare('DELETE FROM abuse_reports WHERE id = ?').bind(id).run();
}
