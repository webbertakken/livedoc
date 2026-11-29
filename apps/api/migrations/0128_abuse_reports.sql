-- Abuse reports the Abuse Reports board could not take (docs/specs/016-platform/abuse-reports.md "Filing" step 6):
-- kept with the reason, refiled on the bug reports' schedule, deleted once filed. `owner_id` is the notifier's id
-- (NULL for anonymous); `filing` the report as filed (JSON), its identity kept in `owner_id` and `notifier_kind` so an
-- account deletion or a guest's sign-up reaches it.
CREATE TABLE abuse_reports (
  id TEXT PRIMARY KEY,
  owner_id TEXT,
  notifier_kind TEXT NOT NULL,
  filing TEXT NOT NULL,
  reason TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_attempt_at INTEGER NOT NULL
);
CREATE INDEX idx_abuse_reports_created ON abuse_reports (created_at);
CREATE INDEX idx_abuse_reports_owner ON abuse_reports (owner_id);
