// The room's tables a versioned live tab kind keeps (docs/specs/034-text-documents/live-editing-and-storage.md
// "Versions"; docs/specs/035-pdf-documents/version-history.md "What a version is"): each version its term, its state
// vector and the deletions it adds over the version before it in its term; who wrote with each Yjs client id; the
// deletions each author made since the last version, which the next version takes; and the tab's last edit. All go
// with their tab.
import type { VersionTables } from './version-rows';

/** The step that makes a kind's version tables, whole. */
export function versionTablesStep(tables: VersionTables): string {
  return `
CREATE TABLE IF NOT EXISTS ${tables.versions} (
  tab_id         TEXT    NOT NULL REFERENCES tabs (id) ON DELETE CASCADE,
  seq            INTEGER NOT NULL,
  id             TEXT    NOT NULL UNIQUE,
  kind           TEXT    NOT NULL,
  name           TEXT,
  taken_at       INTEGER NOT NULL,
  taken_by       TEXT,
  taken_by_name  TEXT,
  taken_by_color TEXT,
  restored_from  TEXT,
  state_vector   BLOB    NOT NULL,
  deletions      BLOB    NOT NULL,
  editors        TEXT    NOT NULL,
  deleted_by     TEXT    NOT NULL,
  bytes          INTEGER NOT NULL,
  term           INTEGER NOT NULL DEFAULT 0,
  blob           TEXT,
  reason         TEXT,
  pinned         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tab_id, seq)
);

CREATE TABLE IF NOT EXISTS ${tables.clients} (
  tab_id   TEXT    NOT NULL REFERENCES tabs (id) ON DELETE CASCADE,
  client   INTEGER NOT NULL,
  author   TEXT    NOT NULL,
  name     TEXT,
  color    TEXT,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (tab_id, client)
);

CREATE TABLE IF NOT EXISTS ${tables.pendingDeletions} (
  tab_id    TEXT NOT NULL REFERENCES tabs (id) ON DELETE CASCADE,
  author    TEXT NOT NULL,
  deletions BLOB NOT NULL,
  PRIMARY KEY (tab_id, author)
);

CREATE TABLE IF NOT EXISTS ${tables.lastEdits} (
  tab_id TEXT    PRIMARY KEY REFERENCES tabs (id) ON DELETE CASCADE,
  at     INTEGER NOT NULL,
  author TEXT,
  name   TEXT,
  color  TEXT
);
`;
}

/** The step that gives a kind's versions made before terms their term (one), file, reason and pin (none). */
export function versionTermsStep(tables: Pick<VersionTables, 'versions'>): string {
  return `
ALTER TABLE ${tables.versions} ADD COLUMN term INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ${tables.versions} ADD COLUMN blob TEXT;
ALTER TABLE ${tables.versions} ADD COLUMN reason TEXT;
ALTER TABLE ${tables.versions} ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
`;
}
