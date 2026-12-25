// The abuse report's receipt (docs/specs/016-platform/abuse-reports.md "Filing" step 7; DSA Art. 16(4): a notice's
// receipt is sent to the notifier's contact): its reference, the document's link and the reason, and that a decision
// follows. Never the explanation. Transactional, asked for by the notifier, so no unsubscribe.
import { xmlEscape } from '@livedoc/icons';
import { markup } from '@livedoc/icons/markup-tag';
import { abuseReasonLabel, type AbuseReason } from '@livedoc/api-schema';
import type { Env } from '../types';
import { shell, type RenderedEmail } from './templates';

export type AbuseReportReceipt = {
  // AR-<n> once filed; null while stored for the refile.
  reference: string | null;
  location: string;
  reason: AbuseReason;
};

const SUBJECT = 'We received your report';
const HEADING = 'We received your report';
const DECISION = 'We review every report. We will tell you what we decide.';
const STORED = 'Your report is saved and will be reviewed.';

export function abuseReportReceiptEmail(env: Env, receipt: AbuseReportReceipt): RenderedEmail {
  const reason = abuseReasonLabel(receipt.reason);
  const reference = receipt.reference ? `Reference: ${receipt.reference}` : STORED;
  const text = [
    HEADING,
    '',
    reference,
    `Document: ${receipt.location}`,
    `Reason: ${reason}`,
    '',
    DECISION,
  ].join('\n');
  return {
    kind: 'AbuseReportReceipt',
    subject: SUBJECT,
    html: shell(env, {
      heading: xmlEscape(HEADING),
      intro: xmlEscape(DECISION),
      points: [
        xmlEscape(reference),
        markup`Document: <a href="${xmlEscape(receipt.location)}">${xmlEscape(receipt.location)}</a>`,
        `Reason: ${xmlEscape(reason)}`,
      ],
    }),
    text,
  };
}
