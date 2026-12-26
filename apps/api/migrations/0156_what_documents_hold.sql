-- What each document holds of the image store and the blob store (docs/specs/009-elements/images.md "What holds an
-- image"; docs/specs/006-document/blob-store.md "Holds and retention").

-- A document holds an image it shows, and one that only something it can bring back shows: a version, a history. A row
-- keeps the image from the sweep either way; `shown` says which.
ALTER TABLE document_images ADD COLUMN shown INTEGER NOT NULL DEFAULT 1;

-- When something last let go of it, the start of its grace; null while nothing ever has.
ALTER TABLE images ADD COLUMN let_go_at INTEGER;
ALTER TABLE blobs ADD COLUMN let_go_at INTEGER;
CREATE INDEX blobs_key ON blobs (key);

-- Whatever deletes a hold (a room's push, a document purged, taken offline or deleted with its account) says when.
CREATE TRIGGER document_images_let_go AFTER DELETE ON document_images
BEGIN
  UPDATE images SET let_go_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = OLD.image_id;
END;
CREATE TRIGGER document_blobs_let_go AFTER DELETE ON document_blobs
BEGIN
  UPDATE blobs SET let_go_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE key = OLD.key;
END;
CREATE TRIGGER custom_stamps_let_go AFTER DELETE ON custom_stamps
BEGIN
  UPDATE blobs SET let_go_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
   WHERE owner_id = OLD.owner_id AND key = OLD.picture_key;
END;

-- Nobody knows when those held by nothing were let go of: their grace starts now.
UPDATE images SET let_go_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
 WHERE NOT EXISTS (SELECT 1 FROM document_images r WHERE r.image_id = images.id);
UPDATE blobs SET let_go_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
 WHERE NOT EXISTS (SELECT 1 FROM document_blobs h WHERE h.key = blobs.key);

-- When a document's room is next asked what it holds; null once it has told. Every document made before its room told
-- what its versions hold is asked, and until it answers the sweeps wait for its images and files.
ALTER TABLE documents ADD COLUMN holds_ask_at INTEGER;
UPDATE documents SET holds_ask_at = 0;
CREATE INDEX documents_holds_untold ON documents (holds_ask_at) WHERE holds_ask_at IS NOT NULL;
