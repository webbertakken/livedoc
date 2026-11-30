// A sheet store's save status (docs/specs/029-sheets/sheet-store.md "Leaving the page", D579): Saving while a write is
// unsent, Saved once none is, Offline while one waits on no connection, Failed while one waits on the server.
import type { OfficeSaveStatus } from '@/components/office/office-save-status';

/** Why an unsent write waits to be sent again: no connection, or the server (a timeout, a rate limit, a 5xx). */
export type SheetWriteWait = 'offline' | 'server';

export function sheetSaveStatus(state: {
  unsent: number;
  waiting: ReadonlySet<SheetWriteWait>;
}): Exclude<OfficeSaveStatus, 'this-browser'> {
  if (state.waiting.has('server')) return 'failed';
  if (state.waiting.has('offline')) return 'offline';
  return state.unsent > 0 ? 'saving' : 'saved';
}
