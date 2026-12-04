// Cloudflare's scan alerts (docs/specs/016-platform/worker-issues.md "Vulnerability scans"): a probe the site answered
// 404 or static is a log line; one it may have answered with something else is the day's digest card. A scan on the
// api or the mcp that names no status is told by their probe answers ("Probe answers").
import { isSecurityIssue, type WorkerIssue } from '@livedoc/api-schema';
import { utcDayOf } from './utc-day';

export type ScanVerdict =
  | { kind: 'not_scan' }
  | { kind: 'not_answered'; why: 'static_site' | 'status' }
  | { kind: 'answered' }
  // Answered unless the worker's probe answers, read, are none.
  | { kind: 'by_probe_answers' };

const SCAN_TITLE = 'potential vulnerability scan';

// The types a scan alert comes with: `security`, or none Cloudflare could name (`invalid`, or no type at all), as it
// sends some scan alerts. Any other type (an exception, a log) is a fault with that title, filed as one.
const UNTYPED = 'invalid';
const isScanType = (issue: WorkerIssue) =>
  isSecurityIssue(issue) || issue.issueType === undefined || issue.issueType === UNTYPED;

// The workers that serve only the built site, by their names in apps/router and apps/live `wrangler.toml`.
const STATIC_SITE_WORKERS: ReadonlySet<string> = new Set(['docs-nu-router', 'docs-nu-live']);

// The workers that record their probe answers, by their names in apps/api and apps/mcp `wrangler.toml`.
const PROBE_ANSWER_WORKERS: ReadonlySet<string> = new Set(['docs-nu-api', 'docs-nu-mcp']);

const isSuccess = (status: number) => status >= 200 && status < 300;

export function scanVerdictOf(issue: WorkerIssue): ScanVerdict {
  if (!isScanType(issue) || !issue.title?.toLowerCase().startsWith(SCAN_TITLE))
    return { kind: 'not_scan' };
  if (issue.worker !== undefined && STATIC_SITE_WORKERS.has(issue.worker))
    return { kind: 'not_answered', why: 'static_site' };
  if (issue.status !== undefined)
    return isSuccess(issue.status) ? { kind: 'answered' } : { kind: 'not_answered', why: 'status' };
  if (issue.worker !== undefined && PROBE_ANSWER_WORKERS.has(issue.worker))
    return { kind: 'by_probe_answers' };
  return { kind: 'answered' };
}

const DAY_MS = 86_400_000;

// The UTC days whose probe answers a scan alert reads: its own and the day before, so an alert raised just after
// midnight still sees a probe answered just before it (default).
export const probeAnswerDays = (now: number): string[] => [utcDayOf(now), utcDayOf(now - DAY_MS)];

// The one delivery key every answered scan of a UTC day shares, so the first files and the rest are repeats.
export const scanDigestKey = (now: number) => `scan-digest:${utcDayOf(now)}`;
