'use client';

import { useEffect, useMemo } from 'react';
import { renumberSteps, surfaceOf } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import type { CanvasTool } from '@/components/palette/palette.types';
import { PALETTE_TILES } from '@/components/palette/palette-tile-defs';
import { tileHandler } from '@/components/palette/PaletteTileGrid';
import { useEditorTileActions } from '@/components/palette/useEditorTileActions';
import {
  registerCanvasSearch,
  type CanvasSearchChoice,
} from '@/hooks/editor/canvas-search-registry';
import { useCommandContext } from '@/hooks/editor/useCommandContext';
import { useIconCatalogs } from '@/hooks/ui/useIconCatalogs';
import { useLatest } from '@/hooks/ui/useLatest';
import { canvasCommands, type CanvasCommandHandlers } from '@/lib/editor-commands';
import { buildPaletteSearchItems } from '@/lib/palette-search';
import { showReview } from '@/lib/review-open';
import type { PaletteSearchItem } from '@/lib/search';
import { track } from '@/lib/telemetry';

// What the canvas offers search and the command palette (docs/specs/006-document/kinds-outside-the-canvas.md "The
// editor's state"; docs/specs/007-editor/command-palette.md): its commands and its "Add to canvas" results, registered
// with the core's search (hooks/editor/canvas-search-registry.ts) for as long as the canvas state is mounted, and said
// to apply only while a canvas tab shows. Each runs the same action the canvas's menus, palette and toolbar run.

const INERT: CanvasCommandHandlers = new Proxy({} as CanvasCommandHandlers, {
  get: () => () => {},
});

export function useCanvasSearch(core: DocumentCore): void {
  const open = core.searchOpen;
  const canvasShown = surfaceOf(core.activeTab, core.documentWorkbook !== null) === null;
  const { cmdCtx, selectedId, isMulti, single, singleTakesAttachments } = useCommandContext(
    core,
    open,
  );
  const tileActions = useEditorTileActions();
  // The icon catalogues load async: the adds go from shapes-only to the full list the moment they land. Listened to
  // only while search is open, so a catalogue landing never re-renders the canvas.
  const cataloguesLoaded = useIconCatalogs(open);

  const handlers: CanvasCommandHandlers = {
    deleteSelection: () => (isMulti ? core.deleteMultiSelected() : core.deleteSelected()),
    duplicateSelection: () => (isMulti ? core.duplicateMultiSelected() : core.duplicateSelected()),
    toggleLockSelection: () =>
      isMulti ? core.toggleLockMultiSelected() : core.toggleLockSelected(),
    // Layer-order handlers already act on the whole selection (single + multi).
    bringToFront: core.bringSelectedToFront,
    sendToBack: core.sendSelectedToBack,
    rotate: core.setRotationSelected,
    convertToText: () => void core.convertToText(),
    flip: core.flipSelected,
    clearAnimation: () =>
      single?.type === 'arrow' ? core.setArrowFlowSelected(null) : core.clearAnimationsSelected(),
    setMarker: core.setMarkerSelected,
    // The step menu's own write (ChipMenuSection), one history step over the tab, with its telemetry.
    renumberSteps: () => {
      core.commitElements(renumberSteps);
      track('Element', 'Changed', 'RenumberSteps');
    },
    // Never on a Plan item (docs/specs/026-plan/plan-mode.md "Nothing attached to Plan items").
    addComment: () => {
      if (selectedId && singleTakesAttachments) core.openComments(selectedId);
    },
    editNote: () => {
      if (selectedId && singleTakesAttachments) core.openNote(selectedId);
    },
    // The setters don't track, so the menus' telemetry is replicated here.
    openTheme: () => {
      core.setCanvasThemeTab('theme');
      track('UI', 'Opened', 'ThemePicker');
    },
    openCanvasOptions: () => {
      core.setCanvasThemeTab('canvas');
      track('UI', 'Opened', 'CanvasStyle');
    },
    fitToScreen: core.fitToScreen,
    autoLayout: core.autoLayoutTab,
    autoAlign: core.autoAlignTab,
    openPhotoImport: core.openPhotoImport,
    // Tracks when the arrangement is kept (useLaneActions).
    arrangeBoard: () => core.suggestionActions.arrange(),
    // Tracks when a prompt is copied or the model is asked (useAskActions).
    askBoard: () => core.suggestionActions.openAsk(),
    // Counts when it opens (showReview).
    reviewBoard: () => showReview(core.activeTab.id),
    // The context's setter, not the raw one: it carries the pressed state and telemetry the tool dropdown relies on.
    setTool: (tool) => core.setCanvasTool(tool as CanvasTool),
  };

  const add = (choice: PaletteSearchItem['add']) => {
    if (choice.type === 'shape')
      core.addShape(choice.shapeKind, {
        session: choice.session,
        reaction: choice.reaction,
        mode: choice.mode,
        estimateScale: choice.estimateScale,
        plan: choice.plan,
        variant: choice.variant,
      });
    else if (choice.type === 'icon') core.addIcon(choice.iconId);
    else if (choice.type === 'sticker') core.addSticker(choice.stickerId);
    else if (choice.type === 'tile') {
      const def = PALETTE_TILES.find((t) => t.id === choice.tileId);
      if (def) tileHandler(def, tileActions)();
    } else core.addTechIcon(choice.iconId);
  };

  const live = useLatest({ cmdCtx, handlers, add, canvasShown });
  // Listed only while search is open: closed, nothing reads them.
  const commands = useMemo(
    () =>
      (open ? canvasCommands(cmdCtx, INERT) : []).map(({ id, name, keywords, rank }) => ({
        id,
        name,
        keywords,
        rank,
      })),
    [open, cmdCtx],
  );
  const readOnly = core.isReadOnly;
  const hasImage = !!core.addImage;
  // Built only while search is open, as before: the canvas's open never pays for the palette's catalogue.
  const paletteItems = useMemo(
    () =>
      readOnly || !open
        ? undefined
        : buildPaletteSearchItems({ hasImage, catalogues: cataloguesLoaded }),
    [readOnly, open, hasImage, cataloguesLoaded],
  );

  useEffect(
    () =>
      registerCanvasSearch({
        applies: canvasShown,
        commands,
        paletteItems,
        // Run as the canvas is now, and never while a surface tab shows.
        run: (choice: CanvasSearchChoice) => {
          const now = live.current;
          if (!now.canvasShown) return;
          if (choice.kind === 'add') {
            now.add(choice.add);
            return;
          }
          canvasCommands(now.cmdCtx, now.handlers)
            .find((c) => c.id === choice.id)
            ?.run();
        },
      }),
    [canvasShown, commands, paletteItems, live],
  );
}
