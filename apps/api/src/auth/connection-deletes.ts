// What a connection may delete (docs/specs/015-api/public-api-and-tokens.md §3.4 "What a connection may delete"): the
// one list the front door holds an approved client to. A delete that is not named here is refused, so a new route
// stays closed to every connection until somebody adds it.

import { CONNECTION_CANNOT_DELETE, DOCUMENT_CONVERSION_HEADER } from '@livedoc/api-schema';
import { forbidden } from '../responses';

/**
 * A document into the Trash, what a document holds, a folder (what is in it moves up), and the connection's own key.
 * `*` is any one segment.
 */
const MAY_DELETE = [
  'documents/*',
  'documents/*/tabs/*',
  'documents/*/tabs/*/comments/*',
  'documents/*/tabs/*/form-link',
  'documents/*/tabs/*/presence',
  'documents/*/items/*',
  'documents/*/items/*/comments/*',
  'documents/*/sheets/*',
  'documents/*/workbook/link',
  'documents/*/workbook/sheets/*',
  'folders/*',
  'tokens/current',
].map((path) => path.split('/'));

const isListed = (path: readonly string[]): boolean =>
  MAY_DELETE.some(
    (listed) =>
      listed.length === path.length &&
      listed.every((part, i) => (part === '*' ? path[i] !== '' : part === path[i])),
  );

/**
 * Whether a delete ends a document instead of moving it to the Trash: a purge from the Trash, `permanent`, or taking it
 * offline, which keeps the only copy in the browser that asked. Any `permanent` but a plain "false" counts.
 */
function endsDocuments(request: Request, path: readonly string[], query: URLSearchParams): boolean {
  if (path[0] === 'trash') return true;
  return (
    path[0] === 'documents' &&
    path.length === 2 &&
    (query.getAll('permanent').some((value) => value !== 'false') ||
      request.headers.has(DOCUMENT_CONVERSION_HEADER))
  );
}

/**
 * The refusal of a delete that a connection may not make, or null. A connection's key is held to the list; a
 * workbench frame it opened keeps what its owner approved for the frame (docs/specs/013-workspace/workbench-embeds.md
 * "Never more than the token"), and neither ever ends a document.
 */
export function connectionDeleteRefusal(
  caller: { via: 'key' | 'frame'; tokenId: string },
  request: Request,
  url: URL,
): Response | null {
  if (request.method !== 'DELETE') return null;
  const path = url.pathname.split('/').slice(2);
  const refused =
    endsDocuments(request, path, url.searchParams) || (caller.via === 'key' && !isListed(path));
  if (!refused) return null;
  console.warn('[connection] delete refused', { ...caller, resource: path[0] });
  return forbidden(CONNECTION_CANNOT_DELETE);
}
