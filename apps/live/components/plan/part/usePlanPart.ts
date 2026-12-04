'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useFormActions } from '@/hooks/forms/useFormActions';
import { useStarterSpreadsheet } from '@/hooks/forms/useStarterSpreadsheet';
import { useItemTypes } from '@/hooks/plan/useItemTypes';
import { useLinkedActionCards, type LinkedActions } from '@/hooks/plan/useLinkedActionCards';
import { usePlanItems } from '@/hooks/plan/usePlanItems';
import { usePlanPresence } from '@/hooks/plan/usePlanPresence';
import { usePlanSlice } from '@/hooks/plan/usePlanSlice';
import { usePlanStatuses } from '@/hooks/plan/usePlanStatusNames';
import { usePresetCardTypes } from '@/hooks/plan/usePresetCardTypes';
import { useTeamPeople } from '@/hooks/plan/useTeamPeople';
import { useMergeDuplicateStatuses } from '@/hooks/plan/useMergeDuplicateStatuses';
import { usePlanTabConversion } from '@/hooks/plan/usePlanTabConversion';
import { usePlanTabSweep } from '@/hooks/plan/usePlanTabSweep';
import { usePlanTourLeftovers } from '@/hooks/plan/usePlanTourLeftovers';
import { useBoardDeleteGuard } from '@/hooks/plan/useBoardDeleteGuard';
import { usePlanTabImport } from '@/hooks/plan/usePlanTabImport';
import { createTab } from '@/app/document/[id]/editor-page-helpers';
import { takeHeldPlanOps } from '@/hooks/plan-part/plan-room';
import { useAssignRef } from '@/hooks/ui/useLatest';
import { debugLog } from '@/lib/debug-log';
import { announce } from '@/lib/announcer';

// Plan's state (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): run by the host, loaded on
// demand once the document has a Plan tab or Plan items. Plan's hooks move in phase by phase (plans/0027 Slice 4).
export function usePlanPart(core: DocumentCore) {
  const {
    accountId,
    actionsBoard,
    allTabsLoaded,
    activeId,
    activeTab,
    arriveAtLink,
    canEdit,
    commitElements,
    commitTabs,
    confirm,
    documentId,
    documentItemTypes,
    editorMode,
    hydrated,
    isReadOnly,
    isStructureReadOnly,
    livePresence,
    loadAllTabs,
    loadedTabIds,
    markTabLoaded,
    notifyCardMentions,
    participant,
    planNeeded,
    pushItemUndo,
    releaseSheets,
    retitleSheets,
    roomRef,
    selfParticipant,
    sessionShareCode,
    sessionTabScope,
    setActiveId,
    setDocumentItemTypes,
    setSelectedId,
    slideDeck,
    spreadsheetPlace,
    tabs,
    tabsRef,
    tickTabs,
    toast,
    workbenchMode,
  } = core;

  // The Actions board (useLinkedActionCards, below): the items report each of this person's writes to it.
  const linkedActionsRef = useRef<LinkedActions | null>(null);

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
    onOwnWrite: (write, before) => linkedActionsRef.current?.noteOwnWrite(write, before),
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

  // The tab's status names, read only where Plan is in play (docs/specs/026-plan/plan-mode.md "Cost").
  const typeIds = useMemo(() => itemTypes.types.map((t) => t.id), [itemTypes.types]);
  const statuses = usePlanStatuses(tabs, activeId, planNeeded, typeIds);

  // A newly placed board brings its preset's card types (a Bug Triage board, Bug). See usePresetCardTypes.
  const presetCardTypes = usePresetCardTypes({
    tabs,
    activeId,
    enabled: planNeeded && hydrated && !isReadOnly,
    canBring: hydrated && !isReadOnly,
    itemsReady: planItems.status === 'ready',
    catalogue: itemTypes.catalogue,
    saveCatalogue: itemTypes.saveCatalogue,
  });

  // The Actions board (docs/specs/026-plan/linked-boards.md): every action has a card on it, kept together.
  const editorLevel = hydrated && participant.can.level === 'edit' && !workbenchMode;
  const linkedActions = useLinkedActionCards({
    tabs,
    loadedTabIds,
    board: actionsBoard,
    items: planItems,
    canHeal: editorLevel,
    canMakeBoard: editorLevel && !isStructureReadOnly,
    statusNames: statuses.names,
    commitTabs,
    tickTabs,
    markTabLoaded,
    bringCardTypes: presetCardTypes.bring,
    loadTabs: loadAllTabs,
    arrive: (link) => {
      if (link.at) setActiveId(link.at.tabId);
      arriveAtLink(link);
    },
    announceBoard: (message, open) =>
      toast.action({
        key: 'actions-board',
        message,
        actions: [{ label: 'Open Board', onSelect: open }],
      }),
  });
  useAssignRef(linkedActionsRef, linkedActions);
  const linkedPlan = useMemo(
    () => ({ placeOf: linkedActions.placeOf, showOnCanvas: linkedActions.showOnCanvas }),
    [linkedActions.placeOf, linkedActions.showOnCanvas],
  );

  // Assignees: the members of your teams (docs/specs/026-plan/items.md "Who may do what").
  const teamPeople = useTeamPeople(selfParticipant.id, planNeeded && !workbenchMode, !!accountId);

  // A sheet starter's responses spreadsheet (docs/specs/029-sheets/plan-links.md "Form responses").
  const starterSpreadsheet = useStarterSpreadsheet({
    ownerId: selfParticipant.id,
    documentId,
    place: spreadsheetPlace,
    toast: (message) => toast.error(message),
  });
  // Form tabs (docs/specs/030-forms/forms.md): starting one and every builder edit.
  const forms = useFormActions({
    activeId,
    tabs,
    commitTabs,
    tickTabs,
    itemTypes,
    statusNames: statuses.names,
    markTabLoaded,
    openTab: setActiveId,
    ...(starterSpreadsheet ? { responsesSpreadsheet: starterSpreadsheet } : {}),
    retitleSheets,
  });

  // Plan boards and cards (docs/specs/026-plan/): the item panel, board set-up and every action a board takes, handed
  // to the canvas through PlanContext.
  const plan = usePlanSlice({
    planItems,
    itemTypes,
    editorMode: editorMode.mode,
    canEdit: !isReadOnly,
    canEditCards: participant.can.planCards,
    // Card votes and card comments are a Participant's (docs/specs/013-workspace/share-roles.md).
    canVote: hydrated && participant.can.takePart,
    teamPeople,
    presence: planPresence.presence,
    publishPresence: planPresence.publish,
    commit: commitElements,
    commitTabs,
    select: setSelectedId,
    announce,
    addItemSlide: slideDeck.newItemSlide,
    statusNames: statuses.names,
    statusPhases: statuses.phases,
    statusTypes: statuses.types,
    statusBoards: statuses.boards,
    notify: toast.info,
    // docs/specs/026-plan/plan-board.md "Open an item": the open card someone else trashed or deleted, closed.
    noticeOpenCardGone: ({ message, unsentText }) =>
      unsentText === null
        ? toast.info(message)
        : toast.action({
            key: 'open-card-gone',
            message,
            actions: [
              {
                label: 'Copy',
                ariaLabel: 'Copy your unsaved text',
                onSelect: () =>
                  void navigator.clipboard.writeText(unsentText).then(
                    () => toast.success('Copied'),
                    () => toast.error("Couldn't copy your unsaved text."),
                  ),
              },
            ],
          }),
    // A form is an Editor's to make (docs/specs/030-forms/forms.md "Who may do what").
    newFormFor: participant.can.level === 'edit' ? forms.newFormFor : undefined,
    linkedActions: linkedPlan,
  });

  // Upkeep that writes (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): each runs here once the
  // part is in, on the document as it is then, so a late load still runs it rather than skipping it.
  // A Plan document's statuses are read from every tab: load the rest once.
  usePlanTabSweep(hydrated && planNeeded, tabs.length, loadAllTabs);
  // One name, one state: duplicate states merge into the first.
  useMergeDuplicateStatuses({
    tabs,
    enabled: canEdit && planNeeded && tabs.every((t) => loadedTabIds.has(t.id)),
    itemsReady: planItems.status === 'ready',
    items: planItems.items,
    tickTabs,
    writeQuiet: planItems.writeQuiet,
  });
  // Old Plan tabs become the Plan kinds when an Editor opens them (docs/specs/026-plan/plan-tabs.md).
  usePlanTabConversion({
    activeTab,
    loaded: loadedTabIds.has(activeId),
    canReshape: !isStructureReadOnly,
    commitTabs,
    createTab,
    markTabLoaded,
  });
  // What an older Plan tour left behind (docs/specs/026-plan/plan-tour.md), tidied once.
  usePlanTourLeftovers({ documentId, hydrated, tickTabs, planItems, releaseSheets });

  // Deleting a board, or a tab with boards, offers to take the card types no other board shows, and their cards
  // (docs/specs/026-plan/plan-board.md "Deleting a board"): the core asks this when a board is among what goes.
  const boardDeleteGuard = useBoardDeleteGuard({
    readTabs: () => tabsRef.current,
    activeTabId: activeId,
    confirm,
    allTabsLoaded,
    types: itemTypes.types,
    items: planItems.items,
    trashItems: plan.context.trashItems,
    deleteType: itemTypes.deleteType,
  });

  // A JSON tab export's Plan items join the document after its tab (docs/specs/026-plan/items.md).
  const importPlanItems = usePlanTabImport({
    status: planItems.status,
    items: planItems.items,
    types: itemTypes.types,
    addTypes: itemTypes.addTypes,
    write: planItems.write,
  });

  return {
    planItems,
    itemTypes,
    planPresence,
    presetCardTypes,
    linkedActions,
    forms,
    plan,
    boardDeleteGuard,
    importPlanItems,
  };
}

export type PlanState = ReturnType<typeof usePlanPart>;
