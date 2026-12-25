// What the worker asks of a room that is answered with a Response: a document's own api, its drawn images, its forms.
// They go by `fetch`, never as a call: a call that returns a Response lasts until the visitor has read it to its end,
// and keeps the room awake and on the bill for as long as he takes, where the runtime delivers what `fetch` answered by
// itself (docs/specs/016-platform/written-rows.md "Time awake"). What a call takes beside the request rides in headers
// only the worker sets, as X-Verified-Role does.
import type { RouteIdentity } from './document-route';

const ROOM_DOORS = ['route', 'image', 'respondToForm'] as const;
export type RoomDoor = (typeof ROOM_DOORS)[number];

const DOOR_HEADER = 'X-Room-Door';
const IDENTITY_HEADER = 'X-Room-Identity';

/** Names the door and who asks at it, over whatever the visitor sent under these names; `null`: neither is there. */
export function nameDoor(
  headers: Headers,
  asked: { readonly door: RoomDoor; readonly identity: RouteIdentity } | null,
): void {
  headers.delete(DOOR_HEADER);
  headers.delete(IDENTITY_HEADER);
  if (!asked) return;
  headers.set(DOOR_HEADER, asked.door);
  // An email address may hold letters a header may not.
  headers.set(IDENTITY_HEADER, encodeURIComponent(JSON.stringify(asked.identity)));
}

export type AskedAtDoor = {
  readonly door: RoomDoor;
  readonly identity: RouteIdentity;
  /** The visitor's request, without what the worker added. */
  readonly request: Request;
};

/** What a request to the room asks at one of its doors; null for every other request. Throws without who asks. */
export function askedAtDoor(request: Request): AskedAtDoor | null {
  const named = request.headers.get(DOOR_HEADER);
  if (named === null) return null;
  const door = ROOM_DOORS.find((known) => known === named);
  if (!door) throw new Error(`no room door ${named}`);
  const written = request.headers.get(IDENTITY_HEADER);
  if (!written) throw new Error(`nobody named at the room door ${door}`);
  const plain = new Request(request);
  nameDoor(plain.headers, null);
  const identity = JSON.parse(decodeURIComponent(written)) as RouteIdentity;
  return { door, identity, request: plain };
}
