// @vitest-environment jsdom
// settings.md "Accessibility settings" (D574-D576): Tools › Accessibility's dialog, Announce formula on cell focus
// shown only while screen reader support is on, the key said aloud, and Accessibility Settings bound while it is on.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import { readScreenReaderSupport } from '@/lib/office/screen-reader-support';
import { readAnnounceFormula } from '@/lib/spreadsheet/sheet-announce-formula';
import {
  ACCESSIBILITY_ITEM,
  ACCESSIBILITY_SETTINGS_ITEM,
  ANNOUNCE_FORMULA_LABEL,
  SCREEN_READER_KEY,
  useSpreadsheetAccessibility,
} from './useSpreadsheetAccessibility';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

let a: ReturnType<typeof useSpreadsheetAccessibility>;
const onClosed = vi.fn();
const keep = (got: typeof a) => {
  a = got;
};
function Harness() {
  const got = useSpreadsheetAccessibility({ ownerId: null, onClosed });
  keep(got);
  return (
    <>
      {got.dialog}
      {got.region}
    </>
  );
}

describe('useSpreadsheetAccessibility', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
  });

  it('turns screen reader support over on its key, says so, and binds Accessibility Settings while on', () => {
    render(<Harness />);
    expect(a.actions[ACCESSIBILITY_SETTINGS_ITEM]).toBeUndefined();
    act(() => a.actions[SCREEN_READER_KEY]!.run());
    expect(readScreenReaderSupport()).toBe(true);
    expect(screen.getByRole('status').textContent?.trim()).toBe('Screen reader support enabled');
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Toggled', 'ScreenReaderSupportOn');
    expect(a.on).toBe(true);
    expect(a.actions[ACCESSIBILITY_SETTINGS_ITEM]).toBeDefined();
    act(() => a.actions[SCREEN_READER_KEY]!.run());
    expect(screen.getByRole('status').textContent?.trim()).toBe('Screen reader support disabled');
  });

  it('shows Announce formula on cell focus only while screen reader support is on', async () => {
    render(<Harness />);
    act(() => a.actions[ACCESSIBILITY_ITEM]!.run());
    const support = await screen.findByRole('checkbox', { name: 'Turn on screen reader support' });
    expect(screen.queryByRole('checkbox', { name: ANNOUNCE_FORMULA_LABEL })).toBeNull();
    fireEvent.click(support);
    const announce = screen.getByRole('checkbox', { name: ANNOUNCE_FORMULA_LABEL });
    fireEvent.click(announce);
    expect(readAnnounceFormula()).toBe(true);
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Toggled', 'AnnounceFormulaOn');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onClosed).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
