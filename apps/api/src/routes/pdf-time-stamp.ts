// The time stamp relay (docs/specs/035-pdf-documents/signing.md "The time stamp authority", "The relay"): POST
// /api/pdf/time-stamp hands a page's RFC 3161 query to the authority the host names, and its reply back as it came.
// Most authorities answer no browser, so the api asks for it; it asks that address alone, follows no redirect, and
// logs no bytes. With no authority named it is not there.
import { isCallerLimited } from '../caller-limit';
import {
  PDF_TIME_STAMP_QUERY_MAX_BYTES,
  PDF_TIME_STAMP_REPLY_MAX_BYTES,
  PDF_TIME_STAMP_TIMEOUT_MS,
} from '@livedoc/pdf-documents';
import { isTimeStampQuery } from '@livedoc/pdf-documents/time-stamp';
import type { Env } from '../types';
import { forbidden, json, rateLimited } from '../responses';
import { requireOwner, type RouteContext } from './context';

export const TIME_STAMP_QUERY_TYPE = 'application/timestamp-query';
export const TIME_STAMP_REPLY_TYPE = 'application/timestamp-reply';

/** The authority the host names: its https address, without credentials in it, and its name; null where none is. */
export function pdfTimeStampAuthorityOf(env: Env): { url: URL; name: string } | null {
  const name = env.PDF_TIME_STAMP_NAME?.trim();
  if (!env.PDF_TIME_STAMP_URL || !name) return null;
  try {
    const url = new URL(env.PDF_TIME_STAMP_URL);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return { url, name };
  } catch {
    return null;
  }
}

/** Why a time stamp is not relayed, as answered (`{ error }`) and logged. */
export type TimeStampRefusal =
  'not_enabled' | 'forbidden' | 'rate_limited' | 'not_a_query' | 'no_answer';

const STATUS: Record<Exclude<TimeStampRefusal, 'forbidden' | 'rate_limited'>, number> = {
  not_enabled: 404,
  not_a_query: 400,
  no_answer: 502,
};

/** The type a request or reply names, without its parameters, lower-cased. */
const typeOf = (headers: Headers): string =>
  (headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();

/** A body read whole only up to `most` bytes; null where it is longer. */
export async function bytesUpTo(body: ReadableStream<Uint8Array> | null, most: number) {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > most) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}

export async function relayTimeStamp(ctx: RouteContext): Promise<Response> {
  const { env, request } = ctx;
  const refuse = (reason: TimeStampRefusal, why = ''): Response => {
    console.info(`[time-stamp] refused reason=${reason}${why ? ` why=${why}` : ''}`);
    if (reason === 'forbidden') return forbidden('forbidden');
    if (reason === 'rate_limited') return rateLimited();
    return json({ error: reason }, { status: STATUS[reason] });
  };
  const authority = pdfTimeStampAuthorityOf(env);
  if (!authority) return refuse('not_enabled');
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  // A person signing: never an API token's or a workbench session's.
  if (ctx.token || ctx.workbench) return refuse('forbidden');
  const limiter = env.PDF_TIME_STAMP_RATE_LIMITER;
  if (await isCallerLimited(ctx, limiter, { name: 'time-stamp', id: owner, fetches: true }))
    return refuse('rate_limited');
  if (typeOf(request.headers) !== TIME_STAMP_QUERY_TYPE) return refuse('not_a_query', 'type');
  const query = await bytesUpTo(request.body, PDF_TIME_STAMP_QUERY_MAX_BYTES);
  // Only a well-formed query goes on: a version 1 TimeStampReq over a SHA-2 digest, and nothing after it.
  if (!query) return refuse('not_a_query', 'size');
  if (!isTimeStampQuery(query)) return refuse('not_a_query', 'shape');

  const started = Date.now();
  let reply: Response;
  try {
    reply = await fetch(authority.url.href, {
      method: 'POST',
      headers: {
        'Content-Type': TIME_STAMP_QUERY_TYPE,
        Accept: TIME_STAMP_REPLY_TYPE,
        ...(env.PDF_TIME_STAMP_AUTHORIZATION
          ? { Authorization: env.PDF_TIME_STAMP_AUTHORIZATION }
          : {}),
      },
      body: query,
      redirect: 'manual',
      signal: AbortSignal.timeout(PDF_TIME_STAMP_TIMEOUT_MS),
    });
  } catch (error) {
    return refuse('no_answer', error instanceof Error ? error.name : 'unknown');
  }
  if (reply.status !== 200) return refuse('no_answer', `status-${reply.status}`);
  if (typeOf(reply.headers) !== TIME_STAMP_REPLY_TYPE) return refuse('no_answer', 'type');
  let bytes: Uint8Array | null;
  try {
    bytes = await bytesUpTo(reply.body, PDF_TIME_STAMP_REPLY_MAX_BYTES);
  } catch (error) {
    return refuse('no_answer', error instanceof Error ? error.name : 'unknown');
  }
  if (!bytes) return refuse('no_answer', 'size');
  console.info(
    `[time-stamp] relayed status=${reply.status} bytes=${bytes.byteLength} ms=${Date.now() - started}`,
  );
  return new Response(bytes, {
    status: 200,
    headers: { 'Content-Type': TIME_STAMP_REPLY_TYPE, 'Cache-Control': 'no-store' },
  });
}
