// The keys under which this browser keeps something of an account, and what becomes of each when the account leaves it
// (docs/specs/014-identity/what-a-browser-keeps.md, which says why). The modules that keep them take their keys from
// here; forget-account.ts forgets them. Settings, the recent documents' pictures, the kept files and unsent changes to
// documents are more than a key, and forgotten there by their own modules. account-keepings.test.ts fails on a stored
// key that nobody has decided about. A leaf, for every page's first load carries it.
import { RECENT_DIAGRAMS_KEY } from '@livedoc/api-schema';

export const SHARE_GRANT_CACHE_PREFIX = 'livedoc:share-grant:';
// Where browsers kept the password itself before grants: removed on sight, so no copy outlives the change.
export const LEGACY_SHARE_PASSWORD_PREFIX = 'livedoc:share-password:';
export const PDF_REMEMBERED_ENTRIES_PREFIX = 'livedoc:v2:pdf-form-entries:';
export const DEFAULT_FOLDER_NAMES_PREFIX = 'livedoc:v2:default-folder-names:';
// Pages cut or copied out of a PDF document: its name and the share code it was opened by.
export const PDF_PAGES_HELD_KEY = 'livedoc:v2:pdf-pages-held';
export const EXPLORER_RETURN_KEY = 'livedoc:explorer-return';
export const DELETE_UNDO_HANDOFF_KEY = 'livedoc:deleted-document';
// Which of a running poll's unsigned answers was given here.
export const POLL_OWN_ANSWER_KEY = 'livedoc:poll-own-answer';
// What was picked on an estimate card before its reveal.
export const OWN_PICKS_KEY = 'livedoc:own-picks';
export const RECENT_ERRORS_STORAGE_KEY = 'livedoc:bug-report:recent-errors';
export const BUG_REPORT_DRAFT_KEY = 'livedoc:v2:bug-report-draft';
export const BUG_REPORT_DRAFT_SCREENSHOT_KEY = 'livedoc:v2:bug-report-draft-screenshot';
export const DRIVE_SEEN_PREFIX = 'livedoc:v2:drive-seen:';

/** Gone when the account leaves, however it leaves. */
export const FORGOTTEN_KEYS: readonly string[] = [RECENT_DIAGRAMS_KEY, PDF_PAGES_HELD_KEY];
export const FORGOTTEN_PREFIXES: readonly string[] = [
  SHARE_GRANT_CACHE_PREFIX,
  LEGACY_SHARE_PASSWORD_PREFIX,
];

/** One key a person, their id after the prefix: every account's go, and this browser's own guest's stays. */
export const FORGOTTEN_PER_PERSON_PREFIXES: readonly string[] = [
  PDF_REMEMBERED_ENTRIES_PREFIX,
  DEFAULT_FOLDER_NAMES_PREFIX,
];

/** The account whose memory a browser tab holds (sessionStorage); none for a guest's. */
export const TAB_ACCOUNT_KEY = 'livedoc:v2:tab-account';

/** Kept by the browser tab itself (sessionStorage): gone as the others are, in every tab as it learns of it. */
export const FORGOTTEN_TAB_KEYS: readonly string[] = [
  TAB_ACCOUNT_KEY,
  EXPLORER_RETURN_KEY,
  DELETE_UNDO_HANDOFF_KEY,
  POLL_OWN_ANSWER_KEY,
  OWN_PICKS_KEY,
  RECENT_ERRORS_STORAGE_KEY,
];

/** Kept under the account's id for its return, and gone only when the account is deleted. */
export const keptForReturn = (account: string): readonly string[] => [
  `${BUG_REPORT_DRAFT_KEY}:${account}`,
  `${BUG_REPORT_DRAFT_SCREENSHOT_KEY}:${account}`,
  `${DRIVE_SEEN_PREFIX}${account}`,
];
