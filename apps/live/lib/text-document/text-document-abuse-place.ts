// Where Help > Report abuse says the content is, in a text document (docs/specs/016-platform/abuse-reports.md "The
// form" step 1): the document, its link as the browser shows it, the share code it was opened by, its tab, and the
// selection's positions when there is one, never its words. Pure.
import type { AbuseReportPlace } from '@/lib/abuse-report/form';
import type { TextDocumentScope } from '@/lib/api/text-documents';

const UNTITLED_TAB = 'Untitled tab';

/** The writing's selection as ProseMirror holds it; null before the writing is bound. */
export type TextDocumentSelectionRange = { from: number; to: number; empty: boolean } | null;

export function textDocumentAbusePlace(
  scope: TextDocumentScope,
  tabName: string,
  selection: TextDocumentSelectionRange,
  link: string,
): AbuseReportPlace {
  return {
    documentId: scope.documentId,
    link,
    shareCode: scope.shareCode,
    tab: { id: scope.tabId, name: tabName.trim() || UNTITLED_TAB },
    selection: selection && !selection.empty ? { from: selection.from, to: selection.to } : null,
  };
}
