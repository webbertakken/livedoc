-- The room each Sheets migration count was read from (docs/specs/029-sheets/migration.md "How it runs"): its Durable
-- Object id, so the operator reads that room's writes in its sweep minute apart from every other room's in
-- Cloudflare's analytics, and shows the read wrote nothing. An opaque id, never content. Null for a failed count.
ALTER TABLE sheet_migration_plans ADD COLUMN room_id TEXT;
