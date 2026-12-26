// A full room's answer to one more connection (docs/specs/015-api/api.md "A room holds at most 100 connections"). A
// browser reads the close code alone, so somebody has to take the socket and close it. The worker does: a room that
// took it would stay awake, and be charged for, until the other side closes too, which nobody can make it do.
import { ROOM_FULL_CLOSE, ROOM_FULL_REASON } from '@livedoc/api-schema';

const ROOM_FULL_HEADER = 'X-Room-Full';

/** What the room answers: no socket. */
export const roomFullAnswer = (): Response =>
  new Response(ROOM_FULL_REASON, { status: 503, headers: { [ROOM_FULL_HEADER]: '1' } });

/** What the caller gets of a room's answer to his upgrade: a full room's becomes a socket that `close` closed. */
export function answerToUpgrade(answer: Response, close = closedSocket): Response {
  return answer.headers.has(ROOM_FULL_HEADER) ? close(ROOM_FULL_CLOSE, ROOM_FULL_REASON) : answer;
}

function closedSocket(code: number, reason: string): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}
