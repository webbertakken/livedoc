-- A folder set to sync to a reMarkable tablet (docs/specs/020-import-export/remarkable-import.md "Folders that sync to
-- the tablet"): the folder's own setting, `0` or `1`, off until set. Every folder inside one that has it on is synced
-- through it; that is read by a walk of the tree, never stored. Team folders never carry it.

ALTER TABLE folders ADD COLUMN remarkable_sync INTEGER NOT NULL DEFAULT 0;
