// The unsent Report a Bug form, kept in this browser (docs/specs/016-platform/bug-reports.md "The form", the draft):
// closing the form never wipes what was written or attached. The words and the screenshot are two keys, so typing
// never rewrites the picture. Everything read back is untrusted: it survives releases and may be edited by hand.
import {
  BUG_REPORT_LIMITS,
  parseBugReportScreenshot,
  type BugReportScreenshot,
} from '@livedoc/api-schema';
import { BUG_REPORT_DRAFT_KEY, BUG_REPORT_DRAFT_SCREENSHOT_KEY } from '../account-keepings';
import {
  readLocalStorageSafe,
  removeLocalStorageSafe,
  safeJson,
  storedRecord,
  writeLocalStorageSafe,
} from '../local-storage-safe';

export type BugReportDraftText = { title: string; details: string };
export type BugReportDraft = BugReportDraftText & { screenshot: BugReportScreenshot | null };
export type BugReportDrafts = {
  read: () => BugReportDraft;
  saveText: (text: BugReportDraftText) => void;
  /** False when the browser refused the picture (storage full or denied): the form keeps it for this opening only. */
  saveScreenshot: (screenshot: BugReportScreenshot | null) => boolean;
  clear: () => void;
};

const text = (value: unknown, limit: number) =>
  typeof value === 'string' ? value.slice(0, limit) : '';

function writePicture(key: string, picture: string): boolean {
  try {
    window.localStorage.setItem(key, picture);
    return true;
  } catch (error) {
    // A stale picture must not come back in place of the one the reporter now sees.
    removeLocalStorageSafe(key);
    console.warn('[bug-reports] draft.screenshot-unsaved', { error: String(error) });
    return false;
  }
}

/**
 * The unsent report of one person in this browser: an account's under its id, for a picture of a document is not the
 * next person's to see (docs/specs/014-identity/what-a-browser-keeps.md), or its guest's for null. What was written as a
 * guest is the account's once signed in.
 */
export function bugReportDrafts(account: string | null): BugReportDrafts {
  const own = account === null ? '' : `:${account}`;
  const wordsKey = BUG_REPORT_DRAFT_KEY + own;
  const pictureKey = BUG_REPORT_DRAFT_SCREENSHOT_KEY + own;

  const takeGuests = () => {
    if (account === null) return;
    const words = readLocalStorageSafe(BUG_REPORT_DRAFT_KEY);
    const picture = readLocalStorageSafe(BUG_REPORT_DRAFT_SCREENSHOT_KEY);
    if (words === null && picture === null) return;
    if (readLocalStorageSafe(wordsKey) !== null || readLocalStorageSafe(pictureKey) !== null)
      return;
    removeLocalStorageSafe(BUG_REPORT_DRAFT_KEY);
    removeLocalStorageSafe(BUG_REPORT_DRAFT_SCREENSHOT_KEY);
    if (words !== null) writeLocalStorageSafe(wordsKey, words);
    if (picture !== null) writePicture(pictureKey, picture);
  };

  return {
    read() {
      takeGuests();
      const words = storedRecord(readLocalStorageSafe(wordsKey) ?? '');
      const picture = readLocalStorageSafe(pictureKey);
      return {
        title: text(words?.title, BUG_REPORT_LIMITS.title),
        details: text(words?.details, BUG_REPORT_LIMITS.details),
        screenshot: picture === null ? null : parseBugReportScreenshot(safeJson(picture)),
      };
    },
    saveText({ title, details }) {
      if (!title && !details) removeLocalStorageSafe(wordsKey);
      else writeLocalStorageSafe(wordsKey, JSON.stringify({ title, details }));
    },
    saveScreenshot(screenshot) {
      if (screenshot) return writePicture(pictureKey, JSON.stringify(screenshot));
      removeLocalStorageSafe(pictureKey);
      return true;
    },
    clear() {
      removeLocalStorageSafe(wordsKey);
      removeLocalStorageSafe(pictureKey);
    },
  };
}
