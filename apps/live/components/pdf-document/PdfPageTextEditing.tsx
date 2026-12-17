'use client';

// A page's text in Editing (docs/specs/035-pdf-documents/editing-text.md "Typing", "Keyboard and accessibility"): its
// boxes outlined, and the caret in the box a press or Enter opens. The caret's text field holds the box's words, so
// the browser's own keys, input methods, spelling and undo work in it; each change is told to the edits, which the
// engine lays out and draws into the page. ↑ ↓ Home End move along the box's own lines as drawn. Escape, a press
// outside or ⇥ leaves the box; focus moving into the shell's chrome keeps it, so a format reaches it ("Formatting").
// Every gesture here is an Editor's: the person reaches Editing only as one.
import {
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BoxLayout,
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
import { pdfDefaultFont } from '@/lib/pdf-document/pdf-default-font';
import { asksType3, pdfType3Question, replacedIn } from '@/lib/pdf-document/pdf-type3-replace';
import { readUserPreferences } from '@/lib/user-preferences';
import { inOfficeChrome } from '@/lib/office/office-chrome';
import {
  caretLine,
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

export const PDF_TEXT_BOX_FULL = 'This text box is full. Start another.';

type Selection = { readonly start: number; readonly end: number; readonly backward: boolean };

const COLLAPSED: Selection = { start: 0, end: 0, backward: false };

/** Where `next` differs from `before`: the characters replaced, and what replaced them. */
function changeOf(before: string, next: string): { from: number; to: number; typed: string } {
  let from = 0;
  while (from < before.length && from < next.length && before[from] === next[from]) from += 1;
  let tail = 0;
  while (
    tail < before.length - from &&
    tail < next.length - from &&
    before[before.length - 1 - tail] === next[next.length - 1 - tail]
  )
    tail += 1;
  return { from, to: before.length - tail, typed: next.slice(from, next.length - tail) };
}

export function PdfPageTextEditing({
  engine,
  index,
  drawn,
  editing,
  edits,
  matrix,
  width,
  height,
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

  if (!editing || !boxes) return null;
  const shown = boxes.map((box) => {
    const each = edits.laid.get(textEditKey(index, box));
    return each ? laidOutBox(box, each) : box;
  });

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
        let words = current;
        if (asksType3(answer, edits.texts.has(boxKey))) {
          const family = pdfDefaultFont(readUserPreferences());
          const replace = await confirm(pdfType3Question(family));
          debugLog(`[pdf] text-replace page=${index + 1} answer=${replace ? 'replace' : 'cancel'}`);
          if (!replace) {
            field.current?.blur();
            return;
          }
          words = replacedIn(current, family);
          edits.edit(index, box, words);
          track('Pdf', 'Changed', 'Text.Replaced');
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
    let to: number | null = null;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown')
      to = BoxLayout.vertical(laid.layout, text, focus, event.key === 'ArrowUp' ? -1 : 1);
    else if (event.key === 'Home') to = BoxLayout.lineEdges(laid.layout, text, focus)[0];
    else if (event.key === 'End') to = BoxLayout.lineEdges(laid.layout, text, focus)[1];
    if (to === null) return;
    event.preventDefault();
    if (event.shiftKey) select(Math.min(anchor, to), Math.max(anchor, to), to < anchor);
    else select(to, to);
  };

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
      />
      {laid ? (
        <svg
          aria-hidden="true"
          data-pdf-text-caret={caret ? selection.start : undefined}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
        >
          {tints.map((points, at) => (
            <polygon
              key={at}
              data-pdf-text-selection=""
              points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
              className="fill-(--pdf-text-selection) mix-blend-multiply"
            />
          ))}
          {caret ? (
            <line
              x1={caret[0].x}
              y1={caret[0].y}
              x2={caret[1].x}
              y2={caret[1].y}
              vectorEffect="non-scaling-stroke"
              strokeWidth={1.5}
              className="stroke-(--pdf-text-caret)"
            />
          ) : null}
        </svg>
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
