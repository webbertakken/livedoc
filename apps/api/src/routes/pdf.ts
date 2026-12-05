// The PDF helpers a page cannot do alone (docs/specs/035-pdf-documents/signing.md "The relay"): /api/pdf/time-stamp.
import { methodNotAllowed, notFound } from '../responses';
import type { RouteContext } from './context';
import { relayTimeStamp } from './pdf-time-stamp';

export async function handlePdf(ctx: RouteContext): Promise<Response> {
  const { segments, request } = ctx;
  if (segments.length !== 3 || segments[2] !== 'time-stamp') return notFound();
  if (request.method !== 'POST') return methodNotAllowed();
  return relayTimeStamp(ctx);
}
