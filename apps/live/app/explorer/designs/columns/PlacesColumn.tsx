'use client';

// The first column (docs/specs/013-workspace/explorer-designs.md "Columns"): every place, flat, since the folders in
// one open beside it.
import { useRef } from 'react';
import {
  InviteIcon,
  MyDocumentsIcon,
  PlusIcon,
  TagIcon,
  TeamIcon,
  ThisBrowserIcon,
} from '@/components/primitives/explorer-icons';
import { useSignInAvailable } from '@/lib/auth-config';
import { useExplorer } from '../../ExplorerContext';
import { LIBRARY_PAGES } from '../../sidebar/library-pages';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import { SidebarGroup } from '../../sidebar/SidebarGroup';
import { SidebarRow } from '../../sidebar/SidebarRow';
import { SidebarSignInNudge } from '../../sidebar/SidebarSignInNudge';
import { TrashSidebarRow } from '../../sidebar/TrashSidebarRow';
import { useTreeNavigation } from '../../sidebar/useTreeNavigation';
import { useExplorerDropTarget } from '../../useExplorerDropTarget';
import { OverviewRows } from '../kit/OverviewRows';

export function PlacesColumn() {
  const { selected, go, teams, teamsEnabled, invites, setTeamModalOpen, offlineDocuments } =
    useExplorer();
  const nav = useRef<HTMLElement>(null);
  const keyboard = useTreeNavigation(nav);
  const signInAvailable = useSignInAvailable();
  return (
    <nav
      ref={nav}
      data-places=""
      aria-label="Explorer"
      {...keyboard}
      className="hidden w-54 shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50 px-2 py-3 md:block dark:border-slate-700 dark:bg-slate-950"
    >
      <SidebarGroup id="overview" divider="separators" first>
        <OverviewRows />
      </SidebarGroup>
      <SidebarGroup
        id="spaces"
        divider="titles"
        after={!teamsEnabled && signInAvailable ? <SidebarSignInNudge /> : null}
      >
        <SpaceRow
          teamId={null}
          label={SIDEBAR_LABELS.myDocuments}
          selected={selected.kind === 'all' || selected.kind === 'folder'}
          onOpen={() => go({ kind: 'all' })}
        />
        {teams.map((team) => (
          <SpaceRow
            key={team.id}
            teamId={team.id}
            label={team.name}
            selected={selected.kind === 'team' && selected.id === team.id}
            onOpen={() => go({ kind: 'team', id: team.id })}
          />
        ))}
        {invites.length > 0 ? (
          <SidebarRow
            icon={<InviteIcon />}
            label={SIDEBAR_LABELS.invites}
            textLabel={SIDEBAR_LABELS.invites}
            selected={selected.kind === 'invites'}
            onActivate={() => go({ kind: 'invites' })}
            depth={0}
            badge={invites.length}
          />
        ) : null}
        {teamsEnabled ? (
          <SidebarRow
            icon={<PlusIcon />}
            label={SIDEBAR_LABELS.newTeam}
            textLabel={SIDEBAR_LABELS.newTeam}
            selected={false}
            onActivate={() => setTeamModalOpen(true)}
            depth={0}
          />
        ) : null}
      </SidebarGroup>
      <SidebarGroup id="more" divider="titles">
        {offlineDocuments.length > 0 || selected.kind === 'offline' ? (
          <SidebarRow
            icon={<ThisBrowserIcon />}
            label={SIDEBAR_LABELS.thisBrowser}
            textLabel={SIDEBAR_LABELS.thisBrowser}
            selected={selected.kind === 'offline'}
            onActivate={() => go({ kind: 'offline' })}
            depth={0}
            badge={offlineDocuments.length || undefined}
          />
        ) : null}
        <SidebarRow
          icon={<TagIcon />}
          label={SIDEBAR_LABELS.tags}
          textLabel={SIDEBAR_LABELS.tags}
          selected={selected.kind === 'tags'}
          onActivate={() => go({ kind: 'tags' })}
          depth={0}
        />
        {LIBRARY_PAGES.map(({ kind, label, Icon }) => (
          <SidebarRow
            key={kind}
            icon={<Icon />}
            label={label}
            textLabel={label}
            selected={selected.kind === kind}
            onActivate={() => go({ kind })}
            depth={0}
          />
        ))}
        <TrashSidebarRow />
      </SidebarGroup>
    </nav>
  );
}

/** A space, which also takes a document dropped on it. */
function SpaceRow({
  teamId,
  label,
  selected,
  onOpen,
}: {
  teamId: string | null;
  label: string;
  selected: boolean;
  onOpen: () => void;
}) {
  const drop = useExplorerDropTarget({ teamId, folderId: null });
  return (
    <SidebarRow
      icon={teamId ? <TeamIcon /> : <MyDocumentsIcon />}
      label={label}
      textLabel={label}
      selected={selected}
      onActivate={onOpen}
      depth={0}
      rowProps={drop.handlers}
      highlighted={drop.isDragOver}
    />
  );
}
