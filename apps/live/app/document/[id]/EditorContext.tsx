'use client';

import { createContext, useContext } from 'react';
import type { useEditorState } from './useEditorState';

// The document core (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): what every kind of tab
// reads. Derived from the page's orchestration hook so the value type stays in lockstep with the provider and its
// consumers. The canvas reads it with its own state through useCanvasEditor (components/canvas/state).
export type DocumentCore = ReturnType<typeof useEditorState>;
type EditorContextValue = DocumentCore;

const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditorContext(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useEditorContext must be used within an EditorContext.Provider');
  return value;
}

/** The editor around this component, or null outside one (a surface mounted on its own). */
export function useOptionalEditorContext(): EditorContextValue | null {
  return useContext(EditorContext);
}

export { EditorContext };
