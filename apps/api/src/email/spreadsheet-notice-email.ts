// A spreadsheet's notification email (docs/specs/029-sheets/settings.md "Notification rules", The email): one person's
// lines of one notice window, each a writer and where they changed the spreadsheet, or a form and how many responses
// it received; never a value, a note or a formula (D568). Then the signed link to this spreadsheet's rules. Every
// name and title is escaped.
import { markup } from '@livedoc/icons/markup-tag';
import type { Env } from '../types';
import type { NoticeLine } from '../sheet-notices/notice-lines';
import { appBaseUrl } from './client';
import { shell, type RenderedEmail } from './templates';
import { typedHtml, typedText } from './typed-words';

export type SpreadsheetNoticeEmailInput = {
  readonly documentId: string;
  readonly documentName: string;
  /** The link the person reaches the spreadsheet through; null for their own or their team's. */
  readonly shareCode: string | null;
  readonly frequency: 'right-away' | 'daily';
  readonly lines: readonly NoticeLine[];
  /** Lines past the cap. */
  readonly more: number;
  /** The signed link's door (`/api/notification-links/<token>`), null on a host that signs nothing. */
  readonly settingsToken: string | null;
};

/** The email, and where its one-click unsubscribe posts (null without a signed link). */
export type SpreadsheetNoticeEmail = RenderedEmail & { readonly oneClickUrl: string | null };

const MUTED = '#475569';

const counted = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** "Costs", "Costs and Q3", "Costs, Q3 and 2 more sheets"; a sheet gone for good is "a deleted sheet". */
function sheetsSaid(sheets: readonly (string | null)[], more: number): string {
  const named = sheets.map((t) => (t === null ? 'a deleted sheet' : t));
  const all = more > 0 ? [...named, counted(more, 'more sheet', 'more sheets')] : named;
  return all.length <= 1 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}

/** One line as plain words (escaped by the caller). */
export function lineWords(line: NoticeLine): { who: string; what: string } {
  const where = sheetsSaid(line.sheets, line.moreSheets);
  if (line.kind === 'form')
    return {
      who: line.name,
      what: `received ${counted(line.responses, 'response', 'responses')} in ${where}`,
    };
  const changed =
    line.cells > 0
      ? `changed ${counted(line.cells, 'cell', 'cells')} in ${where}`
      : where
        ? `changed ${where}`
        : '';
  const settings = 'the spreadsheet’s settings';
  const what = !line.workbook
    ? changed
    : changed
      ? `${changed}, and ${settings}`
      : `changed ${settings}`;
  return { who: line.name, what };
}

/** What the email is: its kind for the telemetry and its subject before the name (D567). */
function emailOf(
  lines: readonly NoticeLine[],
  frequency: SpreadsheetNoticeEmailInput['frequency'],
) {
  const changes = lines.some((l) => l.kind === 'change');
  const forms = lines.some((l) => l.kind === 'form');
  const digest = frequency === 'daily' ? 'Daily digest: ' : '';
  const what = !forms
    ? ({ kind: 'SpreadsheetChanges', said: 'Changes' } as const)
    : !changes
      ? ({ kind: 'SpreadsheetFormResponses', said: 'Form responses' } as const)
      : ({
          kind: 'SpreadsheetChangesAndFormResponses',
          said: 'Changes and form responses',
        } as const);
  return {
    kind: what.kind,
    subject: `${digest}${what.said} in`,
    heading: frequency === 'daily' ? 'Your daily digest' : what.said,
  };
}

export function spreadsheetNoticeEmail(
  env: Env,
  input: SpreadsheetNoticeEmailInput,
): SpreadsheetNoticeEmail {
  const base = appBaseUrl(env);
  const name = input.documentName.trim();
  const docHtml = name ? typedHtml(name) : 'a spreadsheet';
  const docText = name ? typedText(name) : 'a spreadsheet';
  const query = input.shareCode ? `?s=${encodeURIComponent(input.shareCode)}` : '';
  const documentHref = `${base}/document/${encodeURIComponent(input.documentId)}${query}`;
  const rulesPage = input.settingsToken
    ? `${base}/notification-settings?token=${encodeURIComponent(input.settingsToken)}`
    : null;
  const what = emailOf(input.lines, input.frequency);
  const points = input.lines.map((line) => {
    const { who, what: said } = lineWords(line);
    return markup`<span style="color:${MUTED}"><strong>${typedHtml(who.trim() || 'Someone')}</strong> ${typedHtml(said)}</span>`;
  });
  if (input.more > 0)
    points.push(markup`<span style="color:${MUTED}">and ${input.more} more</span>`);
  const rules = rulesPage
    ? markup` <a href="${rulesPage}" style="color:#2563eb;text-decoration:underline">Notification rules</a> changes what this spreadsheet emails you.`
    : '';
  return {
    kind: what.kind,
    subject: `${what.subject} ${docText}`,
    html: shell(env, {
      heading: what.heading,
      intro: `In <strong>${docHtml}</strong>:`,
      points,
      ctaText: 'Open the spreadsheet',
      ctaHref: documentHref,
      footer: `You’re receiving this because of your notification rules for ${docHtml}.${rules}`,
    }),
    unsubscribeUrl: rulesPage ?? documentHref,
    oneClickUrl: input.settingsToken
      ? `${base}/api/notification-links/${encodeURIComponent(input.settingsToken)}`
      : null,
  };
}
