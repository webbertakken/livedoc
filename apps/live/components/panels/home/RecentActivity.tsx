'use client';

// Recent Activity (docs/specs/013-workspace/explorer-home.md "Recent Activity"): what everyone did to documents the
// person can open, the person included as You, under day headings, with no filter controls. A quiet See
// timeline link at the end of the section's heading row opens the Timeline; it
// sits there so it never moves when the entries land.

import { useMemo } from 'react';
import { isNewEvent } from '@livedoc/ui';
import type { HomeGroup } from '@livedoc/api-schema';
import { HOME_COPY } from '@/app/explorer/home/home-copy';
import { useNow } from '@/hooks/ui/useNow';
import { groupsByDay, latestByOthersAt } from '@/app/explorer/home/home-model';
import { RecentActivitySkeleton } from './HomeSkeletons';
import { ActionEntry, SummaryEntry } from './RecentActivityEntry';
import { HomeSection } from './HomeSection';
import { MUTED } from './home-styles';

export function RecentActivity({
  groups,
  loading,
  lastSeenAt,
  timelineHref,
  onSeeTimeline,
}: {
  groups: HomeGroup[];
  loading: boolean;
  /** The unread mark before this visit: newer entries are New. */
  lastSeenAt: number | undefined;
  /** The Timeline page, for the link's href (new tab, copy link). */
  timelineHref: string;
  /** In-app navigation to the Timeline. */
  onSeeTimeline: () => void;
}) {
  const now = useNow(false);
  const days = useMemo(() => groupsByDay(groups, now), [groups, now]);
  // Only what someone else did is new to the reader (explorer-home.md "Unread").
  const isNewTo = (at: number | null) => at !== null && isNewEvent(at, lastSeenAt, now);
  // Nothing from anyone: Home leaves the section out rather than show a second empty state
  // (explorer-home.md "Recent Activity"). It is the page's last section, so nothing moves when it goes.
  if (!loading && days.length === 0) return null;
  return (
    <HomeSection
      id="recent-activity"
      title={HOME_COPY.recentActivity}
      busy={loading}
      // See Timeline once the entries are in: an empty section is not drawn at all.
      link={
        loading
          ? undefined
          : { href: timelineHref, label: HOME_COPY.seeTimeline, onNavigate: onSeeTimeline }
      }
    >
      {loading ? (
        <RecentActivitySkeleton />
      ) : (
        <div className="flex flex-col gap-3">
          {days.map((day) => (
            <div key={day.day}>
              <h3 id={`home-day-${day.day}`} className={`mb-1 px-2 text-supporting ${MUTED}`}>
                {day.label}
              </h3>
              <ul className="flex flex-col gap-1">
                {day.groups.flatMap((group) =>
                  group.summary
                    ? [
                        <SummaryEntry
                          key={group.id}
                          group={group}
                          isNew={isNewTo(latestByOthersAt(group))}
                        />,
                      ]
                    : group.actions.map((action) => (
                        <ActionEntry
                          key={action.id}
                          group={group}
                          action={action}
                          isNew={
                            !group.people.find((p) => p.id === action.personId)?.you &&
                            isNewTo(action.occurredAt)
                          }
                        />
                      )),
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
    </HomeSection>
  );
}
