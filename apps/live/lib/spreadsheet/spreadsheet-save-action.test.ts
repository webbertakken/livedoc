import { describe, expect, it, vi } from 'vitest';
import { SAVED_AS_YOU_GO, SAVE_ROW, spreadsheetSaveAction } from './spreadsheet-save-action';

// keyboard-shortcuts.md "Common actions" (D812): Ctrl+S says every change is already saved.
describe('spreadsheetSaveAction', () => {
  it('says every change is saved as it is made', () => {
    const say = vi.fn();
    spreadsheetSaveAction(say)[SAVE_ROW]!.run();
    expect(say).toHaveBeenCalledWith(SAVED_AS_YOU_GO);
  });
});
