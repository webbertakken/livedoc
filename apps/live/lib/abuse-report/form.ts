// Report abuse's form (docs/specs/016-platform/abuse-reports.md "The form"): where the content is, as the document's
// surface knew it on opening, what each field still needs (the api's own rules, said as the form says them), and the
// report it sends. Pure.
import {
  ABUSE_REPORT_LIMITS,
  ANONYMOUS_ABUSE_REASON,
  isAbuseReportEmail,
  type AbuseReason,
  type AbuseReportSelection,
  type AbuseReportSubmission,
} from '@livedoc/api-schema';
import { ABUSE_REPORT_COPY } from './copy';

// Where the content is: the document, its link as the browser shows it, the share code it was opened by, the tab open,
// and in a text document the selection's positions, never its words.
export type AbuseReportPlace = {
  documentId: string;
  link: string;
  shareCode: string | null;
  tab: { id: string; name: string } | null;
  selection: AbuseReportSelection | null;
};

export type AbuseReportForm = {
  onlyTab: boolean;
  withSelection: boolean;
  reason: AbuseReason | '';
  explanation: string;
  name: string;
  email: string;
  goodFaith: boolean;
};

export const EMPTY_ABUSE_REPORT_FORM: AbuseReportForm = {
  onlyTab: true,
  withSelection: true,
  reason: '',
  explanation: '',
  name: '',
  email: '',
  goodFaith: false,
};

export type AbuseReportField = 'reason' | 'explanation' | 'name' | 'email' | 'goodFaith';

const NEEDS = ABUSE_REPORT_COPY.needs;

function explanationNeeds(explanation: string): string | null {
  const { length } = explanation.trim();
  if (length < ABUSE_REPORT_LIMITS.explanationMin)
    return NEEDS.explanationShort(ABUSE_REPORT_LIMITS.explanationMin);
  if (length > ABUSE_REPORT_LIMITS.explanationMax)
    return NEEDS.explanationLong(ABUSE_REPORT_LIMITS.explanationMax);
  return null;
}

/** What each field still needs, in the form's order; empty when the report may be sent. */
export function abuseReportFormNeeds(
  form: AbuseReportForm,
): Partial<Record<AbuseReportField, string>> {
  const needs: Partial<Record<AbuseReportField, string>> = {};
  const optional = form.reason === ANONYMOUS_ABUSE_REASON;
  const name = form.name.trim();
  const email = form.email.trim();
  if (!form.reason) needs.reason = NEEDS.reason;
  const explanation = explanationNeeds(form.explanation);
  if (explanation) needs.explanation = explanation;
  if (!name && !optional) needs.name = NEEDS.name;
  else if (name.length > ABUSE_REPORT_LIMITS.name)
    needs.name = NEEDS.nameLong(ABUSE_REPORT_LIMITS.name);
  if (!email && !optional) needs.email = NEEDS.email;
  else if (email && !isAbuseReportEmail(email)) needs.email = NEEDS.emailInvalid;
  if (!form.goodFaith) needs.goodFaith = NEEDS.statement;
  return needs;
}

/** The report a whole form sends (call abuseReportFormNeeds first). */
export function abuseReportSubmissionOf(
  form: AbuseReportForm,
  place: AbuseReportPlace,
): AbuseReportSubmission {
  const name = form.name.trim();
  const email = form.email.trim();
  return {
    documentId: place.documentId,
    ...(place.tab && form.onlyTab ? { tabId: place.tab.id } : {}),
    ...(place.selection && form.withSelection ? { selection: place.selection } : {}),
    reason: form.reason as AbuseReason,
    explanation: form.explanation.trim(),
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    goodFaith: true,
  };
}
