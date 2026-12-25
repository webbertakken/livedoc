-- The public usage summary as the dashboard reads it (docs/specs/017-telemetry/telemetry.md "The stored summary"): one
-- row, written by the scheduled run, so an open read never walks the counted events. `body` is the answer's JSON and
-- `generated_at` (ms) the run it was made in.
CREATE TABLE telemetry_summary (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  generated_at INTEGER NOT NULL,
  body TEXT NOT NULL
);
