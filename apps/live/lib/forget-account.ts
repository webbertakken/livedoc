// An account leaving this browser (docs/specs/014-identity/what-a-browser-keeps.md): the one place that forgets what
// the browser kept of it, whether it signed out, was deleted, or its session is found to have ended elsewhere.
import { readSignedInHint } from '@livedoc/account-session';
import {
  FORGOTTEN_KEYS,
  FORGOTTEN_PER_PERSON_PREFIXES,
  FORGOTTEN_PREFIXES,
  FORGOTTEN_TAB_KEYS,
  TAB_ACCOUNT_KEY,
  keptForReturn,
} from './account-keepings';
import { forgetCloudBlobs } from './blob-store/forget-cloud-blobs';
import { browserAccount, browserIsMarked, markBrowserAccount } from './browser-account';
import { debugLog } from './debug-log';
import { getGuestSelfId } from './local-identity';
import { removeLocalStorageSafe } from './local-storage-safe';
import { forgetRecentDiagrams } from './recent-diagrams-snapshot';
import { dropUnclaimedIdentity, forgetUserPreferences } from './user-preferences';

export type Forgotten = {
  /** Settings the server had not confirmed went with the rest. */
  settingsLost: boolean;
  /** Settles once the pictures and files are gone too; the keys are gone at once. Never rejects. */
  done: Promise<void>;
};

const NOTHING: Forgotten = { settingsLost: false, done: Promise.resolve() };

/** Forget what this browser kept of the account that is leaving it, and be its guest's from here on. */
export function forgetAccount(account: string | null, how: { deleted: boolean }): Forgotten {
  // First: from here on a page still open from before writes nothing back.
  markBrowserAccount(null);
  const settingsLost = forgetUserPreferences();
  for (const key of FORGOTTEN_KEYS) removeLocalStorageSafe(key);
  const guest = getGuestSelfId();
  const guestsOwn = new Set(FORGOTTEN_PER_PERSON_PREFIXES.map((prefix) => `${prefix}${guest}`));
  removeKeysUnder([...FORGOTTEN_PREFIXES, ...FORGOTTEN_PER_PERSON_PREFIXES], guestsOwn);
  if (how.deleted && account !== null) keptForReturn(account).forEach(removeLocalStorageSafe);
  forgetInThisTab();
  debugLog(`[account] forgotten deleted=${how.deleted} settings-lost=${settingsLost}`);
  const work = [forgetRecentDiagrams(), forgetCloudBlobs()];
  if (how.deleted && account !== null) work.push(forgetUnsentChanges(account));
  return { settingsLost, done: Promise.all(work).then(() => undefined) };
}

/**
 * Whose browser this is, as a session read answered it: `account`, or null for nobody. An account that is no longer
 * the answer has left, and is forgotten. Called before the signed-in hint is written, and never for a session that
 * could not be read.
 */
export function settleBrowserAccount(account: string | null): Forgotten {
  settleThisTab(account);
  const before = browserAccount();
  if (before === account && (browserIsMarked() || account !== null)) return NOTHING;
  // A browser from before the mark: the hint says an account was signed in here, not which.
  const unmarkedAccount = !browserIsMarked() && readSignedInHint() === true;
  const left = before !== null || (unmarkedAccount && account === null);
  const forgotten = left ? forgetAccount(before, { deleted: false }) : NOTHING;
  if (!browserIsMarked() && !unmarkedAccount) dropUnclaimedIdentity();
  markBrowserAccount(account);
  return forgotten;
}

function removeKeysUnder(prefixes: readonly string[], but: ReadonlySet<string>): void {
  try {
    Object.keys(window.localStorage)
      .filter((key) => prefixes.some((prefix) => key.startsWith(prefix)) && !but.has(key))
      .forEach(removeLocalStorageSafe);
  } catch {
    // The browser refuses storage, so it kept nothing.
  }
}

// A tab's own memory is out of the other tabs' reach, so each tab notes whose it is and forgets it for itself, also when
// the tab that signed out had forgotten the browser's before this one heard.
function settleThisTab(account: string | null): void {
  try {
    const before = window.sessionStorage.getItem(TAB_ACCOUNT_KEY);
    if (before !== null && before !== account) forgetInThisTab();
    if (account !== null) window.sessionStorage.setItem(TAB_ACCOUNT_KEY, account);
  } catch {
    // As above.
  }
}

function forgetInThisTab(): void {
  try {
    for (const key of FORGOTTEN_TAB_KEYS) window.sessionStorage.removeItem(key);
  } catch {
    // As above.
  }
}

async function forgetUnsentChanges(account: string): Promise<void> {
  try {
    const { forgetLiveTabCopies } = await import('./live-tab/live-tab-copies');
    await forgetLiveTabCopies(account);
  } catch (error) {
    console.warn('[account] unsent-changes-unforgotten', String(error));
  }
}
