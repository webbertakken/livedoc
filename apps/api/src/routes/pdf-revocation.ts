// The revocation relay (docs/specs/035-pdf-documents/signing.md "The revocation relay"): POST /api/pdf/revocation
// fetches the OCSP reply or the CRL for a certificate a page is signing with, from the first address of that kind the
// certificate itself names, and answers it as it came. The address is the caller's to give, so it is fetched as any
// caller-given address is: http or https to a public host on its default port, a redirect only to the same host, the
// time and size bounded, at most PDF_TIME_STAMP_RATE a minute per owner. With no time stamp authority named it is not
// there. It logs no bytes, certificates or addresses beyond the host.
import { isCallerLimited } from '../caller-limit';
import {
  PDF_REVOCATION_CERTIFICATE_MAX_BYTES,
  PDF_REVOCATION_MAX_REDIRECTS,
  PDF_REVOCATION_REPLY_MAX_BYTES,
  PDF_REVOCATION_REQUEST_MAX_BYTES,
  PDF_TIME_STAMP_TIMEOUT_MS,
} from '@livedoc/pdf-documents';
import {
  looksDer,
  ocspRequestOf,
  revocationAddresses,
  type RevocationKind,
} from '@livedoc/pdf-documents/time-stamp';
import { fetchPublicBytes } from '../public-fetch';
import { forbidden, json, rateLimited } from '../responses';
import { requireOwner, type RouteContext } from './context';
import { bytesUpTo } from '@livedoc/api-schema';
import { pdfTimeStampAuthorityOf } from './pdf-time-stamp';

export const REVOCATION_USER_AGENT = 'livedoc-revocation/1.0 (+https://docs.nu)';

const REPLY_TYPE: Record<RevocationKind, string> = {
  ocsp: 'application/ocsp-response',
  crl: 'application/pkix-crl',
};

/** Why revocation data is not relayed, as answered (`{ error }`) and logged. */
export type RevocationRefusal =
  'not_enabled' | 'forbidden' | 'rate_limited' | 'not_a_request' | 'no_revocation' | 'no_answer';

const STATUS: Record<Exclude<RevocationRefusal, 'forbidden' | 'rate_limited'>, number> = {
  not_enabled: 404,
  not_a_request: 400,
  no_revocation: 404,
  no_answer: 502,
};

/** Base64 DER of at most PDF_REVOCATION_CERTIFICATE_MAX_BYTES; null where it is not. */
function derOf(value: unknown): Uint8Array | null {
  if (
    typeof value !== 'string' ||
    value.length > (PDF_REVOCATION_CERTIFICATE_MAX_BYTES * 4) / 3 + 4
  )
    return null;
  try {
    const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    return bytes.length > 0 && bytes.length <= PDF_REVOCATION_CERTIFICATE_MAX_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

const base64 = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
};

/** An OCSP request by GET (RFC 6960 A.1): the responder's address, then the request in base64, URL-encoded. */
const ocspAddress = (responder: string, request: Uint8Array): string =>
  `${responder}${responder.endsWith('/') ? '' : '/'}${encodeURIComponent(base64(request))}`;

export async function relayRevocation(ctx: RouteContext): Promise<Response> {
  const { env, request } = ctx;
  const refuse = (reason: RevocationRefusal, why = ''): Response => {
    console.info(`[revocation] refused reason=${reason}${why ? ` why=${why}` : ''}`);
    if (reason === 'forbidden') return forbidden('forbidden');
    if (reason === 'rate_limited') return rateLimited();
    return json({ error: reason }, { status: STATUS[reason] });
  };
  if (!pdfTimeStampAuthorityOf(env)) return refuse('not_enabled');
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  // A person signing: never an API token's or a workbench session's.
  if (ctx.token || ctx.workbench) return refuse('forbidden');
  const limiter = env.PDF_TIME_STAMP_RATE_LIMITER;
  if (await isCallerLimited(ctx, limiter, { name: 'revocation', id: owner, fetches: true }))
    return refuse('rate_limited');
  const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json') return refuse('not_a_request', 'type');
  const body = await bytesUpTo(request.body, PDF_REVOCATION_REQUEST_MAX_BYTES);
  if (!body) return refuse('not_a_request', 'size');
  let asked: { kind?: unknown; certificate?: unknown; issuer?: unknown };
  try {
    asked = JSON.parse(new TextDecoder().decode(body)) as typeof asked;
  } catch {
    return refuse('not_a_request', 'json');
  }
  const kind = asked?.kind;
  if (kind !== 'ocsp' && kind !== 'crl') return refuse('not_a_request', 'kind');
  const certificate = derOf(asked.certificate);
  const addresses = certificate ? revocationAddresses(certificate) : null;
  if (!certificate || !addresses) return refuse('not_a_request', 'certificate');
  const address = addresses[kind][0];
  if (!address) return refuse('no_revocation', kind);

  let target = address;
  if (kind === 'ocsp') {
    const issuer = derOf(asked.issuer);
    const ocsp = issuer ? await ocspRequestOf(certificate, issuer) : null;
    if (!ocsp) return refuse('not_a_request', 'issuer');
    target = ocspAddress(address, ocsp);
  }
  const host = new URL(address).host;
  const started = Date.now();
  const got = await fetchPublicBytes(target, {
    timeoutMs: PDF_TIME_STAMP_TIMEOUT_MS,
    maxBytes: PDF_REVOCATION_REPLY_MAX_BYTES,
    maxRedirects: PDF_REVOCATION_MAX_REDIRECTS,
    sameHostRedirects: true,
    userAgent: REVOCATION_USER_AGENT,
    accept: REPLY_TYPE[kind],
  });
  if (!got.ok) return refuse('no_answer', got.reason);
  if (!looksDer(got.bytes)) return refuse('no_answer', 'not-der');
  console.info(
    `[revocation] fetched kind=${kind} host=${host} bytes=${got.bytes.byteLength} ms=${Date.now() - started}`,
  );
  return new Response(got.bytes, {
    status: 200,
    headers: { 'Content-Type': REPLY_TYPE[kind], 'Cache-Control': 'no-store' },
  });
}
