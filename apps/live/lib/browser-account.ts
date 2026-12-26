// Whose browser this is (docs/specs/014-identity/what-a-browser-keeps.md "Whose browser it is"): the account whose
// data the browser keeps, or nobody's but its guest's. One mark in localStorage, so every tab of the browser reads
// the same answer the moment one of them signs out. It says whose the copies are and never authenticates anything.
import { isAccountIdShape } from '@livedoc/api-schema';
import { readLocalStorageSafe, writeLocalStorageSafe } from './local-storage-safe';

export const BROWSER_ACCOUNT_KEY = 'livedoc:v2:browser-account';
const GUEST = 'guest';

// The account of a page whose browser refuses storage: nothing is kept there, and its settings still go up.
let unstored: string | null = null;

/** The account this browser keeps data of; null when it is a guest's. */
export function browserAccount(): string | null {
  const mark = readLocalStorageSafe(BROWSER_ACCOUNT_KEY);
  return mark === null ? unstored : mark === GUEST ? null : mark;
}

/** Whether the browser has noted whose it is; one that never has may hold anybody's data. */
export function browserIsMarked(): boolean {
  return readLocalStorageSafe(BROWSER_ACCOUNT_KEY) !== null;
}

/** Note the account this browser is now; null for its guest. */
export function markBrowserAccount(account: string | null): void {
  const mark = account ?? GUEST;
  writeLocalStorageSafe(BROWSER_ACCOUNT_KEY, mark);
  unstored = readLocalStorageSafe(BROWSER_ACCOUNT_KEY) === mark ? null : account;
}

/** Whether what `ownerId` has here may be kept: it is this browser's account, or its guest when there is none. */
export function keptForThisBrowser(ownerId: string): boolean {
  const account = browserAccount();
  return account === null ? !isAccountIdShape(ownerId) : ownerId === account;
}

/** Whether `ownerId` is an account this browser no longer is: a page still open from before it left. */
export function accountHasLeft(ownerId: string): boolean {
  return isAccountIdShape(ownerId) && ownerId !== browserAccount();
}
