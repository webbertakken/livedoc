// The repository link's constants (docs/specs/027-repositories/repository-link.md "Constants and
// configuration"). `WAIT_SETTLE_MS` is `wait --for change`'s, reused by `sync --watch` (commands/wait.ts).

export const LINK_FILE_NAME = 'livedoc.toml';
export const MIRROR_DEFAULT_LEVEL = 'index';
export const MIRROR_DEFAULT_DIR = 'diagrams';
export const INDEX_FILE_NAME = 'INDEX.md';
// As read-copy keys (CLI76), RL8.
export const LINK_ID_HEX = 16;
// RL3.
export const LINK_ID_MAX = 128;
export const SYNC_LOCK_WAIT_MS = 30_000;
// RL18.
export const SYNC_LOCK_POLL_MS = 250;
export const SYNC_LOCAL_SETTLE_MS = 1_500;
// RL21.
export const SYNC_WATCH_COVERAGE_MS = 60_000;
// As EXPORT_CONCURRENCY (CLI29).
export const SYNC_CONCURRENCY = 2;
// As LIST_DEFAULT_LIMIT (CLI19), RL38.
export const PICKER_PAGE = 20;
export const SYNC_REPORTS_KEPT = 20;
// Native files' sync records, beside the link file (docs/specs/027-repositories/native-files.md "The sync record").
export const SYNC_RECORDS_DIR = '.livedoc';
// Over ten times a record's size: a bound on what a repository can make a sync read.
export const SYNC_RECORD_MAX_BYTES = 4_096;
// `[text-documents] form` and `[spreadsheets] form` (native-files.md "A text document's form", "A spreadsheet's
// form"): flat writes ODF's flat file (`.fodt`, `.fods`), package its zip (`.odt`, `.ods`).
export const NATIVE_FORMS = ['flat', 'package'] as const;
export const NATIVE_DEFAULT_FORM = 'flat';
// Git LFS's own bound on a pointer file (native-files.md "Adopting files": LFS pointers are ignored).
export const LFS_POINTER_MAX_BYTES = 1_024;
export const LFS_POINTER_START = 'version https://git-lfs.github.com/spec/';
// The bases a text document file merges from, per tab (repository-link.md "Limits"; native-files.md "A text document").
export const SYNC_BASES_KEPT = 5;
// How long a pre-commit hook's sync may read LiveDoc before it acts on nothing (repository-link.md "Limits").
export const SYNC_HOOK_BUDGET_MS = 5_000;
// What a sync does with git after writing (native-files.md "Git", `[git] commit`); none by default.
export const GIT_COMMIT_MODES = ['none', 'commit', 'push'] as const;
// How alike a missing native file and a file found must be to be one move (native-files.md "Limits"): git's own
// rename threshold, so the sync and `git log --follow` agree on what a rename is. Safe range 0.3 to 0.9.
export const SYNC_RENAME_SIMILARITY = 0.5;
