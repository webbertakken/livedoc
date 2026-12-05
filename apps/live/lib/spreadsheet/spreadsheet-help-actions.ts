// Help › Function List in a spreadsheet (docs/specs/018-help/contextual-help-links.md "Spreadsheets"): the help
// centre's function reference, in a new browser tab, as Google's opens its list. The help centre counts its own pages.
import { debugLog } from '@/lib/debug-log';
import { helpArticleHref } from '@/lib/help-articles';
import type { OfficeActions } from '@/lib/office/office-catalogue';

export const FUNCTION_LIST_ITEM = 'function-list';

export function spreadsheetHelpActions(open: (href: string) => void): OfficeActions {
  return {
    [FUNCTION_LIST_ITEM]: {
      run: () => {
        const href = helpArticleHref('spreadsheetFunctions');
        debugLog('[spreadsheet] function list', { href });
        open(href);
      },
    },
  };
}

/** The editor's: in a new browser tab, which cannot reach back into this one. */
export const SPREADSHEET_HELP_ACTIONS = spreadsheetHelpActions((href) => {
  window.open(href, '_blank', 'noopener');
});
