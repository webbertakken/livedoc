-- The Pages migration's dry run (docs/specs/034-text-documents/migration.md "Running it"): what the migration would do
-- to each document, as counts written by the sweep while PAGES_MIGRATION is `dry` and read by
-- scripts/pages-migration.ts. Counts only: never a name, a tab's id or any text. `kind` is `none`, `pages` or `failed`
-- (with `error`, the failure's name, tried again after an hour).
CREATE TABLE pages_migration_plans (
  document_id           TEXT    PRIMARY KEY,
  kind                  TEXT    NOT NULL,
  tabs_with_pages       INTEGER NOT NULL DEFAULT 0,
  tabs_opening_in_pages INTEGER NOT NULL DEFAULT 0,
  pages_unchosen        INTEGER NOT NULL DEFAULT 0,
  pages_infographic     INTEGER NOT NULL DEFAULT 0,
  pages_article         INTEGER NOT NULL DEFAULT 0,
  pages_slide           INTEGER NOT NULL DEFAULT 0,
  pages_logo            INTEGER NOT NULL DEFAULT 0,
  pages_wireframe       INTEGER NOT NULL DEFAULT 0,
  articles              INTEGER NOT NULL DEFAULT 0,
  article_blocks        INTEGER NOT NULL DEFAULT 0,
  object_zones          INTEGER NOT NULL DEFAULT 0,
  drawing_zones         INTEGER NOT NULL DEFAULT 0,
  note_threads          INTEGER NOT NULL DEFAULT 0,
  text_documents        INTEGER NOT NULL DEFAULT 0,
  planned_at            INTEGER NOT NULL,
  error                 TEXT
);
