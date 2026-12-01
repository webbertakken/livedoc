'use client';

import { useEffect } from 'react';
import { opensInOf, type Tab } from '@livedoc/document';
import { requestPlanPart } from './plan-part-store';

/** Which of the document's data wants the Plan part, if any: a Plan tab anywhere, or Plan content (usePlanNeeded). */
export function planPartTrigger(
  tabs: readonly Tab[],
  planNeeded: boolean,
): 'plan-tab' | 'plan-content' | null {
  if (tabs.some((tab) => opensInOf(tab) === 'plan')) return 'plan-tab';
  return planNeeded ? 'plan-content' : null;
}

// The Plan part loads from the document's data (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"),
// whichever tab shows, so it is in before any upkeep that writes could need it.
export function usePlanPartTrigger(
  documentId: string | null,
  tabs: readonly Tab[],
  planNeeded: boolean,
): void {
  const why = planPartTrigger(tabs, planNeeded);
  useEffect(() => {
    if (documentId === null || why === null) return;
    // A failed load is logged by the store and tried again by the next request.
    requestPlanPart(documentId, why).catch(() => undefined);
  }, [documentId, why]);
}
