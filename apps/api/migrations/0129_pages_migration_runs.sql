-- The Pages migration's run (docs/specs/034-text-documents/migration.md "The run", "The way back"): each document's
-- outcome (`none`, `migrated`, `failed`, `restored`), what moved, the text documents it made (a JSON list of ids), when,
-- the failure's name (a failure is tried again after an hour), the room's own Durable Object id, and the way back's
-- last try and failure. Never content.
CREATE TABLE pages_migration_runs (
  document_id       TEXT    PRIMARY KEY,
  outcome           TEXT    NOT NULL,
  tabs              INTEGER NOT NULL DEFAULT 0,
  articles          INTEGER NOT NULL DEFAULT 0,
  article_pages     INTEGER NOT NULL DEFAULT 0,
  infographic_pages INTEGER NOT NULL DEFAULT 0,
  text_documents    TEXT,
  ran_at            INTEGER NOT NULL,
  error             TEXT,
  room_id           TEXT,
  restore_tried_at  INTEGER,
  restore_error     TEXT
);
CREATE INDEX idx_pages_migration_runs_outcome ON pages_migration_runs (outcome, ran_at);
