'use client';

// View > Full screen on a text document (docs/specs/034-text-documents/editing-surface.md "Compact and full screen"):
// the title row, the menu bar, the toolbar and the ruler fold away, the writing stays and every key still works.
// Escape, when nothing else took it, or the Exit full screen button brings them back and gives the writing the keys.
// In the writing ProseMirror marks every Escape handled, so there the writing's keymap calls `leave` as its last
// binding, after its own Escapes (cropping, the paint roller); elsewhere in the surface a listener does.
// It lasts for the page: off as the document opens, never kept. Counted before each flip.

import { useCallback, useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

export const FULL_SCREEN_ITEM = 'full-screen';

export function useTextDocumentFullScreen({
  root,
  focusWriting,
}: {
  // Where Escape is heard: the surface.
  root: RefObject<HTMLElement | null>;
  // Gives the writing the keys once the chrome is back.
  focusWriting: () => void;
}): { on: boolean; actions: OfficeActions; exitButton: ReactNode; leave: () => boolean } {
  const [on, setOn] = useState(false);

  const turn = useCallback((next: boolean) => {
    track('UI', 'Toggled', 'TextDocumentFullScreen');
    debugLog('[text-document] full screen', { on: next });
    setOn(next);
  }, []);

  const exit = useCallback(() => {
    turn(false);
    focusWriting();
  }, [turn, focusWriting]);

  useEffect(() => {
    const scope = root.current;
    if (!on || !scope) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest('.ProseMirror')) return;
      event.preventDefault();
      exit();
    };
    scope.addEventListener('keydown', onKey);
    return () => scope.removeEventListener('keydown', onKey);
  }, [on, root, exit]);

  /** Leaves full screen, for the writing's Escape: false while it is off, so the key goes on. */
  const leave = useCallback(() => {
    if (!on) return false;
    exit();
    return true;
  }, [on, exit]);

  const actions = useMemo(
    (): OfficeActions => ({ [FULL_SCREEN_ITEM]: { run: () => turn(true) } }),
    [turn],
  );

  const exitButton = on ? (
    <button
      type="button"
      onClick={exit}
      className="fixed top-2 right-4 z-40 rounded-full border border-(--office-line) bg-(--office-dialog) px-3 py-1 text-body text-(--office-ink) shadow-sm outline-none touch-target-y hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
    >
      Exit full screen
    </button>
  ) : null;

  return { on, actions, exitButton, leave };
}
