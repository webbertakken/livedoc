'use client';

// Help's own items, one set for every office kind (docs/specs/004-interface-design/office-shell.md "Help's pages"):
// the help centre, its guides, the change history and the policies, each in a new browser tab, and Help improve
// LiveDoc on the app's Report a Bug form. The menu's opening, the help centre's pages and the bug form count
// themselves, so nothing is counted here.

import { useMemo } from 'react';
import { useOpenBugReport } from '@/components/bug-report/BugReportProvider';
import { debugLog } from '@/lib/debug-log';
import { helpArticleHref, type HelpArticleKey } from '@/lib/help-articles';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { OFFICE_HELP_IMPROVE_ITEM, OFFICE_HELP_PAGES } from '@/lib/office/office-help-pages';

const openPage = (item: string, href: string) => () => {
  debugLog('[office] help page', { item, href });
  window.open(href, '_blank', 'noopener');
};

/** Help's items; `helpArticle` is a kind's own landing in the help centre, in Help's place. */
export function useOfficeHelpActions(helpArticle?: HelpArticleKey): OfficeActions {
  const openBugReport = useOpenBugReport();
  return useMemo(() => {
    const pages: Record<string, string> = { ...OFFICE_HELP_PAGES };
    if (helpArticle) pages.help = helpArticleHref(helpArticle);
    return {
      ...Object.fromEntries(
        Object.entries(pages).map(([item, href]) => [item, { run: openPage(item, href) }]),
      ),
      [OFFICE_HELP_IMPROVE_ITEM]: { run: () => openBugReport() },
    };
  }, [helpArticle, openBugReport]);
}
