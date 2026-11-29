// @vitest-environment jsdom
// settings.md "Suggestion controls": each switch the person's own, on until turned off, only an off stored; the
// items show the switch and turn it over, counted before it is kept.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import { readUserPreferences } from '@/lib/user-preferences';
import {
  readSheetSuggestionControls,
  SheetSuggestionControls,
  writeSheetSuggestionControl,
} from './sheet-suggestion-controls';
import { suggestionControlActions } from './suggestion-control-actions';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

describe('SheetSuggestionControls', () => {
  beforeEach(() => localStorage.clear());

  it('reads every switch on until it is turned off', () => {
    expect(SheetSuggestionControls.parse(undefined)).toEqual({
      autocomplete: true,
      namedFunctionSuggestions: true,
    });
    expect(
      SheetSuggestionControls.parse({ autocomplete: false, namedFunctionSuggestions: 'x' }),
    ).toEqual({
      autocomplete: false,
      namedFunctionSuggestions: true,
    });
  });

  it('stores only the offs, and nothing once every switch is on again', () => {
    writeSheetSuggestionControl('autocomplete', false, null);
    expect(readUserPreferences().sheetSuggestionControls).toEqual({ autocomplete: false });
    writeSheetSuggestionControl('autocomplete', true, null);
    expect('sheetSuggestionControls' in readUserPreferences()).toBe(false);
  });

  it('binds each item as a checkbox that turns its switch over, counted first', () => {
    const actions = suggestionControlActions(readSheetSuggestionControls(), null);
    expect(actions['enable-autocomplete']!.checked).toBe(true);
    actions['enable-named-function-suggestions']!.run();
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Toggled', 'NamedFunctionSuggestions');
    expect(readSheetSuggestionControls().namedFunctionSuggestions).toBe(false);
    expect(
      suggestionControlActions(readSheetSuggestionControls(), null)[
        'enable-named-function-suggestions'
      ]!.checked,
    ).toBe(false);
  });
});
