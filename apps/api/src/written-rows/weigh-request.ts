// A request's body weighed before anything of it runs (docs/specs/016-platform/written-rows.md "Weighing").
import { MAX_BODY_BYTES } from '../limits';
import { ROWS_PER_CHANGE, WEIGHED_UNREAD_BYTES, weighJson, weighLength } from './weigh';

/** `request`: the one to go on with, as a long body is read here once and handed on. */
export type WeighedRequest = { readonly request: Request; readonly rows: number };

const ONE_TAB = /^\/api\/documents\/[^/]+\/tabs\/[^/]+\/?$/;

export async function weighRequest(request: Request): Promise<WeighedRequest> {
  // A tab is kept in one row, whatever is drawn on it.
  if (request.method === 'PUT' && ONE_TAB.test(new URL(request.url).pathname))
    return { request, rows: ROWS_PER_CHANGE };
  const type = request.headers.get('Content-Type') ?? '';
  // Bytes (a picture, a PDF, a live tab's update) are kept whole, in a row or a bucket.
  if (!request.body || (type !== '' && !/\b(json|text)\b/i.test(type)))
    return { request, rows: ROWS_PER_CHANGE };
  const length = Number(request.headers.get('Content-Length') ?? Number.NaN);
  if (length <= WEIGHED_UNREAD_BYTES) return { request, rows: weighLength(length) };
  // Over the cap it is refused by name, unread (routeApiRequest).
  if (length > MAX_BODY_BYTES) return { request, rows: ROWS_PER_CHANGE };
  const body = await request.arrayBuffer();
  return { request: new Request(request, { body }), rows: weighJson(new Uint8Array(body)) };
}
