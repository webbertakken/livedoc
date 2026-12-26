// The worker's two ways in, a request and a scheduled job, each run under its tally and settled when all it started has
// ended (docs/specs/016-platform/written-rows.md "Counting").
import { payloadTooLarge } from '../responses';
import type { Env } from '../types';
import { writesPaused } from './answer';
import { writeModeOf } from './going-on';
import { rowLedger } from './ledger-client';
import { guestPayer } from './payer';
import { HouseRows, RequestRows } from './request-rows';
import { ChangeTooLargeError, pausedUntilOf, underTally } from './tally';
import { weighRequest } from './weigh-request';

type Background = { readonly waitUntil?: (work: Promise<unknown>) => void };

// The context as handlers see it, which remembers what was started so the count is told after the last of it. Work
// may start more work, so it looks again until nothing new came.
function watched(ctx: Background | undefined): {
  ctx: Pick<ExecutionContext, 'waitUntil'>;
  ended: () => Promise<void>;
} {
  const started: Promise<unknown>[] = [];
  return {
    ctx: {
      waitUntil: (work) => {
        started.push(work);
        ctx?.waitUntil?.(work);
      },
    },
    ended: async () => {
      for (let seen = 0; seen < started.length;) {
        const from = seen;
        seen = started.length;
        await Promise.allSettled(started.slice(from));
      }
    },
  };
}

/**
 * Runs `answer` with its rows counted and its payer's ceilings kept. The network pays until the request is known to
 * come from an account (`rows.isPaidBy`). A host that counts nothing gives no `rows`.
 */
export async function answerCounted(
  request: Request,
  env: Env,
  executionCtx: ExecutionContext | undefined,
  answer: (
    request: Request,
    ctx: ExecutionContext | undefined,
    rows: RequestRows | null,
  ) => Promise<Response>,
): Promise<Response> {
  const ledger = rowLedger(env);
  if (!ledger) return answer(request, executionCtx, null);
  const path = new URL(request.url).pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const mode = writeModeOf(request.method, path);
  const weighed = mode === 'change' ? await weighRequest(request) : { request, rows: 0 };
  const rows = new RequestRows(ledger, await guestPayer(env, request), mode, weighed.rows);
  const work = watched(executionCtx);
  try {
    return await underTally(rows, () =>
      answer(weighed.request, work.ctx as ExecutionContext, rows),
    );
  } catch (error) {
    if (error instanceof ChangeTooLargeError) {
      console.warn('[written-rows] too-large', { payer: rows.payer.group, error: error.message });
      return payloadTooLarge();
    }
    const until = pausedUntilOf(error);
    if (until === null) throw error;
    return writesPaused(until);
  } finally {
    // What it held is free as soon as it is answered; what its background work writes is told once that has ended.
    const settled = Promise.all([rows.settle(), work.ended()]).then(() => rows.settle());
    if (executionCtx) executionCtx.waitUntil(settled);
    else await settled;
  }
}

/**
 * Runs work with its rows counted to the house, whom no ceiling stops: a scheduled job, or a step of somebody's request
 * that was paid for before.
 */
export async function onTheHouse<T>(
  env: Env,
  background: Background,
  job: (ctx: ExecutionContext) => Promise<T>,
): Promise<T> {
  const ledger = rowLedger(env);
  if (!ledger) return job(background as ExecutionContext);
  const rows = new HouseRows(ledger);
  const work = watched(background);
  try {
    return await underTally(rows, () => job(work.ctx as ExecutionContext));
  } finally {
    const settled = work.ended().then(() => rows.settle());
    if (background.waitUntil) background.waitUntil(settled);
    else await settled;
  }
}
