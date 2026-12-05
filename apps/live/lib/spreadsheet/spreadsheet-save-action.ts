// Ctrl+S in a spreadsheet (docs/specs/029-sheets/keyboard-shortcuts.md "Common actions", D812): every change is
// saved as it is made, so the key keeps the browser's Save Page away and says so, as Google's leaves its Save to Drive.
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';

export const SAVE_ROW = 'save';
export const SAVED_AS_YOU_GO = 'Every change is saved as you make it.';

export function spreadsheetSaveAction(say: (message: string) => void): OfficeActions {
  return {
    [SAVE_ROW]: {
      run: () => {
        debugLog('[spreadsheet] save by its key');
        say(SAVED_AS_YOU_GO);
      },
    },
  };
}
