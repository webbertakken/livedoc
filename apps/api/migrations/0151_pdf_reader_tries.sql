-- A mark for each time a server's PDF engine starts on a file, gone when it answered (docs/specs/035-pdf-documents/
-- performance.md "A try leaves a mark"). `blob` is the file's own key and `engine` the version that tried it; `work` is
-- `read` or `draw`; `failed` is 1 once the try is known to have ended in nothing.
CREATE TABLE pdf_reader_tries (
  id TEXT PRIMARY KEY,
  blob TEXT NOT NULL,
  engine TEXT NOT NULL,
  work TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  failed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX pdf_reader_tries_blob ON pdf_reader_tries (blob, engine);
