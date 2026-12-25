// A spreadsheet's notice window closes (docs/specs/029-sheets/settings.md "Notification rules", Who is emailed; The
// email): the writes after the frequency's cursor go, one email per person, to those whose rule of that frequency asks
// for them and who still edit the spreadsheet, each read now, so a person lowered below Editor or whose link has gone
// hears nothing. Best effort: every person skipped is logged with why, and nothing here throws past its caller's catch.
import { levelAtLeast } from '@livedoc/api-schema';
import { itemPersonId } from '@livedoc/items';
import { TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR } from '@livedoc/text-documents';
import { noticeLinkToken } from '../auth/notice-links';
import { getDocumentMeta } from '../db/documents';
import { getOwnerEmail } from '../db/email-lifecycle';
import { notificationRulesOf, type PersonNotificationRules } from '../db/sheet-notification-rules';
import { claimNoticeEmail, noticeReachOf } from '../db/text-document-notice-people';
import { emailEnabled, sendEmail } from '../email/client';
import { spreadsheetNoticeEmail } from '../email/spreadsheet-notice-email';
import type { DocumentEnv } from '../types';
import { noticeLines, type SheetNames, type WriterActivity } from './notice-lines';
import { readActivity, sheetNames, writeSeqAt } from './read-writes';

/** How often a notice window emails: a rule's frequency other than never. */
export type NoticeFrequency = 'right-away' | 'daily';

export type SkipReason = 'no-access' | 'not-editor' | 'no-email' | 'cap' | 'failed';

const log = (line: string) => console.info(`[sheet-notices] ${line}`);

/** The keys a person writes under: their account's, and every identity it once was (a guest id it took over). */
async function ownKeysOf(env: DocumentEnv, personId: string): Promise<Set<string>> {
  const { results } = await env.DB.prepare('SELECT alias_id FROM owner_aliases WHERE owner_id = ?')
    .bind(personId)
    .all<{ alias_id: string }>();
  const ids = [personId, ...(results ?? []).map((r) => r.alias_id)];
  return new Set(await Promise.all(ids.map((id) => itemPersonId(id))));
}

type Window = {
  readonly env: DocumentEnv;
  readonly documentId: string;
  readonly frequency: NoticeFrequency;
  readonly now: number;
};

async function emailPerson(
  w: Window,
  rule: PersonNotificationRules,
  activity: readonly WriterActivity[],
  sheets: SheetNames,
  documentName: string,
): Promise<SkipReason | 'sent' | 'nothing'> {
  const { env, documentId, frequency, now } = w;
  const reader = {
    ownKeys: await ownKeysOf(env, rule.ownerId),
    changes: rule.changes === frequency,
    form: rule.form === frequency,
  };
  // Nothing to say even unscoped: no one's access is read.
  if (noticeLines({ ...reader, scopeTabId: null }, activity, sheets).lines.length === 0)
    return 'nothing';
  const reach = await noticeReachOf(env, documentId, rule.ownerId, now);
  if (!reach) return 'no-access';
  if (!levelAtLeast(reach.level, 'edit')) return 'not-editor';
  const { lines, more } = noticeLines(
    { ...reader, scopeTabId: reach.scopeTabId },
    activity,
    sheets,
  );
  if (lines.length === 0) return 'nothing';
  const to = await getOwnerEmail(env, rule.ownerId);
  if (!to) return 'no-email';
  if (!(await claimNoticeEmail(env, rule.ownerId, now, TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR)))
    return 'cap';
  const settingsToken = await noticeLinkToken(env, {
    ownerId: rule.ownerId,
    documentId,
    kind: 'spreadsheet',
  });
  const { oneClickUrl, ...email } = spreadsheetNoticeEmail(env, {
    documentId,
    documentName,
    shareCode: reach.shareCode,
    frequency,
    lines,
    more,
    settingsToken,
  });
  const { sent } = await sendEmail(env, { ...email, to, addressFrom: 'account', oneClickUrl });
  return sent ? 'sent' : 'failed';
}

/** Emails a closed notice window's writes after `after` up to `through`; answers how many people were emailed. */
export async function sendSheetNotices(w: Window, after: number, through: number): Promise<number> {
  const { env, documentId, frequency } = w;
  if (!emailEnabled(env) || through <= after) return 0;
  const rules = (await notificationRulesOf(env, documentId)).filter(
    (r) => r.changes === frequency || r.form === frequency,
  );
  if (rules.length === 0) return 0;
  const meta = await getDocumentMeta(env, documentId);
  if (!meta) {
    log(`batch doc=${documentId} frequency=${frequency} skipped reason=document-gone`);
    return 0;
  }
  const sheets = await sheetNames(env, documentId);
  // A rule hears the writes stored after it was saved: the people are read in groups by where they start.
  const activityFrom = new Map<number, Promise<WriterActivity[]>>();
  const activityOf = async (rule: PersonNotificationRules) => {
    const from = Math.max(after, await writeSeqAt(env, documentId, rule.savedAt));
    if (!activityFrom.has(from))
      activityFrom.set(from, readActivity(env, documentId, from, through));
    return activityFrom.get(from)!;
  };
  log(
    `batch doc=${documentId} frequency=${frequency} after=${after} through=${through} people=${rules.length}`,
  );
  let sent = 0;
  for (const rule of rules) {
    const outcome = await emailPerson(w, rule, await activityOf(rule), sheets, meta.name);
    if (outcome === 'sent') sent += 1;
    if (outcome !== 'sent' && outcome !== 'nothing')
      log(`skipped doc=${documentId} frequency=${frequency} reason=${outcome}`);
  }
  if (sent > 0) log(`sent doc=${documentId} frequency=${frequency} people=${sent}`);
  return sent;
}
