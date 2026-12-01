'use client';

import { createElement } from 'react';
import { usePlanPartHost } from '@/hooks/plan-part/plan-part-store';

// Where the Plan part mounts (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): nothing until the
// document wants it and its code is in, then the host (one component, kept by the store once imported).
export function PlanPartSlot({ documentId }: { documentId: string | null }) {
  const Host = usePlanPartHost(documentId);
  return Host ? createElement(Host) : null;
}
