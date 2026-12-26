// The CLI's listening socket on a document's room (docs/specs/015-api/cli.md, CLI32):
// a one-time ticket over REST, then a socket that never sends a frame, so it is no session in anyone's roster.
// A dropped socket reconnects with a fresh ticket, backing off from ROOM_RECONNECT_MIN_MS doubling to
// ROOM_RECONNECT_MAX_MS; a document moved to the Trash ends the stream, and a full room is waited out at the
// longest backoff (docs/specs/015-api/api.md "A room holds at most 100 connections").

import { ApiError, type ApiClient } from '@livedoc/api-client';
import { DOCUMENT_TRASHED_CLOSE, ROOM_FULL_CLOSE } from '@livedoc/api-schema';
import type { CliIo, RoomSocket } from '../io';

export const ROOM_RECONNECT_MIN_MS = 1_000;
export const ROOM_RECONNECT_MAX_MS = 30_000;
const NORMAL_CLOSE = 1000;
// Said once per spell of being turned away from a full room.
export const ROOM_FULL_LINE = 'This room is full; waiting for a place…';
// After a full room, how long an opened socket must stay open to count as rejoined.
export const ROOM_FULL_SETTLE_MS = 1_000;

export type RoomStreamEnd = 'stopped' | 'trashed';

export type RoomStream = {
  // Closes the socket with 1000 and ends the stream as stopped.
  stop(): void;
  ended: Promise<RoomStreamEnd>;
};

type Deps = {
  io: CliIo;
  api: ApiClient;
  // The api base the token talks to, e.g. https://docs.nu/api.
  apiBase: string;
  documentId: string;
  log: (line: string) => void;
  // A line for the person running the command (stderr).
  notice: (line: string) => void;
  // Each op the room relays, in order.
  onOp: (op: unknown) => void;
  // After a reconnect: what the caller says about the gap.
  onReconnected: () => void;
};

const socketUrl = (apiBase: string, documentId: string, ticket: string) =>
  `${apiBase.replace(/^http/, 'ws')}/documents/${encodeURIComponent(documentId)}/ws?t=${encodeURIComponent(ticket)}`;

// A refusal of the ticket is final (the document is gone, or the token may not read it); anything else is the
// network, and is retried. A 429 is the host asking for patience, never a refusal.
const isFinal = (err: unknown) => err instanceof ApiError && err.status < 500 && err.status !== 429;

export function openRoomStream(deps: Deps): RoomStream {
  const { io, api, documentId, log } = deps;
  let socket: RoomSocket | null = null;
  let stopped = false;
  let backoff = ROOM_RECONNECT_MIN_MS;
  let reconnecting = false;
  let roomFull = false;
  // The pending "stayed open" check of a socket that opened after a full room (see ROOM_FULL_SETTLE_MS).
  let cancelSettle: (() => void) | null = null;
  let cancelRetry: (() => void) | null = null;
  let settle!: (end: RoomStreamEnd) => void;
  let fail!: (err: unknown) => void;
  const ended = new Promise<RoomStreamEnd>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });

  const retry = () => {
    if (!roomFull) deps.notice('reconnecting…');
    reconnecting = true;
    log(`room reconnect in ${backoff} ms`);
    cancelRetry = io.timer(backoff, () => {
      cancelRetry = null;
      void connect();
    });
    backoff = Math.min(backoff * 2, ROOM_RECONNECT_MAX_MS);
  };

  const connect = async () => {
    let ticket: string;
    try {
      ({ ticket } = await api.json<{ ticket: string }>(
        `/documents/${encodeURIComponent(documentId)}/room-ticket`,
        { method: 'POST' },
      ));
    } catch (err) {
      log(`room ticket failed ${String(err)}`);
      if (stopped) return;
      if (isFinal(err)) return fail(err);
      return retry();
    }
    if (stopped) return;
    const ws = io.openSocket(socketUrl(deps.apiBase, documentId, ticket));
    socket = ws;
    // After a full room, a socket that opens may be closed again at once: it counts as rejoined only once it
    // has stayed open ROOM_FULL_SETTLE_MS, so a stream waiting outside the room never hears "reconnected" each try.
    ws.onOpen(() => {
      log('room open');
      const rejoined = () => {
        cancelSettle = null;
        backoff = ROOM_RECONNECT_MIN_MS;
        roomFull = false;
        if (reconnecting) deps.onReconnected();
        reconnecting = false;
      };
      if (roomFull) cancelSettle = io.timer(ROOM_FULL_SETTLE_MS, rejoined);
      else rejoined();
    });
    // The room asks a stream to show its access again (docs/specs/015-api/api.md "An admission has an end"). Unanswered
    // or refused, the room closes the socket, and the reconnect's ticket says which it was.
    const renew = (ask: string) =>
      api
        .json(`/documents/${encodeURIComponent(documentId)}/room-ticket`, {
          method: 'POST',
          body: JSON.stringify({ renew: ask }),
        })
        .then(
          () => log('room access renewed'),
          (err: unknown) => log(`room access not renewed ${String(err)}`),
        );
    ws.onMessage((data) => {
      let frame: unknown;
      try {
        frame = JSON.parse(data);
      } catch {
        log('room frame not JSON');
        return;
      }
      if (typeof frame !== 'object' || frame === null || !('kind' in frame)) return;
      if (frame.kind === 'op' && 'op' in frame) deps.onOp(frame.op);
      if (frame.kind === 'renew' && 'ask' in frame && typeof frame.ask === 'string')
        void renew(frame.ask);
    });
    ws.onClose((code) => {
      log(`room closed ${code}`);
      socket = null;
      cancelSettle?.();
      cancelSettle = null;
      if (stopped) return;
      if (code === DOCUMENT_TRASHED_CLOSE) {
        stopped = true;
        return settle('trashed');
      }
      // A full room frees up when somebody leaves: try again at the longest backoff, saying so once.
      if (code === ROOM_FULL_CLOSE) {
        if (!roomFull) deps.notice(ROOM_FULL_LINE);
        roomFull = true;
        backoff = ROOM_RECONNECT_MAX_MS;
      }
      retry();
    });
  };

  void connect();
  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      cancelRetry?.();
      cancelSettle?.();
      socket?.close(NORMAL_CLOSE);
      settle('stopped');
    },
    ended,
  };
}
