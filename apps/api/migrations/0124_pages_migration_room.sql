-- The room each Pages migration count was read from (docs/specs/034-text-documents/migration.md "Running it"): its
-- Durable Object id, so the operator reads that room's writes in its sweep minute apart from every other room's in
-- Cloudflare's analytics, and shows the read wrote nothing. An opaque id, never content. Null for a failed count.
ALTER TABLE pages_migration_plans ADD COLUMN room_id TEXT;
