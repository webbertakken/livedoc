// Tools › Suggestion Controls' items (docs/specs/029-sheets/settings.md "Suggestion controls"): each a checkbox showing
// the person's switch, turning it over when chosen; counted before it is kept, as every settings flip is.
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  writeSheetSuggestionControl,
  type SheetSuggestionControls,
  type SuggestionControl,
} from './sheet-suggestion-controls';

const ITEMS: Readonly<Record<SuggestionControl, { id: string; count: () => void }>> = {
  autocomplete: {
    id: 'enable-autocomplete',
    count: () => track('Spreadsheet', 'Toggled', 'Autocomplete'),
  },
  namedFunctionSuggestions: {
    id: 'enable-named-function-suggestions',
    count: () => track('Spreadsheet', 'Toggled', 'NamedFunctionSuggestions'),
  },
};

export function suggestionControlActions(
  controls: SheetSuggestionControls,
  ownerId: string | null,
): OfficeActions {
  return Object.fromEntries(
    (Object.keys(ITEMS) as SuggestionControl[]).map((key) => [
      ITEMS[key].id,
      {
        checked: controls[key],
        run: () => {
          ITEMS[key].count();
          writeSheetSuggestionControl(key, !controls[key], ownerId);
        },
      },
    ]),
  );
}
