// The count of what the PDF engine works for whoever asks (docs/specs/035-pdf-documents/performance.md "Counted for the
// asker"): a unit before it starts and one for every stretch it worked, on every way to it.
import { clientIp, clientNetwork } from '../client-ip';
import { LastUnits, takeUnits } from '../read-limit/units';
import type { Env } from '../types';

/** (default) Each such stretch of the engine's time is one more unit. */
export const READER_UNIT_MS = 250;
/** (default) The most units one read takes for its time: each is a call to the limiter. */
export const READER_UNITS_MAX = 80;

/** Whom a read is counted for: a network, the token of a Worker of ours that names no address, or a person in a room. */
export type PdfAsker = `network:${string}` | `token:${string}` | `person:${string}`;

export function pdfAskerOf({
  request,
  token,
}: {
  readonly request: Request;
  readonly token?: { readonly id: string } | null | undefined;
}): PdfAsker {
  const ip = clientIp(request, '');
  if (!ip && token) return `token:${token.id}`;
  return `network:${clientNetwork(ip || 'anonymous')}`;
}

const lastUnits = new LastUnits();

/** For tests: an isolate that has seen nothing. */
export const forgetReaderCosts = (): void => lastUnits.forget();

/** Answers with `work`, its time taken from `asker`; null where the asker has none left this minute. */
export async function underReaderTime<T>(
  env: Pick<Env, 'PDF_READER_RATE_LIMITER'>,
  asker: PdfAsker,
  what: string,
  work: () => Promise<T>,
): Promise<T | null> {
  const limiter = env.PDF_READER_RATE_LIMITER;
  if (!limiter) return work();
  const expected = lastUnits.of(`${asker} ${what}`);
  if (!(await takeUnits(limiter, asker, 1 + expected, '[pdf]'))) {
    console.warn(`[pdf] reader-refused reason=time asker=${asker.split(':', 1)[0]}`);
    return null;
  }
  // The clock of a Worker moves only as it waits, so the time of the call is the time the engine took elsewhere.
  const started = Date.now();
  try {
    return await work();
  } finally {
    const units = Math.min(READER_UNITS_MAX, Math.floor((Date.now() - started) / READER_UNIT_MS));
    lastUnits.note(`${asker} ${what}`, units);
    if (units > expected) await takeUnits(limiter, asker, units - expected, '[pdf]');
  }
}
