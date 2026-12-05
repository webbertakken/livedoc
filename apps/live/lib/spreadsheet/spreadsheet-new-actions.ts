// File › New in a spreadsheet (docs/specs/029-sheets/templates.md "Where they show"): Spreadsheet opens a blank
// spreadsheet and From Template Gallery opens the gallery's page, each in a new browser tab, as Google's do.
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

export function spreadsheetNewActions(open: (href: string) => void): OfficeActions {
  return {
    'new-spreadsheet': {
      run: () => {
        track('UI', 'Used', 'SpreadsheetFileNew');
        open('/new?kind=spreadsheet');
      },
    },
    'new-from-template': {
      run: () => {
        track('UI', 'Used', 'SpreadsheetFileNewFromGallery');
        open('/new?gallery=spreadsheet');
      },
    },
  };
}

/** The editor's: each in a new browser tab, which cannot reach back into this one. */
export const SPREADSHEET_NEW_ACTIONS = spreadsheetNewActions((href) => {
  window.open(href, '_blank', 'noopener');
});
