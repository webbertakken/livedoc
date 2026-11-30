// A spreadsheet's history on the wire (docs/specs/029-sheets/sheet-store.md "The history's api"): its versions, one
// version as what the browser lays over the workbook it holds, the bodies that name or restore one, and a cell's
// edit history. Who wrote is said as a text document's is (VersionEditorDto).
import type { SheetDto } from './sheets';
import type { VersionEditorDto } from './text-document-versions';

export type SheetVersionDto = {
  id: string;
  kind: 'automatic' | 'named';
  name: string | null;
  takenAt: number;
  /** The namer or restorer; null for an automatic version. */
  takenBy: VersionEditorDto | null;
  /** The version a restore brought back, for one taken after a restore. */
  restoredFrom: string | null;
  editors: VersionEditorDto[];
};

/** When, and why, the history was last trimmed: its cap, or a write too large to keep. */
export type SheetHistoryTrimDto = { at: number; why: 'cap' | 'write_too_large' };

export type SheetVersionListDto = {
  versions: SheetVersionDto[];
  trimmed: SheetHistoryTrimDto | null;
};

/** A name or a version of now: the version as it now stands. */
export type SheetVersionWriteDto = { version: SheetVersionDto };

/** A restore: the version of the result, and the one taken just before it (what Undo restores, D550). */
export type SheetVersionRestoreDto = { version: SheetVersionDto; before: SheetVersionDto };

/** The body that names a version or the current one; an empty name removes a version's name. */
export type SheetVersionNameBody = { name: string };

/** A cell as it was: its input (as stored), its format and note; null where it was empty. */
export type SheetVersionCellDto = {
  r: string;
  c: string;
  was: { input: string | null; format: string | null; note: string | null } | null;
};

/** One sheet of a version, where it differs from the sheet now. */
export type SheetVersionSheetDto = {
  /** Its rev now: a browser holding another reads the sheet again first. */
  rev: number;
  /** The sheet did not exist at the version. */
  absent?: true;
  /** It was deleted for good since, and cannot be shown. */
  gone?: true;
  /** Deleted since but still stored: the sheet as stored, which the delta is laid over, as the browser holds it not. */
  stored?: SheetDto;
  title?: string;
  /** Its layout as it was (JSON, without its order). */
  layout?: string;
  /** Its row and column order as it was, each whole, where it changed since. */
  rows?: string[];
  cols?: string[];
  cells: SheetVersionCellDto[];
};

/** A cell the version changed since the one before it, and the last to change it. */
export type SheetVersionChangeDto = {
  sheetId: string;
  r: string;
  c: string;
  editor: VersionEditorDto;
};

export type SheetVersionReadDto = {
  version: SheetVersionDto;
  /** Its sheets in tab order. */
  shape: { id: string; tabId: string; title: string }[];
  sheets: Record<string, SheetVersionSheetDto>;
  /** The workbook's settings and named functions as they were (JSON), where they differ now. */
  workbook?: { settings: string; functions: string | null };
  changes: SheetVersionChangeDto[];
};

/** One step of a cell's edit history: what a write left in it, who and when. */
export type SheetCellHistoryStepDto = {
  /** When; null for an unrecorded writer, whose time is not kept. */
  at: number | null;
  editor: VersionEditorDto;
  /** What changed: its value (or formula), only its format, only its note, or it was cleared. */
  what: 'value' | 'format' | 'note' | 'cleared';
  /** The cell as the write left it; null when it left it empty. */
  cell: { input: string | null; format: string | null; note: string | null } | null;
};

export type SheetCellHistoryDto = {
  /** Newest first: the current value is the first. */
  steps: SheetCellHistoryStepDto[];
  /** Earlier edits were trimmed (or the history holds no write before the oldest step). */
  trimmed: boolean;
};

export type SheetVersionError =
  | 'version_name_too_long'
  | 'version_name_invalid'
  | 'named_versions_full'
  | 'version_not_found'
  | 'restore_protected'
  | 'version_gone';

/** A spreadsheet's versions changed (taken, named, restored): open Version history panels read the list again. No
 *  content: the panel reads it through the api, an Editor's alone. */
export type SheetVersionsRoomOp = { kind: 'sheet-versions' };

/** One person who edited a spreadsheet, by their last edit (settings.md "Activity Dashboard"). */
export type SheetActivityEditorDto = {
  key: string;
  name: string | null;
  color: string | null;
  lastEditedAt: number;
};

/** Who edited a spreadsheet, the most recent first, and when its kept history starts (null: kept whole). */
export type SheetActivityDto = {
  editors: SheetActivityEditorDto[];
  keptFrom: number | null;
};
