// /api/notification-links/<token>: the open doors behind a notification email's signed link, a text document's
// settings (docs/specs/034-text-documents/review.md "Notifications", In every email) or a spreadsheet's notification
// rules (docs/specs/029-sheets/settings.md "Notification rules", The email). No sign-in: the token names one person,
// one document and its kind, and these routes read and change that person's choices for that document, and nothing
// else.
//   GET   the document's name and the choices; never writes, so a mail client's link scanner changes nothing
//   PUT   keep choices (a text document's { comments, edits }, a spreadsheet's { changes, form }), the page's one click
//   POST  RFC 8058's one-click unsubscribe (List-Unsubscribe-Post): everything off
// Limited per network in index.ts, on the open-link limiter the invite Decline link uses.
import {
  NO_NOTIFICATION_RULES,
  parseNoticeSetting,
  parseNotificationRules,
  type AnyNoticeLinkDto,
  type NoticeSettingDto,
  type NotificationRulesDto,
} from '@livedoc/api-schema';
import { readNoticeLinkToken, type NoticeLinkSubject } from '../auth/notice-links';
import { getDocumentMeta } from '../db/documents';
import { readNotificationRules, writeNotificationRules } from '../db/sheet-notification-rules';
import { readNoticeSetting, writeNoticeSetting } from '../db/text-document-notice-settings';
import { emailEnabled } from '../email/client';
import { json, notFound } from '../responses';
import type { RouteContext } from './context';

const NONE: NoticeSettingDto = { comments: 'none', edits: 'none' };
const linkNotFound = () => json({ error: 'link_not_found' }, { status: 404 });

async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function textDocumentLink(
  ctx: RouteContext,
  subject: NoticeLinkSubject,
  documentName: string,
): Promise<Response> {
  const { request, env } = ctx;
  const answer = (setting: NoticeSettingDto): Response =>
    json({ kind: 'text-document', documentName, setting } satisfies AnyNoticeLinkDto);
  if (request.method === 'GET')
    return answer(await readNoticeSetting(env, subject.documentId, subject.ownerId));
  const setting = request.method === 'POST' ? NONE : parseNoticeSetting(await bodyOf(request));
  if (!setting) return json({ error: 'invalid_setting' }, { status: 400 });
  await writeNoticeSetting(env, subject.documentId, subject.ownerId, setting, Date.now());
  console.info(
    `[text-document-notices] setting saved from an email doc=${subject.documentId} comments=${setting.comments} edits=${setting.edits} one-click=${request.method === 'POST'}`,
  );
  return answer(setting);
}

async function spreadsheetLink(
  ctx: RouteContext,
  subject: NoticeLinkSubject,
  documentName: string,
): Promise<Response> {
  const { request, env } = ctx;
  const answer = (rules: NotificationRulesDto): Response =>
    json({ kind: 'spreadsheet', documentName, rules } satisfies AnyNoticeLinkDto);
  if (request.method === 'GET')
    return answer(await readNotificationRules(env, subject.documentId, subject.ownerId));
  const rules =
    request.method === 'POST'
      ? NO_NOTIFICATION_RULES
      : parseNotificationRules(await bodyOf(request));
  if (!rules) return json({ error: 'invalid_rules' }, { status: 400 });
  await writeNotificationRules(env, subject.documentId, subject.ownerId, rules, Date.now());
  console.info(
    `[sheet-notices] rules saved from an email doc=${subject.documentId} changes=${rules.changes} form=${rules.form} one-click=${request.method === 'POST'}`,
  );
  return answer(rules);
}

export async function handleNoticeLink(ctx: RouteContext, token: string): Promise<Response> {
  const { request, env } = ctx;
  if (!['GET', 'PUT', 'POST'].includes(request.method)) return notFound();
  if (!emailEnabled(env)) return linkNotFound();
  const subject = await readNoticeLinkToken(env, token);
  if (!subject) return linkNotFound();
  const meta = await getDocumentMeta(env, subject.documentId);
  if (!meta) return linkNotFound();
  return subject.kind === 'spreadsheet'
    ? spreadsheetLink(ctx, subject, meta.name)
    : textDocumentLink(ctx, subject, meta.name);
}
