-- The AI daily allowance (docs/specs/007-editor/ai-assistance.md "Daily allowance"): how many model requests each
-- allowance has taken on one UTC day. `day` is `YYYY-MM-DD`; `bucket` the SHA-256 hex of `ip:<key>`,
-- `account:<id>` or `total`, so no address or account id is stored in the clear. The daily sweep deletes every day
-- older than yesterday.
CREATE TABLE ai_daily_usage (
  day TEXT NOT NULL,
  bucket TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, bucket)
);
