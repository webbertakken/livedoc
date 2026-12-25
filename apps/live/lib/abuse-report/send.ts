// Sending an abuse report (docs/specs/016-platform/abuse-reports.md "Filing"): the report with the browser's identity
// and the share code the document was opened by, as every api call carries them, else without them. Every answer
// comes back as a value the form can say. Never logs what the report says.
import {
  isUnnamedAbuseReport,
  type AbuseReportFiledResponse,
  type AbuseReportStoredResponse,
  type AbuseReportSubmission,
} from '@livedoc/api-schema';
import { API_BASE } from '@/lib/api/base';
import { debugLog } from '@/lib/debug-log';
import { reportIdentityOrNone } from '@/lib/report-identity';

export type AbuseReportSendResult =
  | { kind: 'filed'; reference: string; emailed: boolean }
  | { kind: 'stored'; emailed: boolean }
  | { kind: 'failed'; reason: 'rate_limited' | 'failed' };

type Deps = {
  fetcher: (input: string, init?: RequestInit) => Promise<Response>;
  // The request's identity headers (a session token, else the guest id, and the share code); a throw sends none.
  // Never asked for a report without a name.
  identity: () => Promise<Record<string, string>>;
  // The code the document was opened by: it leads to the document, not to who reports it.
  shareCode?: string | null;
};

const LOG = '[abuse-reports]';

export async function sendAbuseReport(
  submission: AbuseReportSubmission,
  { fetcher, identity, shareCode }: Deps,
): Promise<AbuseReportSendResult> {
  const unnamed = isUnnamedAbuseReport(submission);
  const headers = {
    'Content-Type': 'application/json',
    ...(unnamed
      ? shareCode
        ? { 'X-Share-Code': shareCode }
        : {}
      : await reportIdentityOrNone(identity, LOG)),
  };
  let res: Response;
  try {
    res = await fetcher(`${API_BASE}/abuse-reports`, {
      method: 'POST',
      headers,
      body: JSON.stringify(submission),
      // No cookie of a session either, nor the page it was sent from.
      ...(unnamed ? { credentials: 'omit', referrerPolicy: 'no-referrer' } : {}),
    });
  } catch (error) {
    console.warn(`${LOG} send.failed`, { status: 0, error: String(error) });
    return { kind: 'failed', reason: 'failed' };
  }
  if (res.status === 201) {
    const { reference, emailed } = (await res.json()) as AbuseReportFiledResponse;
    debugLog(`${LOG} sent`, { reference });
    return { kind: 'filed', reference, emailed };
  }
  if (res.status === 202) {
    const { emailed } = (await res.json()) as AbuseReportStoredResponse;
    debugLog(`${LOG} sent`, { stored: true });
    return { kind: 'stored', emailed };
  }
  console.warn(`${LOG} send.failed`, { status: res.status });
  return { kind: 'failed', reason: res.status === 429 ? 'rate_limited' : 'failed' };
}
