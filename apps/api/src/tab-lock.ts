// The api's one answer to a change of a locked tab (docs/specs/006-document/locked-tabs.md): what a changeset is
// refused with, said by every other door too.
import { tabLocked } from '@livedoc/edit-operations';
import { engineRefusal } from './changesets/request';
import { json } from './responses';

export type LockedWhere = { documentId: string; tabId: string };

/** What a locked tab's refusal says to a person or an agent. */
export const TAB_LOCKED_MESSAGE = 'the tab is locked; unlock it in the editor';

export function tabLockedRefusal(where: LockedWhere, what: string) {
  console.info('[tabs] tab.locked.refused', { ...where, what });
  const { status, body } = engineRefusal([tabLocked()]);
  return { status, body: { ...body, message: TAB_LOCKED_MESSAGE } };
}

export function tabLockedResponse(where: LockedWhere, what: string): Response {
  const { status, body } = tabLockedRefusal(where, what);
  return json(body, { status });
}
