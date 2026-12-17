'use client';

// A page's text in Editing (docs/specs/035-pdf-documents/editing-text.md "Typing", "Keyboard and accessibility"): its
// boxes outlined, and the caret in the box a press or Enter opens. The caret's text field holds the box's words, so
// the browser's own keys, input methods, spelling and undo work in it; each change is told to the edits, which the
// engine lays out and draws into the page. ↑ ↓ Home End move along the box's own lines as drawn. Escape, a press
// outside or ⇥ leaves the box; focus moving into the shell's chrome keeps it, so a format reaches it ("Formatting").
// A box is moved, resized, turned and deleted as an object ("Boxes as objects": usePdfTextBoxObjects.ts), the one
// holding the caret with its handles. Every gesture here is an Editor's: the person reaches Editing only as one.
import {
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BoxText,
  PDF_TEXT_BOX_MAX_CHARS,
  type PageMatrix,
  type PagePoint,
  type PdfEngine,
  type TextBox,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { useConfirm } from '@/hooks/ui/useConfirm';
import { debugLog } from '@/lib/debug-log';
import { isEmptied } from '@/lib/pdf-document/pdf-text-box-place';
import { wordsToChange } from '@/lib/pdf-document/pdf-text-box-ready';
import { usePdfTextBoxObjects } from '@/lib/pdf-document/usePdfTextBoxObjects';
import { inOfficeChrome } from '@/lib/office/office-chrome';
import {
  caretKeyTo,
  caretLine,
  changeOf,
  indexAtView,
  laidOutBox,
  selectionPolygons,
  wordAround,
} from '@/lib/pdf-document/pdf-text-caret';
import { usePdfFontNotice } from '@/lib/pdf-document/usePdfFontNotice';
import { usePdfPageTextBoxes } from '@/lib/pdf-document/usePdfPageTextBoxes';
import { usePdfTextCaretHold } from '@/lib/pdf-document/usePdfTextCaretHold';
import { textEditKey, type PdfTextEdits } from '@/lib/pdf-document/usePdfTextEdits';
import { track } from '@/lib/telemetry';
import { PdfPageTextBoxes, textBoxName } from './PdfPageTextBoxes';
import { PdfTextBoxHandles } from './PdfTextBoxHandles';
import { PdfTextCaretMarks } from './PdfTextCaretMarks';

export const PDF_TEXT_BOX_FULL = 'This text box is full. Start another.';

type Selection = { readonly start: number; readonly end: number; readonly backward: boolean };

const COLLAPSED: Selection = { start: 0, end: 0, backward: false };

export function PdfPageTextEditing({
  engine,
  index,
  drawn,
  editing,
  edits,
  matrix,
  width,
  height,
  gap,
}: {
  engine: Pick<PdfEngine, 'pageTextBoxes' | 'layTextBox'>;
  index: number;
  // The page's picture is drawn.
  drawn: boolean;
  editing: boolean;
  edits: PdfTextEdits;
  // Page space to view space, as the picture under it was drawn; the page as it shows, in points.
  matrix: PageMatrix;
  width: number;
  height: number;
  // PDF_ROTATE_HANDLE_GAP_PX in view units at the page's scale.
  gap: number;
}) {
  const boxes = usePdfPageTextBoxes(engine, index, drawn, editing);
  // A box of Type 3 text asks before it opens (editing-text.md "Missing glyphs").
  const confirm = useConfirm();
  const [open, setOpen] = useState<{ box: TextBox; laid: TextBoxLaidOut } | null>(null);
  const [selection, setSelection] = useState<Selection>(COLLAPSED);
  const field = useRef<HTMLTextAreaElement>(null);
  const svg = useRef<HTMLDivElement>(null);
  // Whether the box open now was changed: its change is counted once.
  const typed = useRef(false);
  // The keys typed while a box opens, its layout not yet answered: placed at its caret once it opens.
  const opening = useRef<{ keys: string } | null>(null);

  const key = open ? textEditKey(index, open.box) : null;
  const words = open ? (edits.texts.get(key!) ?? open.box.runs) : [];
  const text = BoxText.plain(words);
  const laid = key ? (edits.laid.get(key) ?? open!.laid) : null;

  // The box left with focus elsewhere: its words written, no caret.
  const close = () => {
    edits.settle();
    setOpen(null);
  };
  usePdfTextCaretHold({
    caret: edits.caret,
    page: index,
    box: editing ? (open?.box ?? null) : null,
    laid,
    start: selection.start,
    end: selection.end,
    field,
    boxes: svg,
    leave: close,
  });

  // editing-text.md "Missing glyphs": the caret's box set partly in a face of LiveDoc's says so, once.
  const fontNotice = usePdfFontNotice(editing ? key : null, laid?.substitutes);

  const select = (start: number, end: number, backward = false) => {
    const target = field.current;
    if (!target) return;
    target.setSelectionRange(start, end, backward ? 'backward' : 'forward');
    setSelection({ start, end, backward });
  };

  const viewOf = (event: { clientX: number; clientY: number }): PagePoint => {
    const rect = svg.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / (rect.width || 1)) * width,
      y: ((event.clientY - rect.top) / (rect.height || 1)) * height,
    };
  };

  // A box opened: laid out as it would be typed in, then the caret placed in it.
  const openBox = (box: TextBox, place: (laid: TextBoxLaidOut, plain: string) => Selection) => {
    // Focused within the gesture, so a touch keyboard opens.
    field.current?.focus();
    const boxKey = textEditKey(index, box);
    const current = edits.texts.get(boxKey) ?? box.runs;
    const known = edits.laid.get(boxKey);
    const pending = { keys: '' };
    opening.current = pending;
    void (
      known
        ? Promise.resolve(known)
        : engine.layTextBox({ page: index, lines: box.lines, text: current })
    )
      .then(async (answer) => {
        if (opening.current === pending) opening.current = null;
        if (!answer) {
          debugLog(`[pdf] text-edit-failed page=${index + 1} reason=gone`);
          return;
        }
        const words = await wordsToChange(confirm, edits, index, box, answer, current);
        if (!words) {
          field.current?.blur();
          return;
        }
        typed.current = false;
        setOpen({ box, laid: answer });
        const plain = BoxText.plain(words);
        const target = field.current;
        if (!target) return;
        // The field holds the box's words before the caret is set in them.
        target.value = plain;
        const at = place(answer, plain);
        if (pending.keys) {
          const fallback = box.runs[0]?.look ?? box.fragments[0]!;
          const next = BoxText.replace(words, at.start, at.end, pending.keys, fallback);
          edits.edit(index, box, next);
          typed.current = true;
          track('Pdf', 'Changed', 'Text.Typed');
          target.value = BoxText.plain(next);
          const end = at.start + pending.keys.length;
          select(end, end);
        } else select(at.start, at.end, at.backward);
        target.focus();
      })
      .catch((error: unknown) => {
        if (opening.current === pending) opening.current = null;
        debugLog(`[pdf] text-edit-failed page=${index + 1} reason=engine`, error);
      });
  };

  const onPress = (box: TextBox, event: ReactPointerEvent<SVGPolygonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const view = viewOf(event);
    const clicks = event.detail;
    const placed = (at: TextBoxLaidOut, plain: string): Selection => {
      const at0 = indexAtView(matrix, at, plain, view);
      if (clicks === 2) {
        const [start, end] = wordAround(plain, at0);
        return { start, end, backward: false };
      }
      if (clicks >= 3) return { start: 0, end: plain.length, backward: false };
      return { start: at0, end: at0, backward: false };
    };
    if (!open || open.box.fragments[0] !== box.fragments[0] || !laid) {
      openBox(box, placed);
      return;
    }
    const first = placed(laid, text);
    select(first.start, first.end);
    field.current?.focus();
    if (clicks > 1) return;
    // A drag from the press selects to wherever it goes.
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    const anchor = first.start;
    const move = (moved: PointerEvent) => {
      const at = indexAtView(matrix, laid, text, viewOf(moved));
      select(Math.min(anchor, at), Math.max(anchor, at), at < anchor);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  // A press on a box's edge that never became a drag is a press in the box.
  const onTap = (box: TextBox, view: PagePoint) => {
    if (open && open.box.fragments[0] === box.fragments[0] && laid) {
      const at = indexAtView(matrix, laid, text, view);
      select(at, at);
      field.current?.focus();
      return;
    }
    openBox(box, (answer, plain) => {
      const at = indexAtView(matrix, answer, plain, view);
      return { start: at, end: at, backward: false };
    });
  };
  // A box deleted from its keys gives the next box the keys.
  const onDeleted = (box: TextBox) => {
    const outlines = [...(svg.current?.querySelectorAll<SVGElement>('[data-pdf-text-box]') ?? [])];
    const at = outlines.findIndex((each) => each.dataset.pdfTextBox === String(box.fragments[0]));
    (outlines[at + 1] ?? outlines[at - 1])?.focus();
  };
  const objects = usePdfTextBoxObjects({ engine, edits, index, matrix, viewOf, onTap, onDeleted });

  const onOpen = (box: TextBox) =>
    openBox(box, (_, plain) => ({ start: plain.length, end: plain.length, backward: false }));

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    if (opening.current) {
      opening.current.keys += changeOf(text, event.target.value).typed;
      return;
    }
    if (!open) return;
    const next = event.target.value;
    const { from, to, typed: inserted } = changeOf(text, next);
    const fallback = open.box.runs[0]?.look ?? open.box.fragments[0]!;
    edits.edit(index, open.box, BoxText.replace(words, from, to, inserted, fallback));
    if (!typed.current) {
      typed.current = true;
      track('Pdf', 'Changed', 'Text.Typed');
    }
    setSelection({
      start: event.target.selectionStart,
      end: event.target.selectionEnd,
      backward: event.target.selectionDirection === 'backward',
    });
  };

  // editing-text.md "Together": the words typed are written as the caret leaves the box.
  const leave = () => {
    const first = open?.box.fragments[0];
    edits.settle();
    setOpen(null);
    field.current?.blur();
    svg.current?.querySelector<SVGElement>(`[data-pdf-text-box="${first}"]`)?.focus();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      leave();
      return;
    }
    if (!laid || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.currentTarget;
    const backward = target.selectionDirection === 'backward';
    const focus = backward ? target.selectionStart : target.selectionEnd;
    const anchor = backward ? target.selectionEnd : target.selectionStart;
    const to = caretKeyTo(laid, text, event.key, focus);
    if (to === null) return;
    event.preventDefault();
    if (event.shiftKey) select(Math.min(anchor, to), Math.max(anchor, to), to < anchor);
    else select(to, to);
  };

  if (!editing || !boxes) return null;
  const openFirst = open?.box.fragments[0] ?? null;
  // Each box where it lies now: where a gesture has it, or where its edit laid it; a box emptied is gone.
  const { draft } = objects;
  const shown = boxes.flatMap((box) => {
    const first = box.fragments[0];
    if (first !== openFirst && isEmptied(edits, index, box)) return [];
    if (draft && draft.first === first) return [{ ...box, corners: draft.corners }];
    const each = edits.laid.get(textEditKey(index, box));
    return [each ? laidOutBox(box, each) : box];
  });
  const openShown = shown.find((box) => box.fragments[0] === openFirst);

  const caret =
    laid && selection.start === selection.end ? caretLine(matrix, laid, selection.start) : null;
  const tints =
    laid && selection.start !== selection.end
      ? selectionPolygons(matrix, laid, text, selection.start, selection.end)
      : [];
  const full = text.length >= PDF_TEXT_BOX_MAX_CHARS;
  const fieldAt = caret?.[0] ?? (laid ? caretLine(matrix, laid, selection.end)[0] : null);

  return (
    <div ref={svg} className="pointer-events-none absolute inset-0">
      <PdfPageTextBoxes
        matrix={matrix}
        width={width}
        height={height}
        boxes={shown}
        pageNumber={index + 1}
        held={open?.box.fragments[0] ?? null}
        onPress={onPress}
        onOpen={onOpen}
        onEdge={(box, event) => objects.startDrag(box, 'move', event)}
        onKey={objects.onBoxKey}
      />
      {open && openShown && laid ? (
        <PdfTextBoxHandles
          corners={openShown.corners}
          matrix={matrix}
          width={width}
          height={height}
          gap={gap}
          onStart={(gesture, event) => objects.startDrag(open.box, gesture, event)}
        />
      ) : null}
      {laid ? (
        <PdfTextCaretMarks
          caret={caret}
          at={selection.start}
          tints={tints}
          width={width}
          height={height}
        />
      ) : null}
      <textarea
        ref={field}
        data-pdf-text-field=""
        aria-label={open ? textBoxName(open.box, index + 1) : undefined}
        aria-description={
          [full ? PDF_TEXT_BOX_FULL : null, fontNotice ?? null].filter(Boolean).join(' ') ||
          undefined
        }
        aria-hidden={open ? undefined : true}
        tabIndex={open ? 0 : -1}
        maxLength={PDF_TEXT_BOX_MAX_CHARS}
        spellCheck={Boolean(open)}
        value={text}
        onChange={onChange}
        onSelect={(event) =>
          setSelection({
            start: event.currentTarget.selectionStart,
            end: event.currentTarget.selectionEnd,
            backward: event.currentTarget.selectionDirection === 'backward',
          })
        }
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          if (inOfficeChrome(event.relatedTarget)) {
            edits.settle();
            return;
          }
          close();
        }}
        style={{
          left: `${((fieldAt?.x ?? 0) / width) * 100}%`,
          top: `${((fieldAt?.y ?? 0) / height) * 100}%`,
        }}
        className="pointer-events-none absolute size-px resize-none overflow-hidden border-0 p-0 opacity-0"
      />
    </div>
  );
}
