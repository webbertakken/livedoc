'use client';

import { useLayoutEffect, useRef } from 'react';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { publishPlanState, type PlanState } from '@/hooks/plan-part/plan-part-store';
import { debugLog } from '@/lib/debug-log';
import { usePlanPart } from './usePlanPart';

// The Plan part's host (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): loaded on demand, mounted
// beside the core inside the editor's provider. It reads the core, runs Plan's hooks and publishes their state for
// everything outside it; it draws nothing.

/** Whether two states hold the same value in every field, so publishing the second would change nothing. */
export function samePlanState(a: PlanState, b: PlanState): boolean {
  const keys = Object.keys(a) as (keyof PlanState)[];
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
}

export function PlanPartHost() {
  const core = useEditorContext();
  const part = usePlanPart(core);
  const published = useRef<PlanState | null>(null);
  // Published only when a field's identity changes, so a core render that changes nothing of Plan re-renders no reader.
  useLayoutEffect(() => {
    if (published.current && samePlanState(published.current, part)) return;
    published.current = part;
    publishPlanState(part);
  });
  useLayoutEffect(() => {
    debugLog(`[plan-part] mounted ms=${Math.round(performance.now())}`);
    return () => {
      publishPlanState(null);
      debugLog('[plan-part] unmounted');
    };
  }, []);
  return null;
}
