import { describe, expect, it } from 'vitest';
import {
  NO_NOTIFICATION_RULES,
  notificationRulesType,
  parseNotificationRules,
} from './sheet-notification-rules';

// docs/specs/029-sheets/settings.md "Notification rules" (The rules): one frequency per trigger (D564), none by default.
describe('notification rules', () => {
  it('starts with no rule', () => {
    expect(NO_NOTIFICATION_RULES).toEqual({ changes: 'never', form: 'never' });
  });

  it('reads every choice the dialog offers', () => {
    for (const changes of ['never', 'right-away', 'daily'] as const)
      for (const form of ['never', 'right-away', 'daily'] as const)
        expect(parseNotificationRules({ changes, form })).toEqual({ changes, form });
  });

  it('refuses anything else', () => {
    expect(parseNotificationRules(null)).toBeNull();
    expect(parseNotificationRules([])).toBeNull();
    expect(parseNotificationRules({ changes: 'daily' })).toBeNull();
    expect(parseNotificationRules({ changes: 'hourly', form: 'never' })).toBeNull();
    expect(parseNotificationRules({ changes: 'never', form: 'none' })).toBeNull();
  });

  it('keeps only the two triggers', () => {
    expect(parseNotificationRules({ changes: 'daily', form: 'never', extra: 1 })).toEqual({
      changes: 'daily',
      form: 'never',
    });
  });

  it('names each pair as a telemetry type', () => {
    expect(notificationRulesType({ changes: 'right-away', form: 'never' })).toBe('RightAwayNever');
    expect(notificationRulesType({ changes: 'never', form: 'daily' })).toBe('NeverDaily');
  });
});
