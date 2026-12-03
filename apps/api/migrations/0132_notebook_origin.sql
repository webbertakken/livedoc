-- What a reMarkable notebook made, per docs/specs/020-import-export/remarkable-import.md "Notebook origin".
--
-- `notebook_origin` is the notebook a document was made from (JSON: notebookId, modifiedAt, syncedAt and its pages'
-- tabs and revisions); `notebook_notes` the notebooks whose notes a board took (JSON list). Both nullable, written
-- only by a create or a PUT that carries them, and never by a copy. `notebook_id` is read from the origin so a
-- re-import finds the caller's document by the notebook's id through an index, not a scan.

ALTER TABLE documents ADD COLUMN notebook_origin TEXT;
ALTER TABLE documents ADD COLUMN notebook_notes TEXT;
ALTER TABLE documents ADD COLUMN notebook_id TEXT
  GENERATED ALWAYS AS (CASE WHEN json_valid(notebook_origin) THEN json_extract(notebook_origin, '$.notebookId') END)
  VIRTUAL;

CREATE INDEX idx_documents_notebook ON documents(owner_id, notebook_id) WHERE notebook_id IS NOT NULL;
