'use client';

// The document's commands for the search panel's command palette (docs/specs/007-editor/command-palette.md): the
// core's, on every tab. The canvas's commands are the canvas state's (components/canvas/state/useCanvasSearch.ts),
// registered in hooks/editor/canvas-search-registry.ts; the panel merges both lists by their catalogue rank. Each
// handler delegates to the same action the menus and header use, so behaviour and telemetry can't drift.
import { useCallback, useMemo } from 'react';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { useLatest } from '@/hooks/ui/useLatest';
import {
  documentCommands,
  type DocumentCommandHandlers,
  type RankedCommandItem,
} from '@/lib/editor-commands';
import { track } from '@/lib/telemetry';
import { useCommandContext } from './useCommandContext';

const INERT: DocumentCommandHandlers = new Proxy({} as DocumentCommandHandlers, {
  get: () => () => {},
});

/** `open`: the search is showing (the catalogue follows the selection only then). */
export function useDocumentCommands(open: boolean): {
  items: RankedCommandItem[];
  /** Runs a document command; false for an id that is not one. */
  run: (id: string) => boolean;
} {
  const ctx = useEditorContext();
  const { cmdCtx } = useCommandContext(ctx, open);
  const handlers: DocumentCommandHandlers = {
    toggleZen: ctx.toggleZenMode,
    // Export opens on this tab; the dialog tracks its own exports.
    openExport: () => {
      ctx.setExportScope('tab');
      ctx.setExportOpen(true);
    },
    // No focusId: search is "show me everyone". The opener tracks its own UI·Opened·Collaborators.
    openCollaborators: () => ctx.openCollaborators(null),
    undo: ctx.undo,
    redo: ctx.redo,
    createTab: () => ctx.addTab('tab'),
    renameTab: ctx.requestRenameTab,
    renameDocument: ctx.requestRenameDocument,
    // deleteDocument confirms internally and (for the current document) redirects to /explorer.
    deleteDocument: () => {
      if (ctx.documentId) void ctx.deleteDocument(ctx.documentId);
    },
    openShare: () => {
      ctx.setShareDialogOpen(true);
      track('UI', 'Opened', 'Share');
    },
    openImport: () => ctx.setImportOpen(true),
    openSettings: () => {
      ctx.setSettingsOpen(true);
      track('UI', 'Opened', 'Settings');
    },
    openShortcuts: () => {
      ctx.openSettingsOn('keyboard');
      track('UI', 'Opened', 'Shortcuts');
    },
  };
  // The searchable catalogue changes only with the context.
  const items = useMemo(
    () =>
      documentCommands(cmdCtx, INERT).map(({ id, name, keywords, rank }) => ({
        id,
        name,
        keywords,
        rank,
      })),
    [cmdCtx],
  );
  // Running one builds the commands from the context and handlers as they are now.
  const liveCtx = useLatest(cmdCtx);
  const liveHandlers = useLatest(handlers);
  const run = useCallback(
    (id: string) => {
      const command = documentCommands(liveCtx.current, liveHandlers.current).find(
        (c) => c.id === id,
      );
      command?.run();
      return command !== undefined;
    },
    [liveCtx, liveHandlers],
  );
  return { items, run };
}
