'use client';

import { useLayoutEffect } from 'react';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useItemTypes } from '@/hooks/plan/useItemTypes';
import { usePlanItems } from '@/hooks/plan/usePlanItems';
import { usePlanPresence } from '@/hooks/plan/usePlanPresence';
import { takeHeldPlanOps } from '@/hooks/plan-part/plan-room';
import { debugLog } from '@/lib/debug-log';

// Plan's state (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): run by the host, loaded on
// demand once the document has a Plan tab or Plan items. Plan's hooks move in phase by phase (plans/0027 Slice 4).
export function usePlanPart(core: DocumentCore) {
  const {
    activeId,
    documentId,
    documentItemTypes,
    hydrated,
    livePresence,
    noteOwnItemWrite,
    notifyCardMentions,
    planNeeded,
    pushItemUndo,
    roomRef,
    selfParticipant,
    sessionShareCode,
    sessionTabScope,
    setDocumentItemTypes,
    toast,
  } = core;

  // The document's items (docs/specs/026-plan/items.md): what Plan boards and Plan cards draw, loaded only for a
  // document with Plan content (docs/specs/026-plan/plan-mode.md "Cost").
  const planItems = usePlanItems({
    documentId,
    ready: hydrated && planNeeded,
    ownerId: selfParticipant.id,
    name: selfParticipant.name,
    color: selfParticipant.color,
    shareCode: sessionShareCode,
    tabScope: sessionTabScope,
    pushUndo: pushItemUndo,
    onError: (message) => toast.error(message),
    // A card comment's mentions reach people as a canvas comment's do (docs/specs/026-plan/items.md "Comments").
    onMentioned: notifyCardMentions,
    onOwnWrite: noteOwnItemWrite,
  });

  // The document's item types (docs/specs/026-plan/item-types.md): what cards, panels and the palette's Cards
  // category draw from, and the Card Types panel changes.
  const itemTypes = useItemTypes({
    documentId,
    ownerId: selfParticipant.id,
    shareCode: sessionShareCode,
    stored: documentItemTypes,
    setStored: setDocumentItemTypes,
    pushUndo: pushItemUndo,
    onError: (message) => toast.error(message),
  });

  // Whose hands are on which Plan card (docs/specs/026-plan/plan-board.md): sent and heard through the room.
  const planPresence = usePlanPresence({
    activeTabId: activeId,
    peers: livePresence,
    send: (op) => roomRef.current?.send({ kind: 'op', op }),
  });

  // What the room said while the part was out (hooks/plan-part/plan-room.ts): the newest card types and each peer's
  // hold, taken once as it mounts. The items need nothing: they are fetched as it mounts.
  const receiveItemTypes = itemTypes.receive;
  const receivePresence = planPresence.receive;
  useLayoutEffect(() => {
    if (!documentId) return;
    const held = takeHeldPlanOps(documentId);
    if (held.itemTypes) receiveItemTypes(held.itemTypes);
    for (const [from, op] of held.presence) receivePresence(from, op);
    if (held.itemTypes || held.presence.size > 0)
      debugLog('[plan-part] held ops taken', {
        itemTypes: held.itemTypes !== null,
        presence: held.presence.size,
      });
  }, [documentId, receiveItemTypes, receivePresence]);

  return { planItems, itemTypes, planPresence };
}

export type PlanState = ReturnType<typeof usePlanPart>;
