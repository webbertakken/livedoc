// A spreadsheet's notification rules on the wire (docs/specs/029-sheets/settings.md "Notification rules"): what one
// person is emailed of one spreadsheet, as Google Sheets' Tools > Notification Settings > Notification Rules.
import type { NoticeLinkDto, NoticeSettingDto } from './text-document-notices';

export const NOTIFICATION_RULE_FREQUENCIES = ['never', 'right-away', 'daily'] as const;

export type NotificationRuleFrequency = (typeof NOTIFICATION_RULE_FREQUENCIES)[number];

/** How often each trigger emails: any change made, a form's response. One frequency per trigger (D564). */
export type NotificationRulesDto = {
  changes: NotificationRuleFrequency;
  form: NotificationRuleFrequency;
};

/** A person with no rule for a spreadsheet: nothing is sent. */
export const NO_NOTIFICATION_RULES: NotificationRulesDto = { changes: 'never', form: 'never' };

/** GET and PUT /api/documents/<id>/notification-rules: the rules and the address they email. */
export type NotificationRulesReadDto = { rules: NotificationRulesDto; address: string | null };

const isFrequency = (value: unknown): value is NotificationRuleFrequency =>
  NOTIFICATION_RULE_FREQUENCIES.includes(value as NotificationRuleFrequency);

/** The rules a body names, or null when it names anything else. */
export function parseNotificationRules(value: unknown): NotificationRulesDto | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { changes, form } = value as Record<string, unknown>;
  if (!isFrequency(changes) || !isFrequency(form)) return null;
  return { changes, form };
}

const FREQUENCY_TYPES: Record<NotificationRuleFrequency, string> = {
  never: 'Never',
  'right-away': 'RightAway',
  daily: 'Daily',
};

/** The pair as a telemetry type (`Spreadsheet · Changed · NotificationRules<type>`), never who or which spreadsheet. */
export function notificationRulesType(rules: NotificationRulesDto): string {
  return FREQUENCY_TYPES[rules.changes] + FREQUENCY_TYPES[rules.form];
}

/** What a spreadsheet email's signed link opens: GET, PUT and POST /api/notification-links/<token>. */
export type SheetNoticeLinkDto = {
  kind: 'spreadsheet';
  documentName: string;
  rules: NotificationRulesDto;
};

/** What any notification email's signed link opens, by the kind of document it names. */
export type AnyNoticeLinkDto = NoticeLinkDto | SheetNoticeLinkDto;

/** What PUT /api/notification-links/<token> keeps: the choices of the link's kind. */
export type NoticeLinkWriteBody = NoticeSettingDto | NotificationRulesDto;
