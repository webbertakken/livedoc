-- A kept drawn signature (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): a custom stamp marked for
-- signing, 'signature' or 'initials'; NULL for a stamp, as every one made before is. Capped by its kind, apart from
-- the stamps.
ALTER TABLE custom_stamps ADD COLUMN signing TEXT;
