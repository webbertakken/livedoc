-- Header and footer presets (docs/specs/035-pdf-documents/document-tools.md "Presets"): a person's named settings of a
-- header and footer set, owner-scoped as custom stamps are, guests included. Its settings are kept whole, as JSON.
-- Oldest first.
CREATE TABLE header_footer_presets (
  id         TEXT    PRIMARY KEY,
  owner_id   TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  settings   TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX header_footer_presets_owner_created ON header_footer_presets (owner_id, created_at);
