'use client';

// Copy, Cut, Paste and Duplicate of text boxes (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": Copy,
// Cut, Paste, Duplicate, What travels, A box of the file's own): with a box selected in Editing, Edit > Copy and ⌘C put
// it on the clipboard as an added box holds it, with the box around its outline as it stands; Edit > Cut and ⌘X copy
// then delete it; Edit > Duplicate puts a copy a step on, the clipboard untouched. A copy's boxes pasted
// (usePdfPaste.ts) land on the page in view, each a new box, the first selected. A box of the file's own is not
// copied: its font is the file's subset. Each change one step of undo. An Editor's alone: Editing is.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import {
  AddedTextBox,
  BoxText,
  ObjectClipboard,
  TextBoxClipboard,
  type ClipboardTextBox,
  type ObjectClip,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { inOfficeChrome } from '@/lib/office/office-chrome';
import { track } from '@/lib/telemetry';
import { browserClipboard, PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { COPY, CUT, DUPLICATE } from './pdf-menus';
import { pageLanding } from './pdf-object-paste';
import { laidOutBox } from './pdf-text-caret';
import { deleteTextBox } from './pdf-text-box-place';
import type { PdfTextBoxSelected } from './pdf-text-box-selection';
import { textEditKey } from './pdf-text-edit-changes';
import type { PdfTextEdits } from './usePdfTextEdits';

/** What a person sees when a paste of boxes is not written (editing-text.md "Errors"). */
export const TEXT_BOXES_NOT_PASTED = 'Those text boxes couldn’t be pasted. Try again.';

/** The open file as a paste of boxes reaches it. */
export type PdfTextBoxClipboardLive = {
  readonly engine: Pick<PdfEngine, 'pageMatrix'>;
  readonly pages: readonly Pick<PageInfo, 'width' | 'height'>[];
};

export type PdfTextBoxClipboard = {
  readonly actions: OfficeActions;
  /** ⌘C and ⌘X on a selected box's outline: whether the key was theirs. */
  readonly onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** A copy's boxes put on the page in view (usePdfPaste.ts); null outside Editing. */
  readonly land: ((clip: ObjectClip) => Promise<void>) | null;
};

type Edits = Pick<
  PdfTextEdits,
  'selection' | 'texts' | 'formats' | 'laid' | 'restyle' | 'settle' | 'addBoxes'
>;

/** The selected box as a copy takes it: an added box with words; null for a box of the file's own or an empty one. */
export function boxCopyOf(
  edits: Edits,
  { page, box }: PdfTextBoxSelected,
): ClipboardTextBox | null {
  if (!box.added) return null;
  const key = textEditKey(page, box);
  const words = edits.texts.get(key) ?? box.runs;
  if (BoxText.plain(words) === '') return null;
  const entry = AddedTextBox.of(box.added.look, words, edits.formats.get(key));
  const laid = edits.laid.get(key);
  return TextBoxClipboard.of(entry, (laid ? laidOutBox(box, laid) : box).corners);
}

export function usePdfTextBoxClipboard({
  live,
  edits,
  tab,
  page,
  editing,
  onProblem,
  clipboard = browserClipboard,
}: {
  live: PdfTextBoxClipboardLive | null;
  edits: Edits;
  // The PDF tab open: where a copy came from, and where it is put.
  tab: string;
  // The page in view, by index: where a paste lands.
  page: number;
  // Whether this person may change page text now: an Editor, in Editing.
  editing: boolean;
  onProblem: (message: string) => void;
  clipboard?: SystemClipboard;
}): PdfTextBoxClipboard {
  const { selection } = edits;
  const selected = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const chosen = editing ? selected : null;
  // The latest of what a paste reads, so a paste begun before a render lands where the person now is.
  const latest = useRef({ live, edits, tab, page, onProblem });
  useEffect(() => {
    latest.current = { live, edits, tab, page, onProblem };
  });

  // Focus leaving the boxes for anything but the menus lets the box go.
  useEffect(() => {
    if (!selected) return undefined;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Element | null;
      if (inOfficeChrome(target) || target?.closest?.('[data-pdf-text-box]')) return;
      selection.set(null);
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [selected, selection]);

  const copied = useMemo(() => (chosen ? boxCopyOf(edits, chosen) : null), [chosen, edits]);

  /** `boxes` put on `into`, `steps` of PDF_PASTE_OFFSET_PT from where they were copied: how many were written. */
  const put = useCallback(
    async (boxes: readonly ClipboardTextBox[], into: number, steps: number): Promise<number> => {
      const { live: now, edits: target } = latest.current;
      const landing = now ? await pageLanding(now.engine, now.pages, into) : null;
      if (!landing) return 0;
      const landed = ObjectClipboard.landedBoxes(boxes, steps, landing.down, landing.box);
      const names = target.addBoxes(
        into,
        landed.map(({ entry }) => entry),
      );
      if (!names?.[0]) return 0;
      target.selection.select(into, names[0]);
      return names.length;
    },
    [],
  );

  const copy = useCallback(
    (cut: boolean) => {
      if (!chosen || !copied) return;
      const id = PdfClipboard.freshId();
      const clip: ObjectClip = {
        id,
        source: { tab, page: chosen.page },
        cut,
        objects: [],
        marks: [],
        boxes: [copied],
        fields: [],
        pictures: new Map(),
      };
      PdfClipboard.hold(id, Promise.resolve(clip));
      const written = ObjectClipboard.text(clip);
      debugLog(`[pdf] text-boxes-copied count=${clip.boxes.length}`);
      void clipboard.write(Promise.resolve(written.text)).catch((error: unknown) => {
        debugLog('[pdf] text-boxes-copy-failed', String(error));
      });
      track('Pdf', 'Copied', 'TextBoxes');
      if (!cut) return;
      selection.set(null);
      deleteTextBox(edits, chosen.page, chosen.box);
    },
    [chosen, copied, tab, clipboard, selection, edits],
  );

  const land = useCallback(
    async (clip: ObjectClip) => {
      const { tab: here, page: into, onProblem: say } = latest.current;
      const steps = ObjectClipboard.steps(
        clip,
        here,
        into,
        PdfClipboard.pasted(clip.id, here, into),
      );
      const count = await put(clip.boxes, into, steps);
      if (count === 0) {
        debugLog('[pdf] text-boxes-paste-refused reason=failed');
        say(TEXT_BOXES_NOT_PASTED);
        return;
      }
      track('Pdf', 'Added', 'TextBoxesPasted');
      debugLog(`[pdf] text-boxes-pasted page=${into + 1} count=${count}`);
    },
    [put],
  );

  const duplicate = useCallback(async () => {
    if (!chosen || !copied) return;
    const count = await put([copied], chosen.page, 1);
    if (count === 0) {
      debugLog('[pdf] text-boxes-paste-refused reason=failed');
      onProblem(TEXT_BOXES_NOT_PASTED);
      return;
    }
    track('Pdf', 'Duplicated', 'TextBoxes');
    debugLog(`[pdf] text-boxes-duplicated page=${chosen.page + 1}`);
  }, [chosen, copied, put, onProblem]);

  const actions = useMemo((): OfficeActions => {
    if (!chosen) return {};
    const none = copied === null;
    return {
      [COPY]: { run: () => copy(false), disabled: none },
      [CUT]: { run: () => copy(true), disabled: none },
      [DUPLICATE]: { run: () => void duplicate(), disabled: none },
    };
  }, [chosen, copied, copy, duplicate]);

  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      const key = event.key.toLowerCase();
      const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (!command || (key !== 'c' && key !== 'x') || !copied) return false;
      if (!(event.target as Element).closest?.('[data-pdf-text-box]')) return false;
      event.preventDefault();
      copy(key === 'x');
      return true;
    },
    [copied, copy],
  );

  return { actions, onKey, land: editing ? land : null };
}
