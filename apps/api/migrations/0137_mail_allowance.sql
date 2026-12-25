-- The mails counted against a ceiling (docs/specs/014-identity/transactional-email.md "Ceilings"): how many
-- one limit has taken in one window. `bucket` is the SHA-256 hex of the limit's name and its window's length, so no
-- address, account or network is stored in the clear; `ends_at` is when the window ends (ms). The daily sweep deletes
-- every window that has ended.
CREATE TABLE mail_allowance (
  bucket TEXT NOT NULL,
  ends_at INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, ends_at)
);
CREATE INDEX mail_allowance_ends_idx ON mail_allowance (ends_at);
