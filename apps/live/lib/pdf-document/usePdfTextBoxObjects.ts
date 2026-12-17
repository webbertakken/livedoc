'use client';

// A page's text boxes as objects (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"): a drag of a box's
// edge moves it, of a side handle resizes it, of its rotate handle turns it, the outline shown as it goes and the box
// written once let go; Escape puts it back. A press on the edge that never moves past PDF_DRAG_SLOP_PX is a press in
// the box. With a box selected (focused, no caret), arrow keys move it, ⌥← ⌥→ narrow and widen it, Delete or
// Backspace deletes it. A box of Type 3 text asks before it changes. Each change is one step of undo.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  outOfFrame,
  PageView,
  PDF_DRAG_SLOP_PX,
  PDF_MARK_NUDGE_FAR_PT,
  PDF_MARK_NUDGE_PT,
  type BoxFormat,
  type PageMatrix,
  type PagePoint,
  type PdfEngine,
  type TextBox,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { useConfirm } from '@/hooks/ui/useConfirm';
import { debugLog } from '@/lib/debug-log';
import { followPointer } from './pdf-follow-pointer';
import { laidOutBox } from './pdf-text-caret';
import {
  draftOf,
  type TextBoxDraft,
  type TextBoxGeometry,
  type TextBoxGesture,
} from './pdf-text-box-gesture';
import { deleteTextBox, placeTextBox, type TextBoxPlaceChange } from './pdf-text-box-place';
import { wordsToChange } from './pdf-text-box-ready';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textBoxId, textEditKey } from './pdf-text-edit-changes';

/** What each gesture changes, as it is counted. */
const CHANGES: Readonly<Record<TextBoxGesture, TextBoxPlaceChange>> = {
  move: 'moved',
  left: 'resized',
  right: 'resized',
  rotate: 'rotated',
};

/** Each arrow's way on screen, in view units. */
const ARROWS: Readonly<Record<string, PagePoint>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const ORIGIN: PagePoint = { x: 0, y: 0 };

/** A box's outline while a gesture lasts: the box by its name on its page, and its corners in page space. */
export type TextBoxShown = { readonly first: string; readonly corners: TextBox['corners'] };

export type PdfTextBoxObjects = {
  /** The outline a gesture shows while it lasts. */
  readonly draft: TextBoxShown | null;
  /** A drag started on a box's edge or one of its handles. */
  readonly startDrag: (
    box: TextBox,
    gesture: TextBoxGesture,
    event: ReactPointerEvent<HTMLElement | SVGElement>,
  ) => void;
  /** A key on a selected box: whether it was one of the box's. */
  readonly onBoxKey: (
    box: TextBox,
    event: { key: string; shiftKey: boolean; altKey: boolean },
  ) => boolean;
};

export function usePdfTextBoxObjects({
  engine,
  edits,
  index,
  matrix,
  viewOf,
  onTap,
  outlines,
}: {
  engine: Pick<PdfEngine, 'layTextBox'>;
  edits: PdfTextEdits;
  index: number;
  // Page space to view space, as the page is drawn.
  matrix: PageMatrix;
  // A point of the window in view space, held on the page.
  viewOf: (event: { clientX: number; clientY: number }) => PagePoint;
  // A press on a box's edge that never became a drag, at a place in view space.
  onTap: (box: TextBox, view: PagePoint) => void;
  // What holds the page's box outlines: a box deleted from the keys gives the next one the keys.
  outlines: RefObject<HTMLElement | null>;
}): PdfTextBoxObjects {
  const confirm = useConfirm();
  const [draft, setDraft] = useState<TextBoxShown | null>(null);
  const cancel = useRef<(() => void) | null>(null);

  const geometryOf = useCallback(
    (box: TextBox, laid: TextBoxLaidOut | undefined): TextBoxGeometry => {
      const shown = laid ? laidOutBox(box, laid) : box;
      const [bottomLeft, bottomRight] = shown.corners;
      return {
        read: box,
        corners: shown.corners,
        angle: laid?.shape.angle ?? box.angle,
        width:
          laid?.shape.width ??
          Math.hypot(bottomRight.x - bottomLeft.x, bottomRight.y - bottomLeft.y),
        format: edits.formats.get(textEditKey(index, box)),
      };
    },
    [edits.formats, index],
  );

  /** The box given the format its laid-out geometry asks, once it is ready to change. */
  const commit = useCallback(
    (
      box: TextBox,
      formatOf: (geometry: TextBoxGeometry) => BoxFormat | undefined,
      change: TextBoxPlaceChange,
    ) => {
      const key = textEditKey(index, box);
      const current = edits.texts.get(key) ?? box.runs;
      const known = edits.laid.get(key);
      void (
        known
          ? Promise.resolve(known)
          : engine.layTextBox({ page: index, lines: box.lines, text: current })
      )
        .then(async (laid) => {
          if (!laid) {
            debugLog(`[pdf] text-edit-failed page=${index + 1} reason=gone`);
            return;
          }
          const words = await wordsToChange(confirm, edits, index, box, laid, current);
          if (!words) return;
          placeTextBox(
            edits,
            index,
            box,
            formatOf(geometryOf(box, laid)),
            change,
            words === current ? undefined : words,
          );
        })
        .catch((error: unknown) => {
          debugLog(`[pdf] text-edit-failed page=${index + 1} reason=engine`, error);
        });
    },
    [confirm, edits, engine, geometryOf, index],
  );

  const startDrag = useCallback(
    (box: TextBox, gesture: TextBoxGesture, event: ReactPointerEvent<HTMLElement | SVGElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const geometry = geometryOf(box, edits.laid.get(textEditKey(index, box)));
      const startView = viewOf(event);
      const startPage = PageView.toPage(matrix, startView);
      const first = textBoxId(box);
      // A side or the rotate handle drags at once; the edge only once it moves past the slop.
      let dragging = gesture !== 'move';
      let last: TextBoxDraft | null = null;
      const move = (moved: PointerEvent) => {
        const view = viewOf(moved);
        if (
          !dragging &&
          Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) <
            PDF_DRAG_SLOP_PX
        )
          return;
        dragging = true;
        const page = PageView.toPage(matrix, view);
        if (!page || !startPage) return;
        last = draftOf(gesture, geometry, startPage, page);
        setDraft({ first, corners: last.corners });
      };
      const stopFollowing = followPointer(event.currentTarget, event.pointerId, {
        move,
        end: (_, cancelled) => {
          const done = last;
          const tapped = !dragging;
          cancel.current = null;
          setDraft(null);
          if (cancelled) return;
          if (tapped) onTap(box, startView);
          else if (done) commit(box, () => done.format, CHANGES[gesture]);
        },
      });
      // Escape puts the box back: the drag is no longer followed.
      cancel.current = () => {
        stopFollowing();
        cancel.current = null;
        setDraft(null);
      };
    },
    [commit, edits.laid, geometryOf, index, matrix, onTap, viewOf],
  );

  // Escape puts the box back while a drag lasts.
  useEffect(() => {
    if (!draft) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel.current?.();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [draft]);

  const onBoxKey = useCallback(
    (box: TextBox, event: { key: string; shiftKey: boolean; altKey: boolean }): boolean => {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const each = [
          ...(outlines.current?.querySelectorAll<SVGElement>('[data-pdf-text-box]') ?? []),
        ];
        const at = each.findIndex((outline) => outline.dataset.pdfTextBox === textBoxId(box));
        deleteTextBox(edits, index, box);
        (each[at + 1] ?? each[at - 1])?.focus();
        return true;
      }
      const arrow = ARROWS[event.key];
      if (!arrow || !box.readable) return false;
      const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
      if (event.altKey) {
        if (arrow.x === 0) return false;
        // Wider to the right, narrower to the left, along the box's own lines.
        commit(
          box,
          (geometry) =>
            draftOf(
              'right',
              geometry,
              ORIGIN,
              outOfFrame({ x: arrow.x * step, y: 0 }, geometry.angle),
            ).format,
          'resized',
        );
        return true;
      }
      // The way the arrow points on screen, carried onto the page.
      const origin = PageView.toPage(matrix, { x: 0, y: 0 });
      const to = PageView.toPage(matrix, { x: arrow.x * step, y: arrow.y * step });
      if (!origin || !to) return false;
      commit(box, (geometry) => draftOf('move', geometry, origin, to).format, 'moved');
      return true;
    },
    [commit, edits, index, matrix, outlines],
  );

  return { draft, startDrag, onBoxKey };
}
