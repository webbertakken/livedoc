'use client';

// The overview of a drawn design's list of places (docs/specs/013-workspace/explorer-designs.md): every document, the
// two halves by whose hand made them, then what waits and what happened.
import {
  DocumentIcon,
  InboxIcon,
  PencilIcon,
  ShareIcon,
  SparkleIcon,
  StarIcon,
  TimelineIcon,
} from '@/components/primitives/explorer-icons';
import { useExplorer } from '../../ExplorerContext';
import { inboxBadge } from '../../sidebar/inbox-badge';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import { trackSidebar } from '../../sidebar/sidebar-telemetry';
import { SidebarRow } from '../../sidebar/SidebarRow';
import { countOrigins, ORIGIN_LABELS, setOrigin, useOrigin, type Origin } from './origin';
import { useMemo } from 'react';

export const EVERYTHING_LABEL = 'Everything';

export function OverviewRows() {
  const { selected, go, shared, activity, everything, ownerId, favouriteIds } = useExplorer();
  const origin = useOrigin();
  const counts = useMemo(() => countOrigins(everything, ownerId ?? ''), [everything, ownerId]);
  const home = selected.kind === 'home';
  const openHome = (next: Origin) => () => {
    trackSidebar('Home');
    setOrigin(next);
    go({ kind: 'home' });
  };
  return (
    <>
      <SidebarRow
        icon={<DocumentIcon />}
        label={EVERYTHING_LABEL}
        textLabel={EVERYTHING_LABEL}
        selected={home && (origin === 'all' || origin === 'others')}
        onActivate={openHome('all')}
        depth={0}
        badge={counts.all}
        quietBadge
      />
      <SidebarRow
        icon={<PencilIcon />}
        label={ORIGIN_LABELS.you}
        textLabel={ORIGIN_LABELS.you}
        selected={home && origin === 'you'}
        onActivate={openHome('you')}
        depth={0}
        badge={counts.you}
        quietBadge
      />
      <SidebarRow
        icon={<SparkleIcon />}
        label={ORIGIN_LABELS.generated}
        textLabel={ORIGIN_LABELS.generated}
        selected={home && origin === 'generated'}
        onActivate={openHome('generated')}
        depth={0}
        badge={counts.generated}
        quietBadge
      />
      <SidebarRow
        icon={<StarIcon />}
        label="Favourites"
        textLabel="Favourites"
        selected={selected.kind === 'favourites'}
        onActivate={() => go({ kind: 'favourites' })}
        depth={0}
        badge={favouriteIds.size || undefined}
        quietBadge
      />
      <SidebarRow
        icon={<ShareIcon />}
        label={SIDEBAR_LABELS.shared}
        textLabel={SIDEBAR_LABELS.shared}
        selected={selected.kind === 'shared'}
        onActivate={() => {
          trackSidebar('SharedWithMe');
          go({ kind: 'shared' });
        }}
        depth={0}
        badge={shared.length || undefined}
        quietBadge
      />
      <SidebarRow
        icon={<InboxIcon />}
        label={SIDEBAR_LABELS.inbox}
        textLabel={SIDEBAR_LABELS.inbox}
        selected={selected.kind === 'inbox'}
        onActivate={() => {
          trackSidebar('Inbox');
          go({ kind: 'inbox' });
        }}
        depth={0}
        badge={inboxBadge(activity) || undefined}
      />
      <SidebarRow
        icon={<TimelineIcon />}
        label={SIDEBAR_LABELS.timeline}
        textLabel={SIDEBAR_LABELS.timeline}
        selected={selected.kind === 'timeline'}
        onActivate={() => {
          trackSidebar('Timeline');
          go({ kind: 'timeline' });
        }}
        depth={0}
      />
    </>
  );
}
