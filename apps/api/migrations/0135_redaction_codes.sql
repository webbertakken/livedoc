-- Redaction codes (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): a person's named sets
-- of codes, owner-scoped as custom stamps are, guests included. A set's codes are its JSON list of { code, meaning },
-- in the order made; `shipped` names the shipped set it was given as while it is unchanged. Oldest first.
CREATE TABLE redaction_code_sets (
  id         TEXT    PRIMARY KEY,
  owner_id   TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  codes      TEXT    NOT NULL,
  shipped    TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX redaction_code_sets_owner_created ON redaction_code_sets (owner_id, created_at);
-- An owner given the shipped sets, once: deleted, they stay deleted.
CREATE TABLE redaction_code_owners (
  owner_id   TEXT    PRIMARY KEY,
  shipped_at INTEGER NOT NULL
);
