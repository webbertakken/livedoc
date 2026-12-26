// The room's schema step for what a document holds outside itself (docs/specs/009-elements/images.md "What holds an
// image"; docs/specs/006-document/blob-store.md "Holds and retention"): a column where each version says what it holds,
// null until it was read; and the triggers that tell D1 again when something the document could bring back is taken or
// gone. A PDF document's versions tell their tab already (pdf-documents/pdf-terms.ts).
import { outboxTrigger } from '../document-room/outbox-trigger';

/** A history record of a cell that held a picture: its input as the store writes one. */
export const HELD_A_PICTURE = (row = '') => `substr(${row}input, 1, 7) = '{"img":'`;
/** A history record of a sheet whose layout may place one. */
export const LAID_A_PICTURE = (row = '') => `${row}layout LIKE '%"imageId"%'`;

const imagesOfTab = (row: 'NEW' | 'OLD') =>
  `SELECT document_id, 'images', '' FROM document_tabs WHERE tab_id = ${row}.tab_id`;

// What is stored already tells itself whole on the room's next drain.
export const HOLDS_STEP = `
ALTER TABLE text_document_versions ADD COLUMN holds TEXT;
ALTER TABLE pdf_versions ADD COLUMN holds TEXT;
${outboxTrigger('outbox_text_version_insert', 'AFTER INSERT ON text_document_versions', imagesOfTab('NEW'))}
${outboxTrigger('outbox_text_version_delete', 'AFTER DELETE ON text_document_versions', imagesOfTab('OLD'))}

CREATE INDEX IF NOT EXISTS sheet_history_cells_pictures ON sheet_history_cells (document_id, input)
  WHERE ${HELD_A_PICTURE()};
${outboxTrigger(
  'outbox_history_cell_picture_gone',
  'AFTER DELETE ON sheet_history_cells',
  `SELECT OLD.document_id, 'images', '' WHERE ${HELD_A_PICTURE('OLD.')}`,
)}
${outboxTrigger(
  'outbox_history_sheet_picture_gone',
  'AFTER DELETE ON sheet_history_sheets',
  `SELECT OLD.document_id, 'images', '' WHERE ${LAID_A_PICTURE('OLD.')}`,
)}
${outboxTrigger(
  'outbox_pages_backup_gone',
  'AFTER DELETE ON pages_migration_backup',
  "SELECT OLD.document_id, 'images', ''",
)}

INSERT OR REPLACE INTO outbox (document_id, kind, key) SELECT id, 'images', '' FROM document;
INSERT OR REPLACE INTO outbox (document_id, kind, key)
  SELECT dt.document_id, 'tab', dt.tab_id FROM document_tabs dt
   WHERE EXISTS (SELECT 1 FROM pdf_versions v WHERE v.tab_id = dt.tab_id);
`;
