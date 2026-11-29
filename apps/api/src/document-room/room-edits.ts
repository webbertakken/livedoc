// A room's own record of the writes made to it from outside (docs/specs/029-sheets/migration.md "Quiet rooms only",
// D538): how many, and when the last one landed. The room's drain and upkeep write nothing here. A Sheets migration
// run reads it to run only a quiet room, and again just before it writes, to land only on what it planned from.

/** Where the room keeps its record, in its key-value storage beside its other bookkeeping. */
export const ROOM_EDITS_KEY = 'room-edits';

/** The writes from outside: how many since the record began, and when the last one landed (null: none yet). */
export type RoomEdits = { readonly count: number; readonly at: number | null };

const NONE: RoomEdits = { count: 0, at: null };

type Kv = Pick<SyncKvStorage, 'get' | 'put'>;

/** The room's record as it stands. */
export function readRoomEdits(kv: Kv | undefined): RoomEdits {
  const stored = kv?.get(ROOM_EDITS_KEY) as Partial<RoomEdits> | undefined;
  return typeof stored?.count === 'number'
    ? { count: stored.count, at: typeof stored.at === 'number' ? stored.at : null }
    : NONE;
}

/** One more write from outside, landed at `now`. */
export function noteRoomEdit(kv: Kv, now: number): void {
  kv.put(ROOM_EDITS_KEY, { count: readRoomEdits(kv).count + 1, at: now });
}
