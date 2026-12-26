// A locked tab on an office surface (docs/specs/006-document/locked-tabs.md "In the editor"): the mode a person who
// could otherwise change it is held in, and what they are told.
import { lucideLock } from '@livedoc/icons/lucide';
import type { OfficeModeInfo } from './office-mode';

/** The tab is locked for this session, which its level alone would let change it; how to unlock it, where it may. */
export type OfficeLock = { readonly unlock: (() => void) | null };

export type LockedMode = 'locked';

export const LOCKED_MODE: OfficeModeInfo<LockedMode> = {
  mode: 'locked',
  label: 'Locked',
  description: 'Nothing here changes until the tab is unlocked. Comments still work.',
  icon: lucideLock,
  level: 'participate',
  // Comment is a Participant's item; everything else they or an Editor would change is not drawn.
  drawnAt: 'participate',
  status: 'built',
};

/** Said as a lock reaches somebody who had the tab open, and to whoever could change it then. */
export const LOCK_ARRIVED_NOTICE =
  'This tab is locked now. Nothing on it changes until it is unlocked.';

/** Said when the last changes came after the lock: they are kept here and sent on unlock (live-tab-room-binding.ts). */
export const LOCK_REFUSED_NOTICE =
  'This tab was locked before your last changes arrived. They are kept in this browser and go out once it is unlocked.';
