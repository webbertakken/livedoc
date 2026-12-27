'use client';

// The open tab's lock as an office surface is handed it (docs/specs/006-document/locked-tabs.md "In the editor"): null
// for a Viewer, who changes nothing anyway, and in the read-only pane of a split. Unlocking changes the document's
// structure, so a Participant and a visitor of one tab are told of the lock without the button.
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import type { OfficeLock } from '@/lib/office/office-lock';

export function useOfficeLock(readOnly: boolean): OfficeLock | null {
  const { can, isStructureReadOnly, toggleActiveTabLock } = useEditorContext();
  const toggle = useRef(toggleActiveTabLock);
  useLayoutEffect(() => {
    toggle.current = toggleActiveTabLock;
  });
  const unlock = useCallback(() => toggle.current(), []);
  const holds = !readOnly && can.tabLocked && can.level !== 'view';
  const mayUnlock = can.level === 'edit' && !isStructureReadOnly;
  return useMemo(
    () => (holds ? { unlock: mayUnlock ? unlock : null } : null),
    [holds, mayUnlock, unlock],
  );
}
