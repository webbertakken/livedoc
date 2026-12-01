'use client';

import { useCallback, useRef, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import { useLatest } from '@/hooks/ui/useLatest';
import { planStateFor, whenPlanPart } from './plan-part-store';

export const PLAN_PART_LOAD_FAILED = 'Couldn’t load Plan. Try again.';

/**
 * Acts that need the Plan part (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): adding a Plan
 * tab, choosing a Plan template. Each runs at once when the part is in; otherwise the act is pending (`pending` names
 * it, for what was pressed to show) and runs once the part is in, and a second press while pending starts nothing
 * more. A part that fails to load ends the wait and says so, so the press can be tried again.
 */
export function usePlanActGate(documentId: string | null, onFailed: (message: string) => void) {
  const [pending, setPending] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const documentRef = useLatest(documentId);
  const failedRef = useLatest(onFailed);

  // Whether the act may run now: true at once when the part is in, true once it is, false for a press made while
  // another act waits, for a part that fails to load, or when another document opened meanwhile.
  const awaitPlan = useCallback(
    (act: string): Promise<boolean> => {
      if (!documentId) return Promise.resolve(false);
      if (planStateFor(documentId)) return Promise.resolve(true);
      if (pendingRef.current) {
        debugLog('[plan-part] press while pending', { act, pending: pendingRef.current });
        return Promise.resolve(false);
      }
      pendingRef.current = act;
      setPending(act);
      const settle = () => {
        pendingRef.current = null;
        setPending(null);
      };
      return whenPlanPart(documentId, act).then(
        () => {
          settle();
          if (documentRef.current === documentId) return true;
          debugLog('[plan-part] act dropped: another document', { act });
          return false;
        },
        () => {
          settle();
          failedRef.current(PLAN_PART_LOAD_FAILED);
          return false;
        },
      );
    },
    [documentId, documentRef, failedRef],
  );

  // Runs the act now when the part is in (in the same task, as the press), else once it is.
  const runWithPlan = useCallback(
    (act: string, run: () => void): void => {
      if (documentId && planStateFor(documentId)) return run();
      void awaitPlan(act).then((ok) => ok && run());
    },
    [documentId, awaitPlan],
  );

  return { pending, awaitPlan, runWithPlan };
}
