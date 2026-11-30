// A spreadsheet's notification rules per person (docs/specs/029-sheets/settings.md "Notification rules"): how often
// one account is emailed of one spreadsheet's changes and form responses. No row means no rule, and rules that send
// nothing keep none; a row the schema would refuse reads as none, so a bad row can never send anyone anything.
import {
  NO_NOTIFICATION_RULES,
  parseNotificationRules,
  type NotificationRulesDto,
} from '@livedoc/api-schema';
import type { Env } from '../types';

type RulesRow = { owner_id: string; changes: string; form: string; saved_at: number };

/** One person's rules for a spreadsheet, or none. */
export async function readNotificationRules(
  env: Env,
  documentId: string,
  ownerId: string,
): Promise<NotificationRulesDto> {
  const row = await env.DB.prepare(
    'SELECT owner_id, changes, form, saved_at FROM sheet_notification_rules WHERE document_id = ? AND owner_id = ?',
  )
    .bind(documentId, ownerId)
    .first<RulesRow>();
  return (row && parseNotificationRules(row)) ?? NO_NOTIFICATION_RULES;
}

/** Keeps one person's rules for a spreadsheet, replacing any before them; rules that send nothing keep no row. */
export async function writeNotificationRules(
  env: Env,
  documentId: string,
  ownerId: string,
  rules: NotificationRulesDto,
  now: number,
): Promise<void> {
  if (rules.changes === 'never' && rules.form === 'never') {
    await env.DB.prepare(
      'DELETE FROM sheet_notification_rules WHERE document_id = ? AND owner_id = ?',
    )
      .bind(documentId, ownerId)
      .run();
    return;
  }
  await env.DB.prepare(
    `INSERT INTO sheet_notification_rules (document_id, owner_id, changes, form, saved_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (document_id, owner_id) DO UPDATE SET
       changes = excluded.changes, form = excluded.form, saved_at = excluded.saved_at`,
  )
    .bind(documentId, ownerId, rules.changes, rules.form, now)
    .run();
}

/** A person's rules and when they were saved: a rule hears the writes stored after it. */
export type PersonNotificationRules = NotificationRulesDto & {
  readonly ownerId: string;
  readonly savedAt: number;
};

/** Every person's rules for a spreadsheet. */
export async function notificationRulesOf(
  env: Env,
  documentId: string,
): Promise<PersonNotificationRules[]> {
  const { results } = await env.DB.prepare(
    'SELECT owner_id, changes, form, saved_at FROM sheet_notification_rules WHERE document_id = ? ORDER BY owner_id',
  )
    .bind(documentId)
    .all<RulesRow>();
  return (results ?? []).flatMap((row) => {
    const rules = parseNotificationRules(row);
    return rules ? [{ ownerId: row.owner_id, ...rules, savedAt: row.saved_at }] : [];
  });
}
