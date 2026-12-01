'use client';

// Holds copy out's guard on the page while the session may not copy the document out
// (docs/specs/013-workspace/copy-out.md "How the editor holds it"): the copy and cut events and ⌘P and ⌘S are stopped
// before any surface hears them, and the page is marked so the browser's own print shows one line. Released the moment
// the session may again, and when the document closes.

import { useEffect } from 'react';
import { debugLog } from '@/lib/debug-log';
import { COPY_OUT_OFF_ATTRIBUTE, isCopyOutKey, isOwnField } from '@/lib/copy-out-guard';

export function useCopyOutGuard(copyOut: boolean): void {
  useEffect(() => {
    if (copyOut) return;
    const root = document.documentElement;
    root.setAttribute(COPY_OUT_OFF_ATTRIBUTE, 'off');
    const stopClipboard = (e: ClipboardEvent) => {
      if (isOwnField(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      debugLog('[copy-out] held', e.type);
    };
    const stopKey = (e: KeyboardEvent) => {
      if (!isCopyOutKey(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      debugLog('[copy-out] held', e.key);
    };
    window.addEventListener('copy', stopClipboard, true);
    window.addEventListener('cut', stopClipboard, true);
    window.addEventListener('keydown', stopKey, true);
    debugLog('[copy-out] guard on');
    return () => {
      root.removeAttribute(COPY_OUT_OFF_ATTRIBUTE);
      window.removeEventListener('copy', stopClipboard, true);
      window.removeEventListener('cut', stopClipboard, true);
      window.removeEventListener('keydown', stopKey, true);
      debugLog('[copy-out] guard off');
    };
  }, [copyOut]);
}
