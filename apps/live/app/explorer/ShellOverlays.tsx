'use client';

import dynamic from 'next/dynamic';
import { TeamFormModal } from '@/components/dialogs/TeamFormModal';
import { searchPanelSources } from '@/components/panels/search-panel-sources';
import { assignAppLocation } from '@/lib/app-location';
import { folderDescendants, indexFolders } from '@/lib/folder-tree';
import { dropSettingsLink } from '@/lib/settings-link';
import { commitUserPreferences } from '@/lib/user-preferences';
import { useExplorer } from './ExplorerContext';
import { loadExplorerSearch } from './explorer-search-code';
import { explorerSurfaceFlags, useExplorerSurface } from './explorer-surface';
import { teamFolderPath } from './routes';

// What opens over the Explorer whatever its design (docs/specs/013-workspace/explorer-designs.md): the move picker,
// the New Team form, Search and Settings.
const ExplorerSearch = dynamic(loadExplorerSearch, { ssr: false });

// Settings and the move picker mount only while open, so they load on first open rather than
// with every Explorer page: Settings alone carries every category's panes.
const SettingsDialog = dynamic(
  () => import('@/components/dialogs/SettingsDialog').then((m) => m.SettingsDialog),
  { ssr: false },
);
const MoveToFolderDialog = dynamic(
  () => import('@/components/dialogs/MoveToFolderDialog').then((m) => m.MoveToFolderDialog),
  { ssr: false },
);

export function ShellOverlays() {
  const {
    documents: liveDocs,
    folders,
    shared,
    teams,
    teamFolders,
    teamDocuments,
    go,
    searchOpen,
    setSearchOpen,
    settingsOpen,
    setSettingsOpen,
    settingsFocus,
    setSettingsFocus,
    settingsCategory,
    setSettingsCategory,
    settingsSection,
    setSettingsSection,
    moveTarget,
    setMoveTarget,
    movePersonalFolders,
    moveTeamDests,
    moveDocumentTo,
    moveDocumentsTo,
    moveFolderToParent,
    moveTeamFolder,
    createMoveFolder,
    teamsEnabled,
    teamModalOpen,
    setTeamModalOpen,
    hookCreateTeam,
    ownerId,
    prefs,
  } = useExplorer();
  // In a workspace frame: no Settings or Teams administration (explorer-surface.ts).
  const surface = explorerSurfaceFlags(useExplorerSurface());
  return (
    <>
      {/* Move-destination modal (docs/specs/013-workspace/folders.md + docs/specs/013-workspace/team-shared-documents.md): the shared
          placement browser (docs/specs/006-document/offline-mode.md's Save In UI) for every document
          (personal or team) and for folder re-parenting. It offers
          "Documents" plus each team as a space (for document moves);
          `moveDocumentTo` routes the pick from the subject's current
          placement. Folder moves are personal-only, so they pass no
          teams. The New Folder tile creates in the picked scope. */}
      {moveTarget
        ? (() => {
            // A selection moves as one: its count for a name, and the place they all share, if they do.
            const ids = moveTarget.kind === 'documents' ? moveTarget.ids : [];
            const placeOf = (id: string) => {
              const team = teamDocuments.find((d) => d.id === id);
              return team
                ? { teamId: team.team.id, folderId: team.folderId }
                : { teamId: null, folderId: liveDocs.find((d) => d.id === id)?.folderId ?? null };
            };
            const shared = ids.map(placeOf);
            const together = shared.every(
              (p) => p.teamId === shared[0]?.teamId && p.folderId === shared[0]?.folderId,
            );
            if (moveTarget.kind === 'team-folder') {
              const { id, teamId } = moveTarget;
              const own = teamFolders.filter((f) => f.teamId === teamId);
              const under = folderDescendants(indexFolders(own).childrenByParent, id);
              const folder = own.find((f) => f.id === id);
              return (
                <MoveToFolderDialog
                  subjectName={folder?.name || 'Untitled'}
                  subjectKind="folder"
                  // Never into itself or a folder under it.
                  teams={[
                    {
                      id: teamId,
                      name: teams.find((t) => t.id === teamId)?.name ?? 'Team',
                      folders: own.filter((f) => !under.has(f.id)),
                    },
                  ]}
                  currentTeamId={teamId}
                  currentFolderId={folder?.parentId ?? null}
                  onCreateFolder={createMoveFolder}
                  onPick={(dest) => void moveTeamFolder(id, dest.folderId)}
                  onClose={() => setMoveTarget(null)}
                />
              );
            }
            const teamRow =
              moveTarget.kind === 'document'
                ? teamDocuments.find((d) => d.id === moveTarget.id)
                : undefined;
            const personalRow =
              moveTarget.kind === 'document'
                ? liveDocs.find((d) => d.id === moveTarget.id)
                : undefined;
            const folderRow =
              moveTarget.kind === 'folder'
                ? folders.find((f) => f.id === moveTarget.id)
                : undefined;
            const subjectName =
              moveTarget.kind === 'documents'
                ? `${ids.length} documents`
                : teamRow?.name || personalRow?.name || folderRow?.name || 'Untitled';
            const currentTeamId =
              moveTarget.kind === 'documents'
                ? together
                  ? (shared[0]?.teamId ?? null)
                  : null
                : (teamRow?.team.id ?? null);
            const currentFolderId =
              moveTarget.kind === 'folder'
                ? (folderRow?.parentId ?? null)
                : moveTarget.kind === 'documents'
                  ? together
                    ? (shared[0]?.folderId ?? null)
                    : null
                  : (teamRow?.folderId ?? personalRow?.folderId ?? null);
            return (
              <MoveToFolderDialog
                subjectName={subjectName}
                subjectKind={moveTarget.kind === 'folder' ? 'folder' : 'document'}
                personalFolders={movePersonalFolders}
                teams={moveTarget.kind === 'folder' ? undefined : moveTeamDests}
                currentTeamId={currentTeamId}
                currentFolderId={currentFolderId}
                onCreateFolder={createMoveFolder}
                // A document can be moved into a team made on the spot;
                // folder moves stay personal, and guests have no teams.
                onCreateTeam={
                  teamsEnabled && moveTarget.kind !== 'folder'
                    ? async (name) => {
                        const team = await hookCreateTeam({ name });
                        return team ? { id: team.id, name: team.name } : null;
                      }
                    : undefined
                }
                onPick={(dest) => {
                  if (moveTarget.kind === 'folder')
                    moveFolderToParent(moveTarget.id, dest.folderId);
                  else if (moveTarget.kind === 'documents') void moveDocumentsTo(ids, dest);
                  else moveDocumentTo(moveTarget.id, dest);
                }}
                onClose={() => setMoveTarget(null)}
              />
            );
          })()
        : null}
      <TeamFormModal
        open={surface.administration && teamModalOpen}
        title="New Team"
        submitLabel="Create Team"
        onSubmit={(values) => {
          setTeamModalOpen(false);
          void hookCreateTeam(values).then((team) => {
            if (team) go({ kind: 'team', id: team.id });
          });
        }}
        onCancel={() => setTeamModalOpen(false)}
      />
      {searchOpen ? (
        <ExplorerSearch
          {...searchPanelSources({ documents: liveDocs, folders, shared, teams, teamDocuments })}
          teamFolders={teamFolders}
          onSelectDocument={(id) => {
            assignAppLocation(`/document/${id}`);
          }}
          onSelectShared={(id, shareCode) => {
            // Non-owners can only open the document on the visitor URL.
            assignAppLocation(`/document/${id}?s=${encodeURIComponent(shareCode)}`);
          }}
          onSelectFolder={(id) => {
            go({ kind: 'folder', id });
            setSearchOpen(false);
          }}
          onSelectTeam={(id) => {
            go({ kind: 'team', id });
            setSearchOpen(false);
          }}
          onSelectTeamFolder={(teamId, folderId) => {
            // Full load rather than go(): the team page reads the
            // folder deep-link param at mount (docs/specs/013-workspace/team-shared-documents.md).
            assignAppLocation(teamFolderPath(teamId, folderId));
          }}
          settings={surface.settings}
          onSelectSetting={(categoryId, rowKey) => {
            setSettingsFocus({ categoryId, rowKey });
            setSettingsOpen(true);
          }}
          onClose={() => setSearchOpen(false)}
        />
      ) : null}

      {surface.settings && settingsOpen ? (
        <SettingsDialog
          settings={prefs}
          onChange={(next) => {
            // The row built `next` on this render's preferences; only its change is written, onto
            // the freshest, so another tab's change since is kept. The cache drives `prefs`.
            commitUserPreferences(prefs, next, ownerId);
          }}
          ownerId={ownerId}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsFocus(null);
            setSettingsCategory(null);
            setSettingsSection(null);
            dropSettingsLink();
          }}
          focus={settingsFocus}
          initialCategoryId={settingsCategory}
          initialSectionId={settingsSection}
        />
      ) : null}
    </>
  );
}
