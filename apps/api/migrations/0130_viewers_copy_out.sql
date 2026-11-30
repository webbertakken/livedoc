-- Copy out (docs/specs/013-workspace/copy-out.md): whether the people a document is shared with below Editor (Viewers
-- and Participants) may download, print, make a copy and copy. On (1) by default, so every existing document keeps
-- what its visitors could do; whoever may share the document turns it off.
ALTER TABLE documents ADD COLUMN viewers_copy_out INTEGER NOT NULL DEFAULT 1;
