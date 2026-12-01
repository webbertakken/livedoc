'use client';

import { useCallback } from 'react';
import { withPlanPart } from '@/hooks/plan-part/plan-part-store';
import type { ShapeElement } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useCollabElements } from '@/hooks/canvas/useCollabElements';
import { useQuizElements } from '@/hooks/canvas/useQuizElements';
import { useDragPreviewBroadcast } from '@/hooks/collab/useDragPreviewBroadcast';
import { voteTallies } from '@/hooks/plan/vote-tally';
import { FOCUS_PRESS_MESSAGE, focusPressOutcome } from '@/lib/focus-audience';
import { pollResultElement } from '@/lib/poll-capture';
import { track } from '@/lib/telemetry';

// What a person does to the room from the canvas (docs/specs/012-collaboration/): reaction pads, Bring Focus, their
// drags shown live, the collaboration elements, the Quiz, a poll's results kept and a vote tallied. Each starts from a
// press on the canvas, or (the drags) from a gesture on it, so none has anything to send before a canvas tab shows.
export function useCanvasCollab(core: DocumentCore) {
  const {
    activeId,
    activeTab,
    addBoxed,
    applyElementDelta,
    broadcastFocusHere,
    broadcastReaction,
    commitTabs,
    documentId,
    documentShareable,
    documentTeamId,
    editsBlocked,
    endVoteUntallied: endVote,
    hydrated,
    ideaPosts,
    livePoll,
    livePresence,
    reactions,
    remoteViewports,
    roomRef,
    runsBlocked,
    selfParticipant,
    startTimer,
    tickTabs,
    toast,
    zoomRef,
  } = core;

  // Our drags, live for collaborators (docs/specs/008-canvas/drag-preview.md), whenever the room is open.
  useDragPreviewBroadcast({
    roomRef,
    live: hydrated && !!documentId && (documentShareable || !!documentTeamId),
    activeId,
  });
  // Set a reaction pad off (docs/specs/009-elements/reaction-pad.md): play it here, then tell the room.
  //
  // Local-first rather than round-tripping through the server: the press has
  // to feel instant, and a burst is not shared state that could disagree — it
  // is the same animation run independently on every machine.
  const { play: playReaction } = reactions;
  const fireReaction = useCallback(
    (element: ShapeElement) => {
      const played = playReaction(element.id, element.reaction);
      broadcastReaction(element.id, played);
      track('Element', 'Used', 'ReactionPad');
    },
    [playReaction, broadcastReaction],
  );
  // Bring Focus (docs/specs/012-collaboration/bring-focus.md): ask everyone else to come and look at this
  // element, on our tab, each at their own zoom.
  //
  // Sends the element's CENTRE rather than our pan: two people rarely have the
  // same window size, so copying a pan lands the element off-centre for anyone
  // whose canvas is a different shape. Our own view does not move — we are
  // already looking at it.
  const pressFocusButton = useCallback(
    (element: ShapeElement) => {
      const at = { x: element.x + element.width / 2, y: element.y + element.height / 2 };
      const sent = broadcastFocusHere(at, zoomRef.current);
      // A press that moves nobody is invisible from this side, so say which
      // kind of nobody it was: an empty room, or a room already looking at it.
      // `livePresence` is peers ONLY (the room excludes the asker from every
      // presence list it sends), so one other person is length 1.
      toast.info(
        FOCUS_PRESS_MESSAGE[
          focusPressOutcome({
            sent,
            peerIds: livePresence.map((p) => p.id),
            viewports: remoteViewports,
            tabId: activeId,
            at,
          })
        ],
      );
      track('Element', 'Used', 'BringFocus');
    },
    [broadcastFocusHere, livePresence, remoteViewports, activeId, zoomRef, toast],
  );
  // The collaboration elements (docs/specs/012-collaboration/participant-responses.md to
  // docs/specs/012-collaboration/roll-call.md): these write to the document through `tickTabs`, which does NOT push
  // undo history, so one person's Ctrl+Z can never retract another person's answer
  // (docs/specs/012-collaboration/collab-race-hardening.md). Scatter alone commits.
  const collabElements = useCollabElements({
    activeId,
    commitTabs,
    tickTabs,
    applyElementDelta,
    postIdea: ideaPosts.post,
    activeElements: activeTab.elements,
    editsBlocked,
    sessionToolsBlocked: runsBlocked,
    selfParticipant,
    livePresence,
    startTimer,
  });
  // A checklist tick is a room press like an answer (docs/specs/012-collaboration/collab-race-hardening.md).
  const { toggleChecklistItem } = collabElements;
  // The Quiz (docs/specs/012-collaboration/quiz.md): its own verbs, on the same facilitator-gated patch.
  const quiz = useQuizElements({
    activeId,
    commitTabs,
    applyElementDelta,
    patchAsFacilitator: collabElements.patchAsFacilitator,
    editsBlocked,
    sessionToolsBlocked: runsBlocked,
    selfParticipant,
  });
  // Keep Results (docs/specs/012-collaboration/poll-result-capture.md): drop a chart of the tallies so far onto the
  // active tab, as an ordinary, undoable element. The poll keeps running, so it can be kept again later (a second
  // chart), and End is still the only thing that ends it.
  const keepPollResults = () => {
    const poll = livePoll.poll;
    if (!poll) return;
    addBoxed((x, y) => pollResultElement(poll, livePoll.answers, x, y));
    track('Element', 'Added', 'PollResult');
  };
  // Ending a vote adds its Plan cards' dots to the cards (docs/specs/026-plan/items.md "Tally"): the host's editor,
  // once, after the end lands. Undo does not take it back. Only when endVote really ended it: a vote's starter
  // while somebody else facilitates is refused there, and tallying anyway counted the cards twice.
  const endVoteAndTally = () => {
    const vote = activeTab.vote;
    if (!endVote() || !vote) return;
    void voteTallies(vote).then((tallies) => {
      // Tallies are Plan cards' (the Plan part's), written once it is in.
      if (tallies.length)
        withPlanPart(documentId, 'vote-tally', (part) => {
          void part.planItems.writeQuiet({ kind: 'tally', tallies });
        });
    });
  };

  return {
    endVote: endVoteAndTally,
    fireReaction,
    pressFocusButton,
    keepPollResults,
    toggleChecklistItem,
    collabElements,
    quiz,
  };
}
