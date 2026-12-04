// Where Help > Report abuse says the content is, in any office kind (docs/specs/016-platform/abuse-reports.md "Where",
// "The form" step 1): the document, its link as the browser shows it, the share code it was opened by, its tab, and in
// a text document the selection's positions when there is one, never its words. Pure.
import type { AbuseReportPlace } from './form';

const UNTITLED_TAB = 'Untitled tab';

/** The document and tab a surface shows, as its scope names them. */
export type OfficeAbuseScope = {
  readonly documentId: string;
  readonly tabId: string;
  readonly shareCode: string | null;
};

/** A text document's selection as ProseMirror holds it; null before the writing is bound, or in another kind. */
export type OfficeSelectionRange = { from: number; to: number; empty: boolean } | null;

export function officeAbusePlace(
  scope: OfficeAbuseScope,
  tabName: string,
  link: string,
  selection: OfficeSelectionRange = null,
): AbuseReportPlace {
  return {
    documentId: scope.documentId,
    link,
    shareCode: scope.shareCode,
    tab: { id: scope.tabId, name: tabName.trim() || UNTITLED_TAB },
    selection: selection && !selection.empty ? { from: selection.from, to: selection.to } : null,
  };
}
