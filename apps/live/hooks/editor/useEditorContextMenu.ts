// Right-click context menu state: the cursor position and the menu's mode (element-scoped vs tab-scoped), so one
// ContextMenu portal swaps its items by what was clicked. Null = menu closed. The core's
// (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the tab strip, also the core's, draws the
// canvas menu from it, and the canvas opens it.

import { useState } from 'react';
import type { EditorContextMenuState } from '@/components/palette/EditorContextMenu';

export function useEditorContextMenu() {
  const [contextMenu, setContextMenu] = useState<EditorContextMenuState | null>(null);
  const closeContextMenu = () => setContextMenu(null);
  return { contextMenu, setContextMenu, closeContextMenu };
}
