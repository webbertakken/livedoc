import { base64OfBytes, TextDocumentState } from '@livedoc/text-documents';
import { createShareLink } from './db/share';
import type { DocumentRoom } from './document-room/document-room';
import { verifiedSessionOf } from './room-session';
import { handleDocuments } from './routes/documents';
import { handleTeams } from './routes/teams';
import { makeTestRouteContext } from './routes/test-route-context';
import { roomNetwork, tabSeed } from './test-room-network';
import type { Env, ShareRole } from './types';

// Two teams, their documents and the pages people have open on them, through the product's own routes and rooms: what
// a test of who stays in a room needs (docs/specs/015-api/api.md "Access changes end the sessions they affect").
// Ann runs both teams; Ben and Cas are in `t1`, Dee in `t2`.
//
// Not a `.test.ts` file, so vitest doesn't collect it as a suite.

const TEAMS = { t1: ['ann', 'ben', 'cas'], t2: ['ann', 'dee'] } as const;
export const accountOf = (who: string) => `user_${who}`;

type Frame = { kind: string; ask?: string; from?: string; op?: { kind?: string } } & Record<
  string,
  unknown
>;
type As = { account?: string; code?: string; credentialEndsAt?: number };

export type OpenPage = {
  frames: Frame[];
  heard: (kind: string) => Frame[];
  // The code and reason the room closed it with.
  closed: () => [number, string] | null;
  say: (msg: unknown) => void;
  // The page closes its side.
  leave: () => void;
  // Types into the text document tab.
  write: (text: string) => void;
  // Shows its access again at the door, as the page does; the door's status.
  renew: (ask?: string) => Promise<number>;
  // The people it was last told are there.
  people: () => string[];
};

export async function accessSite(documents: readonly string[] = ['A']) {
  const net = roomNetwork(documents);
  const { sql } = net.d1;
  const pending: Promise<unknown>[] = [];
  const now = Date.now();
  for (const [team, people] of Object.entries(TEAMS)) {
    sql
      .prepare('INSERT INTO teams (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(team, team, now, now);
    for (const who of people)
      sql
        .prepare(
          "INSERT INTO team_members (id, team_id, user_id, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'joined', ?, ?)",
        )
        .run(`${team}-${who}`, team, accountOf(who), who === 'ann' ? 'admin' : 'member', now, now);
  }
  sql.prepare("UPDATE documents SET owner_id = ?, team_id = 't1'").run(accountOf('ann'));

  // The room that answers now: a wake puts a new instance here.
  const awake = new Map<string, DocumentRoom>();
  const roomOf = (id: string) => awake.get(id) ?? net.room(id).room;
  for (const id of documents)
    await roomOf(id).create(id, {
      ...tabSeed([]),
      owner: accountOf('ann'),
      tabs: [{ id: 'text', name: 'Plan', kind: 'text-document', format: 'odf', elements: [] }],
    });

  let seat: WebSocket | null = null;
  const env: Env = { ...net.env, DB: net.env.DB };
  const direct = net.env.DOCUMENT_ROOM;
  // The runtime hands a room a Request, and answers an upgrade with a socket, which Node's Response cannot carry.
  const namespace = {
    idFromName: (name: string) => direct.idFromName(name),
    get: (id: DurableObjectId) =>
      new Proxy(direct.get(id), {
        get: (stub, prop) => {
          if (prop !== 'fetch') return Reflect.get(stub, prop) as unknown;
          return async (input: RequestInfo, init?: RequestInit) => {
            const request = new Request(input, init);
            if (net.offline.has(String(id))) throw new Error('room unreachable');
            const room = roomOf(String(id));
            if (request.headers.get('Upgrade') !== 'websocket') return room.fetch(request);
            const v = verifiedSessionOf(request);
            room.acceptSession(
              seat!,
              v.verifiedRole,
              v.isOwner,
              v.tabScope,
              v.shareCode,
              v.account,
              v.personTag,
              v.networkTag,
              v.workbenchPairing,
              v.adderKey,
              v.documentId,
              false,
              v.payer ?? null,
              v.until ?? null,
            );
            return new Response(null, { status: 200 });
          };
        },
      }),
  };
  Object.defineProperty(env, 'DOCUMENT_ROOM', {
    value: namespace,
    enumerable: false,
    configurable: true,
  });

  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await Promise.allSettled(pending.splice(0));
      for (const id of documents) await roomOf(id).settledWrites();
    }
  };

  const request = async (method: string, path: string, as: As, body?: unknown) => {
    const ctx = makeTestRouteContext(method, path, {
      env,
      owner: as.account ? accountOf(as.account) : 'guest-1',
      sessionAccountId: as.account ? accountOf(as.account) : null,
      headers: {
        ...(as.code ? { 'X-Share-Code': as.code } : {}),
        ...(path.includes('/ws?') ? { Upgrade: 'websocket' } : {}),
      },
      ...(body === undefined ? {} : { body }),
      waitUntil: (work) => void pending.push(work),
    });
    ctx.credentialEndsAt = as.credentialEndsAt ?? null;
    return path.startsWith('/api/teams') ? handleTeams(ctx) : handleDocuments(ctx);
  };

  const open = async (name: string, as: As, id = documents[0]!): Promise<OpenPage> => {
    const frames: Frame[] = [];
    let attachment: unknown = null;
    let closed: [number, string] | null = null;
    // As the runtime has it: a closed socket takes no more sends, and stays listed until its page closes too.
    const ws = {
      send: (data: string) => {
        if (closed) throw new Error('closed');
        frames.push(JSON.parse(data) as Frame);
      },
      close: (code: number, reason: string) => void (closed ??= [code, reason]),
      serializeAttachment: (value: unknown) => void (attachment = structuredClone(value)),
      deserializeAttachment: () => structuredClone(attachment),
    } as unknown as WebSocket;
    const door = `/api/documents/${id}/room-ticket`;
    const minted = await request('POST', door, as);
    if (minted.status !== 200) throw new Error(`no ticket for ${name}: ${minted.status}`);
    const { ticket } = await minted.json<{ ticket: string }>();
    seat = ws;
    const joined = await request('GET', `/api/documents/${id}/ws?t=${ticket}`, {});
    if (joined.status !== 200) throw new Error(`${name} did not get in: ${joined.status}`);
    const copy = TextDocumentState.load();
    const say = (msg: unknown) => roomOf(id).webSocketMessage(ws, JSON.stringify(msg));
    say({ kind: 'hello', participant: { id: 'x', key: `key-${name}`, name, color: '#123456' } });
    const heard = (kind: string) => frames.filter((f) => f.kind === kind);
    return {
      frames,
      heard,
      closed: () => closed,
      say,
      leave: () => roomOf(id).webSocketClose(ws),
      write: (text) => {
        const before = TextDocumentState.stateVectorOf(TextDocumentState.encode(copy));
        TextDocumentState.replaceBody(copy, [{ text }]);
        const update = TextDocumentState.since(TextDocumentState.encode(copy), before);
        say({
          kind: 'op',
          op: { kind: 'text-document', tabId: 'text', update: base64OfBytes(update) },
        });
      },
      renew: async (ask = heard('renew').at(-1)?.ask) =>
        (await request('POST', door, as, { renew: ask })).status,
      people: () => {
        const roster = heard('presence').at(-1)?.participants as { name: string }[] | undefined;
        return (roster ?? []).map((p) => p.name).toSorted();
      },
    };
  };

  return {
    env,
    sql,
    offline: net.offline,
    settle,
    open,
    // Ann asks for a change, and what follows it in the background is done.
    change: async (method: string, path: string, body?: unknown) => {
      const res = await request(method, path, { account: 'ann' }, body);
      await settle();
      return res.status;
    },
    link: (code: string, role: ShareRole, id = documents[0]!) =>
      createShareLink(env, id, code, role, 'week'),
    // The room was evicted from memory and wakes on its storage and its sockets.
    wake: (id = documents[0]!) => void awake.set(id, net.room(id).wake()),
    updates: (id = documents[0]!) =>
      Number(net.room(id).sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get()!.n),
  };
}

export const wroteText = (page: OpenPage) =>
  page.heard('op').filter((f) => f.op?.kind === 'text-document').length;
