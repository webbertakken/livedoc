-- Whether an approval made the token for a client that asked (docs/specs/015-api/public-api-and-tokens.md §3.4 "What
-- a connection may delete"): 0 = its owner made it by hand in Settings. 1 is the default, so a token whose maker
-- nobody says is held to less, never to more.
ALTER TABLE api_tokens ADD COLUMN connection INTEGER NOT NULL DEFAULT 1;

-- A token made in Settings leaves "API Token Created" on its owner's Timeline, and an approval leaves nothing.
UPDATE api_tokens SET connection = 0
 WHERE EXISTS (
   SELECT 1 FROM timeline_events e
    WHERE e.source_type = 'account' AND e.source_id = api_tokens.id AND e.event_type = 'token_created'
 );
