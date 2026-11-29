// An abuse report as the browser sends it (docs/specs/016-platform/abuse-reports.md "The form", "Filing"): the
// Digital Services Act Art. 16(2) notice, where the content is, the reason and why it is illegal, who sends it and
// their good-faith statement. Never the document's content. The editor builds the same shape, so both read one
// definition.

// The reasons a notifier picks from (D667), child sexual abuse material first: the one reason Art. 16(2)(c) lets a
// notifier leave out their name and email for.
export const ABUSE_REPORT_REASONS = [
  { id: 'child-abuse', label: 'Child sexual abuse material' },
  { id: 'terrorism', label: 'Terrorist content' },
  { id: 'hate-speech', label: 'Illegal hate speech' },
  { id: 'violence', label: 'Violence or threats' },
  { id: 'intimate-images', label: 'Non-consensual intimate images' },
  { id: 'scam', label: 'Scam or fraud' },
  { id: 'intellectual-property', label: 'Intellectual property infringement' },
  { id: 'privacy', label: 'Privacy or personal data' },
  { id: 'other', label: 'Other illegal content' },
] as const;

export type AbuseReason = (typeof ABUSE_REPORT_REASONS)[number]['id'];

// The reason a report may be sent without a name and email.
export const ANONYMOUS_ABUSE_REASON: AbuseReason = 'child-abuse';

// Every bound a report is held to (D669; the name, the email as RFC 5321 bounds an address; the body).
export const ABUSE_REPORT_LIMITS = {
  explanationMin: 20,
  explanationMax: 5000,
  name: 200,
  email: 254,
  bodyBytes: 65_536,
} as const;

// Where in a text document the selection was, as positions: never its words.
export type AbuseReportSelection = { from: number; to: number };

export type AbuseReportSubmission = {
  documentId: string;
  // Only this tab: left out for the whole document.
  tabId?: string;
  selection?: AbuseReportSelection;
  reason: AbuseReason;
  explanation: string;
  // Absent only for child sexual abuse material.
  name?: string;
  email?: string;
  goodFaith: true;
};

export type AbuseReportProblem =
  | 'not_an_object'
  | 'document_invalid'
  | 'tab_invalid'
  | 'selection_invalid'
  | 'reason_invalid'
  | 'explanation_too_short'
  | 'explanation_too_long'
  | 'name_missing'
  | 'name_too_long'
  | 'email_missing'
  | 'email_invalid'
  | 'statement_missing';

export type AbuseReportParse =
  { ok: true; submission: AbuseReportSubmission } | { ok: false; problem: AbuseReportProblem };

// The api's answers (docs/specs/016-platform/abuse-reports.md "Filing"); `emailed` says a receipt went by email.
export type AbuseReportFiledResponse = { reference: string; emailed: boolean };
export type AbuseReportStoredResponse = { stored: true; emailed: boolean };

const DOCUMENT_ID = /^[A-Za-z0-9_-]{1,200}$/;
const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isPosition = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

export function abuseReasonLabel(reason: AbuseReason): string {
  return ABUSE_REPORT_REASONS.find((r) => r.id === reason)!.label;
}

const isAbuseReason = (v: unknown): v is AbuseReason =>
  ABUSE_REPORT_REASONS.some((r) => r.id === v);

// An address: one `@`, something before it, a dot inside what follows, at most 254 characters.
export function isAbuseReportEmail(email: string): boolean {
  if (email.length > ABUSE_REPORT_LIMITS.email) return false;
  const [local, domain, ...rest] = email.split('@');
  if (rest.length > 0 || !local || !domain) return false;
  const dot = domain.indexOf('.');
  return dot > 0 && dot < domain.length - 1 && !/\s/.test(email);
}

function parseSelection(raw: unknown): AbuseReportSelection | null {
  if (!isRecord(raw) || !isPosition(raw.from) || !isPosition(raw.to)) return null;
  return raw.from < raw.to ? { from: raw.from, to: raw.to } : null;
}

const trimmed = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

type Notifier = Pick<AbuseReportSubmission, 'name' | 'email'> | AbuseReportProblem;

// The name and email: both required, except for child sexual abuse material; either, when given, checked alike.
function parseNotifier(raw: Record<string, unknown>, reason: AbuseReason): Notifier {
  const name = trimmed(raw.name);
  const email = trimmed(raw.email);
  const optional = reason === ANONYMOUS_ABUSE_REASON;
  if (!name && !optional) return 'name_missing';
  if (name.length > ABUSE_REPORT_LIMITS.name) return 'name_too_long';
  if (raw.email !== undefined && typeof raw.email !== 'string') return 'email_invalid';
  if (!email && !optional) return 'email_missing';
  if (email && !isAbuseReportEmail(email)) return 'email_invalid';
  return { ...(name ? { name } : {}), ...(email ? { email } : {}) };
}

export function parseAbuseReportSubmission(raw: unknown): AbuseReportParse {
  const refuse = (problem: AbuseReportProblem): AbuseReportParse => ({ ok: false, problem });
  if (!isRecord(raw)) return refuse('not_an_object');
  const { documentId, tabId, reason } = raw;
  if (typeof documentId !== 'string' || !DOCUMENT_ID.test(documentId))
    return refuse('document_invalid');
  if (tabId !== undefined && (typeof tabId !== 'string' || !TAB_ID.test(tabId)))
    return refuse('tab_invalid');
  const selection = raw.selection === undefined ? undefined : parseSelection(raw.selection);
  if (selection === null) return refuse('selection_invalid');
  if (!isAbuseReason(reason)) return refuse('reason_invalid');
  const explanation = trimmed(raw.explanation);
  if (explanation.length < ABUSE_REPORT_LIMITS.explanationMin)
    return refuse('explanation_too_short');
  if (explanation.length > ABUSE_REPORT_LIMITS.explanationMax)
    return refuse('explanation_too_long');
  const notifier = parseNotifier(raw, reason);
  if (typeof notifier === 'string') return refuse(notifier);
  if (raw.goodFaith !== true) return refuse('statement_missing');
  return {
    ok: true,
    submission: {
      documentId,
      ...(tabId === undefined ? {} : { tabId }),
      ...(selection ? { selection } : {}),
      reason,
      explanation,
      ...notifier,
      goodFaith: true,
    },
  };
}
