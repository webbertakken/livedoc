// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SheetActivityDto } from '@livedoc/api-schema';
import {
  ACTIVITY_EMPTY,
  ACTIVITY_FAILED,
  activityTrimmedLine,
  SpreadsheetActivityDialog,
} from './SpreadsheetActivityDialog';

// docs/specs/029-sheets/settings.md "Activity Dashboard" (D586, D587).

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const NOW = Date.UTC(2026, 10, 30, 15);
const HOUR = 3_600_000;

async function open(read: () => Promise<SheetActivityDto>) {
  const onClose = vi.fn();
  render(<SpreadsheetActivityDialog read={read} onClose={onClose} now={() => NOW} />);
  await act(async () => {});
  return { onClose };
}

describe('Activity Dashboard', () => {
  it('lists the editors by their last edit, the full time for a screen reader', async () => {
    await open(async () => ({
      editors: [
        { key: 'a', name: 'Ada', color: '#ef4444', lastEditedAt: NOW - 3 * HOUR },
        { key: 'b', name: null, color: 'red; x', lastEditedAt: NOW - 30_000 },
      ],
      keptFrom: null,
    }));
    const dialog = screen.getByRole('dialog', { name: 'Activity Dashboard' });
    expect(within(dialog).getByRole('heading', { name: 'Editors' })).toBeTruthy();
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('AdaLast edited 3 hours ago'),
      expect.stringContaining('SomeoneLast edited just now'),
    ]);
    const time = rows[0]!.querySelector('time')!;
    expect(time.getAttribute('dateTime')).toBe(new Date(NOW - 3 * HOUR).toISOString());
    expect(time.querySelector('.sr-only')!.textContent).toBe(
      `, ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' }).format(NOW - 3 * HOUR)}`,
    );
    // A colour that is no colour draws the neutral grey.
    const dots = dialog.querySelectorAll<HTMLElement>('[data-editor-dot]');
    expect(dots[0]!.style.getPropertyValue('--editor-colour')).toBe('#ef4444');
    expect(dots[1]!.style.getPropertyValue('--editor-colour')).toBe('#5f6368');
    expect(screen.queryByText(/views?/i)).toBeNull();
  });

  it('says when none are recorded', async () => {
    await open(async () => ({ editors: [], keptFrom: null }));
    expect(screen.getByText(ACTIVITY_EMPTY)).toBeTruthy();
  });

  it('says from when edits are kept under the list', async () => {
    const keptFrom = Date.UTC(2026, 10, 12, 9);
    await open(async () => ({
      editors: [{ key: 'a', name: 'Ada', color: null, lastEditedAt: NOW }],
      keptFrom,
    }));
    expect(activityTrimmedLine(keptFrom)).toBe('Edits before 12 Nov 2026 aren’t kept.');
    expect(screen.getByText(activityTrimmedLine(keptFrom))).toBeTruthy();
  });

  it('says it failed and reads again on Retry', async () => {
    const read = vi
      .fn<() => Promise<SheetActivityDto>>()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ editors: [], keptFrom: null });
    await open(read);
    expect(screen.getByRole('alert').textContent).toBe(ACTIVITY_FAILED);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry' })));
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.getByText(ACTIVITY_EMPTY)).toBeTruthy();
  });

  it('is busy while it reads, and drops an answer that comes after it closed', async () => {
    let answer: (a: SheetActivityDto) => void = () => {};
    const { unmount } = render(
      <SpreadsheetActivityDialog
        read={() => new Promise((r) => (answer = r))}
        onClose={() => {}}
        now={() => NOW}
      />,
    );
    expect(screen.getByText('Loading…').closest('[aria-busy="true"]')).toBeTruthy();
    unmount();
    await act(async () => answer({ editors: [], keptFrom: null }));
  });

  it('drops a failure that comes after it closed', async () => {
    let fail: (e: Error) => void = () => {};
    const { unmount } = render(
      <SpreadsheetActivityDialog
        read={() => new Promise((_, r) => (fail = r))}
        onClose={() => {}}
        now={() => NOW}
      />,
    );
    unmount();
    await act(async () => fail(new Error('late')));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
