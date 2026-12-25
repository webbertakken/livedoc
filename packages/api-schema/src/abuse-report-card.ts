// The card an abuse report makes on the Abuse Reports board (docs/specs/016-platform/abuse-reports.md "The Abuse
// Reports board"): the reason and the document's name as its title, the explanation as its description, and the
// Reason, Location, Tab, Selection, Notifier, Email, Identity and Good faith fields of the Abuse Report card type,
// found by label. Decision is the operator's. Pure, so a refile makes the same card.
import type { ItemFields, ItemTypeDef } from '@livedoc/items';
import {
  abuseReasonLabel,
  isUnnamedAbuseReport,
  type AbuseReason,
  type AbuseReportSelection,
} from './abuse-report';
import { reporterLine, type BugReporter } from './bug-report-card';
import { findTypeLabelled, reportCard } from './report-card';

export const ABUSE_REPORT_TYPE_LABEL = 'Abuse Report';

const NOBODY: BugReporter = { kind: 'anonymous', id: null };
const ANONYMOUS_EMAIL = 'Anonymous (child sexual abuse material)';
const UNTITLED = 'Untitled document';

// What a card is made from: the report as parsed, the document's name and link as the api found them, and who sent it
// as the api resolved them. It crosses into the board's room, and is what a stored report keeps.
export type AbuseReportFiling = {
  documentId: string;
  documentName: string;
  // The document's link, with its tab when the report names one.
  location: string;
  tabId?: string;
  selection?: AbuseReportSelection;
  reason: AbuseReason;
  explanation: string;
  name?: string;
  email?: string;
  identity: BugReporter;
};

export function findAbuseReportType(types: readonly ItemTypeDef[]): ItemTypeDef | undefined {
  return findTypeLabelled(types, ABUSE_REPORT_TYPE_LABEL);
}

// The reference the notifier's receipt names.
export function abuseReportReference(cardNumber: number): string {
  return `AR-${cardNumber}`;
}

export function abuseReportCard(
  filing: AbuseReportFiling,
  type: ItemTypeDef,
): { type: string; fields: ItemFields } {
  const reason = abuseReasonLabel(filing.reason);
  const { selection } = filing;
  return reportCard(
    {
      title: `${reason}: ${filing.documentName.trim() || UNTITLED}`,
      description: filing.explanation,
      pieces: [
        { label: 'Reason', value: reason },
        { label: 'Location', value: filing.location },
        { label: 'Tab', value: filing.tabId },
        {
          label: 'Selection',
          value: selection && `characters ${selection.from}–${selection.to}`,
        },
        { label: 'Notifier', value: filing.name },
        { label: 'Email', value: filing.email ?? ANONYMOUS_EMAIL },
        {
          label: 'Identity',
          value: reporterLine(isUnnamedAbuseReport(filing) ? NOBODY : filing.identity),
        },
        { label: 'Good faith', value: 'Confirmed' },
      ],
    },
    type,
  );
}
