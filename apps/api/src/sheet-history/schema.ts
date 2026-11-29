// A spreadsheet's history (docs/specs/029-sheets/sheet-store.md "History"): a log, in its room, of what each write
// replaced, and versions as marks in it. Triggers on the stored rows write the log, so every writer is recorded
// whatever its route (D544); a write's batch stamps the room's current write first (stamp.ts), and a writer that
// stamps none is recorded as unrecorded. Only a spreadsheet keeps one: its stamp row is made with its workbook row,
// and every trigger asks for it (a Plan Sheet logs nothing, D543).
//
//   sheet_history_stamp    the current write: its seq, the window (the newest mark), its writer; recording, bytes
//   sheet_history_writes   one row a stamped write: who and when
//   sheet_history_cells    one row per cell per write: the cell as it was before it (existed 0: it was empty)
//   sheet_history_sheets   a sheet's title and layout as at a window (first write after the window wins)
//   sheet_history_axes     a sheet's order chunks as at a window
//   sheet_history_workbook the workbook's settings and named functions as at a window
//   sheet_versions         the marks: kind, name, who, restored from, editors, the workbook's shape
//   sheet_history_trim     when, and why, the history was last trimmed (cap, write_too_large)

// Whether the document's history records now: a spreadsheet's, not paused by the sweep or the migration.
const recording = (doc: string) =>
  `EXISTS (SELECT 1 FROM sheet_history_stamp s WHERE s.document_id = ${doc} AND s.recording = 1)`;

// As SHEET_HISTORY_STEP first shipped: a sheet made since the window logged no cell made in it. Kept so a room
// migrates through the steps as they were; SHEET_HISTORY_MADE_STEP narrows it to the write that made the sheet.
const madeInWindow = (doc: string, sheet: string) =>
  `EXISTS (SELECT 1 FROM sheet_history_sheets h JOIN sheet_history_stamp s
            ON s.document_id = h.document_id AND s.window = h.window
           WHERE h.document_id = ${doc} AND h.sheet_id = ${sheet} AND h.existed = 0)`;

// A cell's first record in a write is what the write replaced; a second change of it in the same write adds none.
// A sheet's making logs none of its cells: no version before it has the sheet, so a seed, a file's open or a Copy To
// costs nothing. A cell made by any later write is that write's, so its edit history starts with it (D562).
const madeInThisWrite = (doc: string, sheet: string) =>
  `EXISTS (SELECT 1 FROM sheet_history_sheets h JOIN sheet_history_stamp s
            ON s.document_id = h.document_id AND s.window = h.window AND s.seq = h.seq
           WHERE h.document_id = ${doc} AND h.sheet_id = ${sheet} AND h.existed = 0)`;

const firstInWrite = (ref: 'OLD' | 'NEW') =>
  `NOT EXISTS (SELECT 1 FROM sheet_history_cells h JOIN sheet_history_stamp s
                ON s.document_id = h.document_id AND s.seq = h.seq
               WHERE h.document_id = ${ref}.document_id AND h.sheet_id = ${ref}.sheet_id
                 AND h.row_id = ${ref}.row_id AND h.col_id = ${ref}.col_id)`;

const cellRow = (ref: 'OLD' | 'NEW', existed: 0 | 1) =>
  existed
    ? `INSERT INTO sheet_history_cells (document_id, seq, sheet_id, row_id, col_id, existed, input, format, style_id, note)
       SELECT ${ref}.document_id, seq, ${ref}.sheet_id, ${ref}.row_id, ${ref}.col_id, 1, ${ref}.input, ${ref}.format,
              ${ref}.style_id, ${ref}.note
         FROM sheet_history_stamp WHERE document_id = ${ref}.document_id;`
    : `INSERT INTO sheet_history_cells (document_id, seq, sheet_id, row_id, col_id, existed)
       SELECT ${ref}.document_id, seq, ${ref}.sheet_id, ${ref}.row_id, ${ref}.col_id, 0
         FROM sheet_history_stamp WHERE document_id = ${ref}.document_id;`;

// A window record is the first write's after the window: a later one adds none. Said as NOT EXISTS, never OR IGNORE,
// since an upsert firing the trigger overrides the trigger's own conflict clause.
const sheetRow = (ref: 'OLD' | 'NEW', existed: 0 | 1) =>
  `INSERT INTO sheet_history_sheets (document_id, window, sheet_id, existed, title, layout, seq)
   SELECT ${ref}.document_id, s.window, ${ref}.id, ${existed}, ${existed ? `${ref}.title` : 'NULL'},
          ${existed ? `${ref}.layout` : 'NULL'}, s.seq
     FROM sheet_history_stamp s WHERE s.document_id = ${ref}.document_id
      AND NOT EXISTS (SELECT 1 FROM sheet_history_sheets h WHERE h.document_id = s.document_id
                        AND h.window = s.window AND h.sheet_id = ${ref}.id);`;

const axisRow = (ref: 'OLD' | 'NEW', existed: 0 | 1) =>
  `INSERT INTO sheet_history_axes (document_id, window, sheet_id, axis, chunk, existed, ids, seq)
   SELECT ${ref}.document_id, s.window, ${ref}.sheet_id, ${ref}.axis, ${ref}.chunk, ${existed},
          ${existed ? `${ref}.ids` : 'NULL'}, s.seq
     FROM sheet_history_stamp s WHERE s.document_id = ${ref}.document_id
      AND NOT EXISTS (SELECT 1 FROM sheet_history_axes h WHERE h.document_id = s.document_id
                        AND h.window = s.window AND h.sheet_id = ${ref}.sheet_id AND h.axis = ${ref}.axis
                        AND h.chunk = ${ref}.chunk);`;

export const SHEET_HISTORY_STEP = `
CREATE TABLE IF NOT EXISTS sheet_history_stamp (
  document_id TEXT    PRIMARY KEY,
  seq         INTEGER NOT NULL DEFAULT 0,
  window      INTEGER NOT NULL DEFAULT 0,
  at          INTEGER NOT NULL DEFAULT 0,
  by_key      TEXT,
  by_name     TEXT,
  by_color    TEXT,
  recording   INTEGER NOT NULL DEFAULT 1,
  bytes       INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO sheet_history_stamp (document_id) SELECT document_id FROM workbook;
CREATE TRIGGER IF NOT EXISTS sheet_history_workbook_made AFTER INSERT ON workbook
BEGIN
  INSERT INTO sheet_history_stamp (document_id) SELECT NEW.document_id
   WHERE NOT EXISTS (SELECT 1 FROM sheet_history_stamp WHERE document_id = NEW.document_id);
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_workbook_gone AFTER DELETE ON workbook
BEGIN
  DELETE FROM sheet_history_stamp WHERE document_id = OLD.document_id;
  DELETE FROM sheet_history_writes WHERE document_id = OLD.document_id;
  DELETE FROM sheet_history_cells WHERE document_id = OLD.document_id;
  DELETE FROM sheet_history_sheets WHERE document_id = OLD.document_id;
  DELETE FROM sheet_history_axes WHERE document_id = OLD.document_id;
  DELETE FROM sheet_history_workbook WHERE document_id = OLD.document_id;
  DELETE FROM sheet_versions WHERE document_id = OLD.document_id;
  DELETE FROM sheet_history_trim WHERE document_id = OLD.document_id;
END;

CREATE TABLE IF NOT EXISTS sheet_history_writes (
  document_id TEXT    NOT NULL,
  seq         INTEGER NOT NULL,
  at          INTEGER NOT NULL,
  by_key      TEXT,
  by_name     TEXT,
  by_color    TEXT,
  PRIMARY KEY (document_id, seq)
);

CREATE TABLE IF NOT EXISTS sheet_history_cells (
  document_id TEXT    NOT NULL,
  seq         INTEGER NOT NULL,
  sheet_id    TEXT    NOT NULL,
  row_id      TEXT    NOT NULL,
  col_id      TEXT    NOT NULL,
  existed     INTEGER NOT NULL,
  input       TEXT,
  format      TEXT,
  style_id    TEXT,
  note        TEXT
);
CREATE INDEX IF NOT EXISTS sheet_history_cells_cell
  ON sheet_history_cells (document_id, sheet_id, row_id, col_id, seq);
CREATE INDEX IF NOT EXISTS sheet_history_cells_seq ON sheet_history_cells (document_id, seq);

CREATE TABLE IF NOT EXISTS sheet_history_sheets (
  document_id TEXT    NOT NULL,
  window      INTEGER NOT NULL,
  sheet_id    TEXT    NOT NULL,
  existed     INTEGER NOT NULL,
  title       TEXT,
  layout      TEXT,
  seq         INTEGER NOT NULL,
  PRIMARY KEY (document_id, window, sheet_id)
);

CREATE TABLE IF NOT EXISTS sheet_history_axes (
  document_id TEXT    NOT NULL,
  window      INTEGER NOT NULL,
  sheet_id    TEXT    NOT NULL,
  axis        TEXT    NOT NULL,
  chunk       INTEGER NOT NULL,
  existed     INTEGER NOT NULL,
  ids         TEXT,
  seq         INTEGER NOT NULL,
  PRIMARY KEY (document_id, window, sheet_id, axis, chunk)
);

CREATE TABLE IF NOT EXISTS sheet_history_workbook (
  document_id TEXT    NOT NULL,
  window      INTEGER NOT NULL,
  settings    TEXT    NOT NULL,
  functions   TEXT,
  seq         INTEGER NOT NULL,
  PRIMARY KEY (document_id, window)
);

CREATE TABLE IF NOT EXISTS sheet_versions (
  document_id    TEXT    NOT NULL,
  seq            INTEGER NOT NULL,
  id             TEXT    NOT NULL UNIQUE,
  kind           TEXT    NOT NULL CHECK (kind IN ('automatic', 'named')),
  name           TEXT,
  taken_at       INTEGER NOT NULL,
  taken_by_key   TEXT,
  taken_by_name  TEXT,
  taken_by_color TEXT,
  restored_from  TEXT,
  editors        TEXT    NOT NULL,
  shape          TEXT    NOT NULL,
  PRIMARY KEY (document_id, seq)
);

CREATE TABLE IF NOT EXISTS sheet_history_trim (
  document_id TEXT    PRIMARY KEY,
  at          INTEGER NOT NULL,
  why         TEXT    NOT NULL CHECK (why IN ('cap', 'write_too_large'))
);

CREATE TRIGGER IF NOT EXISTS sheet_history_cell_insert AFTER INSERT ON sheet_cells
WHEN ${recording('NEW.document_id')} AND NOT ${madeInWindow('NEW.document_id', 'NEW.sheet_id')}
 AND ${firstInWrite('NEW')}
BEGIN
  ${cellRow('NEW', 0)}
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_cell_update AFTER UPDATE ON sheet_cells
WHEN ${recording('NEW.document_id')} AND ${firstInWrite('OLD')}
 AND (OLD.input IS NOT NEW.input OR OLD.format IS NOT NEW.format OR OLD.style_id IS NOT NEW.style_id
      OR OLD.note IS NOT NEW.note)
BEGIN
  ${cellRow('OLD', 1)}
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_cell_delete AFTER DELETE ON sheet_cells
WHEN ${recording('OLD.document_id')} AND ${firstInWrite('OLD')}
BEGIN
  ${cellRow('OLD', 1)}
END;

CREATE TRIGGER IF NOT EXISTS sheet_history_sheet_insert AFTER INSERT ON sheets
WHEN ${recording('NEW.document_id')}
BEGIN
  ${sheetRow('NEW', 0)}
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_sheet_update AFTER UPDATE OF title, layout ON sheets
WHEN ${recording('NEW.document_id')} AND (OLD.title IS NOT NEW.title OR OLD.layout IS NOT NEW.layout)
BEGIN
  ${sheetRow('OLD', 1)}
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_sheet_delete AFTER DELETE ON sheets
WHEN ${recording('OLD.document_id')}
BEGIN
  ${sheetRow('OLD', 1)}
END;

CREATE TRIGGER IF NOT EXISTS sheet_history_axis_insert AFTER INSERT ON sheet_axes
WHEN ${recording('NEW.document_id')}
BEGIN
  ${axisRow('NEW', 0)}
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_axis_update AFTER UPDATE OF ids ON sheet_axes
WHEN ${recording('NEW.document_id')} AND OLD.ids IS NOT NEW.ids
BEGIN
  ${axisRow('OLD', 1)}
END;
CREATE TRIGGER IF NOT EXISTS sheet_history_axis_delete AFTER DELETE ON sheet_axes
WHEN ${recording('OLD.document_id')}
BEGIN
  ${axisRow('OLD', 1)}
END;

CREATE TRIGGER IF NOT EXISTS sheet_history_workbook_update AFTER UPDATE OF settings, functions ON workbook
WHEN ${recording('NEW.document_id')}
 AND (OLD.settings IS NOT NEW.settings OR OLD.functions IS NOT NEW.functions)
BEGIN
  INSERT INTO sheet_history_workbook (document_id, window, settings, functions, seq)
  SELECT OLD.document_id, s.window, OLD.settings, OLD.functions, s.seq
    FROM sheet_history_stamp s WHERE s.document_id = OLD.document_id
     AND NOT EXISTS (SELECT 1 FROM sheet_history_workbook h WHERE h.document_id = s.document_id
                       AND h.window = s.window);
END;
`;

// A cell made in a sheet logged unless the write made the sheet too (sheet-store.md "What it records", D562).
export const SHEET_HISTORY_MADE_STEP = `
DROP TRIGGER IF EXISTS sheet_history_cell_insert;
CREATE TRIGGER sheet_history_cell_insert AFTER INSERT ON sheet_cells
WHEN ${recording('NEW.document_id')} AND NOT ${madeInThisWrite('NEW.document_id', 'NEW.sheet_id')}
 AND ${firstInWrite('NEW')}
BEGIN
  ${cellRow('NEW', 0)}
END;
`;
