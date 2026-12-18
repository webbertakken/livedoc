'use client';

// Copy, Cut, Paste and Duplicate of pictures and shapes (docs/specs/035-pdf-documents/objects.md "Arranging"): with
// the Object tool in hand and objects selected, Edit > Copy and ⌘C put what a copy takes on the clipboard, Edit > Cut
// and ⌘X copy then delete it, and Edit > Duplicate puts a copy on its own page, the clipboard untouched. In Editing,
// Edit > Paste and ⌘V put the clipboard's copy on the page in view. Each dimmed where it has nothing to act on, each
// change one step of undo, a refusal said in the spec's words. An Editor's alone: Editing is.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import {
  ObjectClipboard,
  ObjectName,
  ObjectOrder,
  AddedName,
  type ObjectClip,
  type PageInfo,
  type PageObject,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import type { ReadPicture } from './download-pdf';
import { browserClipboard, PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import type { FieldPictureSend } from './pdf-field-picture';
import { browserPictureDrawing } from './custom-stamp-drawing';
import type { PictureDrawing } from './custom-stamp-picture';
import {
  copyObjects,
  copyTakes,
  pageCopyKeep,
  type CopyKeep,
  type ObjectCopy,
} from './pdf-object-copy';
import { startPdfEngineWorker } from './pdf-engine-client';
import { pasteObjects, type PasteRefusal } from './pdf-object-paste';
import { PAGE_PICTURE_COPY } from './pdf-page-picture';
import { PdfObjectSelection } from './pdf-object-selection';
import { pngOf } from './pdf-picture-png';
import { COPY, CUT, DUPLICATE, PASTE } from './pdf-menus';
import type { PdfObjectEdits } from './usePdfObjectEdits';
import type { PdfObjectPage } from './usePdfObjectPage';
import { orderedObjects } from './usePdfObjectOrder';

/** What a person sees when a copy stays in another window, or is not made (objects.md "Errors"). */
export const COPY_IN_ITS_WINDOW =
  'That copy was too big to leave its window. Paste it there, or copy less.';
export const COPY_NOT_MADE = 'That couldn’t be copied. Try again.';

/** What a paste refused says, by why. */
const PASTE_COPY: Readonly<Record<PasteRefusal, string>> = {
  pictures: PAGE_PICTURE_COPY.unreadable,
  files_full: PAGE_PICTURE_COPY.files_full,
  too_large: PAGE_PICTURE_COPY.too_large,
  failed: PAGE_PICTURE_COPY.failed,
};

// The browser's drawing, made once a picture of the file's own is first copied.
let browserDrawing: PictureDrawing<unknown> | null = null;
const browserKeep = pageCopyKeep(
  () => (browserDrawing ??= browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>),
);

/** The open file as the clipboard reaches it. */
export type PdfObjectClipboardLive = {
  readonly engine: Pick<PdfEngine, 'pageMatrix' | 'pageObjects' | 'objectPicture'>;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly PageInfo[];
};

export type PdfObjectClipboard = {
  readonly actions: OfficeActions;
  /** ⌘C and ⌘X on the surface with objects selected: whether the key was theirs. */
  readonly onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
};

export function usePdfObjectClipboard({
  live,
  edits,
  read,
  tab,
  page,
  editing,
  mayCopy,
  send,
  readPicture,
  keep: keepGiven,
  pagesElement,
  onProblem,
  clipboard = browserClipboard,
}: {
  live: PdfObjectClipboardLive | null;
  edits: PdfObjectEdits;
  // The page selected on, as read: the order of what is copied.
  read: PdfObjectPage | null;
  // The PDF tab open: where a copy came from, and where it is put.
  tab: string;
  // The page in view, by index: where a paste lands.
  page: number;
  // Whether this person may change page content now: an Editor, in Editing.
  editing: boolean;
  // Whether the file allows its content to be copied.
  mayCopy: boolean;
  send: FieldPictureSend | null;
  readPicture: ReadPicture;
  // How a picture of the file's own is held within the limits; the browser's drawing where none is given.
  keep?: CopyKeep;
  pagesElement: HTMLElement | null;
  onProblem: (message: string) => void;
  clipboard?: SystemClipboard;
}): PdfObjectClipboard {
  const { selection, tool } = edits;
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const keep = keepGiven ?? browserKeep;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  // The latest of what a paste event reads, so its listener is added once.
  const latest = useRef({ live, edits, tab, page, send, onProblem });
  useEffect(() => {
    latest.current = { live, edits, tab, page, send, onProblem };
  });

  const picked = useMemo(
    () => (editing && inHand && chosen ? PdfObjectSelection.all(chosen) : []),
    [editing, inHand, chosen],
  );
  const taken = useMemo(
    () => picked.filter((object) => copyTakes(object, mayCopy)),
    [picked, mayCopy],
  );

  /** The copy of what is selected; null where it is not made, said. */
  const copySelected = useCallback(async (): Promise<ObjectCopy | null> => {
    const pageName = chosen && live?.pages[chosen.page]?.name;
    if (!chosen || !live || !pageName) return null;
    const ranks = read && read.page === chosen.page ? orderedObjects(edits, read) : [];
    const rankOf = (object: PageObject) => {
      const found = ranks.find(({ name }) => name === object.name);
      if (found) return ObjectOrder.rank(found);
      const added = AddedName.parse(object.name);
      return added ? Number.MAX_SAFE_INTEGER : ObjectName.index(ObjectName.parse(object.name)!);
    };
    const copy = await copyObjects(
      {
        doc: live.binding.doc,
        pageName,
        page: chosen.page,
        edits,
        mayCopy,
        readPicture,
        filePicture: (index, object) => live.engine.objectPicture(index, object),
        encodePng: pngOf,
        keep,
      },
      picked,
      rankOf,
    );
    if (!copy || copy.objects.length === 0) {
      debugLog('[pdf] objects-copy-failed');
      onProblem(COPY_NOT_MADE);
      return null;
    }
    for (const key of copy.stored) PdfClipboard.markKept(tab, key);
    return copy;
  }, [chosen, live, read, edits, mayCopy, readPicture, keep, picked, tab, onProblem]);

  /** What is selected put on the clipboard; whether it was. */
  const copy = useCallback(
    async (cut: boolean): Promise<boolean> => {
      if (!chosen || taken.length === 0) return false;
      const id = PdfClipboard.freshId();
      const source = { tab, page: chosen.page };
      const made = copySelected().then((copied): ObjectClip | null =>
        copied ? { id, source, cut, objects: copied.objects, pictures: copied.pictures } : null,
      );
      PdfClipboard.hold(id, made);
      const text = made.then((clip) => {
        if (!clip) throw new Error('the copy was not made');
        const written = ObjectClipboard.text(clip);
        const pictures = clip.objects.filter(({ kind }) => kind === 'picture').length;
        debugLog(
          `[pdf] objects-copied count=${clip.objects.length} pictures=${pictures} left=${
            picked.length - clip.objects.length
          } window=${written.inWindow}`,
        );
        return written.text;
      });
      // Written as it is made; a write the browser refuses leaves the copy in this window.
      void clipboard.write(text).catch((error: unknown) => {
        debugLog('[pdf] objects-copy-failed', String(error));
      });
      const clip = await made;
      if (!clip) return false;
      track('Pdf', 'Copied', 'Objects');
      if (cut) edits.removeEach(chosen.page, taken);
      return true;
    },
    [chosen, taken, tab, copySelected, clipboard, edits, picked],
  );

  /** A copy put on the page in view; said where refused. */
  const land = useCallback(async (clip: ObjectClip) => {
    const { live: now, edits: target, tab: here, page: into, send: sending } = latest.current;
    if (!now) return;
    const steps = ObjectClipboard.steps(clip, here, into, PdfClipboard.pasted(clip.id, here, into));
    const result = await pasteObjects(
      clip,
      { tab: here, engine: now.engine, pages: now.pages, edits: target, send: sending },
      into,
      steps,
      'pasted',
    );
    if (result.ok)
      debugLog(
        `[pdf] objects-pasted page=${into + 1} count=${result.count} from=${clip.source.tab === here ? 'same' : 'other'}`,
      );
    else latest.current.onProblem(PASTE_COPY[result.reason]);
  }, []);

  /** A clipboard text pasted: whether it was a copy of objects. */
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

  // ⌘V in Editing: a copy of objects on the clipboard is pasted on the page in view.
  useEffect(() => {
    if (!editing || !pagesElement) return undefined;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      if (!pagesElement.contains(target) && target !== document.body) return;
      if (pasteText(event.clipboardData?.getData('text/plain') ?? '')) event.preventDefault();
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [editing, pagesElement, pasteText]);

  const duplicate = useCallback(async () => {
    if (!chosen || taken.length === 0) return;
    const copied = await copySelected();
    const now = latest.current;
    if (!copied || !now.live) return;
    const result = await pasteObjects(
      copied,
      { tab, engine: now.live.engine, pages: now.live.pages, edits, send },
      chosen.page,
      1,
      'duplicated',
    );
    if (result.ok)
      debugLog(`[pdf] objects-duplicated page=${chosen.page + 1} count=${result.count}`);
    else onProblem(PASTE_COPY[result.reason]);
  }, [chosen, taken, copySelected, tab, edits, send, onProblem]);

  const actions = useMemo((): OfficeActions => {
    if (!editing) return {};
    const none = taken.length === 0;
    const paste: OfficeActions = {
      [PASTE]: {
        run: () => void clipboard.read().then(pasteText),
      },
    };
    if (!inHand) return paste;
    return {
      ...paste,
      [CUT]: { run: () => void copy(true), disabled: none },
      [DUPLICATE]: { run: () => void duplicate(), disabled: none },
      ...(none ? {} : { [COPY]: { run: () => void copy(false) } }),
    };
  }, [editing, inHand, taken, clipboard, pasteText, copy, duplicate]);

  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      const key = event.key.toLowerCase();
      const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (!command || (key !== 'c' && key !== 'x') || taken.length === 0) return false;
      event.preventDefault();
      void copy(key === 'x');
      return true;
    },
    [taken, copy],
  );

  return { actions, onKey };
}
