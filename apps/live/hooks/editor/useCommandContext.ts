'use client';

// What the command catalogue (lib/editor-commands.ts) is built from (docs/specs/007-editor/command-palette.md): the
// editor's state as the core holds it, read by the core's document commands (useDocumentCommands) and the canvas
// state's (components/canvas/state/useCanvasSearch.ts) alike, so both owners' lists come from one context.
import { useCallback, useMemo } from 'react';
import {
  isBoxed,
  selectionPivot,
  supportsRotation,
  takesAttachments,
  type Element,
} from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useSelectionOf } from '@/hooks/canvas/useSelectionStore';
import { useIsOfflineDocument } from '@/hooks/persistence/useIsOfflineDocument';
import { useIsMobileViewport } from '@/hooks/ui/useIsMobileViewport';
import type { CommandContext } from '@/lib/editor-commands';
import { EMPTY_SELECTION, type Selection } from '@/lib/selection-store';

export type CommandContextRead = {
  cmdCtx: CommandContext;
  selectedId: string | null;
  isMulti: boolean;
  /** The single selection's element; null for a multi- or empty selection. */
  single: Element | null;
  singleTakesAttachments: boolean;
};

/** The catalogue's context, and the selection it was read with (a command acts on it). `open`: the search is showing;
 *  only then does the context follow the selection (docs/specs/008-canvas/canvas-performance.md). */
export function useCommandContext(
  ctx: DocumentCore & { canConvertToText?: () => boolean },
  open: boolean,
): CommandContextRead {
  const { selectedId, multiSelectedIds } = useSelectionOf(
    useCallback((s: Selection) => (open ? s : EMPTY_SELECTION), [open]),
  );
  // Draw mode (docs/specs/007-editor/editor-modes.md) has no format painter.
  const whiteboard = ctx.editorMode.mode === 'draw';
  const planMode = ctx.editorMode.mode === 'plan';
  const {
    isReadOnly,
    canShareDocument,
    canDeleteDocument,
    documentId,
    activeTab,
    canUndo,
    canRedo,
    zenMode,
    esBoard,
    photoImportAvailable,
    canvasTool,
    workbenchMode,
    canConvertToText,
  } = ctx;

  // Offline documents (docs/specs/006-document/offline-mode.md) have nothing on the server to share, so the
  // Share command is withheld the same way the header hides its button.
  const isOffline = useIsOfflineDocument(documentId);
  // Spotlight is desktop-only, so the tool commands need the same viewport
  // answer the palette's tool dropdown uses.
  const isMobile = useIsMobileViewport();

  const isMulti = multiSelectedIds.size > 0;
  const selectionCount = isMulti ? multiSelectedIds.size : selectedId ? 1 : 0;
  // The single selection's element (null for a multi- or empty selection), so
  // boxed-only / shape-only / animated gating can read its type + fields.
  const single =
    !isMulti && selectedId ? (activeTab.elements.find((e) => e.id === selectedId) ?? null) : null;
  const singleIsBoxed = single ? isBoxed(single) : false;
  const singleTakesAttachments = single ? takesAttachments(single) : true;
  const singleIsShape = single?.type === 'shape';
  const singleRotates = single ? supportsRotation(single) : false;
  // Convert to Text is the canvas's (useCanvasDrawing): the document's commands never offer it.
  const convertible = selectionCount > 0 && (canConvertToText?.() ?? false);
  // A flip needs an unlocked member to mirror (docs/specs/008-canvas/selection-transforms.md).
  const flippable =
    selectionCount > 0 &&
    selectionPivot(activeTab.elements, isMulti ? multiSelectedIds : new Set([selectedId!])) !==
      null;
  const marker = single?.type === 'shape' ? (single.marker ?? null) : null;
  const hasAnimation = single
    ? single.type === 'arrow'
      ? !!single.flow
      : isBoxed(single) &&
        (!!single.animation || !!(single as { textAnimation?: string }).textAnimation)
    : false;

  // Read-only gating happens inside the pure builder (docs/specs/007-editor/command-palette.md): view-only
  // visitors keep the view-safe subset, editors get the full catalogue.
  const canvasEmpty = activeTab.elements.length === 0;
  const tabHasSteps = activeTab.elements.some((el) => el.type === 'shape' && el.shape === 'step');
  const tabLocked = activeTab.locked === true;
  const cmdCtx = useMemo<CommandContext>(
    () => ({
      isReadOnly,
      copyOut: ctx.can.copyOut,
      canUndo,
      canRedo,
      zenMode,
      selectionCount,
      singleIsBoxed,
      singleTakesAttachments,
      singleRotates,
      canConvertToText: convertible,
      canFlip: flippable,
      singleIsShape,
      hasAnimation,
      tabHasSteps,
      marker,
      canShare: canShareDocument,
      canDeleteDocument,
      isOffline,
      workbench: workbenchMode,
      canvasTool,
      // Same emptiness test the palette's tool dropdown uses to disable the
      // content-dependent tools, so search can never offer a tool the palette
      // has greyed out.
      canvasEmpty,
      isMobile,
      esBoard,
      whiteboard,
      planMode,
      tabLocked,
      photoImportAvailable,
    }),
    [
      isReadOnly,
      ctx.can.copyOut,
      canUndo,
      canRedo,
      zenMode,
      selectionCount,
      singleIsBoxed,
      singleTakesAttachments,
      singleRotates,
      convertible,
      flippable,
      singleIsShape,
      hasAnimation,
      tabHasSteps,
      marker,
      canShareDocument,
      canDeleteDocument,
      isOffline,
      workbenchMode,
      canvasTool,
      canvasEmpty,
      isMobile,
      esBoard,
      whiteboard,
      planMode,
      tabLocked,
      photoImportAvailable,
    ],
  );
  return { cmdCtx, selectedId, isMulti, single, singleTakesAttachments };
}
