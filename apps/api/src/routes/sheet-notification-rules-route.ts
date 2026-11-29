// A person's notification rules for a spreadsheet (docs/specs/029-sheets/settings.md "Notification rules"):
//   GET  /api/documents/<id>/notification-rules   the caller's rules, or none, and the address they email
//   PUT  /api/documents/<id>/notification-rules   keep them ({ changes, form })
// Only a signed-in account (a guest has no address), only where email is configured, only on a spreadsheet, and only
// at Editor level (D563): an email says who changed where, which only an Editor's version history shows. A tab-scoped
// edit link passes `?tabId=`, as the sheet routes do.
import { parseNotificationRules, type NotificationRulesReadDto } from '@livedoc/api-schema';
import { getOwnerEmail } from '../db/email-lifecycle';
import { readNotificationRules, writeNotificationRules } from '../db/sheet-notification-rules';
import { isSpreadsheet } from '../db/workbook';
import { emailEnabled } from '../email/client';
import { json } from '../responses';
import type { DocumentRouteContext } from './context';
import { sheetCaller, workbookRefused } from './sheet-route-kit';

async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function handleSheetNotificationRules(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { segments, request, env } = ctx;
  if (segments.length !== 4 || segments[3] !== 'notification-rules') return null;
  if (request.method !== 'GET' && request.method !== 'PUT') return null;
  const documentId = segments[2]!;
  const accountId = ctx.verifiedAccountId;
  if (!accountId) return json({ error: 'account_required' }, { status: 403 });
  if (!emailEnabled(env)) return json({ error: 'email_off' }, { status: 404 });
  const caller = await sheetCaller(ctx, documentId, 'edit');
  if (caller instanceof Response) return caller;
  if (!(await isSpreadsheet(env, documentId))) return workbookRefused('workbook_not_found', 404);

  const answer = async (rules: NotificationRulesReadDto['rules']) =>
    json({
      rules,
      address: await getOwnerEmail(env, accountId),
    } satisfies NotificationRulesReadDto);
  if (request.method === 'GET')
    return answer(await readNotificationRules(env, documentId, accountId));
  const rules = parseNotificationRules(await bodyOf(request));
  if (!rules) return json({ error: 'invalid_rules' }, { status: 400 });
  await writeNotificationRules(env, documentId, accountId, rules, Date.now());
  console.info(
    `[sheet-notices] rules saved doc=${documentId} changes=${rules.changes} form=${rules.form}`,
  );
  return answer(rules);
}
