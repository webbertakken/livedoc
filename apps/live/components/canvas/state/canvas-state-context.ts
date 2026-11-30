'use client';

import { createContext, useContext } from 'react';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import type { CanvasState } from './useCanvasState';

// What the canvas reads (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the document core
// and the canvas's state together, inside CanvasStateProvider only. Everything outside the canvas reads the core
// alone, through useEditorContext.
export type CanvasEditor = DocumentCore & CanvasState;

export const CanvasStateContext = createContext<CanvasEditor | null>(null);

export function useCanvasEditor(): CanvasEditor {
  const value = useContext(CanvasStateContext);
  if (!value) throw new Error('[canvas-state] read outside the canvas');
  return value;
}
