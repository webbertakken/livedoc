// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SheetActivityDto } from '@livedoc/api-schema';
import {
  ACTIVITY_DASHBOARD,
  ACTIVITY_LOCAL_HINT,
  useSpreadsheetActivity,
} from './useSpreadsheetActivity';

// docs/specs/029-sheets/settings.md "Activity Dashboard", "Telemetry"; D585 (dimmed in This Browser).

const track = vi.fn<(...a: unknown[]) => void>();
vi.mock('@/lib/telemetry', () => ({ track: (...a: unknown[]) => track(...a) }));
const read = vi.fn<(scope: unknown) => Promise<SheetActivityDto>>();
vi.mock('@/lib/api/spreadsheet-versions', () => ({
  apiReadSpreadsheetActivity: (scope: unknown) => read(scope),
}));

afterEach(() => vi.clearAllMocks());

const scope = { ownerId: 'me', documentId: 'D', shareCode: null };

function Host({ onClosed }: { onClosed: () => void }) {
  const { actions, dialog } = useSpreadsheetActivity({ scope, local: false, onClosed });
  return (
    <>
      <button type="button" onClick={() => actions[ACTIVITY_DASHBOARD]!.run()}>
        open
      </button>
      {dialog}
    </>
  );
}

describe('Tools › Activity Dashboard', () => {
  it('is dimmed in This Browser and says why', () => {
    const { result } = renderHook(() =>
      useSpreadsheetActivity({ scope, local: true, onClosed: () => {} }),
    );
    const item = result.current.actions[ACTIVITY_DASHBOARD]!;
    expect(item).toMatchObject({ disabled: true, hint: ACTIVITY_LOCAL_HINT });
    item.run();
    expect(result.current.dialog).toBeNull();
  });

  it('counts the open, reads the activity as the caller, and gives the keys back on close', async () => {
    read.mockResolvedValue({
      editors: [{ key: 'a', name: 'Ada', color: null, lastEditedAt: Date.now() }],
      keptFrom: null,
    });
    const onClosed = vi.fn();
    render(<Host onClosed={onClosed} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'open' })));
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Opened', 'ActivityDashboard');
    expect(read).toHaveBeenCalledWith(scope);
    expect(await screen.findByText('Ada')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onClosed).toHaveBeenCalled();
  });

  it('says a failed read', async () => {
    read.mockRejectedValue(new Error('down'));
    render(<Host onClosed={() => {}} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'open' })));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
