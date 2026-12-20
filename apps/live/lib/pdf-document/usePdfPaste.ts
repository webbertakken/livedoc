'use client';

// Paste on a PDF document's pages (docs/specs/035-pdf-documents/objects.md "Arranging": Paste, A copy too large to
// leave its window; marks.md "Changing a mark": Paste, A copy in another mode): ⌘V's paste event and Edit > Paste read
// the clipboard's `livedoc.pdf-content` text, or the window's own copy where it names one, and hand its pictures and
// shapes, text boxes and fields to Editing and its marks to whoever may change marks now. A copy of pictures and shapes outside Editing, and
// another window's copy that stayed there, are said; text that is no copy of ours is left to the others' listeners.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { ObjectClipboard, type ObjectClip } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { browserClipboard, PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { PASTE } from './pdf-menus';

/** What a person sees when a copy stays in another window, or pictures and shapes are pasted outside Editing. */
export const COPY_IN_ITS_WINDOW =
  'That copy was too big to leave its window. Paste it there, or copy less.';
export const PASTE_OBJECTS_IN_EDITING = 'Switch to Editing to paste pictures and shapes.';
export const PASTE_BOXES_IN_EDITING = 'Switch to Editing to paste text boxes.';
export const PASTE_FIELDS_IN_EDITING = 'Switch to Editing to paste fields.';

/** Who lands a copy: its pictures and shapes, marks, text boxes and fields; null where they may not be pasted now. */
export type PdfPasteLanding = {
  readonly objects: ((clip: ObjectClip) => Promise<void>) | null;
  readonly marks: ((clip: ObjectClip) => Promise<void>) | null;
  readonly boxes: ((clip: ObjectClip) => Promise<void>) | null;
  readonly fields: ((clip: ObjectClip) => Promise<void>) | null;
};

export function usePdfPaste({
  landing,
  pagesElement,
  onProblem,
  clipboard = browserClipboard,
}: {
  landing: PdfPasteLanding;
  pagesElement: HTMLElement | null;
  onProblem: (message: string) => void;
  clipboard?: SystemClipboard;
}): OfficeActions {
  // The latest landing, so the paste event's listener is added once a pages element.
  const latest = useRef({ landing, onProblem });
  useEffect(() => {
    latest.current = { landing, onProblem };
  });
  const pastes =
    landing.objects !== null ||
    landing.marks !== null ||
    landing.boxes !== null ||
    landing.fields !== null;

  /** A copy landed by who may land it; what may not be pasted now said. */
  const land = useCallback((clip: ObjectClip) => {
    const { landing: now, onProblem: say } = latest.current;
    if (clip.marks.length > 0 && now.marks) void now.marks(clip);
    if (clip.objects.length > 0 && now.objects) void now.objects(clip);
    else if (clip.objects.length > 0 && clip.marks.length === 0) {
      debugLog('[pdf] objects-paste-refused reason=mode');
      say(PASTE_OBJECTS_IN_EDITING);
    }
    if (clip.boxes.length > 0 && now.boxes) void now.boxes(clip);
    else if (clip.boxes.length > 0 && clip.objects.length + clip.marks.length === 0) {
      debugLog('[pdf] text-boxes-paste-refused reason=mode');
      say(PASTE_BOXES_IN_EDITING);
    }
    if (clip.fields.length > 0 && now.fields) void now.fields(clip);
    else if (
      clip.fields.length > 0 &&
      clip.objects.length + clip.marks.length + clip.boxes.length === 0
    ) {
      debugLog('[pdf] built-fields-paste-refused reason=mode');
      say(PASTE_FIELDS_IN_EDITING);
    }
  }, []);

  /** A clipboard text pasted, or the window's own copy where it may not be read: whether it was a copy of ours. */
  const pasteText = useCallback(
    (text: string | null): boolean => {
      const found = ObjectClipboard.read(text);
      const last = PdfClipboard.last();
      let clip: Promise<ObjectClip | null> | null = null;
      if (found?.kind === 'marker') {
        clip = PdfClipboard.held(found.id);
        if (!clip) {
          debugLog('[pdf] objects-paste-refused reason=elsewhere');
          latest.current.onProblem(COPY_IN_ITS_WINDOW);
          return true;
        }
      } else if (found?.kind === 'clip') clip = Promise.resolve(found.clip);
      else if (text === null && last) clip = last.clip;
      if (!clip) return false;
      void clip.then((made) => (made ? land(made) : undefined));
      return true;
    },
    [land],
  );

  // ⌘V on the pages: a copy of ours on the clipboard is pasted.
  useEffect(() => {
    if (!pastes || !pagesElement) return undefined;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      if (!pagesElement.contains(target) && target !== document.body) return;
      if (pasteText(event.clipboardData?.getData('text/plain') ?? '')) event.preventDefault();
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [pastes, pagesElement, pasteText]);

  return useMemo(
    (): OfficeActions =>
      pastes ? { [PASTE]: { run: () => void clipboard.read().then(pasteText) } } : {},
    [pastes, clipboard, pasteText],
  );
}
