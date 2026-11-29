// A person's notification setting for a text document (docs/specs/034-text-documents/review.md "Notifications") and
// their notification rules for a spreadsheet (docs/specs/029-sheets/settings.md "Notification rules"): read and kept
// by the api, by account, through the link the session holds.
import type {
  AnyNoticeLinkDto,
  NoticeLinkWriteBody,
  NoticeSettingDto,
  NotificationRulesDto,
  NotificationRulesReadDto,
} from '@livedoc/api-schema';
import { API_BASE, apiFetch, apiHeaders, expectOk, expectOkOrNull } from './core';

/** Where the setting is: the document, read as the session's owner through its link. */
export type NoticeSettingPlace = {
  readonly ownerId: string;
  readonly documentId: string;
  readonly shareCode: string | null;
};

const settingsUrl = (place: NoticeSettingPlace) =>
  `${API_BASE}/documents/${encodeURIComponent(place.documentId)}/notification-settings`;

/** The person's setting for the document, or the defaults. */
export async function apiReadNoticeSetting(place: NoticeSettingPlace): Promise<NoticeSettingDto> {
  const headers = await apiHeaders(place.ownerId, { share: place.shareCode });
  const res = await apiFetch(settingsUrl(place), { method: 'GET', headers });
  return expectOk<NoticeSettingDto>(res, 'notification settings');
}

/** Keeps the person's setting for the document. */
export async function apiWriteNoticeSetting(
  place: NoticeSettingPlace,
  setting: NoticeSettingDto,
): Promise<NoticeSettingDto> {
  const headers = await apiHeaders(place.ownerId, { share: place.shareCode });
  const res = await apiFetch(settingsUrl(place), {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(setting),
  });
  return expectOk<NoticeSettingDto>(res, 'notification settings');
}

/** Where a spreadsheet's rules are: the document, and the tab open (a tab-scoped link is admitted by it). */
export type NotificationRulesPlace = NoticeSettingPlace & { readonly tabId: string };

const rulesUrl = (place: NotificationRulesPlace) =>
  `${API_BASE}/documents/${encodeURIComponent(place.documentId)}/notification-rules?tabId=${encodeURIComponent(place.tabId)}`;

/** The person's rules for the spreadsheet, or none, and the address they email. */
export async function apiReadNotificationRules(
  place: NotificationRulesPlace,
): Promise<NotificationRulesReadDto> {
  const headers = await apiHeaders(place.ownerId, { share: place.shareCode });
  const res = await apiFetch(rulesUrl(place), { method: 'GET', headers });
  return expectOk<NotificationRulesReadDto>(res, 'notification rules');
}

/** Keeps the person's rules for the spreadsheet. */
export async function apiWriteNotificationRules(
  place: NotificationRulesPlace,
  rules: NotificationRulesDto,
): Promise<NotificationRulesReadDto> {
  const headers = await apiHeaders(place.ownerId, { share: place.shareCode });
  const res = await apiFetch(rulesUrl(place), {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(rules),
  });
  return expectOk<NotificationRulesReadDto>(res, 'notification rules');
}

// A notification email's signed link (review.md "Notifications", In every email). No identity headers: the
// token is the only credential, and it changes one person's setting for one document. Null = the link names nothing.
const linkUrl = (token: string) => `${API_BASE}/notification-links/${encodeURIComponent(token)}`;

/** Read only: the document's name, its kind, and the choices the link names. Never writes. */
export async function apiReadNoticeLink(token: string): Promise<AnyNoticeLinkDto | null> {
  return expectOkOrNull<AnyNoticeLinkDto>(await apiFetch(linkUrl(token)), 'notification link');
}

/** Keeps choices of the link's kind through the link: the page's one click. */
export async function apiWriteNoticeLink(
  token: string,
  choices: NoticeLinkWriteBody,
): Promise<AnyNoticeLinkDto | null> {
  return expectOkOrNull<AnyNoticeLinkDto>(
    await apiFetch(linkUrl(token), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(choices),
    }),
    'notification link',
  );
}
