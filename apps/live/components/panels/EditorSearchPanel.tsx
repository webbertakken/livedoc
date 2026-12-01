'use client';

import dynamic from 'next/dynamic';
import { searchPanelSources } from '@/components/panels/search-panel-sources';

import { HELP_SEARCH_ITEMS } from '@/lib/help-search';
import { SETTINGS_SEARCH_ITEMS } from '@/lib/settings-search-items';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { useDocumentCommands } from '@/hooks/editor/useDocumentCommands';
import { useCanvasSearchEntry } from '@/hooks/editor/canvas-search-registry';
import { commandItems } from '@/lib/editor-commands';
import { explorerPathFor } from '@/app/explorer/routes';
import { assignAppLocation } from '@/lib/app-location';
import { revealDrawingPicture } from '@/lib/text-document/text-document-drawing-reveal';

const SearchPanel = dynamic(
  () => import('@/components/panels/SearchPanel').then((m) => m.SearchPanel),
  { ssr: false },
);

// The editor's search panel (docs/specs/008-canvas/canvas-and-palette.md "Search panel" + docs/specs/007-editor/command-palette.md): searches documents, folders, shared +
// team documents, tabs/elements, and exposes palette adds, commands, and help.
// Reads the document's state from EditorContext and its commands from useDocumentCommands; the canvas's commands and
// "Add to canvas" come from what the canvas state registered, listed and run only while it applies (a canvas tab
// shows: docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"). One list: the two owners' commands
// merge back into the catalogue's order.
export function EditorSearchPanel() {
  const {
    searchOpen,
    documentList,
    folders,
    sharedDocuments,
    teams,
    teamFolders,
    teamDocuments,
    tabs,
    activeId,
    openDocument,
    setActiveId,
    setSelectedId,
    setSearchOpen,
    openSettingsAt,
  } = useEditorContext();
  const documentCommands = useDocumentCommands(searchOpen);
  const canvas = useCanvasSearchEntry();
  const commands = commandItems(documentCommands.items, canvas?.commands ?? []);

  if (!searchOpen) return null;

  return (
    <SearchPanel
      {...searchPanelSources({
        documents: documentList,
        folders,
        shared: sharedDocuments,
        teams,
        teamDocuments,
      })}
      teamFolders={teamFolders}
      tabs={tabs}
      currentTabId={activeId}
      onSelectDocument={(id) => {
        openDocument(id);
      }}
      onSelectShared={(id, shareCode) => {
        openDocument(id, shareCode);
      }}
      onSelectFolder={(id) => {
        // A personal folder opens on the Explorer page, as picking it there does.
        assignAppLocation(`${window.location.origin}${explorerPathFor({ kind: 'folder', id })}`);
      }}
      onSelectTeam={(id) => {
        assignAppLocation(`${window.location.origin}/explorer/team?id=${encodeURIComponent(id)}`);
      }}
      onSelectTeamFolder={(teamId, folderId) => {
        assignAppLocation(
          `${window.location.origin}/explorer/team?id=${encodeURIComponent(teamId)}&folder=${encodeURIComponent(folderId)}`,
        );
      }}
      onSelectTab={(tabId) => {
        setActiveId(tabId);
        setSelectedId(null);
      }}
      onSelectElement={(tabId, elementId, drawingTabId) => {
        // A drawing's element opens its text document at the drawing's picture (objects.md "The document around it").
        if (drawingTabId) revealDrawingPicture(tabId, drawingTabId);
        setActiveId(tabId);
        setSelectedId(drawingTabId ? null : elementId);
      }}
      paletteItems={canvas?.paletteItems ? [...canvas.paletteItems] : undefined}
      onAddPaletteItem={
        canvas?.paletteItems ? (add) => canvas.run({ kind: 'add', add }) : undefined
      }
      commandItems={commands.length > 0 ? commands : undefined}
      onRunCommand={(id) => {
        if (!documentCommands.run(id)) canvas?.run({ kind: 'command', id });
      }}
      helpItems={HELP_SEARCH_ITEMS}
      settingItems={SETTINGS_SEARCH_ITEMS}
      onSelectSetting={openSettingsAt}
      onClose={() => setSearchOpen(false)}
    />
  );
}
