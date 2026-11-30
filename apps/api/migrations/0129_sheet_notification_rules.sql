-- A spreadsheet's notification rules per person (docs/specs/029-sheets/settings.md "Notification rules"): how often one
-- account is emailed when anyone else changes one spreadsheet, or a form's response lands in it, as Google Sheets'
-- Tools > Notification Settings > Notification Rules. A person with no row has no rule; a row is never both 'never'.
-- `saved_at` bounds what a rule hears: the writes stored after it. Choices only, never content; a document's rows go
-- with it, and an account's with the account (db/account.ts).
CREATE TABLE sheet_notification_rules (
  document_id  TEXT    NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  owner_id     TEXT    NOT NULL,
  changes      TEXT    NOT NULL CHECK (changes IN ('never', 'right-away', 'daily')),
  form         TEXT    NOT NULL CHECK (form IN ('never', 'right-away', 'daily')),
  saved_at     INTEGER NOT NULL,
  PRIMARY KEY (document_id, owner_id)
);
CREATE INDEX sheet_notification_rules_owner ON sheet_notification_rules (owner_id);
