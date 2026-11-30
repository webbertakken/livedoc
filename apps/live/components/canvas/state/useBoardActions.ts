'use client';

import { useRef } from 'react';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useContextActions } from '@/hooks/canvas/useContextActions';
import { useNoteActions } from '@/hooks/canvas/useNoteActions';
import { useStructureActions } from '@/hooks/canvas/useStructureActions';
import { useAssignRef } from '@/hooks/ui/useLatest';

// An event-storming board's acts (docs/specs/021-event-storming/): the board's own menus call them, so they wait for
// the canvas.
export function useBoardActions(core: DocumentCore) {
  const {
    activeTab,
    addBoxedAt,
    beginEdit,
    commitElements: commit,
    createBlocked,
    layerInertIds,
    participant,
  } = core;

  // Note acts on an event-storming board (docs/specs/021-event-storming/event-storming.md): add the next note beside
  // one, change a note's kind.
  const noteActions = useNoteActions({
    activeTab,
    createBlocked,
    layerInertIds,
    commit,
    addBoxedAt,
  });
  // Kept candidate contexts (docs/specs/021-event-storming/candidate-contexts.md): rename, delete, notes in and out.
  const contextActions = useContextActions({ activeTab, createBlocked, commit });
  // The board's structure (docs/specs/021-event-storming/board-structure.md): a pivotal event marked, a lane named,
  // a hotspot answered. An Editor's alone.
  const beginEditRef = useRef<((id: string) => void) | null>(null);
  const structureActions = useStructureActions({
    activeTab,
    blocked: createBlocked || !participant.can.structure,
    commit,
    addBoxedAt,
    startEditing: (id) => beginEditRef.current?.(id),
  });
  useAssignRef(beginEditRef, beginEdit);

  return {
    // Note acts on an event-storming board (docs/specs/021-event-storming/event-storming.md).
    ...noteActions,
    // Candidate context acts (docs/specs/021-event-storming/candidate-contexts.md).
    contextActions,
    // Board structure acts (docs/specs/021-event-storming/board-structure.md).
    structureActions,
  };
}
