'use client';

import { useEffect } from 'react';
import { surfaceOf } from '@livedoc/document';
import { useBoardSceneInsert } from '@/hooks/canvas/useBoardSceneInsert';
import { useClipboard } from '@/hooks/canvas/useClipboard';
import { registerCanvasMenu } from '@/hooks/editor/canvas-menu-registry';
import { useLatest } from '@/hooks/ui/useLatest';
import type { CoreWithActs } from './canvas-tiers';

// The canvas's clipboard (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state";
// docs/specs/008-canvas/canvas-and-palette.md "Clipboard"): copy, cut and paste of elements, images, photos and board
// scenes from other tools. Its paste listeners attach only while a canvas tab shows, so a paste on a surface tab is
// never the canvas's. The tab strip's canvas menu, the core's, reaches Paste through what this registers.
export function useCanvasClipboard(core: CoreWithActs) {
  const {
    activeTab,
    addArrivedPdf,
    addImageFromGallery,
    canvasPointerRef,
    commitElements: commit,
    createBlocked,
    documentId,
    documentWorkbook,
    drawMode,
    editingId,
    embedMode,
    explainCreateBlocked,
    getViewportCanvasRect,
    getViewportCenter,
    isReadOnly,
    layerLockedIds,
    readPhotoFile,
    readSelection,
    selfParticipant,
    setEditingId,
    setMultiSelectedIds,
    setSelectedId,
    structureBlocked,
    toast,
    typeIntoSelected,
  } = core;
  const canvasShown = surfaceOf(activeTab, documentWorkbook !== null) === null;

  // Board scenes pasted or dropped from another tool (docs/specs/020-import-export/board-scene.md "In the editor"):
  // one commit at the pointer, selected, with its notice.
  const boardSceneInsert = useBoardSceneInsert({
    activeTab,
    drawMode,
    editsBlocked: structureBlocked,
    commit,
    setSelectedId,
    setMultiSelectedIds,
    canvasPointerRef,
    getViewportCenter,
    ownerId: selfParticipant.id,
    documentId,
  });

  const clipboard = useClipboard({
    listening: canvasShown,
    isReadOnly,
    createBlocked,
    explainCreateBlocked,
    embedMode,
    readSelection,
    editingId,
    setEditingId,
    activeTab,
    layerLockedIds,
    commit,
    setSelectedId,
    setMultiSelectedIds,
    addImageFromGallery,
    ownerId: selfParticipant.id,
    documentId,
    toast,
    onPastePhoto: readPhotoFile,
    // A PDF pasted joins the document as a PDF tab (files-print-and-sync.md "On an open canvas document").
    onPastePdf: (file) => addArrivedPdf(file, 'paste'),
    canvasPointerRef,
    getViewportCanvasRect,
    insertBoardScene: (scene, at) => void boardSceneInsert.insertScene(scene, at),
    // Text pasted onto one selected shape is type-to-edit with the whole text.
    pasteTextIntoSelected: typeIntoSelected,
  });

  // The canvas menu's Paste row: greyed while the in-app copy is empty, pasting at the right-clicked point.
  const paste = useLatest(clipboard.pasteFromClipboard);
  const canPaste = clipboard.hasClipboard;
  useEffect(
    () => registerCanvasMenu({ canPaste, paste: (at) => paste.current(undefined, at) }),
    [canPaste, paste],
  );

  return {
    copySelection: clipboard.copySelection,
    pasteFromClipboard: clipboard.pasteFromClipboard,
    hasClipboard: clipboard.hasClipboard,
    clipboardFileDrop: clipboard.dropBoardFile,
    boardSceneInsert,
  };
}

export type CanvasClipboard = ReturnType<typeof useCanvasClipboard>;
