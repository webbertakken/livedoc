-- The visit counter as counters (docs/specs/017-telemetry/telemetry.md "What is stored"): one row for each event of a
-- UTC day, in place of one for each time it happened. The dashboard asks for nothing finer, and a day has a ceiling on
-- its rows, so a flood of visits makes numbers larger and never the database. `type` is '' for an event without one.
CREATE TABLE event_counts (
  day TEXT NOT NULL,
  category TEXT NOT NULL,
  action TEXT NOT NULL,
  type TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, category, action, type)
) WITHOUT ROWID;

INSERT INTO event_counts (day, category, action, type, count)
SELECT date(ts / 1000, 'unixepoch'), category, action, COALESCE(type, ''), COUNT(*)
  FROM events
 GROUP BY 1, 2, 3, 4;

DROP TABLE events;
