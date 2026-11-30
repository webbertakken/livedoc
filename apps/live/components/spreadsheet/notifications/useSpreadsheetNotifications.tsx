'use client';

// Tools › Notification Settings (docs/specs/029-sheets/settings.md "Tools", "Notification rules"): Notification Rules
// bound only where they can apply (a signed-in Editor on a stored spreadsheet, where email is configured), so the item
// is absent elsewhere, never dimmed; Comment Notifications open Settings at Notifications (D569) wherever email is.
import { useCallback, useMemo, useState } from 'react';
import { notificationRulesType, type NotificationRulesDto } from '@livedoc/api-schema';
import {
  apiReadNotificationRules,
  apiWriteNotificationRules,
  type NotificationRulesPlace,
} from '@/lib/api/notification-settings';
import { debugLog } from '@/lib/debug-log';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { requestOpenSettings } from '@/lib/open-settings';
import { track } from '@/lib/telemetry';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const SpreadsheetNotificationRulesDialog = lazyPart('SpreadsheetNotificationRulesDialog', () =>
  import('./SpreadsheetNotificationRulesDialog').then((m) => m.SpreadsheetNotificationRulesDialog),
);

export const NOTIFICATION_RULES_ITEM = 'notification-rules';
export const COMMENT_NOTIFICATIONS_ITEM = 'comment-notifications';

export function useSpreadsheetNotifications({
  place,
  rulesOffered,
  commentsOffered,
  onClosed,
}: {
  place: NotificationRulesPlace;
  /** Signed in, at Editor level, stored, and email configured. */
  rulesOffered: boolean;
  /** Signed in, and email configured: the account's mention and assignment emails. */
  commentsOffered: boolean;
  onClosed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { ownerId, documentId, shareCode, tabId } = place;
  const actions = useMemo(
    (): OfficeActions => ({
      ...(rulesOffered ? { [NOTIFICATION_RULES_ITEM]: { run: () => setOpen(true) } } : {}),
      ...(commentsOffered
        ? { [COMMENT_NOTIFICATIONS_ITEM]: { run: () => requestOpenSettings('notifications') } }
        : {}),
    }),
    [rulesOffered, commentsOffered],
  );
  const read = useCallback(
    () => apiReadNotificationRules({ ownerId, documentId, shareCode, tabId }),
    [ownerId, documentId, shareCode, tabId],
  );
  const write = useCallback(
    (rules: NotificationRulesDto) =>
      apiWriteNotificationRules({ ownerId, documentId, shareCode, tabId }, rules),
    [ownerId, documentId, shareCode, tabId],
  );
  const close = () => {
    setOpen(false);
    onClosed();
  };
  const dialog = open ? (
    <SpreadsheetNotificationRulesDialog
      read={read}
      write={write}
      onKeeping={(rules) => {
        // Counted before it is kept, as every settings flip is: the two frequencies, never who or which spreadsheet.
        track('Spreadsheet', 'Changed', `NotificationRules${notificationRulesType(rules)}`);
        debugLog('[spreadsheet] notification rules', rules);
      }}
      onClose={close}
    />
  ) : null;
  return { actions, dialog };
}
