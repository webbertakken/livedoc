'use client';

import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useBehaviourElements } from '@/hooks/canvas/useBehaviourElements';
import { useCellLinkPicker } from '@/hooks/canvas/useCellLinkPicker';
import { useElementLinks } from '@/hooks/canvas/useElementLinks';
import { useVoteReview } from '@/hooks/canvas/useVoteReview';

// What the canvas's elements do (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): an
// element's link and a table cell's link, picked and followed (useElementLinks, useCellLinkPicker); the Behaviour
// elements' session acts, a session button pressed, a reveal uncovered for this person, a picker rolled
// (useBehaviourElements); and a vote's results walked through (useVoteReview). Each runs when something on the canvas
// starts it; the session acts send what the core's session sends.
export function useCanvasElements(core: DocumentCore) {
  const {
    activeId,
    activeTab,
    clearVote,
    commitElements: commit,
    commitTabs,
    currentSelectionIds,
    editsBlocked,
    facilitator,
    livePoll,
    documentId,
    livePresence,
    openDocument,
    pauseTimer,
    resumeTimer,
    runsBlocked,
    scrollIntoView,
    selfParticipant,
    setActiveId,
    setEditingId,
    setFormatSourceId,
    setSelectedId,
    setVoteReviewIndex,
    startTimer,
    startVote,
    tabs,
    tickTabs,
    voteSelfId,
  } = core;

  // The interactive Behaviour elements that act on the SESSION rather than the document
  // (docs/specs/012-collaboration/session-button.md): the session button's press, the reveal zone's local uncover,
  // and the picker's roll.
  const behaviour = useBehaviourElements({
    activeId,
    commitTabs,
    tickTabs,
    editsBlocked,
    sessionToolsBlocked: runsBlocked,
    selfParticipant,
    livePresence,
    activeTimer: activeTab.timer,
    activeVote: activeTab.vote,
    startTimer,
    pauseTimer,
    resumeTimer,
    startVote,
    startPoll: livePoll.startPoll,
  });

  // Per-cell table links (docs/specs/008-canvas/canvas-and-palette.md): which cell's link picker is open, and the
  // history-committed write into that cell's style.
  const cellLinks = useCellLinkPicker({ editsBlocked, commit });

  // An element's link: the picker's state and the link's read, write and follow.
  const links = useElementLinks({
    documentId,
    currentSelectionIds,
    commit,
    tabs,
    setActiveId,
    setSelectedId,
    setEditingId,
    setFormatSourceId,
    openDocument,
  });

  // Vote-results review (docs/specs/012-collaboration/session-tools.md): the local walkthrough of revealed top
  // picks, its focus highlight and the vote banner's Previous / Next / Done.
  const voteReview = useVoteReview({
    activeTab,
    selfId: voteSelfId,
    facilitating: facilitator.isFacilitator,
    scrollIntoView,
    clearVote,
    setVoteReviewIndex,
  });

  return { ...behaviour, ...cellLinks, ...links, ...voteReview };
}

export type CanvasElements = ReturnType<typeof useCanvasElements>;
