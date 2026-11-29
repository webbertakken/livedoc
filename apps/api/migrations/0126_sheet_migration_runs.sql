-- What the Sheets migration's run did to each document (docs/specs/029-sheets/migration.md "The run"): one row per
-- document, written by its sweep while SHEETS_MIGRATION is `run` (and `restore`, "The way back"). The outcome, the
-- plan's counts and the spreadsheet a split made, never content; `error` names a failed try, which the sweep repeats
-- at most once an hour. `room_id` is the room's Durable Object id, an opaque id, null for a failure before the room.
CREATE TABLE sheet_migration_runs (
  document_id    TEXT    PRIMARY KEY REFERENCES documents (id) ON DELETE CASCADE,
  outcome        TEXT    NOT NULL CHECK (outcome IN ('none', 'migrated', 'failed', 'restored')),
  kind           TEXT    CHECK (kind IN ('in-place', 'split')),
  tabs           INTEGER NOT NULL DEFAULT 0,
  sheets         INTEGER NOT NULL DEFAULT 0,
  cells          INTEGER NOT NULL DEFAULT 0,
  card_tables    INTEGER NOT NULL DEFAULT 0,
  charts         INTEGER NOT NULL DEFAULT 0,
  spreadsheet_id TEXT,
  ran_at         INTEGER NOT NULL,
  error          TEXT,
  room_id        TEXT
);
-- The sweep's read: documents not run yet, or a failed try due again.
CREATE INDEX sheet_migration_runs_due ON sheet_migration_runs (outcome, ran_at);
