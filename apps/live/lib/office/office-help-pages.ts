// Help's own items, one set for every office kind (docs/specs/004-interface-design/office-shell.md "Help's pages").

import { REPO_URL } from '@livedoc/ui';
import type { OfficeItem } from './office-catalogue';

/** Where each of Help's pages opens, by its item, in a new browser tab. */
export const OFFICE_HELP_PAGES = {
  help: '/help/',
  training: '/help/getting-started/',
  updates: `${REPO_URL}/commits/main/`,
  'privacy-policy': '/help/policies/privacy-policy/',
  'terms-of-service': '/help/policies/terms/',
} as const;

/** Help improve LiveDoc: the app's Report a Bug form. */
export const OFFICE_HELP_IMPROVE_ITEM = 'help-improve';

/** Report abuse: the abuse report form, where the deployment takes reports (docs/specs/016-platform/abuse-reports.md). */
export const OFFICE_REPORT_ABUSE_ITEM = 'report-abuse';

/** Every item of Help the shell binds for itself. */
export const OFFICE_HELP_ITEMS: readonly string[] = [
  ...Object.keys(OFFICE_HELP_PAGES),
  OFFICE_HELP_IMPROVE_ITEM,
  OFFICE_REPORT_ABUSE_ITEM,
];

/**
 * Help > Report abuse as every office kind's Help menu holds it (abuse-reports.md "Where"), open to every share level,
 * in its menu's casing: a spreadsheet's Title Case gives "Report Abuse".
 */
export const officeReportAbuseItem = (label = 'Report abuse'): OfficeItem => ({
  kind: 'item',
  id: OFFICE_REPORT_ABUSE_ITEM,
  label,
  level: 'view',
  status: 'built',
  keywords: ['illegal', 'dsa'],
});
