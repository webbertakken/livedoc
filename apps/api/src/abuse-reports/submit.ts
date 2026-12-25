// POST /api/abuse-reports (docs/specs/016-platform/abuse-reports.md "Filing"): taken only where configured, bounded,
// limited per network and notifier, parsed, its document found (never read) as the notifier may see it, then filed
// on the Abuse Reports board or stored in D1 with the reason, and a receipt emailed where the deployment sends email.
// Logs name the outcome, the reason and the document, never the explanation, the name or the email.
import {
  ABUSE_REPORT_LIMITS,
  abuseReportReference,
  documentPath,
  isUnnamedAbuseReport,
  parseAbuseReportSubmission,
  type AbuseReportFiledResponse,
  type AbuseReportFiling,
  type AbuseReportStoredResponse,
  type AbuseReportSubmission,
} from '@livedoc/api-schema';
import { getDocument } from '../db';
import { storeAbuseReport } from '../db/abuse-reports';
import { documentRoom } from '../document-room/document-client';
import { abuseReportReceiptEmail } from '../email/abuse-report-receipt-email';
import { appBaseUrl, emailEnabled, sendEmail } from '../email/client';
import { json } from '../responses';
import { parseReportJson, readReportBody } from '../reports/body';
import { fileReport } from '../reports/file';
import { ANONYMOUS, resolveReportSender } from '../reports/sender';
import { gateRead, shareCodeOf, type RouteContext } from '../routes/context';
import { ABUSE_REPORT_RETRY_AFTER_SECONDS, abuseReportAllowed } from './rate';

const LOG = '[abuse-reports]';

const documentNotFound = () => json({ error: 'document_not_found' }, { status: 404 });

// Where the content is, as the operator opens it: the document's link, with the share code the notifier came by and
// the tab when the report names one.
function locationOf(ctx: RouteContext, submission: AbuseReportSubmission): string {
  const code = shareCodeOf(ctx.request);
  const query = code ? `?s=${encodeURIComponent(code)}` : '';
  const tab = submission.tabId ? `#t=${encodeURIComponent(submission.tabId)}` : '';
  return `${appBaseUrl(ctx.env)}${documentPath(submission.documentId)}${query}${tab}`;
}

// The document's name, when the notifier may see the document and the tab the report names is one of its own; null
// otherwise, the same for a document that does not exist, so a report never tells whether an id exists.
async function documentNameFor(
  ctx: RouteContext,
  submission: AbuseReportSubmission,
): Promise<string | null> {
  const doc = await getDocument(ctx.env, submission.documentId);
  if (!doc) return null;
  const { tabId } = submission;
  if (!(await gateRead(ctx, doc.id, doc.ownerId, doc.teamId ?? null, tabId))) return null;
  if (tabId && !(await documentRoom(ctx.env, doc.id).hasTab(tabId))) return null;
  return doc.name;
}

// An unnamed report shows no right to the document, so none is asked: it is filed on whatever document it names, and
// its sender is answered alike whether that exists or not.
async function reportedDocumentName(
  ctx: RouteContext,
  { documentId }: AbuseReportSubmission,
): Promise<string> {
  return (await getDocument(ctx.env, documentId))?.name ?? 'Document not found';
}

// The receipt by email (Art. 16(4)) where an address was given and the deployment sends email; best-effort.
async function emailReceipt(
  ctx: RouteContext,
  filing: AbuseReportFiling,
  reference: string | null,
): Promise<boolean> {
  if (!filing.email || !emailEnabled(ctx.env)) return false;
  const { sent, held } = await sendEmail(ctx.env, {
    to: filing.email,
    addressFrom: { typedBy: null },
    ...abuseReportReceiptEmail(ctx.env, {
      reference,
      location: filing.location,
      reason: filing.reason,
    }),
  });
  if (sent) console.info(`${LOG} receipt.sent`);
  else if (held) console.warn(`${LOG} receipt.held`);
  else console.error(`${LOG} receipt.failed`);
  return sent;
}

export async function submitAbuseReport(ctx: RouteContext): Promise<Response> {
  const text = await readReportBody(ctx.request, ABUSE_REPORT_LIMITS.bodyBytes);
  if (text instanceof Response) {
    console.info(`${LOG} report.refused`, { problem: 'too_large' });
    return text;
  }
  // Read before anything asks who sends it: a report without a name is nobody's, whatever came along with it
  // (docs/specs/016-platform/abuse-reports.md "A report without a name"). One that does not parse is not known to
  // have a name either.
  const parsed = parseAbuseReportSubmission(parseReportJson(text));
  const unnamed = !parsed.ok || isUnnamedAbuseReport(parsed.submission);
  const identity = unnamed ? ANONYMOUS : await resolveReportSender(ctx, LOG);
  if (!(await abuseReportAllowed(ctx, identity.id)))
    return json(
      { error: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(ABUSE_REPORT_RETRY_AFTER_SECONDS) } },
    );

  if (!parsed.ok) {
    console.info(`${LOG} report.refused`, { problem: parsed.problem });
    return json({ error: 'invalid_abuse_report', problem: parsed.problem }, { status: 400 });
  }
  const { submission } = parsed;
  const seen = { reason: submission.reason, documentId: submission.documentId };
  const documentName = unnamed
    ? await reportedDocumentName(ctx, submission)
    : await documentNameFor(ctx, submission);
  if (documentName === null) {
    console.info(`${LOG} report.refused`, { problem: 'document_not_found', ...seen });
    return documentNotFound();
  }
  console.info(`${LOG} report.received`, { ...seen, notifier: identity.kind });

  const { goodFaith: _statement, ...notice } = submission;
  const filing: AbuseReportFiling = {
    ...notice,
    documentName,
    location: locationOf(ctx, submission),
    identity,
  };
  const outcome = await fileReport(ctx.env, { kind: 'abuse', filing });
  if (outcome.filed) {
    const reference = abuseReportReference(outcome.number);
    console.info(`${LOG} report.filed`, { ...seen, number: outcome.number });
    const body: AbuseReportFiledResponse = {
      reference,
      emailed: await emailReceipt(ctx, filing, reference),
    };
    return json(body, { status: 201 });
  }
  try {
    await storeAbuseReport(ctx.env, { filing, reason: outcome.reason }, Date.now());
  } catch (error) {
    console.error(`${LOG} report.lost`, { ...seen, reason: outcome.reason, error: String(error) });
    return json({ error: 'abuse_reports_unavailable' }, { status: 503 });
  }
  console.warn(`${LOG} report.stored`, { ...seen, reason: outcome.reason });
  const body: AbuseReportStoredResponse = {
    stored: true,
    emailed: await emailReceipt(ctx, filing, null),
  };
  return json(body, { status: 202 });
}
