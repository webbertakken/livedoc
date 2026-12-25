-- Who pays for the rows a room writes for the session this ticket admits (docs/specs/016-platform/written-rows.md
-- "Who pays"): a group and a salted hash, never an account id or an address. NULL: the network the socket comes from.
ALTER TABLE ws_tickets ADD COLUMN payer TEXT NULL;
