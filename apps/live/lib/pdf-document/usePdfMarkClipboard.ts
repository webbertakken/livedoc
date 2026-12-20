'use client';

// Copy, Cut, Paste and Duplicate of marks (docs/specs/035-pdf-documents/marks.md "Changing a mark": What a copy takes,
// What travels, A pasted mark, Paste, Duplicate): with marks selected, Edit > Copy and ⌘C put what a copy takes on the
// clipboard, in the order the page draws them, with each custom stamp's picture; Edit > Cut and ⌘X copy then delete
// them; Edit > Duplicate puts a copy a step on, on their own page. A copy's marks pasted (usePdfPaste.ts) land at the
// pointer where it is over a page, else as a paste of objects lands, each a new mark of the person who pastes,
// selected with Select in hand. Each change one step of undo; a refusal said in the spec's words.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import type { BlobKey } from '@livedoc/document';
import {
  MarkClipboard,
  ObjectClipboard,
  PageView,
  PdfChange,
  PdfChangeset,
  type Mark,
  type ObjectClip,
  type PagePoint,
  type PageTurns,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import type { ReadPicture } from './download-pdf';
import { browserClipboard, PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import {
  changeableOnPage,
  type PdfChangeableByPage,
  type PdfChangeableStore,
} from './pdf-changeable-marks';
import type { FieldPictureSend } from './pdf-field-picture';
import { deleteMarks, MARK_KIND_NAMES } from './pdf-mark-change';
import { COPY, CUT, DUPLICATE } from './pdf-menus';
import { keepPictures, pageLanding, PASTE_REFUSAL_COPY } from './pdf-object-paste';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import { PdfView } from './pdf-view';
import { fileOwnOf, type PdfMarksChosen } from './usePdfMarkSelection';
import type { PdfDocumentOpen } from './usePdfDocument';

/** What a person sees when a copy of marks is not made, or a paste of them not written (marks.md "Errors"). */
export const MARKS_COPY_NOT_MADE = 'That couldn’t be copied. Try again.';
export const MARKS_NOT_PASTED = 'Those marks couldn’t be pasted. Try again.';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'binding' | 'undo' | 'engine'
>;

const NO_MARKS: PdfChangeableByPage = new Map();
const neverChanges = () => () => {};
const noMarks = () => NO_MARKS;

/** Where a paste lands: on a page, by index, the box around the marks centred at a point where one is given. */
type Landing = { readonly page: number; readonly at?: PagePoint };

export type PdfMarkClipboard = {
  readonly actions: OfficeActions;
  /** ⌘C and ⌘X on the surface with marks selected: whether the key was theirs. */
  readonly onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** A copy's marks pasted; null where marks may not be changed now. */
  readonly land: ((clip: ObjectClip) => Promise<void>) | null;
};

export function usePdfMarkClipboard({
  ready,
  marks,
  chosen,
  marking,
  tab,
  page,
  turns,
  pagesElement,
  author,
  authorKey,
  readPicture,
  send,
  select,
  takeSelect,
  onProblem,
  clipboard = browserClipboard,
}: {
  ready: Ready | null;
  marks: PdfChangeableStore | null;
  chosen: PdfMarksChosen | null;
  // Whether marks may be changed now: Reviewing and Editing, for a session that reviews.
  marking: boolean;
  tab: string;
  // The page in view, by index, and how far the person turned their view.
  page: number;
  turns: PageTurns;
  pagesElement: HTMLElement | null;
  // Who pastes: the name and key a mark made now carries.
  author: string;
  authorKey: string | null;
  readPicture: ReadPicture;
  send: FieldPictureSend | null;
  // The marks pasted selected, and Select taken in hand.
  select: (page: number, ids: readonly string[]) => void;
  takeSelect: () => void;
  onProblem: (message: string) => void;
  clipboard?: SystemClipboard;
}): PdfMarkClipboard {
  const read = marks?.get ?? noMarks;
  const byPage = useSyncExternalStore(marks?.subscribe ?? neverChanges, read, read);
  const latest = useRef({
    ready,
    tab,
    page,
    turns,
    author,
    authorKey,
    send,
    select,
    takeSelect,
    onProblem,
  });
  useEffect(() => {
    latest.current = {
      ready,
      tab,
      page,
      turns,
      author,
      authorKey,
      send,
      select,
      takeSelect,
      onProblem,
    };
  });
  // Where the pointer last was over a page: a paste lands there.
  const pointer = useRef<{ clientX: number; clientY: number; over: Element | null } | null>(null);
  useEffect(() => {
    if (!pagesElement) return undefined;
    const onMove = (event: PointerEvent) => {
      pointer.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        over: event.target as Element | null,
      };
    };
    const onLeave = () => {
      pointer.current = null;
    };
    pagesElement.addEventListener('pointermove', onMove);
    pagesElement.addEventListener('pointerleave', onLeave);
    return () => {
      pagesElement.removeEventListener('pointermove', onMove);
      pagesElement.removeEventListener('pointerleave', onLeave);
    };
  }, [pagesElement]);

  const pageName = chosen && ready ? ready.pages[chosen.page]?.name : undefined;
  /** The marks selected a copy takes, in the order the page draws them: the file's own beneath LiveDoc's. */
  const taken = useMemo((): readonly Mark[] => {
    if (!marking || !chosen || !pageName) return [];
    const { marks: there, fileOwn } = changeableOnPage(byPage, pageName);
    const drawn = [
      ...there.filter((mark) => fileOwn.has(mark.id)),
      ...there.filter((mark) => !fileOwn.has(mark.id)),
    ];
    return drawn.filter((mark) => chosen.ids.includes(mark.id) && MarkClipboard.takes(mark));
  }, [marking, chosen, pageName, byPage]);

  /** The copy of the marks taken; null where a picture is not read, said. */
  const copyTaken = useCallback(async (): Promise<Pick<
    ObjectClip,
    'marks' | 'pictures'
  > | null> => {
    const pictures = new Map<BlobKey, Uint8Array>();
    try {
      for (const mark of taken)
        if (mark.kind === 'stamp' && mark.picture && !pictures.has(mark.picture.key)) {
          pictures.set(mark.picture.key, await readPicture(mark.picture.key));
          PdfClipboard.markKept(tab, mark.picture.key);
        }
    } catch (error) {
      debugLog('[pdf] marks-copy-failed', String(error));
      onProblem(MARKS_COPY_NOT_MADE);
      return null;
    }
    return { marks: taken.map(MarkClipboard.travelling), pictures };
  }, [taken, readPicture, tab, onProblem]);

  /** The copy's marks put where `landing` says, `steps` on from their source where no point is given. */
  const put = useCallback(
    async (
      clip: Pick<ObjectClip, 'marks' | 'pictures'>,
      landing: Landing,
      steps: number,
      how: 'pasted' | 'duplicated',
    ) => {
      const now = latest.current;
      const info = now.ready?.pages[landing.page];
      if (!now.ready || !info) return;
      const refused = (reason: string, copy: string) => {
        debugLog(`[pdf] marks-paste-refused reason=${reason}`);
        now.onProblem(copy);
      };
      const keys = new Set(
        clip.marks.flatMap((mark) =>
          mark.kind === 'stamp' && mark.picture ? [mark.picture.key] : [],
        ),
      );
      const pictures = await keepPictures(keys, clip.pictures, { tab: now.tab, send: now.send });
      if (!pictures.ok) return refused('pictures', PASTE_REFUSAL_COPY[pictures.reason]);
      const marksKept = clip.marks.filter(
        (mark) => mark.kind !== 'stamp' || !mark.picture || pictures.kept.has(mark.picture.key),
      );
      const page = await pageLanding(now.ready.engine, now.ready.pages, landing.page);
      if (!page || marksKept.length === 0) return refused('failed', MARKS_NOT_PASTED);
      const [left, bottom, right, top] = MarkClipboard.box(marksKept);
      const by = landing.at
        ? { x: landing.at.x - (left + right) / 2, y: landing.at.y - (bottom + top) / 2 }
        : ObjectClipboard.offset(steps, page.down);
      const pasted = MarkClipboard.pasted(marksKept, info.name, by, page.box, {
        author: now.author,
        authorKey: now.authorKey,
        now: Date.now(),
        fresh: () => crypto.randomUUID(),
      });
      const { doc } = now.ready.binding;
      const result = now.ready.undo.step({ page: info.name }, () =>
        PdfChangeset.apply(doc, pasted.map(PdfChange.addMark), PDF_LOCAL_ORIGIN),
      );
      if (!result.ok)
        return result.refusal === 'pdf_too_many_marks'
          ? refused('limit', TOO_MANY_MARKS_COPY)
          : refused('failed', MARKS_NOT_PASTED);
      now.select(
        landing.page,
        pasted.map(({ id }) => id),
      );
      now.takeSelect();
      if (how === 'pasted') {
        track('Pdf', 'Added', 'MarksPasted');
        debugLog(
          `[pdf] marks-pasted page=${landing.page + 1} count=${pasted.length} at=${landing.at ? 'pointer' : 'source'}`,
        );
      } else {
        track('Pdf', 'Duplicated', 'Marks');
        debugLog(`[pdf] marks-duplicated page=${landing.page + 1} count=${pasted.length}`);
      }
    },
    [],
  );

  /** Where the pointer is over a page, in that page's space; null where it is over none. */
  const pointed = useCallback(async (): Promise<Landing | null> => {
    const now = latest.current;
    const shown = pointer.current?.over?.closest<HTMLElement>('[data-pdf-page]');
    const at = pointer.current;
    if (!shown || !at || !now.ready) return null;
    const index = Number(shown.dataset.pdfPage) - 1;
    const info = now.ready.pages[index];
    if (!info) return null;
    const rect = shown.getBoundingClientRect();
    const size = PdfView.sizeTurned(info, now.turns);
    const view = {
      x: ((at.clientX - rect.left) / (rect.width || 1)) * size.width,
      y: ((at.clientY - rect.top) / (rect.height || 1)) * size.height,
    };
    const matrix = await now.ready.engine.pageMatrix(index, now.turns);
    const point = matrix ? PageView.toPage(matrix, view) : null;
    return point ? { page: index, at: point } : null;
  }, []);

  const land = useCallback(
    async (clip: ObjectClip) => {
      const landing = (await pointed()) ?? { page: latest.current.page };
      const { tab: here } = latest.current;
      const steps = landing.at
        ? 0
        : ObjectClipboard.steps(
            clip,
            here,
            landing.page,
            PdfClipboard.pasted(clip.id, here, landing.page),
          );
      await put(clip, landing, steps, 'pasted');
    },
    [pointed, put],
  );

  const copy = useCallback(
    async (cut: boolean) => {
      if (!chosen || taken.length === 0 || !ready) return;
      const id = PdfClipboard.freshId();
      const source = { tab, page: chosen.page };
      const made = copyTaken().then((copied): ObjectClip | null =>
        copied ? { id, source, cut, objects: [], boxes: [], fields: [], ...copied } : null,
      );
      PdfClipboard.hold(id, made);
      const text = made.then((clip) => {
        if (!clip) throw new Error('the copy was not made');
        const written = ObjectClipboard.text(clip);
        debugLog(
          `[pdf] marks-copied count=${clip.marks.length} left=${chosen.ids.length - clip.marks.length}`,
        );
        return written.text;
      });
      void clipboard
        .write(text)
        .catch((error: unknown) => debugLog('[pdf] marks-copy-failed', String(error)));
      if (!(await made)) return;
      track('Pdf', 'Copied', 'Marks');
      if (!cut) return;
      const name = ready.pages[chosen.page]?.name;
      if (!name) return;
      const ids = taken.map(({ id: each }) => each);
      const kinds = ready.undo.step({ page: name }, () =>
        deleteMarks(ready.binding.doc, ids, fileOwnOf(byPage, name)),
      );
      debugLog(`[pdf] marks-deleted count=${kinds.length}`);
      for (const kind of kinds) track('Pdf', 'Deleted', `Mark.${MARK_KIND_NAMES[kind]}`);
    },
    [chosen, taken, ready, tab, copyTaken, clipboard, byPage],
  );

  const duplicate = useCallback(async () => {
    if (!chosen || taken.length === 0) return;
    const copied = await copyTaken();
    if (copied) await put(copied, { page: chosen.page }, 1, 'duplicated');
  }, [chosen, taken, copyTaken, put]);

  const actions = useMemo((): OfficeActions => {
    if (!marking || !chosen) return {};
    const none = taken.length === 0;
    return {
      [CUT]: { run: () => void copy(true), disabled: none },
      [DUPLICATE]: { run: () => void duplicate(), disabled: none },
      ...(none ? {} : { [COPY]: { run: () => void copy(false) } }),
    };
  }, [marking, chosen, taken, copy, duplicate]);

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

  return { actions, onKey, land: marking ? land : null };
}
