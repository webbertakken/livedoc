// A spreadsheet's history (docs/specs/029-sheets/sheet-store.md "History"), the api's and the editor's.

const MINUTE_MS = 60 * 1000;
const MIB = 1024 * 1024;

/** An automatic version ends a window this long after its first write: the text document's (D546). Safe: 5-120 min. */
export const SHEET_VERSION_EVERY_MS = 30 * MINUTE_MS;
/** ...or after this many writes in it: the text document's (D546). Safe: 100-10,000. */
export const SHEET_VERSION_EVERY_WRITES = 1000;
/** Every automatic version is kept this long, then the newest of each UTC day: the text document's (D546). */
export const SHEET_VERSION_KEEP_ALL_DAYS = 30;
/** The most automatic versions a spreadsheet keeps: the text document's (D546). */
export const SHEET_AUTO_VERSIONS_MAX = 1000;
/** A spreadsheet's history at most: an eighth of its 1 GiB of stored cells (D547). Safe: 16-512 MiB. */
export const SHEET_HISTORY_MAX_BYTES = 128 * MIB;
/** One write's records at most; past it the history before it is cut (D548). Safe: 1-64 MiB. */
export const SHEET_HISTORY_WRITE_MAX_BYTES = 16 * MIB;
/** What one changed cell adds to the history, with its index: measured in a Durable Object's SQLite (D545). */
export const SHEET_HISTORY_CELL_BYTES = 79;
/** A version's name at most, in characters (D554). */
export const SHEET_VERSION_NAME_MAX_CHARS = 100;
/** Named versions at most, as Google's (D554). */
export const SHEET_NAMED_VERSIONS_MAX = 40;
/** A cell's edit history at most, in steps (D557). */
export const SHEET_EDIT_HISTORY_MAX_STEPS = 100;
/** The changed cells a version's read names at most, for Show changes (D559). Safe: 1,000-200,000. */
export const SHEET_VERSION_CHANGES_MAX = 50_000;
