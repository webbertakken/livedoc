// A write is finished though its caller has left (docs/specs/015-api/api.md "A caller that leaves"). The runtime stops
// whatever a closed connection asked for, and a body that nobody has read yet is gone with it. So a Worker first takes
// the body in hand, and then holds its answer with `waitUntil`.

import { isWriteMethod } from './request-method';

/** The most that a closing page can send: a browser refuses a longer `keepalive` body, and a longer beacon. */
export const CLOSING_PAGE_MAX_BYTES = 65_536;

type Holding = { waitUntil(work: Promise<unknown>): void };

/** A longer body, or one of no declared length, is none of a closing page. Held, it could wait for what never comes. */
const mayBeOfAClosingPage = (request: Request): boolean =>
  isWriteMethod(request.method) &&
  (!request.body ||
    Number(request.headers.get('Content-Length')?.trim() || Number.NaN) <= CLOSING_PAGE_MAX_BYTES);

/** Answers a request, to the end when a page may have sent it just as it closed. */
export async function finishThoughCallerLeaves(
  request: Request,
  holding: Holding | undefined,
  answer: (request: Request) => Promise<Response>,
): Promise<Response> {
  if (!holding || !mayBeOfAClosingPage(request)) return answer(request);
  const whole = request.body
    ? new Request(request, { body: await request.arrayBuffer() })
    : request;
  const answered = answer(whole);
  holding.waitUntil(answered);
  return answered;
}
