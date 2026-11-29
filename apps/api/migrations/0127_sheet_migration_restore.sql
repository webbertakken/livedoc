-- The Sheets migration's way back (docs/specs/029-sheets/migration.md "The way back"): a restore that failed leaves
-- its document recorded migrated, with the failure by name and when it was tried, so the sweep tries it again at most
-- once an hour. A restore that lands records the document `restored`, its try's time kept here.
ALTER TABLE sheet_migration_runs ADD COLUMN restore_error TEXT;
ALTER TABLE sheet_migration_runs ADD COLUMN restore_tried_at INTEGER;
