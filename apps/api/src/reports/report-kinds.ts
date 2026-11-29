// The reports the api files on a board of the operator's (docs/specs/016-platform/bug-reports.md "Filing",
// docs/specs/016-platform/abuse-reports.md "Filing"): each kind's board, card type, card, column and the maker its
// cards name. Filing, storing and refiling are the same for every kind; only this table differs.
import {
  abuseReportCard,
  bugReportCard,
  bugReportColumn,
  findAbuseReportType,
  findBugReportType,
  type AbuseReportFiling,
  type BugReportFiling,
} from '@livedoc/api-schema';
import type { ItemFields, ItemPerson, ItemTypeDef } from '@livedoc/items';
import type { Env } from '../types';

export type RoomReport =
  { kind: 'bug'; filing: BugReportFiling } | { kind: 'abuse'; filing: AbuseReportFiling };

export type ReportKind = RoomReport['kind'];

// Why the board did not take a report (the spec's reason table), kept with a stored report.
export type ReportStoreReason =
  | 'unconfigured'
  | 'document_missing'
  | 'board_missing'
  | 'type_missing'
  | 'type_not_on_board'
  | 'board_full'
  | 'board_busy'
  | 'room_unavailable';

export type ReportFileOutcome =
  { filed: true; number: number } | { filed: false; reason: ReportStoreReason };

// The document and board tab a kind's reports land on, or null where the deployment has none configured.
export type ReportBoard = { documentId: string; tabId: string };

type KindRules = {
  // The log prefix every line of the kind carries.
  log: string;
  board: (env: Env) => ReportBoard | null;
  findType: (types: readonly ItemTypeDef[]) => ItemTypeDef | undefined;
  card: (report: RoomReport, type: ItemTypeDef) => { type: string; fields: ItemFields };
  column: <C extends { name: string }>(report: RoomReport, columns: readonly C[]) => C | undefined;
  // The maker every card names: the form itself, never the sender.
  person: ItemPerson;
};

const boardOf = (documentId: string | undefined, tabId: string | undefined) =>
  documentId && tabId ? { documentId, tabId } : null;

const bugOf = (report: RoomReport) => report.filing as BugReportFiling;
const abuseOf = (report: RoomReport) => report.filing as AbuseReportFiling;

export const REPORT_KINDS: Record<ReportKind, KindRules> = {
  bug: {
    log: '[bug-reports]',
    board: (env) => boardOf(env.BUG_REPORT_DOCUMENT_ID, env.BUG_REPORT_TAB_ID),
    findType: findBugReportType,
    card: (report, type) => bugReportCard(bugOf(report), type),
    column: (report, columns) => bugReportColumn(bugOf(report), columns),
    person: { id: 'bug-reports', name: 'Bug reports', color: '#dc2626' },
  },
  abuse: {
    log: '[abuse-reports]',
    board: (env) => boardOf(env.ABUSE_REPORT_DOCUMENT_ID, env.ABUSE_REPORT_TAB_ID),
    findType: findAbuseReportType,
    card: (report, type) => abuseReportCard(abuseOf(report), type),
    column: (_report, columns) => columns[0],
    person: { id: 'abuse-reports', name: 'Abuse reports', color: '#b91c1c' },
  },
};

// Whether the deployment takes abuse reports: both ids set (capabilities `abuseReports`).
export function takesAbuseReports(env: Env): boolean {
  return REPORT_KINDS.abuse.board(env) !== null;
}
