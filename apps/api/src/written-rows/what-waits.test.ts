import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// docs/specs/016-platform/written-rows.md "Time awake": a room that waits is awake and on the bill, so whatever waits by
// the clock, or takes a socket to itself, is named here with who pays for it. One that is new has to answer that first.
// In a room a timer goes through RoomRows.after, and what a request waits for is charged by RoomRows.serve.

const WAITS =
  /\bsetTimeout\(|\bsetInterval\(|\bscheduler\.wait\(|\bAbortSignal\.timeout\(|\.accept\(\)/g;

const IN_THE_WORKER = 'waits in the worker, which is charged for its work alone';
const BY_A_REQUEST = 'ends with the request that asked, charged for the time it takes';

const KNOWN: Record<string, readonly [times: number, who: string]> = {
  'written-rows/room-rows.ts': [1, "the one door of a room's timers: whoever is worked for"],
  'written-rows/ledger.ts': [1, "a counter's 2 seconds of rest: in the price of a room's time"],
  'room-full.ts': [1, IN_THE_WORKER],
  'ai-client.ts': [3, BY_A_REQUEST],
  'public-fetch.ts': [1, BY_A_REQUEST],
  'safe-read-retry.ts': [1, BY_A_REQUEST],
  'room-client.ts': [1, BY_A_REQUEST],
  'room-share-client.ts': [1, BY_A_REQUEST],
  'routes/item-route-kit.ts': [1, BY_A_REQUEST],
  'email/transport.ts': [1, 'after-work, some seconds at most, once for each email'],
  'pdf-documents/pdf-search-text.ts': [1, 'no time at all: lets what waits go first'],
  'drive/google-account.ts': [1, IN_THE_WORKER],
  'drive/google-oauth.ts': [1, IN_THE_WORKER],
  'document-room/content-move-sweep.ts': [1, IN_THE_WORKER],
  'routes/unfurl.ts': [1, IN_THE_WORKER],
  'routes/pdf-time-stamp.ts': [1, IN_THE_WORKER],
};

const root = fileURLToPath(new URL('..', import.meta.url).href);

function waitsIn(file: string): number {
  const code = readFileSync(`${root}/${file}`, 'utf8').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '');
  return code.match(WAITS)?.length ?? 0;
}

describe('what waits in the api', () => {
  it('is known, each with who pays for it', () => {
    const found = readdirSync(root, { recursive: true })
      .map((path) => String(path).replaceAll('\\', '/'))
      .filter((path) => path.endsWith('.ts') && !/\.test\.ts$|(?:^|\/)test-[^/]*$/.test(path))
      .map((path) => [path, waitsIn(path)] as const)
      .filter(([, times]) => times > 0);

    const known = Object.entries(KNOWN).map(([path, [times]]) => [path, times]);
    expect(Object.fromEntries(found)).toEqual(Object.fromEntries(known));
  });
});
