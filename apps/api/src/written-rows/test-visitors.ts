import { Body, TextDocumentState } from '@livedoc/text-documents';
import worker from '../index';
import { roomNetwork, type RoomNetwork } from '../test-room-network';

// People who use the real worker and its real rooms, for tests of written rows
// (docs/specs/016-platform/written-rows.md).
//
// Not a `.test.ts` file, so vitest doesn't collect it as a suite.

export type Answer = { status: number; body: Record<string, unknown>; headers: Headers };
export type Caller = { headers: Record<string, string>; ip: string };

export const SHEET = 'sheetA00';

const contentTypeOf = (body: unknown): string =>
  body instanceof Uint8Array ? 'application/octet-stream' : 'application/json';

export function docsNu(): {
  net: RoomNetwork;
  call: (who: Caller, method: string, path: string, body?: unknown) => Promise<Answer>;
  guest: (ip: string) => Promise<Caller>;
  settle: () => Promise<void>;
} {
  const net = roomNetwork([], { lazy: true });
  Object.assign(net.env, { BETTER_AUTH_SECRET: 's'.repeat(40), APP_BASE_URL: 'https://docs.test' });
  const opened = new Set<string>();
  const call = async (who: Caller, method: string, path: string, body?: unknown) => {
    const id = /^\/documents\/([^/]+)/.exec(path)?.[1];
    const made = path === '/documents' ? (body as { id?: string } | undefined)?.id : undefined;
    for (const name of [id, made]) if (name) opened.add(name);
    const work: Promise<unknown>[] = [];
    const response = await worker.fetch(
      new Request(`https://docs.test/api${path}`, {
        method,
        headers: {
          ...who.headers,
          'CF-Connecting-IP': who.ip,
          ...(body === undefined ? {} : { 'Content-Type': contentTypeOf(body) }),
        },
        ...(body === undefined
          ? {}
          : { body: body instanceof Uint8Array ? body.slice().buffer : JSON.stringify(body) }),
      }),
      net.env,
      {
        waitUntil: (p: Promise<unknown>) => void work.push(p),
        passThroughOnException: () => {},
      } as unknown as ExecutionContext,
    );
    const text = await response.text();
    for (let done = 0; done < work.length;) {
      const from = done;
      done = work.length;
      await Promise.allSettled(work.slice(from));
    }
    return {
      status: response.status,
      body: (text.startsWith('{') ? JSON.parse(text) : {}) as Record<string, unknown>,
      headers: response.headers,
    };
  };
  return {
    net,
    call,
    guest: async (ip) => {
      const { body } = await call({ headers: {}, ip }, 'POST', '/guest-id', {});
      return {
        ip,
        headers: { 'X-Owner-Id': String(body.ownerId), 'X-Owner-Sig': String(body.ownerSig) },
      };
    },
    // Every room tells its counters now rather than after its quiet spell.
    settle: async () => {
      for (const id of opened) await net.room(id)?.room.rows.settle();
      await net.rows.settled();
    },
  };
}

/** A Plan document with one empty sheet, and the ids its cells go by. */
export async function planWithSheet(
  { call }: Pick<ReturnType<typeof docsNu>, 'call'>,
  who: Caller,
  id: string,
): Promise<{ cells: (count: number, value: number) => unknown }> {
  const tabs = [{ id: `${id}-t`, name: 'T', orderIndex: 0, elements: [] }];
  const made = await call(who, 'POST', '/documents', { id, name: 'P', tabs });
  if (made.status >= 300)
    throw new Error(`no document: ${made.status} ${JSON.stringify(made.body)}`);
  const layout = { rows: ids('r', 500), cols: ids('c', 100) };
  const sheet = { id: SHEET, tabId: `${id}-t`, title: 'S', layout };
  const answer = await call(who, 'POST', `/documents/${id}/sheets`, sheet);
  if (answer.status >= 300)
    throw new Error(`no sheet: ${answer.status} ${JSON.stringify(answer.body)}`);
  return {
    cells: (count, value) => ({
      write: {
        kind: 'cells',
        cells: Array.from({ length: count }, (_, i) => ({
          r: layout.rows[i % 500],
          c: layout.cols[Math.floor(i / 500)],
          i: { n: value },
        })),
      },
    }),
  };
}

/** What a page sends as it is typed in: an update for each of `texts`, each taking the place of the one before. */
export function typing(...texts: string[]): Uint8Array[] {
  const doc = TextDocumentState.load([TextDocumentState.seed()]);
  const updates: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => void updates.push(update));
  for (const text of texts) TextDocumentState.replaceBody(doc, Body.of(text));
  return updates;
}

const ids = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${prefix}${String(i).padStart(4, '0')}`);
