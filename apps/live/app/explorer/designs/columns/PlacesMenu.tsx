'use client';

// The left menu of Columns (docs/specs/013-workspace/explorer-designs.md "Columns"): three places to start from, then
// the person's own folders with all the room there is, and what is looked up now and then at the foot.
import { useRef, type ReactNode } from 'react';
import {
  HomeIcon,
  InboxIcon,
  LibraryIcon,
  ShareIcon,
  ThisBrowserIcon,
} from '@/components/primitives/explorer-icons';
import { useSignInAvailable } from '@/lib/auth-config';
import { useExplorer } from '../../ExplorerContext';
import type { SelectedNode } from '../../views';
import { inboxBadge } from '../../sidebar/inbox-badge';
import { SIDEBAR_LABELS, type SidebarRowKind } from '../../sidebar/sidebar-structure';
import { trackSidebar } from '../../sidebar/sidebar-telemetry';
import { SidebarRow } from '../../sidebar/SidebarRow';
import { SpacesGroup } from '../../sidebar/SpacesGroup';
import { TrashSidebarRow } from '../../sidebar/TrashSidebarRow';
import { useTreeNavigation } from '../../sidebar/useTreeNavigation';
import { LIBRARY_FIRST, inLibrary } from './library';

/** The places every document is looked at from, wherever it lives. */
const FROM_HOME = new Set<SelectedNode['kind']>(['home', 'recent', 'search']);

export function PlacesMenu({ onPick }: { onPick: () => void }) {
  const { selected, go, activity, teams, teamsEnabled, invites, offlineDocuments } = useExplorer();
  const signInAvailable = useSignInAvailable();
  const nav = useRef<HTMLElement>(null);
  const keyboard = useTreeNavigation(nav);
  const spaces: SidebarRowKind[] = ['myDocuments'];
  if (teamsEnabled) {
    spaces.push('teams');
    if (invites.length > 0 || selected.kind === 'invites') spaces.push('invites');
    // Making the first team is offered here; after that it is in More.
    if (teams.length === 0) spaces.push('newTeam');
  } else if (signInAvailable) spaces.push('signInNudge');
  return (
    <nav
      ref={nav}
      data-places=""
      aria-label="Explorer"
      {...keyboard}
      // After the row acted, so the address names what was picked here.
      onClick={onPick}
      className="flex min-h-0 flex-1 flex-col"
    >
      <Tree label="Start">
        <SidebarRow
          icon={<HomeIcon />}
          label={SIDEBAR_LABELS.home}
          textLabel={SIDEBAR_LABELS.home}
          selected={FROM_HOME.has(selected.kind)}
          onActivate={() => {
            trackSidebar('Home');
            go({ kind: 'home' });
          }}
          depth={0}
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
          icon={<ShareIcon />}
          label={SIDEBAR_LABELS.shared}
          textLabel={SIDEBAR_LABELS.shared}
          selected={selected.kind === 'shared'}
          onActivate={() => {
            trackSidebar('SharedWithMe');
            go({ kind: 'shared' });
          }}
          depth={0}
        />
      </Tree>
      <div className="-mx-2 my-2 min-h-0 flex-1 overflow-y-auto border-y border-slate-200 px-2 py-2 dark:border-slate-700">
        <SpacesGroup rows={spaces} divider="separators" first />
        {offlineDocuments.length > 0 || selected.kind === 'offline' ? (
          <Tree label={SIDEBAR_LABELS.thisBrowser}>
            <SidebarRow
              icon={<ThisBrowserIcon />}
              label={SIDEBAR_LABELS.thisBrowser}
              textLabel={SIDEBAR_LABELS.thisBrowser}
              selected={selected.kind === 'offline'}
              onActivate={() => go({ kind: 'offline' })}
              depth={0}
            />
          </Tree>
        ) : null}
      </div>
      <Tree label="More">
        <SidebarRow
          icon={<LibraryIcon />}
          label={SIDEBAR_LABELS.library}
          textLabel={SIDEBAR_LABELS.library}
          selected={inLibrary(selected.kind)}
          onActivate={() => {
            trackSidebar('Library');
            go(LIBRARY_FIRST);
          }}
          depth={0}
        />
        <TrashSidebarRow />
      </Tree>
    </nav>
  );
}

/** A few rows of the menu, one tree of its own as every group of rows is. */
function Tree({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul role="tree" aria-label={label} className="shrink-0">
      {children}
    </ul>
  );
}
