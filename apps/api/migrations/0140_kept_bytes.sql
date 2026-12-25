-- What each person keeps, in bytes, and the ceilings on it (docs/specs/016-platform/kept-bytes.md). The database that
-- everybody shares holds 10 GB and no more; full, nobody can save or sign in. Triggers count every row a person causes
-- in the statement that writes it, so that no route can leave it out and no two requests can pass a ceiling together.

-- What one person keeps in one store: `database` is D1 itself, `files` the object storage behind blobs and images.
CREATE TABLE kept_owners (
  owner_id TEXT NOT NULL,
  store TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY (owner_id, store)
) WITHOUT ROWID;

-- The ceilings of each store, NULL for none: the worker writes them as its deployment has them (kept-limits.ts), and
-- these are the same numbers. `closed_to` is what the database's own size closes to large additions.
CREATE TABLE kept_limits (
  store TEXT PRIMARY KEY,
  guest_bytes INTEGER,
  account_bytes INTEGER,
  network_day_bytes INTEGER,
  guests_day_bytes INTEGER,
  new_accounts_day_bytes INTEGER,
  small_bytes INTEGER NOT NULL,
  closed_to TEXT NOT NULL DEFAULT 'none' CHECK (closed_to IN ('none', 'guests', 'everyone'))
) WITHOUT ROWID;
INSERT INTO kept_limits
  (store, guest_bytes, account_bytes, network_day_bytes, guests_day_bytes, new_accounts_day_bytes, small_bytes)
VALUES
  ('database', 10000000, 100000000, 20000000, 200000000, 500000000, 4096),
  ('files', NULL, NULL, 500000000, 3000000000, 20000000000, 4096);

-- The network a guest last wrote from, as a hash: what a guest adds in a day counts for it. Swept after two days.
CREATE TABLE guest_networks (
  owner_id TEXT PRIMARY KEY,
  network TEXT NOT NULL,
  seen_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX guest_networks_seen_idx ON guest_networks (seen_at);

-- Whose rows a change of owner is writing now: filled and emptied in that one batch, whose rows were counted before.
CREATE TABLE kept_transfers (owner_id TEXT PRIMARY KEY) WITHOUT ROWID;

-- What each unit of a document's outbox told D1 (its tabs' words and comments, its cards, its images), as one size.
CREATE TABLE kept_units (
  document_id TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  unit TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY (document_id, unit)
) WITHOUT ROWID;

-- The size of the whole database, a row a day: what its growth is read from, the highest mark it stood at (a share of
-- the ceiling), and whether that day's growth was told.
CREATE TABLE database_sizes (
  day TEXT PRIMARY KEY,
  first_bytes INTEGER NOT NULL,
  last_bytes INTEGER NOT NULL,
  mark REAL NOT NULL,
  growth_told INTEGER NOT NULL
) WITHOUT ROWID;

-- Where a person stands against each ceiling. The two buckets are rows of `mail_allowance`, the one table that counts by
-- the day: his network's, and that of all guests or of all new accounts together.
CREATE VIEW kept_standing AS
SELECT o.owner_id, o.store, o.kind, o.bytes AS own_bytes, l.small_bytes,
       CASE o.kind WHEN 'guest' THEN l.guest_bytes ELSE l.account_bytes END AS own_most,
       'kept:' || o.store || ':network:' || n.network AS network_bucket,
       l.network_day_bytes AS network_most,
       CASE o.kind WHEN 'guest' THEN 'kept:' || o.store || ':guests'
                   WHEN 'new-account' THEN 'kept:' || o.store || ':new-accounts' END AS crowd_bucket,
       CASE o.kind WHEN 'guest' THEN l.guests_day_bytes
                   WHEN 'new-account' THEN l.new_accounts_day_bytes END AS crowd_most,
       l.closed_to = 'everyone' OR (l.closed_to = 'guests' AND o.kind = 'guest') AS closed,
       (unixepoch() / 86400 + 1) * 86400000 AS day_ends_at
  FROM (SELECT owner_id, store, bytes,
               CASE WHEN substr(owner_id, 1, 5) <> 'acct_' THEN 'guest'
                    WHEN (SELECT u.createdAt FROM identity_users u WHERE u.id = owner_id)
                         > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days') THEN 'new-account'
                    ELSE 'account' END AS kind
          FROM kept_owners) o
  JOIN kept_limits l ON l.store = o.store
  LEFT JOIN guest_networks n ON n.owner_id = o.owner_id AND o.kind = 'guest';

-- What fits for a person now: a large addition up to `large_left`; a small one (`small_bytes` at most) up to
-- `small_left`, for small ones may go to twice every ceiling, so that a rename or a share still works once it is full.
CREATE VIEW kept_room AS
SELECT owner_id, store, kind, small_bytes, network_bucket, crowd_bucket, day_ends_at, closed,
       own_most - own_bytes AS own_left, network_most - network_bytes AS network_left,
       crowd_most - crowd_bytes AS crowd_left,
       CASE WHEN closed THEN 0 ELSE MIN(COALESCE(own_most - own_bytes, 9000000000000000),
                                        COALESCE(network_most - network_bytes, 9000000000000000),
                                        COALESCE(crowd_most - crowd_bytes, 9000000000000000)) END AS large_left,
       MIN(COALESCE(2 * own_most - own_bytes, 9000000000000000),
           COALESCE(2 * network_most - network_bytes, 9000000000000000),
           COALESCE(2 * crowd_most - crowd_bytes, 9000000000000000)) AS small_left
  FROM (SELECT s.*,
               CASE WHEN network_bucket IS NOT NULL THEN COALESCE((SELECT count FROM mail_allowance
                 WHERE bucket = s.network_bucket AND ends_at = s.day_ends_at), 0) END AS network_bytes,
               CASE WHEN crowd_bucket IS NOT NULL THEN COALESCE((SELECT count FROM mail_allowance
                 WHERE bucket = s.crowd_bucket AND ends_at = s.day_ends_at), 0) END AS crowd_bytes
          FROM kept_standing s);

-- Where the triggers below put what a statement adds or takes away: `asked` is refused past a ceiling, `told` is
-- counted and never refused, `moved` changes the person's own total alone. A refusal names the ceiling it met.
CREATE VIEW kept_changes AS SELECT owner_id, store, bytes, '' AS how FROM kept_owners;

CREATE TRIGGER kept_changes_counted INSTEAD OF INSERT ON kept_changes
BEGIN
  INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT NEW.owner_id, NEW.store, 0
   WHERE NEW.bytes > 0
     AND NOT EXISTS (SELECT 1 FROM kept_owners WHERE owner_id = NEW.owner_id AND store = NEW.store);
  SELECT RAISE(ABORT, 'kept_full:yours') FROM kept_room r
   WHERE NEW.how = 'asked' AND NEW.bytes > 0 AND r.owner_id = NEW.owner_id AND r.store = NEW.store
     AND NOT (NEW.bytes <= r.large_left OR (NEW.bytes <= r.small_bytes AND NEW.bytes <= r.small_left))
     AND r.own_left < NEW.bytes
     AND NOT EXISTS (SELECT 1 FROM kept_transfers t WHERE t.owner_id = NEW.owner_id);
  SELECT RAISE(ABORT, 'kept_full:network') FROM kept_room r
   WHERE NEW.how = 'asked' AND NEW.bytes > 0 AND r.owner_id = NEW.owner_id AND r.store = NEW.store
     AND NOT (NEW.bytes <= r.large_left OR (NEW.bytes <= r.small_bytes AND NEW.bytes <= r.small_left))
     AND r.network_left < NEW.bytes
     AND NOT EXISTS (SELECT 1 FROM kept_transfers t WHERE t.owner_id = NEW.owner_id);
  SELECT RAISE(ABORT, 'kept_full:crowd') FROM kept_room r
   WHERE NEW.how = 'asked' AND NEW.bytes > 0 AND r.owner_id = NEW.owner_id AND r.store = NEW.store
     AND NOT (NEW.bytes <= r.large_left OR (NEW.bytes <= r.small_bytes AND NEW.bytes <= r.small_left))
     AND r.crowd_left < NEW.bytes
     AND NOT EXISTS (SELECT 1 FROM kept_transfers t WHERE t.owner_id = NEW.owner_id);
  SELECT RAISE(ABORT, 'kept_full:everyone') FROM kept_room r
   WHERE NEW.how = 'asked' AND NEW.bytes > 0 AND r.owner_id = NEW.owner_id AND r.store = NEW.store
     AND NOT (NEW.bytes <= r.large_left OR (NEW.bytes <= r.small_bytes AND NEW.bytes <= r.small_left))
     AND 1
     AND NOT EXISTS (SELECT 1 FROM kept_transfers t WHERE t.owner_id = NEW.owner_id);
  INSERT INTO mail_allowance (bucket, ends_at, count)
  SELECT b.bucket, b.day_ends_at, 0
    FROM (SELECT network_bucket AS bucket, day_ends_at FROM kept_room
           WHERE owner_id = NEW.owner_id AND store = NEW.store
          UNION ALL
          SELECT crowd_bucket, day_ends_at FROM kept_room
           WHERE owner_id = NEW.owner_id AND store = NEW.store) b
   WHERE NEW.how <> 'moved' AND NEW.bytes > 0 AND b.bucket IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM mail_allowance a WHERE a.bucket = b.bucket AND a.ends_at = b.day_ends_at);
  UPDATE mail_allowance SET count = MAX(0, count + NEW.bytes)
   WHERE NEW.how <> 'moved'
     AND NOT EXISTS (SELECT 1 FROM kept_transfers t WHERE t.owner_id = NEW.owner_id)
     AND ends_at = (unixepoch() / 86400 + 1) * 86400000
     AND bucket IN (SELECT network_bucket FROM kept_room WHERE owner_id = NEW.owner_id AND store = NEW.store
                    UNION ALL
                    SELECT crowd_bucket FROM kept_room WHERE owner_id = NEW.owner_id AND store = NEW.store);
  UPDATE kept_owners SET bytes = MAX(0, bytes + NEW.bytes)
   WHERE owner_id = NEW.owner_id AND store = NEW.store;
END;

-- What the rooms have told already, a size for each unit (kept-units.ts); the next push of a unit says it exactly.
INSERT INTO kept_units (document_id, unit, bytes)
SELECT document_id, 'search:' || tab_id, 256 + COALESCE(octet_length(tab_name), 0) + 5 * octet_length(text)
  FROM content_search;
INSERT INTO kept_units (document_id, unit, bytes)
SELECT document_id, 'collab:' || tab_id, SUM(bytes) FROM (
  SELECT document_id, tab_id, 256 + octet_length(name) + COALESCE(octet_length(description), 0)
         + COALESCE(octet_length(element_label), 0) AS bytes FROM collab_actions
  UNION ALL
  SELECT document_id, tab_id, 256 + octet_length(latest_text) + octet_length(participant_ids)
         + octet_length(mentioned_ids) + COALESCE(octet_length(element_label), 0) FROM collab_threads)
 GROUP BY document_id, tab_id;
INSERT INTO kept_units (document_id, unit, bytes)
SELECT document_id, 'cards', SUM(256 + octet_length(title)) FROM inbox_cards GROUP BY document_id;
INSERT INTO kept_units (document_id, unit, bytes)
SELECT document_id, 'images', SUM(256) FROM document_images GROUP BY document_id;
INSERT INTO kept_units (document_id, unit, bytes)
SELECT document_id, 'blobs:' || tab_id, SUM(256) FROM document_blobs GROUP BY document_id, tab_id;

-- What is here already, counted once.
INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.source), 0) + COALESCE(octet_length(r.share_password), 0) + COALESCE(octet_length(r.notebook_origin), 0) + COALESCE(octet_length(r.notebook_notes), 0) + COALESCE(octet_length(r.content_summary), 0)) AS bytes FROM documents r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0)) AS bytes FROM folders r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.definition), 0)) AS bytes FROM custom_themes r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.items), 0)) AS bytes FROM shape_libraries r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.dynamic), 0)) AS bytes FROM custom_stamps r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.settings), 0)) AS bytes FROM header_footer_presets r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.codes), 0)) AS bytes FROM redaction_code_sets r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0)) AS bytes FROM tags r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM favourites r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.default_key), 0)) AS bytes FROM placement_defaults r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.prefs), 0)) AS bytes FROM user_preferences r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.name), 0) + COALESCE(octet_length(r.color), 0) + COALESCE(octet_length(r.picture_url), 0)) AS bytes FROM participants r WHERE r.id IS NOT NULL GROUP BY r.id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM shared_with r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM document_opens r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.original_name), 0)) AS bytes FROM images r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'files' AS store, SUM(r.byte_size) AS bytes FROM images r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.object), 0)) AS bytes FROM blobs r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'files' AS store, SUM(r.size) AS bytes FROM blobs r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.r2_upload), 0) + COALESCE(octet_length(r.parts), 0)) AS bytes FROM blob_uploads r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM form_reads r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.changes), 0) + COALESCE(octet_length(r.form), 0)) AS bytes FROM sheet_notification_rules r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM text_document_notice_settings r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.actor_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.title), 0) + COALESCE(octet_length(r.description), 0) + COALESCE(octet_length(r.snapshot), 0)) AS bytes FROM timeline_events r WHERE r.actor_id IS NOT NULL GROUP BY r.actor_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.scope_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM timeline_scope_state r WHERE r.scope_id IS NOT NULL AND r.scope_type = 'user' GROUP BY r.scope_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.user_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.email), 0)) AS bytes FROM team_members r WHERE r.user_id IS NOT NULL GROUP BY r.user_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT r.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.network), 0)) AS bytes FROM guest_networks r WHERE r.owner_id IS NOT NULL GROUP BY r.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT p.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM share_links r JOIN documents p ON p.id = r.document_id WHERE p.owner_id IS NOT NULL GROUP BY p.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT p.owner_id AS owner_id, 'database' AS store, SUM(256 + COALESCE(octet_length(r.tab_name), 0) + COALESCE(octet_length(r.heading), 0)) AS bytes FROM form_links r JOIN documents p ON p.id = r.document_id WHERE p.owner_id IS NOT NULL GROUP BY p.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT p.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM image_grants r JOIN documents p ON p.id = r.document_id WHERE p.owner_id IS NOT NULL GROUP BY p.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT p.owner_id AS owner_id, 'database' AS store, SUM(r.bytes) AS bytes FROM kept_units r JOIN documents p ON p.id = r.document_id WHERE p.owner_id IS NOT NULL GROUP BY p.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

INSERT INTO kept_owners (owner_id, store, bytes)
  SELECT p.owner_id AS owner_id, 'database' AS store, SUM(256) AS bytes FROM document_tags r JOIN tags p ON p.id = r.tag_id WHERE p.owner_id IS NOT NULL GROUP BY p.owner_id
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;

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

DROP TRIGGER IF EXISTS kept_folders_added;
CREATE TRIGGER kept_folders_added AFTER INSERT ON folders
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_folders_gone;
CREATE TRIGGER kept_folders_gone BEFORE DELETE ON folders
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_folders_changed;
CREATE TRIGGER kept_folders_changed AFTER UPDATE OF name ON folders
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0)) - (COALESCE(octet_length(OLD.name), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0)) - (COALESCE(octet_length(OLD.name), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_folders_moved;
CREATE TRIGGER kept_folders_moved AFTER UPDATE OF owner_id ON folders
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_themes_added;
CREATE TRIGGER kept_custom_themes_added AFTER INSERT ON custom_themes
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.definition), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_themes_gone;
CREATE TRIGGER kept_custom_themes_gone BEFORE DELETE ON custom_themes
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.definition), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_themes_changed;
CREATE TRIGGER kept_custom_themes_changed AFTER UPDATE OF name, definition ON custom_themes
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.definition), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.definition), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.definition), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.definition), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_themes_moved;
CREATE TRIGGER kept_custom_themes_moved AFTER UPDATE OF owner_id ON custom_themes
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.definition), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.definition), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shape_libraries_added;
CREATE TRIGGER kept_shape_libraries_added AFTER INSERT ON shape_libraries
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.items), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shape_libraries_gone;
CREATE TRIGGER kept_shape_libraries_gone BEFORE DELETE ON shape_libraries
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.items), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shape_libraries_changed;
CREATE TRIGGER kept_shape_libraries_changed AFTER UPDATE OF name, items ON shape_libraries
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.items), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.items), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.items), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.items), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shape_libraries_moved;
CREATE TRIGGER kept_shape_libraries_moved AFTER UPDATE OF owner_id ON shape_libraries
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.items), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.items), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_stamps_added;
CREATE TRIGGER kept_custom_stamps_added AFTER INSERT ON custom_stamps
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.dynamic), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_stamps_gone;
CREATE TRIGGER kept_custom_stamps_gone BEFORE DELETE ON custom_stamps
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.dynamic), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_stamps_changed;
CREATE TRIGGER kept_custom_stamps_changed AFTER UPDATE OF name, dynamic ON custom_stamps
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.dynamic), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.dynamic), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.dynamic), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.dynamic), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_custom_stamps_moved;
CREATE TRIGGER kept_custom_stamps_moved AFTER UPDATE OF owner_id ON custom_stamps
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.dynamic), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.dynamic), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_header_footer_presets_added;
CREATE TRIGGER kept_header_footer_presets_added AFTER INSERT ON header_footer_presets
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.settings), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_header_footer_presets_gone;
CREATE TRIGGER kept_header_footer_presets_gone BEFORE DELETE ON header_footer_presets
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.settings), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_header_footer_presets_changed;
CREATE TRIGGER kept_header_footer_presets_changed AFTER UPDATE OF name, settings ON header_footer_presets
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.settings), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.settings), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.settings), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.settings), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_header_footer_presets_moved;
CREATE TRIGGER kept_header_footer_presets_moved AFTER UPDATE OF owner_id ON header_footer_presets
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.settings), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.settings), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_redaction_code_sets_added;
CREATE TRIGGER kept_redaction_code_sets_added AFTER INSERT ON redaction_code_sets
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.codes), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_redaction_code_sets_gone;
CREATE TRIGGER kept_redaction_code_sets_gone BEFORE DELETE ON redaction_code_sets
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.codes), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_redaction_code_sets_changed;
CREATE TRIGGER kept_redaction_code_sets_changed AFTER UPDATE OF name, codes ON redaction_code_sets
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.codes), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.codes), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.codes), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.codes), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_redaction_code_sets_moved;
CREATE TRIGGER kept_redaction_code_sets_moved AFTER UPDATE OF owner_id ON redaction_code_sets
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.codes), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.codes), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_tags_added;
CREATE TRIGGER kept_tags_added AFTER INSERT ON tags
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_tags_gone;
CREATE TRIGGER kept_tags_gone BEFORE DELETE ON tags
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE((SELECT SUM(256) FROM document_tags c WHERE c.tag_id = OLD.id), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_tags_changed;
CREATE TRIGGER kept_tags_changed AFTER UPDATE OF name ON tags
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.name), 0)) - (COALESCE(octet_length(OLD.name), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.name), 0)) - (COALESCE(octet_length(OLD.name), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_tags_moved;
CREATE TRIGGER kept_tags_moved AFTER UPDATE OF owner_id ON tags
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE((SELECT SUM(256) FROM document_tags c WHERE c.tag_id = NEW.id), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE((SELECT SUM(256) FROM document_tags c WHERE c.tag_id = NEW.id), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_favourites_added;
CREATE TRIGGER kept_favourites_added AFTER INSERT ON favourites
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_favourites_gone;
CREATE TRIGGER kept_favourites_gone BEFORE DELETE ON favourites
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_favourites_moved;
CREATE TRIGGER kept_favourites_moved AFTER UPDATE OF owner_id ON favourites
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_placement_defaults_added;
CREATE TRIGGER kept_placement_defaults_added AFTER INSERT ON placement_defaults
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.default_key), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_placement_defaults_gone;
CREATE TRIGGER kept_placement_defaults_gone BEFORE DELETE ON placement_defaults
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.default_key), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_placement_defaults_changed;
CREATE TRIGGER kept_placement_defaults_changed AFTER UPDATE OF default_key ON placement_defaults
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.default_key), 0)) - (COALESCE(octet_length(OLD.default_key), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.default_key), 0)) - (COALESCE(octet_length(OLD.default_key), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_placement_defaults_moved;
CREATE TRIGGER kept_placement_defaults_moved AFTER UPDATE OF owner_id ON placement_defaults
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.default_key), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.default_key), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_user_preferences_added;
CREATE TRIGGER kept_user_preferences_added AFTER INSERT ON user_preferences
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.prefs), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_user_preferences_gone;
CREATE TRIGGER kept_user_preferences_gone BEFORE DELETE ON user_preferences
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.prefs), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_user_preferences_changed;
CREATE TRIGGER kept_user_preferences_changed AFTER UPDATE OF prefs ON user_preferences
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.prefs), 0)) - (COALESCE(octet_length(OLD.prefs), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.prefs), 0)) - (COALESCE(octet_length(OLD.prefs), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_user_preferences_moved;
CREATE TRIGGER kept_user_preferences_moved AFTER UPDATE OF owner_id ON user_preferences
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.prefs), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.prefs), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_participants_added;
CREATE TRIGGER kept_participants_added AFTER INSERT ON participants
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.color), 0) + COALESCE(octet_length(NEW.picture_url), 0), 'asked' WHERE NEW.id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_participants_gone;
CREATE TRIGGER kept_participants_gone BEFORE DELETE ON participants
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.color), 0) + COALESCE(octet_length(OLD.picture_url), 0)), 'told' WHERE OLD.id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_participants_changed;
CREATE TRIGGER kept_participants_changed AFTER UPDATE OF name, color, picture_url ON participants
  WHEN NEW.id IS OLD.id AND (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.color), 0) + COALESCE(octet_length(NEW.picture_url), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.color), 0) + COALESCE(octet_length(OLD.picture_url), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.id, 'database', (COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.color), 0) + COALESCE(octet_length(NEW.picture_url), 0)) - (COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.color), 0) + COALESCE(octet_length(OLD.picture_url), 0)), 'asked' WHERE NEW.id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_participants_moved;
CREATE TRIGGER kept_participants_moved AFTER UPDATE OF id ON participants
  WHEN NEW.id IS NOT OLD.id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.id, 'database', -(256 + COALESCE(octet_length(OLD.name), 0) + COALESCE(octet_length(OLD.color), 0) + COALESCE(octet_length(OLD.picture_url), 0)), 'moved' WHERE OLD.id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.id, 'database', 256 + COALESCE(octet_length(NEW.name), 0) + COALESCE(octet_length(NEW.color), 0) + COALESCE(octet_length(NEW.picture_url), 0), 'moved' WHERE NEW.id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shared_with_added;
CREATE TRIGGER kept_shared_with_added AFTER INSERT ON shared_with
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shared_with_gone;
CREATE TRIGGER kept_shared_with_gone BEFORE DELETE ON shared_with
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_shared_with_moved;
CREATE TRIGGER kept_shared_with_moved AFTER UPDATE OF owner_id ON shared_with
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_document_opens_added;
CREATE TRIGGER kept_document_opens_added AFTER INSERT ON document_opens
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_document_opens_gone;
CREATE TRIGGER kept_document_opens_gone BEFORE DELETE ON document_opens
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_document_opens_moved;
CREATE TRIGGER kept_document_opens_moved AFTER UPDATE OF owner_id ON document_opens
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_added;
CREATE TRIGGER kept_images_added AFTER INSERT ON images
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.original_name), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_gone;
CREATE TRIGGER kept_images_gone BEFORE DELETE ON images
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.original_name), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_changed;
CREATE TRIGGER kept_images_changed AFTER UPDATE OF original_name ON images
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.original_name), 0)) - (COALESCE(octet_length(OLD.original_name), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.original_name), 0)) - (COALESCE(octet_length(OLD.original_name), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_moved;
CREATE TRIGGER kept_images_moved AFTER UPDATE OF owner_id ON images
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.original_name), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.original_name), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_file_added;
CREATE TRIGGER kept_images_file_added AFTER INSERT ON images
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'files', NEW.byte_size, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_file_changed;
CREATE TRIGGER kept_images_file_changed AFTER UPDATE OF byte_size ON images
  WHEN NEW.owner_id IS OLD.owner_id AND NEW.byte_size <> OLD.byte_size
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'files', NEW.byte_size - OLD.byte_size, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_file_gone;
CREATE TRIGGER kept_images_file_gone AFTER DELETE ON images
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'files', -OLD.byte_size, 'moved' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_images_file_moved;
CREATE TRIGGER kept_images_file_moved AFTER UPDATE OF owner_id ON images
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'files', -OLD.byte_size, 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'files', NEW.byte_size, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_added;
CREATE TRIGGER kept_blobs_added AFTER INSERT ON blobs
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.object), 0), CASE WHEN NEW.stored_at IS NOT NULL THEN 'told' ELSE 'asked' END WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_gone;
CREATE TRIGGER kept_blobs_gone BEFORE DELETE ON blobs
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.object), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_changed;
CREATE TRIGGER kept_blobs_changed AFTER UPDATE OF object ON blobs
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.object), 0)) - (COALESCE(octet_length(OLD.object), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.object), 0)) - (COALESCE(octet_length(OLD.object), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_moved;
CREATE TRIGGER kept_blobs_moved AFTER UPDATE OF owner_id ON blobs
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.object), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.object), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_file_added;
CREATE TRIGGER kept_blobs_file_added AFTER INSERT ON blobs
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'files', NEW.size, CASE WHEN NEW.stored_at IS NULL THEN 'asked' ELSE 'moved' END WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_file_changed;
CREATE TRIGGER kept_blobs_file_changed AFTER UPDATE OF size ON blobs
  WHEN NEW.owner_id IS OLD.owner_id AND NEW.size <> OLD.size
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'files', NEW.size - OLD.size, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_file_gone;
CREATE TRIGGER kept_blobs_file_gone AFTER DELETE ON blobs
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'files', -OLD.size, CASE WHEN OLD.stored_at IS NULL THEN 'told' ELSE 'moved' END WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blobs_file_moved;
CREATE TRIGGER kept_blobs_file_moved AFTER UPDATE OF owner_id ON blobs
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'files', -OLD.size, 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'files', NEW.size, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blob_uploads_added;
CREATE TRIGGER kept_blob_uploads_added AFTER INSERT ON blob_uploads
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.r2_upload), 0) + COALESCE(octet_length(NEW.parts), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blob_uploads_gone;
CREATE TRIGGER kept_blob_uploads_gone BEFORE DELETE ON blob_uploads
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.r2_upload), 0) + COALESCE(octet_length(OLD.parts), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blob_uploads_changed;
CREATE TRIGGER kept_blob_uploads_changed AFTER UPDATE OF r2_upload ON blob_uploads
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.r2_upload), 0)) - (COALESCE(octet_length(OLD.r2_upload), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.r2_upload), 0)) - (COALESCE(octet_length(OLD.r2_upload), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blob_uploads_told;
CREATE TRIGGER kept_blob_uploads_told AFTER UPDATE OF parts ON blob_uploads
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.parts), 0)) - (COALESCE(octet_length(OLD.parts), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.parts), 0)) - (COALESCE(octet_length(OLD.parts), 0)), 'told' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_blob_uploads_moved;
CREATE TRIGGER kept_blob_uploads_moved AFTER UPDATE OF owner_id ON blob_uploads
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.r2_upload), 0) + COALESCE(octet_length(OLD.parts), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.r2_upload), 0) + COALESCE(octet_length(NEW.parts), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_form_reads_added;
CREATE TRIGGER kept_form_reads_added AFTER INSERT ON form_reads
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_form_reads_gone;
CREATE TRIGGER kept_form_reads_gone BEFORE DELETE ON form_reads
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_form_reads_moved;
CREATE TRIGGER kept_form_reads_moved AFTER UPDATE OF owner_id ON form_reads
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_sheet_notification_rules_added;
CREATE TRIGGER kept_sheet_notification_rules_added AFTER INSERT ON sheet_notification_rules
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.changes), 0) + COALESCE(octet_length(NEW.form), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_sheet_notification_rules_gone;
CREATE TRIGGER kept_sheet_notification_rules_gone BEFORE DELETE ON sheet_notification_rules
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.changes), 0) + COALESCE(octet_length(OLD.form), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_sheet_notification_rules_changed;
CREATE TRIGGER kept_sheet_notification_rules_changed AFTER UPDATE OF changes, form ON sheet_notification_rules
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.changes), 0) + COALESCE(octet_length(NEW.form), 0)) - (COALESCE(octet_length(OLD.changes), 0) + COALESCE(octet_length(OLD.form), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.changes), 0) + COALESCE(octet_length(NEW.form), 0)) - (COALESCE(octet_length(OLD.changes), 0) + COALESCE(octet_length(OLD.form), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_sheet_notification_rules_moved;
CREATE TRIGGER kept_sheet_notification_rules_moved AFTER UPDATE OF owner_id ON sheet_notification_rules
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.changes), 0) + COALESCE(octet_length(OLD.form), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.changes), 0) + COALESCE(octet_length(NEW.form), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_text_document_notice_settings_added;
CREATE TRIGGER kept_text_document_notice_settings_added AFTER INSERT ON text_document_notice_settings
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_text_document_notice_settings_gone;
CREATE TRIGGER kept_text_document_notice_settings_gone BEFORE DELETE ON text_document_notice_settings
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_text_document_notice_settings_moved;
CREATE TRIGGER kept_text_document_notice_settings_moved AFTER UPDATE OF owner_id ON text_document_notice_settings
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256, 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_events_added;
CREATE TRIGGER kept_timeline_events_added AFTER INSERT ON timeline_events
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.actor_id, 'database', 256 + COALESCE(octet_length(NEW.title), 0) + COALESCE(octet_length(NEW.description), 0) + COALESCE(octet_length(NEW.snapshot), 0), 'asked' WHERE NEW.actor_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_events_gone;
CREATE TRIGGER kept_timeline_events_gone BEFORE DELETE ON timeline_events
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.actor_id, 'database', -(256 + COALESCE(octet_length(OLD.title), 0) + COALESCE(octet_length(OLD.description), 0) + COALESCE(octet_length(OLD.snapshot), 0)), 'told' WHERE OLD.actor_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_events_changed;
CREATE TRIGGER kept_timeline_events_changed AFTER UPDATE OF title, description, snapshot ON timeline_events
  WHEN NEW.actor_id IS OLD.actor_id AND (COALESCE(octet_length(NEW.title), 0) + COALESCE(octet_length(NEW.description), 0) + COALESCE(octet_length(NEW.snapshot), 0)) - (COALESCE(octet_length(OLD.title), 0) + COALESCE(octet_length(OLD.description), 0) + COALESCE(octet_length(OLD.snapshot), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.actor_id, 'database', (COALESCE(octet_length(NEW.title), 0) + COALESCE(octet_length(NEW.description), 0) + COALESCE(octet_length(NEW.snapshot), 0)) - (COALESCE(octet_length(OLD.title), 0) + COALESCE(octet_length(OLD.description), 0) + COALESCE(octet_length(OLD.snapshot), 0)), 'asked' WHERE NEW.actor_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_events_moved;
CREATE TRIGGER kept_timeline_events_moved AFTER UPDATE OF actor_id ON timeline_events
  WHEN NEW.actor_id IS NOT OLD.actor_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.actor_id, 'database', -(256 + COALESCE(octet_length(OLD.title), 0) + COALESCE(octet_length(OLD.description), 0) + COALESCE(octet_length(OLD.snapshot), 0)), 'moved' WHERE OLD.actor_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.actor_id, 'database', 256 + COALESCE(octet_length(NEW.title), 0) + COALESCE(octet_length(NEW.description), 0) + COALESCE(octet_length(NEW.snapshot), 0), 'moved' WHERE NEW.actor_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_scope_state_added;
CREATE TRIGGER kept_timeline_scope_state_added AFTER INSERT ON timeline_scope_state
  WHEN NEW.scope_type = 'user'
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.scope_id, 'database', 256, 'asked' WHERE NEW.scope_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_scope_state_gone;
CREATE TRIGGER kept_timeline_scope_state_gone BEFORE DELETE ON timeline_scope_state
  WHEN OLD.scope_type = 'user'
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.scope_id, 'database', -(256), 'told' WHERE OLD.scope_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_timeline_scope_state_moved;
CREATE TRIGGER kept_timeline_scope_state_moved AFTER UPDATE OF scope_id ON timeline_scope_state
  WHEN NEW.scope_type = 'user' AND NEW.scope_id IS NOT OLD.scope_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.scope_id, 'database', -(256), 'moved' WHERE OLD.scope_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.scope_id, 'database', 256, 'moved' WHERE NEW.scope_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_team_members_added;
CREATE TRIGGER kept_team_members_added AFTER INSERT ON team_members
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.user_id, 'database', 256 + COALESCE(octet_length(NEW.email), 0), 'asked' WHERE NEW.user_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_team_members_gone;
CREATE TRIGGER kept_team_members_gone BEFORE DELETE ON team_members
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.user_id, 'database', -(256 + COALESCE(octet_length(OLD.email), 0)), 'told' WHERE OLD.user_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_team_members_changed;
CREATE TRIGGER kept_team_members_changed AFTER UPDATE OF email ON team_members
  WHEN NEW.user_id IS OLD.user_id AND (COALESCE(octet_length(NEW.email), 0)) - (COALESCE(octet_length(OLD.email), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.user_id, 'database', (COALESCE(octet_length(NEW.email), 0)) - (COALESCE(octet_length(OLD.email), 0)), 'asked' WHERE NEW.user_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_team_members_moved;
CREATE TRIGGER kept_team_members_moved AFTER UPDATE OF user_id ON team_members
  WHEN NEW.user_id IS NOT OLD.user_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.user_id, 'database', -(256 + COALESCE(octet_length(OLD.email), 0)), 'moved' WHERE OLD.user_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.user_id, 'database', 256 + COALESCE(octet_length(NEW.email), 0), 'moved' WHERE NEW.user_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_guest_networks_added;
CREATE TRIGGER kept_guest_networks_added AFTER INSERT ON guest_networks
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.network), 0), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_guest_networks_gone;
CREATE TRIGGER kept_guest_networks_gone BEFORE DELETE ON guest_networks
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.network), 0)), 'told' WHERE OLD.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_guest_networks_changed;
CREATE TRIGGER kept_guest_networks_changed AFTER UPDATE OF network ON guest_networks
  WHEN NEW.owner_id IS OLD.owner_id AND (COALESCE(octet_length(NEW.network), 0)) - (COALESCE(octet_length(OLD.network), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', (COALESCE(octet_length(NEW.network), 0)) - (COALESCE(octet_length(OLD.network), 0)), 'asked' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_guest_networks_moved;
CREATE TRIGGER kept_guest_networks_moved AFTER UPDATE OF owner_id ON guest_networks
  WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT OLD.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.network), 0)), 'moved' WHERE OLD.owner_id IS NOT NULL;
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT NEW.owner_id, 'database', 256 + COALESCE(octet_length(NEW.network), 0), 'moved' WHERE NEW.owner_id IS NOT NULL;
END;

DROP TRIGGER IF EXISTS kept_share_links_added;
CREATE TRIGGER kept_share_links_added AFTER INSERT ON share_links
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', 256, 'asked' FROM documents p WHERE p.id = NEW.document_id;
END;

DROP TRIGGER IF EXISTS kept_share_links_gone;
CREATE TRIGGER kept_share_links_gone AFTER DELETE ON share_links
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', -(256), 'told' FROM documents p WHERE p.id = OLD.document_id;
END;

DROP TRIGGER IF EXISTS kept_form_links_added;
CREATE TRIGGER kept_form_links_added AFTER INSERT ON form_links
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', 256 + COALESCE(octet_length(NEW.tab_name), 0) + COALESCE(octet_length(NEW.heading), 0), 'asked' FROM documents p WHERE p.id = NEW.document_id;
END;

DROP TRIGGER IF EXISTS kept_form_links_gone;
CREATE TRIGGER kept_form_links_gone AFTER DELETE ON form_links
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', -(256 + COALESCE(octet_length(OLD.tab_name), 0) + COALESCE(octet_length(OLD.heading), 0)), 'told' FROM documents p WHERE p.id = OLD.document_id;
END;

DROP TRIGGER IF EXISTS kept_form_links_told;
CREATE TRIGGER kept_form_links_told AFTER UPDATE OF tab_name, heading ON form_links
  WHEN (COALESCE(octet_length(NEW.tab_name), 0) + COALESCE(octet_length(NEW.heading), 0)) - (COALESCE(octet_length(OLD.tab_name), 0) + COALESCE(octet_length(OLD.heading), 0)) <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', (COALESCE(octet_length(NEW.tab_name), 0) + COALESCE(octet_length(NEW.heading), 0)) - (COALESCE(octet_length(OLD.tab_name), 0) + COALESCE(octet_length(OLD.heading), 0)), 'told' FROM documents p WHERE p.id = NEW.document_id;
END;

DROP TRIGGER IF EXISTS kept_image_grants_added;
CREATE TRIGGER kept_image_grants_added AFTER INSERT ON image_grants
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', 256, CASE WHEN 1 THEN 'told' ELSE 'asked' END FROM documents p WHERE p.id = NEW.document_id;
END;

DROP TRIGGER IF EXISTS kept_image_grants_gone;
CREATE TRIGGER kept_image_grants_gone AFTER DELETE ON image_grants
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', -(256), 'told' FROM documents p WHERE p.id = OLD.document_id;
END;

DROP TRIGGER IF EXISTS kept_kept_units_added;
CREATE TRIGGER kept_kept_units_added AFTER INSERT ON kept_units
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', NEW.bytes, CASE WHEN 1 THEN 'told' ELSE 'asked' END FROM documents p WHERE p.id = NEW.document_id;
END;

DROP TRIGGER IF EXISTS kept_kept_units_gone;
CREATE TRIGGER kept_kept_units_gone AFTER DELETE ON kept_units
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', -(OLD.bytes), 'told' FROM documents p WHERE p.id = OLD.document_id;
END;

DROP TRIGGER IF EXISTS kept_kept_units_changed;
CREATE TRIGGER kept_kept_units_changed AFTER UPDATE OF bytes ON kept_units
  WHEN NEW.bytes - OLD.bytes <> 0
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', NEW.bytes - OLD.bytes, CASE WHEN 1 THEN 'told' ELSE 'asked' END FROM documents p WHERE p.id = NEW.document_id;
END;

DROP TRIGGER IF EXISTS kept_document_tags_added;
CREATE TRIGGER kept_document_tags_added AFTER INSERT ON document_tags
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', 256, 'asked' FROM tags p WHERE p.id = NEW.tag_id;
END;

DROP TRIGGER IF EXISTS kept_document_tags_gone;
CREATE TRIGGER kept_document_tags_gone AFTER DELETE ON document_tags
BEGIN
  INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', -(256), 'told' FROM tags p WHERE p.id = OLD.tag_id;
END;
