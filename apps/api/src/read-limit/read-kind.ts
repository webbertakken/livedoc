// Which count a read belongs to (docs/specs/016-platform/read-limit.md "Three counts").
import { API_TOKEN_PREFIX, WORKBENCH_SESSION_PREFIX } from '@livedoc/api-schema';
import { isWriteMethod } from '../request-method';

/** `picture`: a stored file, of which one page shows many. `token`: a script or a tool. `page`: everything else. */
export type ReadKind = 'page' | 'picture' | 'token';

// Stored bytes, answered as they lie. A picture that is drawn for the asker (a render, a share card) is not one.
const STORED_FILES = [
  /^\/api\/(?:images|files)\/[^/]+$/,
  /^\/api\/documents\/[^/]+\/(?:files\/[^/]+|thumbnail)$/,
  /^\/api\/documents\/[^/]+\/pdf-documents\/[^/]+\/thumbnail$/,
  /^\/api\/custom-stamps\/[^/]+\/picture$/,
  /^\/api\/pdf\/faces\/[^/]+$/,
];
const NOT_STORED_FILES = new Set(['/api/images/by-url', '/api/images/usage']);

/** The kind of read `request` is, or null for one that no count is kept of: a change, a preflight, another path. */
export function readKindOf(request: Request): ReadKind | null {
  if (request.method === 'OPTIONS' || isWriteMethod(request.method)) return null;
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/')) return null;
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (bearer.startsWith(API_TOKEN_PREFIX) || bearer.startsWith(WORKBENCH_SESSION_PREFIX))
    return 'token';
  if (NOT_STORED_FILES.has(pathname)) return 'page';
  return STORED_FILES.some((path) => path.test(pathname)) ? 'picture' : 'page';
}
