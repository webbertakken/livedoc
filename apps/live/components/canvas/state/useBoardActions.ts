'use client';

import { useRef } from 'react';
import { useAskActions } from '@/hooks/canvas/useAskActions';
import { useChangeActions } from '@/hooks/canvas/useChangeActions';
import { useContextActions } from '@/hooks/canvas/useContextActions';
import { useLaneActions } from '@/hooks/canvas/useLaneActions';
import { useNoteActions } from '@/hooks/canvas/useNoteActions';
import { useReviewActions } from '@/hooks/canvas/useReviewActions';
import { useStructureActions } from '@/hooks/canvas/useStructureActions';
import { useSuggestionActions } from '@/hooks/canvas/useSuggestionActions';
import { useAssignRef } from '@/hooks/ui/useLatest';
import { contextSelectionFor } from '@/lib/context-selection';
import { selectionIds } from '@/lib/selection-store';
import type { CoreWithActs } from './canvas-tiers';

// An event-storming board's acts (docs/specs/021-event-storming/): the board's own menus, panels and popovers call
// them (notes, contexts, structure, suggestions and suggested changes, lane plans and arranging, asks, the review), so
// they wait for the canvas.
export function useBoardActions(core: CoreWithActs) {
  const {
    activeId,
    activeTab,
    addBoxedAt,
    beginEdit,
    commitActiveTab,
    commitElements: commit,
    createBlocked,
    layerInertIds,
    participant,
    selectionStore,
    selfParticipant,
    sessionShareCode,
    setEditingId,
    setSelectedId,
    tabsRef,
    toast,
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

  // Suggestions on an event-storming board (docs/specs/021-event-storming/suggestions.md): apply and dismiss; and
  // the changes suggested to what is already there (docs/specs/021-event-storming/suggested-changes.md): names for
  // a context, changes to a note. A dismissal commits the tab, so it is remembered as declined in the same step.
  const suggestedNoteActions = useSuggestionActions({
    activeTab,
    createBlocked,
    layerInertIds,
    commit,
    commitTab: commitActiveTab,
    select: (id) => selectionStore.setSelection({ selectedId: id, multiSelectedIds: new Set() }),
  });
  const changeActions = useChangeActions({
    activeTab,
    createBlocked,
    layerInertIds,
    commit,
    commitTab: commitActiveTab,
  });
  // A whole board rearranged (docs/specs/021-event-storming/lane-plans.md, docs/specs/021-event-storming/arrange.md):
  // the open lane plan applied or dismissed, and Arrange and Reorder previewed, kept or put back.
  const laneActions = useLaneActions({
    activeTab,
    createBlocked,
    commit,
    commitTab: commitActiveTab,
    notify: (message) => toast.info(message),
    select: (id) => selectionStore.setSelection({ selectedId: id, multiSelectedIds: new Set() }),
  });
  // Asks (docs/specs/021-event-storming/asks.md): the popover opened about the selection, the prompt copied, the
  // built-in model asked and its answer added, the About kept and the declined forgotten.
  const askActions = useAskActions({
    activeTab,
    createBlocked,
    commitTab: commitActiveTab,
    liveTab: () => tabsRef.current.find((t) => t.id === activeId) ?? activeTab,
    notify: (message) => toast.info(message),
    selected: () => {
      const { selectedId, multiSelectedIds } = selectionStore.get();
      return {
        notes: [...selectionIds(selectedId, multiSelectedIds)],
        contexts: [...contextSelectionFor(activeTab.id).ids],
      };
    },
    caller: { ownerId: selfParticipant.id, share: sessionShareCode },
  });
  const suggestionActions = {
    ...suggestedNoteActions,
    ...changeActions,
    ...laneActions,
    ...askActions,
  };
  // The Review panel's writes (docs/specs/021-event-storming/board-review.md "Share roles"): Add and Rename Term,
  // an Editor's alone.
  const reviewActions = useReviewActions({
    activeTab,
    blocked: createBlocked || !participant.can.structure,
    layerInertIds,
    commit,
    openForTyping: (id) => {
      setSelectedId(id);
      setEditingId(id);
    },
  });

  return {
    // Note acts on an event-storming board (docs/specs/021-event-storming/event-storming.md).
    ...noteActions,
    // Candidate context acts (docs/specs/021-event-storming/candidate-contexts.md).
    contextActions,
    // Board structure acts (docs/specs/021-event-storming/board-structure.md).
    structureActions,
    // Suggestions, suggested changes, lane plans and asks (docs/specs/021-event-storming/suggestions.md).
    suggestionActions,
    // The Review panel's writes (docs/specs/021-event-storming/board-review.md).
    reviewActions,
  };
}

export type BoardActions = ReturnType<typeof useBoardActions>;
