// The PDF helpers a page cannot do alone (docs/specs/035-pdf-documents/signing.md "The relay", "The revocation
// relay"): /api/pdf/time-stamp and /api/pdf/revocation.
import { methodNotAllowed, notFound } from '../responses';
import type { RouteContext } from './context';
import { relayRevocation } from './pdf-revocation';
import { relayTimeStamp } from './pdf-time-stamp';

const RELAYS: Readonly<Record<string, (ctx: RouteContext) => Promise<Response>>> = {
  'time-stamp': relayTimeStamp,
  revocation: relayRevocation,
};

export async function handlePdf(ctx: RouteContext): Promise<Response> {
  const { segments, request } = ctx;
  const relay = segments.length === 3 ? RELAYS[segments[2]!] : undefined;
  if (!relay || !Object.hasOwn(RELAYS, segments[2]!)) return notFound();
  if (request.method !== 'POST') return methodNotAllowed();
  return relay(ctx);
}
