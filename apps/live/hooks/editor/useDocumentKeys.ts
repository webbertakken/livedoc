import { useEffect } from 'react';
import { isInMenuSurface } from '@livedoc/ui';
import { anyModalOpen } from '@/lib/modal-guard';
import { altGraphHeld } from '@/lib/composed-key';
import { isTypingTarget, passesHistoryChords } from '@/lib/typing-target';
import { useLatest } from '@/hooks/ui/useLatest';
import {
  canvasKeysListening,
  coveredKeyRole,
  runDocumentChord,
  type DocumentChordDeps,
} from './document-keys';

// The document's keys on every tab (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): undo,
// redo, search, Zen and the mode switch. The canvas's keys are the canvas state's (useCanvasKeys); while they listen
// they take these keys too, in the canvas's order, and this listener stands aside. The deps are read through a live
// ref, so the listener attaches once per `enabled` and still calls the latest closures.

export type DocumentKeysDeps = DocumentChordDeps & {
  zenMode: boolean;
  onToggleZen: () => void;
  /** Null where no mode switch is offered (view role, event-storming boards, a surface). */
  onCycleEditorMode: (() => void) | null;
  /** Called once per key acted on: the power user mode offer counts them (docs/specs/007-editor/power-user-mode.md). */
  onShortcutUsed?: () => void;
  /** The Keyboard Shortcuts setting, and not presenting. */
  enabled: boolean;
};

export function useDocumentKeys(deps: DocumentKeysDeps): void {
  const liveRef = useLatest(deps);
  useEffect(() => {
    if (!deps.enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || canvasKeysListening()) return;
      if (anyModalOpen() || isInMenuSurface(e.target)) return;
      if (coveredKeyRole(e) !== 'run') return;
      if (actOn(e, liveRef.current)) liveRef.current.onShortcutUsed?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deps.enabled, liveRef]);
}

/** Runs a document key and says whether it acted. */
function actOn(e: KeyboardEvent, live: DocumentKeysDeps): boolean {
  const inText = isTypingTarget(e.target);
  // AltGr's Ctrl is not one the person pressed (lib/composed-key.ts).
  if (e.metaKey || (e.ctrlKey && !altGraphHeld(e))) {
    // An empty start search hands undo and redo on (start-diagramming.md): it has no typing of its own to undo.
    const historyChord = /^[zy]$/i.test(e.key);
    if (inText && !(historyChord && passesHistoryChords(e.target))) return false;
    return runDocumentChord(e, live);
  }
  if (inText) return false;
  if (e.key === 'Escape') {
    if (!live.zenMode) return false;
    e.preventDefault();
    live.onToggleZen();
    return true;
  }
  if (e.shiftKey) {
    if (!live.onCycleEditorMode) return false;
    e.preventDefault();
    live.onCycleEditorMode();
    return true;
  }
  e.preventDefault();
  live.onToggleZen();
  return true;
}
