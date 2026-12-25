// A write that LiveDoc has no room for (docs/specs/016-platform/kept-bytes.md "What a person reads"): the worker's
// refusal, and the words for it, which the editor, the CLI and the MCP server all show as they are.

/** Which ceiling a write met: the person's own, their network's or everybody's for the day, or the database's. */
export const STORAGE_FULL_REASONS = ['yours', 'network', 'crowd', 'everyone'] as const;
export type StorageFullReason = (typeof STORAGE_FULL_REASONS)[number];

export const STORAGE_FULL_ERROR = 'storage_full';

const SAFE = 'What is open is still saved.';

/** What is full and what the person can do about it. `guest`: without an account. */
export function storageFullWords(reason: StorageFullReason, guest: boolean): string {
  if (reason === 'yours')
    return guest
      ? `Your storage is full. Delete documents, themes or shape libraries you no longer need, or sign in for more room. ${SAFE}`
      : `Your storage is full. Delete documents, themes or shape libraries you no longer need. ${SAFE}`;
  if (reason === 'network')
    return `A lot was added from your network today without signing in. Sign in to go on now, or try again tomorrow. ${SAFE}`;
  if (reason === 'crowd')
    return guest
      ? `LiveDoc takes no more from people without an account today. Sign in to go on now, or try again tomorrow. ${SAFE}`
      : `LiveDoc takes no more from new accounts today. Try again tomorrow. ${SAFE}`;
  return `LiveDoc is short of room and takes nothing large for now. We have been told. ${SAFE}`;
}

export type StorageFullBody = {
  readonly error: typeof STORAGE_FULL_ERROR;
  readonly reason: StorageFullReason;
  readonly message: string;
};
