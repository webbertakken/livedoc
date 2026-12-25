// A sheet store's save status (docs/specs/029-sheets/sheet-store.md "Leaving the page", D579): Saving while a write is
// unsent, Saved once none is, Offline while one waits on no connection, Paused while changes are not taken, Failed while one waits on the server.
import type { OfficeSaveStatus } from '@/components/office/office-save-status';

/** Why an unsent write waits to be sent again: no connection, or the server (a timeout, a rate limit, a 5xx). */
export type SheetWriteWait = 'offline' | 'server';

export function sheetSaveStatus(state: {
  unsent: number;
  waiting: ReadonlySet<SheetWriteWait>;
  /** The server takes no changes for now (docs/specs/016-platform/written-rows.md "What a person reads"). */
  paused?: boolean;
}): Exclude<OfficeSaveStatus, 'this-browser'> {
  if (state.paused && state.unsent > 0) return 'paused';
  if (state.waiting.has('server')) return 'failed';
  if (state.waiting.has('offline')) return 'offline';
  return state.unsent > 0 ? 'saving' : 'saved';
}
