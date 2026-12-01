'use client';

import type { DocumentCore } from '@/app/document/[id]/EditorContext';

// Plan's state (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): run by the host, loaded on
// demand once the document has a Plan tab or Plan items. Plan's hooks move in phase by phase (plans/0027 Slice 4).
export function usePlanPart(core: DocumentCore) {
  void core;
  return {};
}

export type PlanState = ReturnType<typeof usePlanPart>;
