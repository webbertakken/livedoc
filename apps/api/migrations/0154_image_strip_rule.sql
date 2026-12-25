-- Which strip rule a stored picture's bytes passed (docs/specs/009-elements/images.md "What a stored picture holds"):
-- 0 for those stored before the rule had a number. The sweep takes the rows below today's rule by this index, so it
-- reads nothing once every picture has passed.
ALTER TABLE images ADD COLUMN strip_rule INTEGER NOT NULL DEFAULT 0;
CREATE INDEX images_strip_rule_idx ON images (strip_rule);
