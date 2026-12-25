-- Who sent a team invite (docs/specs/013-workspace/teams.md "Reminders and expiry"): the reminders count against that
-- account's email ceilings, like the invite itself. Null on a creator's or a link joiner's row, on an invite from
-- before this column, and once the inviter's account is gone.
ALTER TABLE team_members ADD COLUMN invited_by TEXT;
