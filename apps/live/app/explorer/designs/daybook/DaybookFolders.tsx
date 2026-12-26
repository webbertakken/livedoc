'use client';

// The Daybook's folders (docs/specs/013-workspace/explorer-designs.md "Daybook"): at the root a contents page of every
// space, each folder with the folders in it; in a folder, just what it holds.
import { useMemo } from 'react';
import { FolderSolidIcon, PlusIcon } from '@/components/primitives/explorer-icons';
import { useExplorer } from '../../ExplorerContext';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import { useDesignFolder } from '../kit/folder-entry';
import type { DesignList, ListedFolder } from '../kit/useDesignList';
import { useOpenTeamFolder } from '../useOpenTeamFolder';
import { MarginSection } from './DaybookStream';

type Inner = { id: string; name: string; open: () => void };
const GRID = 'grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3';

export function DaybookFolders({ list }: { list: DesignList }) {
  const {
    selected,
    childrenByParent,
    go,
    teams,
    teamFolders,
    teamDocuments,
    teamsEnabled,
    setTeamModalOpen,
  } = useExplorer();
  const openTeamFolder = useOpenTeamFolder();
  const root = selected.kind === 'all' && !list.narrowed;
  const spaces = useMemo(
    () =>
      root
        ? teams.map((team) => ({
            team,
            folders: teamFolders
              .filter((f) => f.teamId === team.id && f.parentId === null)
              .map((f): ListedFolder => ({
                id: f.id,
                name: f.name,
                count: teamDocuments.filter((d) => d.folderId === f.id).length,
                latest: [],
                open: () => openTeamFolder(team.id, f.id),
                teamId: team.id,
                own: null,
              })),
          }))
        : [],
    [root, teams, teamFolders, teamDocuments, openTeamFolder],
  );
  const loose = (teamId: string) => {
    const count = teamDocuments.filter((d) => d.team.id === teamId).length;
    return `${count} ${count === 1 ? 'document' : 'documents'}`;
  };
  const inner = (folder: ListedFolder): Inner[] =>
    folder.teamId === null
      ? (childrenByParent.get(folder.id) ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          open: () => go({ kind: 'folder', id: f.id }),
        }))
      : teamFolders
          .filter((f) => f.parentId === folder.id)
          .map((f) => ({
            id: f.id,
            name: f.name,
            open: () => openTeamFolder(f.teamId, f.id),
          }));
  return (
    <>
      {list.folders.length > 0 ? (
        <MarginSection label={root ? SIDEBAR_LABELS.myDocuments : 'Folders'}>
          <ul className={GRID}>
            {list.folders.map((folder) => (
              <FolderBlock key={folder.id} folder={folder} inner={inner(folder)} />
            ))}
          </ul>
        </MarginSection>
      ) : null}
      {spaces.map(({ team, folders }) => (
        <MarginSection
          key={team.id}
          label={team.name}
          onOpen={() => go({ kind: 'team', id: team.id })}
        >
          {folders.length > 0 ? (
            <ul className={GRID}>
              {folders.map((folder) => (
                <FolderBlock key={folder.id} folder={folder} inner={inner(folder)} />
              ))}
            </ul>
          ) : (
            <p className="py-1 text-body text-slate-500 dark:text-slate-400">
              {`${loose(team.id)} not in a folder`}
            </p>
          )}
        </MarginSection>
      ))}
      {root && teamsEnabled ? (
        <MarginSection label="Teams">
          <button
            type="button"
            onClick={() => setTeamModalOpen(true)}
            className="-ml-2 inline-flex min-h-field items-center gap-2 rounded-control px-2 text-body text-slate-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <PlusIcon />
            New Team
          </button>
        </MarginSection>
      ) : null}
    </>
  );
}

function FolderBlock({ folder, inner }: { folder: ListedFolder; inner: Inner[] }) {
  const { root, isDragOver, rename, marks, menuButton, menu } = useDesignFolder(folder);
  return (
    <li
      {...root}
      className={`group -mx-2 min-w-0 rounded-menu px-2 py-1.5 transition-colors hover:bg-white dark:hover:bg-slate-800 ${isDragOver ? 'bg-white ring-2 ring-brand-500 dark:bg-slate-800' : ''}`}
    >
      <div className="flex min-h-row items-center gap-2">
        <span
          aria-hidden
          className="shrink-0 text-brand-700 dark:text-brand-400 [&_svg]:size-icon-row"
        >
          <FolderSolidIcon />
        </span>
        {rename ?? (
          <button
            type="button"
            onClick={folder.open}
            className="flex min-w-0 flex-1 items-baseline gap-2 rounded-control text-left text-body text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-50"
          >
            <span className="truncate">{folder.name}</span>
            <span className="text-supporting tabular-nums text-slate-500 dark:text-slate-400">
              {folder.count}
            </span>
          </button>
        )}
        {marks}
        {menuButton}
      </div>
      {inner.length > 0 ? (
        <p className="flex flex-wrap gap-x-2 pl-6 text-supporting text-slate-500 dark:text-slate-400">
          {inner.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={f.open}
              className="rounded-control underline-offset-2 hover:text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 dark:hover:text-slate-50"
            >
              {f.name}
            </button>
          ))}
        </p>
      ) : null}
      {menu}
    </li>
  );
}
