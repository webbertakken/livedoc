-- The events a team keeps about somebody whose account is gone name nobody (docs/specs/013-workspace/timeline.md §3.5).
-- A deletion does this itself (src/db/timeline-subject.ts); this does it for the accounts deleted before it did. Gone is
-- having neither an account row nor a participant row, both of which a deletion removes.
UPDATE timeline_events
   SET source_id = json_extract(snapshot, '$.teamId') || ':' || id
         || CASE event_type WHEN 'team_role_changed' THEN ':role' ELSE ':removed' END,
       description = CASE event_type WHEN 'team_role_changed' THEN 'A member' ELSE 'Someone' END
         || substr(description, length(json_extract(snapshot, '$.memberName')) + 1),
       snapshot = json_set(snapshot, '$.memberName', NULL)
 WHERE id IN (
   SELECT id FROM (
     SELECT id,
            substr(
              source_id,
              length(json_extract(snapshot, '$.teamId')) + 2,
              length(source_id) - length(json_extract(snapshot, '$.teamId')) - 1
                - CASE event_type WHEN 'team_role_changed' THEN length(':role') ELSE length(':removed') END
            ) AS person
       FROM timeline_events
      WHERE source_type = 'team'
        AND event_type IN ('team_member_removed', 'team_role_changed')
        AND json_extract(snapshot, '$.memberName') IS NOT NULL
   )
   WHERE person <> 'unknown'
     AND NOT EXISTS (SELECT 1 FROM identity_users u WHERE u.id = person)
     AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.id = person)
 );

-- An action somebody assigned to themselves is left alone: a guest may have no participant row.
UPDATE timeline_events
   SET description = json_extract(snapshot, '$.actionName'),
       snapshot = json_set(snapshot, '$.assigneeId', NULL, '$.assigneeName', NULL)
 WHERE source_type = 'document'
   AND event_type = 'action_assigned'
   AND json_extract(snapshot, '$.assigneeId') IS NOT NULL
   AND json_extract(snapshot, '$.assigneeId') IS NOT actor_id
   AND NOT EXISTS (SELECT 1 FROM identity_users u WHERE u.id = json_extract(snapshot, '$.assigneeId'))
   AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.id = json_extract(snapshot, '$.assigneeId'));
