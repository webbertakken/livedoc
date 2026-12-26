import {
  MUTATION_OP_KINDS,
  PRESENCE_OP_KINDS,
  SIGNED_OP_KINDS,
  SYSTEM_OP_KINDS,
  UNSIGNED_SENDER,
} from '@livedoc/api-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANSWERS_FLUSH_MS } from './room-participant';
import { roomNetwork, tabSeed } from './test-room-network';

// What the screen calls anonymous leaves the room without its writer
// (docs/specs/012-collaboration/unsigned-contributions.md): the real room, and what each other person's page receives.

type Level = 'view' | 'participate' | 'edit';
type Frame = { kind: string; from?: string; op?: Record<string, unknown> };

const at = { x: 0, y: 0, width: 340, height: 420 };
const WORDS = 'The boss shouts at people';

async function meeting() {
  const handle = roomNetwork(['A']).room('A');
  const box = { id: 'box', type: 'shape', shape: 'idea-box', label: 'Ideas', ideaCards: [], ...at };
  const estimate = { id: 'est', type: 'shape', shape: 'estimate', label: 'Login', ...at };
  await handle.room.create('A', {
    ...tabSeed([]),
    tabs: [{ id: 't1', name: 'Retro', elements: [box, estimate] }],
  } as never);
  const join = (name: string, level: Level) => {
    const sent: string[] = [];
    let attachment: Record<string, unknown> = {};
    const ws = {
      send: (data: string) => void sent.push(data),
      close: () => {},
      serializeAttachment: (value: Record<string, unknown>) => void (attachment = value),
      deserializeAttachment: () => attachment,
    } as unknown as WebSocket;
    handle.room.acceptSession(ws, level, false, null, null, false, null, null, null, null, 'A');
    const say = (message: unknown) =>
      handle.room.webSocketMessage(ws, JSON.stringify({ ...(message as object) }));
    say({ kind: 'hello', participant: { id: '-', name, color: '#123456', key: `key-${name}` } });
    const presence = attachment.presence as { id: string };
    return {
      ws,
      say,
      sent,
      id: presence.id,
      frames: () => sent.map((data) => JSON.parse(data) as Frame),
    };
  };
  const storedBox = () => {
    const row = handle.sql.prepare("SELECT data FROM tabs WHERE id = 't1'").get()!;
    return (JSON.parse(row.data as string) as { elements: Record<string, unknown>[] }).elements[0]!;
  };
  // What an Editor's save does before their page tells the room.
  const store = (elements: unknown[]) =>
    handle.sql
      .prepare("UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = 't1'")
      .run(JSON.stringify({ elements }));
  return { room: handle.room, join, storedBox, estimate, store };
}

const idea = (id = crypto.randomUUID()) => ({
  kind: 'op',
  op: {
    kind: 'el-delta',
    tabId: 't1',
    elementId: 'box',
    delta: { kind: 'idea', text: WORDS, id },
  },
});
const poll = { id: 'q1', question: 'Well?', style: 'yesNo', options: [], startedAt: 1 };

function received(page: { frames: () => Frame[] }, kind: string): Promise<Frame> {
  return vi.waitFor(() => {
    const frame = page.frames().find(({ op }) => op?.kind === kind);
    if (!frame) throw new Error(`no ${kind} received`);
    return frame;
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the sender an op leaves the room under', () => {
  it('is named on these kinds alone', () => {
    expect([...SIGNED_OP_KINDS].sort()).toEqual([
      'avatar',
      'avatar-say',
      'cursor',
      'drag-preview',
      'el',
      'focus-here',
      'laser',
      'pdf-draft',
      'pdf-presence',
      'plan-presence',
      'select',
      'sheet-presence',
      'tab',
      'tab-focus',
      'tab-meta',
      'text-document',
      'text-document-caret',
      'viewport',
    ]);
  });

  it('holds for every kind the room knows and for one it does not, relayed and replayed', async () => {
    const { room, join } = await meeting();
    const peer = join('Boss', 'edit');
    const relay = room as unknown as {
      broadcast(message: unknown): void;
      sequenceMutation(from: string, op: unknown): number;
      opLog: { from: string }[];
    };
    const kinds = [...PRESENCE_OP_KINDS, ...MUTATION_OP_KINDS, ...SYSTEM_OP_KINDS, 'tomorrow'];
    for (const kind of kinds) {
      const signed = (SIGNED_OP_KINDS as readonly string[]).includes(kind);
      const op = { kind, tabId: 't1', elementId: 'box' };
      peer.sent.length = 0;
      relay.broadcast({ kind: 'op', from: 'p-Ann', op });
      relay.sequenceMutation('p-Ann', op);
      const senders = peer.frames().map((frame) => frame.from);
      expect({ kind, senders: [...new Set([...senders, relay.opLog.at(-1)!.from])] }).toEqual({
        kind,
        senders: [signed ? 'p-Ann' : UNSIGNED_SENDER],
      });
    }
  });
});

describe.each(['participate', 'view'] as const)('what a %s session receives', (level) => {
  it('is an idea without its writer, live and when it comes back', async () => {
    const { join } = await meeting();
    const ann = join('Ann', 'participate');
    const boss = join('Boss', level);
    boss.sent.length = 0;
    ann.say(idea());
    const live = await received(boss, 'el-delta');
    expect(JSON.stringify(live)).not.toContain(ann.id);
    expect(JSON.stringify(live)).not.toContain('Ann');
    const back = join('Boss', level);
    back.sent.length = 0;
    back.say({ kind: 'sync', epoch: null, lastSeq: 0 });
    expect(back.sent.join()).toContain('"kind":"idea"');
    expect(back.sent.join()).not.toContain(ann.id);
  });

  it('is a poll answer tied to nobody in the roster, live and when it comes back', async () => {
    const { join } = await meeting();
    const host = join('Host', 'edit');
    const ann = join('Ann', 'participate');
    const boss = join('Boss', level);
    host.say({ kind: 'op', op: { kind: 'poll-start', poll } });
    boss.sent.length = 0;
    const answer = { kind: 'poll-answer', pollId: 'q1', value: 'No', key: 'key-Ann' };
    await received(ann, 'poll-start');
    ann.say({ kind: 'op', op: { ...answer, proof: 'x'.repeat(24) } });
    await received(ann, 'poll-answered');
    const back = join('Late', level);
    for (const page of [boss, back]) {
      const told = await received(page, 'poll-answer');
      expect(told.op!.value).toBe('No');
      expect(JSON.stringify(told)).not.toContain('key-Ann');
      expect(JSON.stringify(told)).not.toContain(ann.id);
    }
  });
});

describe('an idea in store', () => {
  it.each(['participate', 'edit'] as const)(
    'is written by the room for a %s session, whose own saves leave it out',
    async (level) => {
      const { join, storedBox } = await meeting();
      const ann = join('Ann', level);
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      ann.say(idea());
      await vi.advanceTimersByTimeAsync(ANSWERS_FLUSH_MS);
      vi.useRealTimers();
      await vi.waitFor(() => expect(storedBox().ideaCards).toEqual([WORDS]));
    },
  );
});

// docs/specs/012-collaboration/estimate-card.md "Who holds a pick"
describe('a pick on an estimate card', () => {
  const pick = (value: string, key = 'key-Ann') => ({
    kind: 'op',
    op: {
      kind: 'el-delta',
      tabId: 't1',
      elementId: 'est',
      delta: { kind: 'response', participantId: key, value, at: 1 },
    },
  });
  const told = (page: { frames: () => Frame[] }) =>
    page.frames().flatMap(({ op }) => {
      const delta = op?.delta as { kind: string; value: string } | undefined;
      return delta?.kind === 'response' ? [delta.value] : [];
    });

  it.each(['edit', 'participate', 'view'] as const)(
    'reaches a %s session as made, and as what it was at the reveal',
    async (level) => {
      const { join, estimate, store } = await meeting();
      const host = join('Host', 'edit');
      const ann = join('Ann', 'participate');
      const boss = join('Boss', level);
      ann.say(pick('13'));
      const live = await received(boss, 'el-delta');
      expect(live.op!.delta).toMatchObject({ participantId: 'key-Ann', value: '' });
      const back = join('Late', level);
      back.say({ kind: 'sync', epoch: null, lastSeq: 0 });
      expect(back.sent.join()).toContain('key-Ann');
      expect(boss.sent.join() + back.sent.join()).not.toContain('"13"');

      const responses = [{ participantId: 'key-Ann', value: '', at: 1 }];
      const revealed = { ...estimate, responsesRevealed: true, responses };
      store([revealed]);
      const reveal = { kind: 'el', tabId: 't1', op: { kind: 'update', element: revealed } };
      host.say({ kind: 'op', op: reveal });
      await vi.waitFor(() => expect(told(boss)).toEqual(['', '13']));
      // Whoever turned the cards up was not told before either.
      expect(told(host)).toEqual(['', '13']);
      // A revealed card that is moved tells nothing again, and a change of mind is in the open.
      host.say({ kind: 'op', op: reveal });
      ann.say(pick('8'));
      await vi.waitFor(() => expect(told(boss)).toEqual(['', '13', '8']));
    },
  );

  it('stays in the room when an Editor sends the card or the whole tab with it', async () => {
    const { join, estimate } = await meeting();
    const ann = join('Ann', 'edit');
    const boss = join('Boss', 'edit');
    const element = {
      ...estimate,
      responses: [{ participantId: 'key-Ann', value: '13', at: 1 }],
    };
    ann.say({ kind: 'op', op: { kind: 'el', tabId: 't1', op: { kind: 'update', element } } });
    const tab = { id: 't1', name: 'Retro', elements: [element] };
    ann.say({ kind: 'op', op: { kind: 'tab', tabId: 't1', tab } });
    await received(boss, 'el');
    await received(boss, 'tab');
    expect(boss.sent.join()).toContain('"value":""');
    expect(boss.sent.join()).not.toContain('"value":"13"');
  });

  it('leaves the answers of a temperature check, which hides none, as they are', async () => {
    const { join, estimate, store } = await meeting();
    store([{ ...estimate, shape: 'temperature' }]);
    const ann = join('Ann', 'participate');
    const boss = join('Boss', 'view');
    ann.say(pick('4'));
    expect((await received(boss, 'el-delta')).op!.delta).toMatchObject({ value: '4' });
  });
});
