// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMMENT_NOTIFICATIONS_ITEM,
  NOTIFICATION_RULES_ITEM,
  useSpreadsheetNotifications,
} from './useSpreadsheetNotifications';

// docs/specs/029-sheets/settings.md "Tools", "Notification rules": offered only where they can apply; counted before
// they are kept, never who or which spreadsheet; Comment Notifications open Settings at Notifications (D569).

const track = vi.fn<(...a: unknown[]) => void>();
vi.mock('@/lib/telemetry', () => ({ track: (...a: unknown[]) => track(...a) }));
const openSettings = vi.fn<(id: string) => void>();
vi.mock('@/lib/open-settings', () => ({ requestOpenSettings: (id: string) => openSettings(id) }));
const read = vi.fn(async () => ({
  rules: { changes: 'never', form: 'never' },
  address: 'me@x.test',
}));
const write = vi.fn(async (_place: unknown, rules: unknown) => ({ rules, address: 'me@x.test' }));
vi.mock('@/lib/api/notification-settings', () => ({
  apiReadNotificationRules: () => read(),
  apiWriteNotificationRules: (place: unknown, rules: unknown) => write(place, rules),
}));

afterEach(() => vi.clearAllMocks());

const place = { ownerId: 'me', documentId: 'D', shareCode: null, tabId: 't' };

describe('Tools › Notification Settings', () => {
  it('binds neither where they cannot apply, so the items are absent', () => {
    const { result } = renderHook(() =>
      useSpreadsheetNotifications({
        place,
        rulesOffered: false,
        commentsOffered: false,
        onClosed: () => {},
      }),
    );
    expect(result.current.actions).toEqual({});
  });

  it('opens Settings at Notifications for Comment Notifications', () => {
    const { result } = renderHook(() =>
      useSpreadsheetNotifications({
        place,
        rulesOffered: false,
        commentsOffered: true,
        onClosed: () => {},
      }),
    );
    expect(result.current.actions[NOTIFICATION_RULES_ITEM]).toBeUndefined();
    result.current.actions[COMMENT_NOTIFICATIONS_ITEM]!.run();
    expect(openSettings).toHaveBeenCalledWith('notifications');
  });

  it('opens the rules, counts them before keeping them, and closes', async () => {
    const onClosed = vi.fn();
    function Host() {
      const { actions, dialog } = useSpreadsheetNotifications({
        place,
        rulesOffered: true,
        commentsOffered: true,
        onClosed,
      });
      return (
        <>
          <button type="button" onClick={() => actions[NOTIFICATION_RULES_ITEM]!.run()}>
            open
          </button>
          {dialog}
        </>
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /^open$/ }));
    await act(async () => {});
    const changes = screen.getByRole('group', { name: 'When Any Changes Are Made' });
    fireEvent.click(changes.querySelectorAll('input')[1]!);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save$/ })));
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Changed', 'NotificationRulesRightAwayNever');
    expect(write).toHaveBeenCalledWith(place, { changes: 'right-away', form: 'never' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onClosed).toHaveBeenCalled();
  });
});
