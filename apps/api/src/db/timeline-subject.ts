// Whom an event is about, when that is somebody other than its actor (docs/specs/013-workspace/timeline.md §3.5): the
// member an admin removed or gave another role, and whoever an action was assigned to. Deleting that person's account
// leaves the event to the people who still have it, about nobody.

import type { Env } from '../types';

// The words are the recorders' own for a person they know no name of (timeline/team-events.ts,
// timeline/document-events.ts). The event's own id stands where the person's was, which keeps `source_id` unique.
export async function forgetTimelineSubject(env: Env, ownerId: string): Promise<void> {
  const [members, assignees] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE timeline_events
          SET source_id = replace(source_id, ':' || ?1 || ':', ':' || id || ':'),
              description = CASE WHEN json_extract(snapshot, '$.memberName') IS NULL THEN description
                ELSE CASE event_type WHEN 'team_role_changed' THEN 'A member' ELSE 'Someone' END
                  || substr(description, length(json_extract(snapshot, '$.memberName')) + 1) END,
              snapshot = json_set(snapshot, '$.memberName', NULL)
        WHERE source_type = 'team'
          AND event_type IN ('team_member_removed', 'team_role_changed')
          AND instr(source_id, ':' || ?1 || ':') > 0`,
    ).bind(ownerId),
    env.DB.prepare(
      `UPDATE timeline_events
          SET description = json_extract(snapshot, '$.actionName'),
              snapshot = json_set(snapshot, '$.assigneeId', NULL, '$.assigneeName', NULL)
        WHERE source_type = 'document'
          AND event_type = 'action_assigned'
          AND json_extract(snapshot, '$.assigneeId') = ?1`,
    ).bind(ownerId),
  ]);
  console.info(
    `[timeline] subject-forgotten team=${members?.meta?.changes ?? 0} assigned=${assignees?.meta?.changes ?? 0}`,
  );
}
