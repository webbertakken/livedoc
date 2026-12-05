// @vitest-environment jsdom

// docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing" (Details): the shell's rows, then the
// spreadsheet's format and its sheets, hidden ones included; read only, closed by its × with the grid's focus back.
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OfficeDocumentFacts } from '@/lib/office/office-details';
import {
  spreadsheetDetailsRows,
  useSpreadsheetDetails,
  DETAILS_ITEM,
} from './useSpreadsheetDetails';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/telemetry', () => ({ track }));

afterEach(() => {
  cleanup();
  track.mockClear();
});

const FACTS: OfficeDocumentFacts = {
  owner: { you: true },
  location: { place: 'mine', folders: ['Plans'] },
  createdAt: Date.UTC(2026, 10, 28, 11, 20),
  savedAt: Date.UTC(2026, 10, 28, 11, 42),
};
const WHEN = { locale: 'en-GB', timeZone: 'UTC' };

describe('spreadsheetDetailsRows', () => {
  it('names the format in words, and counts the sheets', () => {
    expect(spreadsheetDetailsRows('ods', 3)).toEqual([
      { label: 'Format', value: 'OpenDocument spreadsheet (.ods)' },
      { label: 'Sheets', value: '3' },
    ]);
    expect(spreadsheetDetailsRows('fods', 1)[0]!.value).toBe(
      'Flat OpenDocument spreadsheet (.fods)',
    );
    expect(spreadsheetDetailsRows('xlsx', 1200, 'en-GB')).toEqual([
      { label: 'Format', value: 'Excel workbook (.xlsx)' },
      { label: 'Sheets', value: '1,200' },
    ]);
  });
});

describe('useSpreadsheetDetails', () => {
  it('binds nothing where the editor page hands no facts', () => {
    const { result } = renderHook(() =>
      useSpreadsheetDetails({ facts: null, format: 'ods', sheets: () => 2, onDone: vi.fn() }),
    );
    expect(result.current.actions).toEqual({});
    expect(result.current.dialog).toBeNull();
  });

  it('opens the dialog with the shell’s rows then its own, counted as it opens, and closes with the focus back', () => {
    const onDone = vi.fn<() => void>();
    let sheets = 2;
    const { result } = renderHook(() =>
      useSpreadsheetDetails({
        facts: FACTS,
        format: 'xlsx',
        sheets: () => sheets,
        onDone,
        when: WHEN,
      }),
    );
    sheets = 4;
    act(() => result.current.actions[DETAILS_ITEM]!.run());
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'SpreadsheetDetails');
    const { unmount } = render(<>{result.current.dialog}</>);
    return screen.findByRole('dialog', { name: 'Details' }).then((dialog) => {
      expect([...dialog.querySelectorAll('th')].map((th) => th.textContent)).toEqual([
        'Owner',
        'Location',
        'Created',
        'Modified',
        'Format',
        'Sheets',
      ]);
      expect([...dialog.querySelectorAll('td')].map((td) => td.textContent)).toEqual([
        'You',
        'My Documents › Plans',
        '28 Nov 2026, 11:20',
        '28 Nov 2026, 11:42',
        'Excel workbook (.xlsx)',
        '4',
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      unmount();
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(result.current.dialog).toBeNull();
    });
  });
});
