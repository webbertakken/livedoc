-- A room ticket carries when what admitted its holder ends by itself: a share link's end, a session token's
-- (docs/specs/015-api/api.md "An admission has an end"). Null when nothing about it ends before the room's own hold.
ALTER TABLE ws_tickets ADD COLUMN ends_at INTEGER;
