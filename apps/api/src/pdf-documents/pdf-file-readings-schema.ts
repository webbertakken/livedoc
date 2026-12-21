// The room's table of its PDF stored files as read for search (pdf-search-text.ts); its own module, so the schema
// loads none of the reading.

/** The room's readings of its stored files, one a stored file; a stored file never changes, so neither does its row. */
export const PDF_FILE_READINGS_STEP = `
CREATE TABLE IF NOT EXISTS pdf_file_readings (
  blob     TEXT    PRIMARY KEY,
  reading  TEXT    NOT NULL,
  read_at  INTEGER NOT NULL
);
`;
