// @vitest-environment jsdom
// The canvas's acts on the room (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): ending a
// vote tallies its Plan cards only when the vote really ended (docs/specs/026-plan/items.md "Tally"), and Keep Results
// drops the poll's chart only while a poll runs (docs/specs/012-collaboration/poll-result-capture.md).
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { voteTallies } from '@/hooks/plan/vote-tally';
import { useCanvasCollab } from './useCanvasCollab';

vi.mock('@/hooks/canvas/useCollabElements', () => ({
  useCollabElements: () => ({ toggleChecklistItem: vi.fn(), patchAsFacilitator: vi.fn() }),
}));
vi.mock('@/hooks/canvas/useQuizElements', () => ({ useQuizElements: () => ({}) }));
vi.mock('@/hooks/collab/useDragPreviewBroadcast', () => ({ useDragPreviewBroadcast: vi.fn() }));
vi.mock('@/hooks/plan/vote-tally', () => ({ voteTallies: vi.fn() }));
// The Plan part, in: a tally is its items' write.
const writeQuiet = vi.hoisted(() => vi.fn(async () => true));
vi.mock('@/hooks/plan-part/plan-part-store', () => ({
  withPlanPart: (_doc: string | null, _act: string, run: (part: unknown) => void) =>
    run({ planItems: { writeQuiet } }),
}));
vi.mock('@/lib/poll-capture', () => ({ pollResultElement: vi.fn(() => ({ id: 'chart' })) }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

afterEach(() => vi.mocked(voteTallies).mockReset());

const vote = { id: 'v1' };

function coreWith(over: Record<string, unknown>): DocumentCore {
  return {
    activeId: 't1',
    activeTab: { id: 't1', elements: [], vote },
    addBoxed: vi.fn(),
    endVoteUntallied: () => true,
    ideaPosts: { post: vi.fn() },
    livePoll: { poll: null, answers: new Map() },
    livePresence: [],
    reactions: { play: vi.fn() },
    toast: { info: vi.fn() },
    zoomRef: { current: 1 },
    ...over,
  } as unknown as DocumentCore;
}

describe('useCanvasCollab', () => {
  it('tallies a vote’s cards once it really ended', async () => {
    const tallies = [{ itemId: 'i1', dots: 2 }];
    vi.mocked(voteTallies).mockResolvedValue(tallies as never);
    const core = coreWith({});
    const { result } = renderHook(() => useCanvasCollab(core));

    result.current.endVote();

    expect(voteTallies).toHaveBeenCalledWith(vote);
    await waitFor(() => expect(writeQuiet).toHaveBeenCalledWith({ kind: 'tally', tallies }));
  });

  it('tallies nothing when the end was refused', () => {
    const { result } = renderHook(() =>
      useCanvasCollab(coreWith({ endVoteUntallied: () => false })),
    );

    result.current.endVote();

    expect(voteTallies).not.toHaveBeenCalled();
  });

  it('keeps a running poll’s results, and nothing without a poll', () => {
    const idle = coreWith({});
    renderHook(() => useCanvasCollab(idle)).result.current.keepPollResults();
    expect(idle.addBoxed).not.toHaveBeenCalled();

    const running = coreWith({ livePoll: { poll: { id: 'p1' }, answers: new Map() } });
    renderHook(() => useCanvasCollab(running)).result.current.keepPollResults();
    expect(running.addBoxed).toHaveBeenCalledTimes(1);
  });
});
