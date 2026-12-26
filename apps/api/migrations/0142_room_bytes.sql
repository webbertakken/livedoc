-- What a document's room holds, in bytes, as the room last told it (docs/specs/016-platform/kept-bytes.md "Rooms"): each
-- document has a database of its own, whose bytes cost money by the month, and a copy holds its content once more.
ALTER TABLE documents ADD COLUMN room_bytes INTEGER NOT NULL DEFAULT 0;

INSERT INTO kept_limits
  (store, guest_bytes, account_bytes, network_day_bytes, guests_day_bytes, new_accounts_day_bytes, small_bytes)
VALUES
  ('rooms', 200000000, 10000000000, 500000000, 5000000000, 20000000000, 4096);

DROP TRIGGER IF EXISTS kept_documents_added;
CREATE TRIGGER kept_documents_added AFTER INSERT ON documents
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.source), 0) + COALESCE(octet_length(NEW.share_password), 0) + COALESCE(octet_length(NEW.notebook_origin), 0) + COALESCE(octet_length(NEW.notebook_notes), 0) + COALESCE(octet_length(NEW.content_summary), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_gone;
CREATE TRIGGER kept_documents_gone BEFORE DELETE ON documents
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.source), 0) + COALESCE(octet_length(OLD.share_password), 0) + COALESCE(octet_length(OLD.notebook_origin), 0) + COALESCE(octet_length(OLD.notebook_notes), 0) + COALESCE(octet_length(OLD.content_summary), 0) + COALESCE((SELECT SUM(256) FROM share_links c WHERE c.document_id = OLD.id), 0) + COALESCE((SELECT SUM(256 + COALESCE(octet_length(c.tab_name), 0) + COALESCE(octet_length(c.heading), 0)) FROM form_links c WHERE c.document_id = OLD.id), 0) + COALESCE((SELECT SUM(256) FROM image_grants c WHERE c.document_id = OLD.id), 0) + COALESCE((SELECT SUM(c.bytes) FROM kept_units c WHERE c.document_id = OLD.id), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_changed;
CREATE TRIGGER kept_documents_changed AFTER UPDATE OF name, source, share_password, notebook_origin, notebook_notes ON documents
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.source), 0) + COALESCE(octet_length(NEW.share_password), 0) + COALESCE(octet_length(NEW.notebook_origin), 0) + COALESCE(octet_length(NEW.notebook_notes), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.source), 0) + COALESCE(octet_length(OLD.share_password), 0) + COALESCE(octet_length(OLD.notebook_origin), 0) + COALESCE(octet_length(OLD.notebook_notes), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.source), 0) + COALESCE(octet_length(NEW.share_password), 0) + COALESCE(octet_length(NEW.notebook_origin), 0) + COALESCE(octet_length(NEW.notebook_notes), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.source), 0) + COALESCE(octet_length(OLD.share_password), 0) + COALESCE(octet_length(OLD.notebook_origin), 0) + COALESCE(octet_length(OLD.notebook_notes), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_told;
CREATE TRIGGER kept_documents_told AFTER UPDATE OF content_summary ON documents
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.content_summary), 0)) - (COALESCE(octet_length(OLD.content_summary), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.content_summary), 0)) - (COALESCE(octet_length(OLD.content_summary), 0)), 'told' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_moved;
CREATE TRIGGER kept_documents_moved AFTER UPDATE OF owner_id ON documents
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.source), 0) + COALESCE(octet_length(OLD.share_password), 0) + COALESCE(octet_length(OLD.notebook_origin), 0) + COALESCE(octet_length(OLD.notebook_notes), 0) + COALESCE(octet_length(OLD.content_summary), 0) + COALESCE((SELECT SUM(256) FROM share_links c WHERE c.document_id = NEW.id), 0) + COALESCE((SELECT SUM(256 + COALESCE(octet_length(c.tab_name), 0) + COALESCE(octet_length(c.heading), 0)) FROM form_links c WHERE c.document_id = NEW.id), 0) + COALESCE((SELECT SUM(256) FROM image_grants c WHERE c.document_id = NEW.id), 0) + COALESCE((SELECT SUM(c.bytes) FROM kept_units c WHERE c.document_id = NEW.id), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.source), 0) + COALESCE(octet_length(NEW.share_password), 0) + COALESCE(octet_length(NEW.notebook_origin), 0) + COALESCE(octet_length(NEW.notebook_notes), 0) + COALESCE(octet_length(NEW.content_summary), 0) + COALESCE((SELECT SUM(256) FROM share_links c WHERE c.document_id = NEW.id), 0) + COALESCE((SELECT SUM(256 + COALESCE(octet_length(c.tab_name), 0) + COALESCE(octet_length(c.heading), 0)) FROM form_links c WHERE c.document_id = NEW.id), 0) + COALESCE((SELECT SUM(256) FROM image_grants c WHERE c.document_id = NEW.id), 0) + COALESCE((SELECT SUM(c.bytes) FROM kept_units c WHERE c.document_id = NEW.id), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_file_added;
CREATE TRIGGER kept_documents_file_added AFTER INSERT ON documents
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'rooms', NEW.room_bytes, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_file_changed;
CREATE TRIGGER kept_documents_file_changed AFTER UPDATE OF room_bytes ON documents
  WHEN NEW.owner_id IS OLD.owner_id AND NEW.room_bytes <> OLD.room_bytes
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'rooms', NEW.room_bytes - OLD.room_bytes, 'told' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_file_gone;
CREATE TRIGGER kept_documents_file_gone AFTER DELETE ON documents
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'rooms', -OLD.room_bytes, 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_documents_file_moved;
CREATE TRIGGER kept_documents_file_moved AFTER UPDATE OF owner_id ON documents
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'rooms', -OLD.room_bytes, 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'rooms', NEW.room_bytes, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

