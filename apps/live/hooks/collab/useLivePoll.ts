'use client';

// Live poll (docs/specs/012-collaboration/live-poll.md): the ephemeral pulse-check. Everything here is
// MEMORY-ONLY by design — no tab field, no commitTabs, no autosave,
// nothing that could reach D1. The poll exists as three
// room ops and the state below, and dies with the last client holding it.
//
// The inbound half lives in useRoomConnection (which owns the socket); it
// writes through the setters this hook returns. The outbound half is here.

import { useCallback, useRef, useState } from 'react';
import {
  pollSupersedes,
  sanitisePoll,
  sanitisePollAnswer,
  type LivePoll,
  type RoomOutgoing,
} from '@livedoc/api-schema';
import { pollStyleUsesRoster } from '@livedoc/document';
import { pollCollaboratorOptions, type PollCandidate } from '@/lib/poll-collaborators';
import { accountHasLeft, browserAccount } from '@/lib/browser-account';
import { ensureCollabSecret } from '@/lib/local-identity';
import { forgetOwnAnswer, ownAnswerName, rememberOwnAnswer } from '@/lib/poll-own-answer';
import { track } from '@/lib/telemetry';

type RoomHandle = { send: (msg: RoomOutgoing) => void };

// Each answer by the random name the room gave it, so a person changing their mind replaces their earlier answer. The
// name stands beside nobody (docs/specs/012-collaboration/live-poll.md "Anonymity").
type PollAnswers = Map<string, string | null>;
// Our own answer, until the room has said what it is called.
const UNNAMED = 'unnamed';

// Who may end the poll and sees its host controls (docs/specs/012-collaboration/facilitator.md "Poll: start, end"):
// its starter, unless somebody else has since taken the baton (the room would refuse the end), and the facilitator
// whoever started it, as the room allows, so a baton taken mid-poll never leaves it without an End.
export function pollHostFor(input: {
  started: boolean;
  open: boolean;
  sessionToolsBlocked: boolean;
  facilitating: boolean;
}): boolean {
  if (!input.open) return false;
  if (input.facilitating) return true;
  return input.started && !input.sessionToolsBlocked;
}

export function useLivePoll(deps: {
  roomRef: React.RefObject<RoomHandle | null>;
  // The people currently in the document, for a `collaborators` poll (docs/specs/012-collaboration/live-poll.md).
  // A ref for the same reason as `sessionBlockedRef` below — the roster changes
  // constantly and is only ever read at the instant a poll starts — and because
  // reading it here is what lets BOTH poll surfaces (the Studio composer and a
  // Session button, docs/specs/012-collaboration/session-button.md) get the substitution without either knowing about
  // it. Optional so a caller that never starts a roster poll can omit it.
  collaboratorsRef?: React.RefObject<readonly PollCandidate[]>;
  // Live "somebody else is facilitating" (docs/specs/012-collaboration/facilitator.md). A ref because the poll
  // hook is created before the facilitator hook (which needs the room, which
  // needs this), and the value is only ever read at press time.
  sessionBlockedRef?: React.RefObject<boolean>;
  // Our collab key (docs/specs/012-collaboration/collab-race-hardening.md); see `selfKey` below.
  selfKeyRef?: React.RefObject<string>;
}) {
  const { roomRef, sessionBlockedRef, collaboratorsRef, selfKeyRef } = deps;
  // Our collab key (docs/specs/012-collaboration/collab-race-hardening.md): what our own answer is keyed by, and how a poll
  // we started is known as ours after a refresh. Read at call time: identity
  // hydrates after this hook, and its handlers must stay stable.
  const selfKey = useCallback(() => selfKeyRef?.current || 'self', [selfKeyRef]);
  const [poll, setPoll] = useState<LivePoll | null>(null);
  const [answers, setAnswersState] = useState<PollAnswers>(() => new Map());
  const answersRef = useRef<PollAnswers>(answers);
  const setAnswers = useCallback((next: PollAnswers) => {
    answersRef.current = next;
    setAnswersState(next);
  }, []);
  // Have we responded yet? Answering or skipping both count, and both
  // unlock the results panel. null = not responded.
  const [myAnswer, setMyAnswerState] = useState<{ value: string | null } | null>(null);
  const myAnswerRef = useRef<{ value: string | null } | null>(null);
  // The account our answer is, null for a guest's: a page left open keeps it in memory after that account has left this
  // browser (docs/specs/014-identity/what-a-browser-keeps.md), and it is not the next person's to give.
  const answererRef = useRef<string | null>(null);
  const answererHasLeft = useCallback(
    () => answererRef.current !== null && accountHasLeft(answererRef.current),
    [],
  );
  const setMyAnswer = useCallback((next: { value: string | null } | null) => {
    answererRef.current = next && browserAccount();
    myAnswerRef.current = next;
    setMyAnswerState(next);
  }, []);
  // Local-only hide, so a participant isn't stuck with a panel when the
  // host disconnects without ending the poll.
  const [dismissed, setDismissed] = useState(false);
  // Which poll id we opened, if any; `isHost` below derives from it. Being
  // the host is local-only: it decides who sees the host controls (End poll /
  // copy), is deliberately not on the wire since no peer needs to know,
  // and a reload drops the whole poll anyway.
  const [hostedPollId, setHostedPollId] = useState<string | null>(null);
  // Mirror of `poll` for the handlers below. They need to READ the current
  // poll (to drop ops for a poll we don't have) while also writing other
  // state; doing that inside a setPoll updater would make the updater
  // impure and double-fire under StrictMode.
  const pollRef = useRef<LivePoll | null>(null);
  // The poll id we have already counted a response to (Tab·Voted·Poll,
  // docs/specs/017-telemetry/telemetry.md). A participant can change their answer, and the room replaces
  // it, so the card counts people who responded, not presses: a change of
  // mind is not a second response.
  const countedPollRef = useRef<string | null>(null);
  const setActivePoll = useCallback((next: LivePoll | null) => {
    pollRef.current = next;
    setPoll(next);
  }, []);

  // Wipe every trace of a poll locally. Used by both end paths (ours and
  // a peer's poll-end) so a stale answer set can never bleed into the
  // next poll.
  const clearPoll = useCallback(() => {
    forgetOwnAnswer();
    setActivePoll(null);
    setAnswers(new Map());
    setMyAnswer(null);
    setDismissed(false);
    setHostedPollId(null);
  }, [setActivePoll, setAnswers, setMyAnswer]);

  // A poll arrived from a peer (or we opened our own). Replaces whatever
  // was on screen — one poll at a time per document, like one timer per tab.
  const openPoll = useCallback(
    (next: LivePoll) => {
      setActivePoll(next);
      setAnswers(new Map());
      setMyAnswer(null);
      setDismissed(false);
    },
    [setActivePoll, setAnswers, setMyAnswer],
  );

  // Our answer, keyed by our collab key: the room knows it for ours by the proof, relays neither, and answers with the
  // name it gave it (docs/specs/012-collaboration/vote-integrity.md).
  const sendAnswer = useCallback(
    (pollId: string, value: string | null) => {
      roomRef.current?.send({
        kind: 'op',
        op: { kind: 'poll-answer', pollId, value, key: selfKey(), proof: ensureCollabSecret() },
      });
    },
    [roomRef, selfKey],
  );

  const receivePoll = useCallback(
    (incoming: LivePoll) => {
      const clean = sanitisePoll(incoming);
      // A malformed poll (no question, a choice poll with one option) is
      // dropped rather than rendered — see sanitisePoll.
      if (!clean) return;
      // The poll already on screen (the room replays it to every session on
      // hello, docs/specs/012-collaboration/collab-race-hardening.md): keep its answers. And when two polls start at once,
      // the rule the room and every peer share picks the one we stay on;
      // otherwise the starter of one ends up answering the other.
      if (!pollSupersedes(clean, pollRef.current)) {
        // Back in the room before it named our answer: asked again, or it would stand beside its own replay.
        const mine = myAnswerRef.current;
        if (!mine || clean.id !== pollRef.current?.id) return;
        if (answererHasLeft()) {
          const others = new Map(answersRef.current);
          others.delete(UNNAMED);
          setAnswers(others);
          setMyAnswer(null);
        } else if (!ownAnswerName(clean.id)) sendAnswer(clean.id, mine.value);
        return;
      }
      setHostedPollId(clean.hostKey && clean.hostKey === selfKey() ? clean.id : null);
      openPoll(clean);
    },
    [openPoll, selfKey, sendAnswer, answererHasLeft, setAnswers, setMyAnswer],
  );

  // One participant answered, or changed their mind: the room calls their answer the same each time.
  const receiveAnswer = useCallback(
    (pollId: string, value: string | null, name: string) => {
      const current = pollRef.current;
      // Ignore an answer for a poll we don't have, or a stale one aimed at a
      // poll that's already been replaced.
      if (!current || current.id !== pollId) return;
      const clean = sanitisePollAnswer(current, value);
      setAnswers(new Map(answersRef.current).set(name, clean));
      // Our own answer, coming back in the room's replay after a refresh.
      if (name === ownAnswerName(pollId)) setMyAnswer({ value: clean });
    },
    [setAnswers, setMyAnswer],
  );

  // The room says what our own answer is called: the one we just gave, or the one our account gave elsewhere.
  const receiveOwnAnswerName = useCallback(
    (pollId: string, name: string) => {
      if (pollRef.current?.id !== pollId || answererHasLeft()) return;
      rememberOwnAnswer(pollId, name);
      const mine = myAnswerRef.current;
      if (mine) {
        const next = new Map(answersRef.current);
        next.delete(UNNAMED);
        setAnswers(next.set(name, mine.value));
      } else if (answersRef.current.has(name)) {
        setMyAnswer({ value: answersRef.current.get(name) ?? null });
      }
    },
    [answererHasLeft, setAnswers, setMyAnswer],
  );

  const receivePollEnd = useCallback(
    (pollId: string) => {
      const current = pollRef.current;
      if (!current || current.id !== pollId) return;
      clearPoll();
    },
    [clearPoll],
  );

  const startPoll = useCallback(
    (draft: Omit<LivePoll, 'id' | 'startedAt'>) => {
      // Somebody else is facilitating (docs/specs/012-collaboration/facilitator.md), so the room would refuse the
      // op anyway: the room gates `poll-start` / `poll-end` itself, because
      // unlike the timer they are their own op kinds. This keeps the local
      // panel from opening on a frame that is going to be dropped.
      if (sessionBlockedRef?.current) return;
      // A roster poll's answers are the room, resolved HERE rather than by
      // either composer: a Session button is configured long before the room it
      // runs in exists, and the Studio's own list would be a second copy to
      // keep in step. `sanitisePoll` then applies the same floor and cap it
      // applies to a written list, so a poll with fewer than two people in the
      // room is refused exactly like a one-answer `choice` poll.
      const options = pollStyleUsesRoster(draft.style)
        ? pollCollaboratorOptions(collaboratorsRef?.current ?? [])
        : draft.options;
      const next = sanitisePoll({
        ...draft,
        options,
        id: crypto.randomUUID(),
        startedAt: Date.now(),
        hostKey: selfKey(),
      });
      if (!next) return;
      setHostedPollId(next.id);
      openPoll(next);
      roomRef.current?.send({ kind: 'op', op: { kind: 'poll-start', poll: next } });
      track('Tab', 'Started', 'Poll');
    },
    [roomRef, openPoll, sessionBlockedRef, collaboratorsRef, selfKey],
  );

  // Answer (or skip, with `null`). Applied locally at once: the room fans ops out to peers but not back to the
  // sender, so our own answer would otherwise be missing from our own tally.
  const answerPoll = useCallback(
    (value: string | null) => {
      const current = pollRef.current;
      if (!current) return;
      const clean = sanitisePollAnswer(current, value);
      setMyAnswer({ value: clean });
      setAnswers(new Map(answersRef.current).set(ownAnswerName(current.id) ?? UNNAMED, clean));
      sendAnswer(current.id, clean);
      if (countedPollRef.current !== current.id) {
        countedPollRef.current = current.id;
        track('Tab', 'Voted', 'Poll');
      }
    },
    [sendAnswer, setAnswers, setMyAnswer],
  );

  const endPoll = useCallback(() => {
    if (sessionBlockedRef?.current) return;
    const current = pollRef.current;
    if (!current) return;
    roomRef.current?.send({ kind: 'op', op: { kind: 'poll-end', pollId: current.id } });
    clearPoll();
    track('Tab', 'Ended', 'Poll');
  }, [roomRef, sessionBlockedRef, clearPoll]);

  // Hide our own panel without ending the poll for anyone else. The
  // escape hatch for a participant whose host vanished mid-poll.
  const dismissPoll = useCallback(() => setDismissed(true), []);

  return {
    poll,
    answers,
    myAnswer,
    dismissed,
    isHost: poll !== null && hostedPollId === poll.id,
    startPoll,
    answerPoll,
    endPoll,
    dismissPoll,
    // Inbound handlers, handed to useRoomConnection.
    receivePoll,
    receiveAnswer,
    receiveOwnAnswerName,
    receivePollEnd,
  };
}
