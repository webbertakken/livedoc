// Where Help > Report abuse says a spreadsheet's or a PDF's content is (docs/specs/016-platform/abuse-reports.md
// "Where"): the document and its tab, read when the form opens; none for a document in This Browser (`scope` null),
// which no one else can see. Stable while the document and tab are, so the title row's bindings are not made again.
import { useLayoutEffect, useMemo, useRef } from 'react';
import { officeAbusePlace, type OfficeAbuseScope } from '@/lib/abuse-report/office-place';
import type { OfficeAbuseReportPlace } from './useOfficeAbuseReport';

export function useOfficeAbusePlace(
  scope: OfficeAbuseScope | null,
  tabName: () => string,
): OfficeAbuseReportPlace | null {
  const nameNow = useRef(tabName);
  useLayoutEffect(() => {
    nameNow.current = tabName;
  });
  const documentId = scope?.documentId ?? null;
  const tabId = scope?.tabId ?? null;
  const shareCode = scope?.shareCode ?? null;
  return useMemo(
    () =>
      documentId === null || tabId === null
        ? null
        : () =>
            officeAbusePlace(
              { documentId, tabId, shareCode },
              nameNow.current(),
              window.location.href,
            ),
    [documentId, tabId, shareCode],
  );
}
