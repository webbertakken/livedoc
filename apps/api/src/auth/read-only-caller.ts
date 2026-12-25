// The callers that may only read, and what they are told in place of a share code (docs/specs/015-api/
// public-api-and-tokens.md §3.4 "A caller that may only read is told no share code"). A share code is a credential whoever holds it can use, with no token at
// all, so one that opens editing would lift a reader to an editor. A visit handle names the person's own recorded
// visit to a document: sent back where a share code goes, it opens what that visit's live link opens, for the verified
// account whose visit it is and for nobody else.

import { isKeyId } from '@livedoc/api-schema';
import { visitedLinkCode } from '../db';
import type { RouteContext } from '../routes/context';
import type { Env } from '../types';

type Caller = Pick<RouteContext, 'token' | 'workbench'>;

/** A read-only API token, or a workbench session at level `view`. */
export function mayOnlyRead(ctx: Caller): boolean {
  return ctx.token?.readOnly === true || ctx.workbench?.level === 'view';
}

/** `GET /api/documents/:id/share`: the list of every share code of a document, refused whole to such a caller. */
export const isShareLinkList = (segments: readonly string[]): boolean =>
  segments.length === 4 && segments[1] === 'documents' && segments[3] === 'share';

// A share code is letters and digits only (db/share.ts), so no code is ever read as a handle.
const VISIT_HANDLE_PREFIX = 'visit_';

export const visitHandle = (documentId: string): string => `${VISIT_HANDLE_PREFIX}${documentId}`;

function visitedDocumentOf(code: string | null | undefined): string | null {
  if (!code?.startsWith(VISIT_HANDLE_PREFIX)) return null;
  const documentId = code.slice(VISIT_HANDLE_PREFIX.length);
  return isKeyId(documentId) ? documentId : null;
}

/** The person's own or their team's documents as the caller may be told them: they open without a code, so a caller
 *  that may only read is told none. */
export function withoutShareCodes<T extends { shareCode: string | null }>(
  ctx: Caller,
  documents: T[],
): T[] {
  return mayOnlyRead(ctx) ? documents.map((d) => ({ ...d, shareCode: null })) : documents;
}

/** Places reached through a share link, each code as the caller may be told it. */
export function withVisitHandles<T extends { shareCode: string | null }>(
  ctx: Caller,
  places: T[],
  documentIdOf: (place: T) => string,
): T[] {
  if (!mayOnlyRead(ctx)) return places;
  return places.map((place) =>
    place.shareCode === null ? place : { ...place, shareCode: visitHandle(documentIdOf(place)) },
  );
}

/** The request with a visit handle, in its `X-Share-Code` or as `/api/share/<handle>`, replaced by the code of the
 *  visit's live link. A handle that opens nothing for this account stays as it is, and reads as an unknown code. */
export async function withVisitOpened(
  env: Env,
  request: Request,
  accountId: string | null,
): Promise<Request> {
  if (!accountId) return request;
  const url = new URL(request.url);
  const [, api, resource, inPath, ...rest] = url.pathname.split('/');
  const pathDocument = api === 'api' && resource === 'share' ? visitedDocumentOf(inPath) : null;
  const headerDocument = visitedDocumentOf(request.headers.get('X-Share-Code'));
  if (!pathDocument && !headerDocument) return request;

  const codeOf = async (documentId: string | null) => {
    if (!documentId) return null;
    const code = await visitedLinkCode(env, accountId, documentId);
    console.info('[visit-handle]', code ? 'opened' : 'opens nothing', { documentId });
    return code;
  };
  const pathCode = await codeOf(pathDocument);
  const headerCode = await codeOf(headerDocument);

  const headers = new Headers(request.headers);
  if (headerCode) headers.set('X-Share-Code', headerCode);
  if (pathCode) url.pathname = ['', api, resource, pathCode, ...rest].join('/');
  return new Request(new Request(url, request), { headers });
}
