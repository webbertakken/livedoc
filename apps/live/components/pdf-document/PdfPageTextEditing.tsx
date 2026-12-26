'use client';

// A page's text in Editing (docs/specs/035-pdf-documents/editing-text.md "Typing", "Keyboard and accessibility"): its
// boxes outlined, and the caret in the box a press or Enter opens. The caret's text field holds the box's words, so
// the browser's own keys, input methods, spelling and undo work in it; each change is told to the edits, which the
// engine lays out and draws into the page. ↑ ↓ Home End move along the box's own lines as drawn. In a list item Enter,
// ⇥ and ⇧⇥ continue, indent and outdent it ("Lists": pdf-text-list.ts). Escape, a press outside or ⇥ elsewhere leaves
// the box; focus moving into the shell's chrome keeps it, so a format reaches it ("Formatting"). Its field is checked
// in the language the file gives its words ("Typing": Spelling).
// A box is moved, resized, turned and deleted as an object ("Boxes as objects": usePdfTextBoxObjects.ts), the one
// holding the caret with its handles; the box focused with no caret is selected, for Copy, Cut and Duplicate, and a box
// pasted is selected once it shows ("Boxes as objects": usePdfTextBoxClipboard.ts). Every gesture here is an Editor's: the person reaches Editing only as one. A
// box another person types in is theirs ("Together"): outlined in their colour, named, and taking no gesture here;
// each key in the caret's box holds it again for this person.
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import {
  AddedName,
  AddedTextBox,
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
import { followPointer } from '@/lib/pdf-document/pdf-follow-pointer';
import { addedLookOf } from '@/lib/pdf-document/pdf-text-box-add';
import { textBoxesShown } from '@/lib/pdf-document/pdf-text-boxes-shown';
import { readUserPreferences } from '@/lib/user-preferences';
import { wordsToChange } from '@/lib/pdf-document/pdf-text-box-ready';
import { usePdfTextBoxObjects } from '@/lib/pdf-document/usePdfTextBoxObjects';
import type { PdfPeerTyping } from '@/lib/pdf-document/pdf-presence-held';
import { takenBoxesOf } from '@/lib/pdf-document/pdf-text-box-taken';
import { PdfTextBoxSelection } from '@/lib/pdf-document/pdf-text-box-selection';
import { inOfficeChrome } from '@/lib/office/office-chrome';
import {
  caretKeyTo,
  caretLine,
  changeOf,
  indexAtView,
  pressedSelection,
  selectionPolygons,
} from '@/lib/pdf-document/pdf-text-caret';
import { usePdfFontNotice } from '@/lib/pdf-document/usePdfFontNotice';
import { usePdfPageTextBoxes } from '@/lib/pdf-document/usePdfPageTextBoxes';
import { usePdfPageTextJoin } from '@/lib/pdf-document/usePdfPageTextJoin';
import { usePdfTextCaretHold } from '@/lib/pdf-document/usePdfTextCaretHold';
import { listFits, listKeyOf, logList } from '@/lib/pdf-document/pdf-text-list';
import { usePdfTextFieldPlace } from '@/lib/pdf-document/usePdfTextFieldPlace';
import { type PdfTextEdits } from '@/lib/pdf-document/usePdfTextEdits';
import { firstLookOf, textBoxId, textEditKey } from '@/lib/pdf-document/pdf-text-edit-changes';
import { track } from '@/lib/telemetry';
import { PdfPageTextBoxes, textBoxName } from './PdfPageTextBoxes';
import { PdfTextBoxDraw } from './PdfTextBoxDraw';
import { PdfTextBoxHandles } from './PdfTextBoxHandles';
import { PdfTextCaretMarks } from './PdfTextCaretMarks';
import { PdfTextBoxTakers } from './PdfTextBoxTakers';

const NOBODY_TYPING: readonly PdfPeerTyping[] = [];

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
  peerTyping = NOBODY_TYPING,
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
  // Collaborators typing in a box of this page (editing-text.md "Together").
  peerTyping?: readonly PdfPeerTyping[];
}) {
  const read = usePdfPageTextBoxes(engine, index, drawn, editing, edits.claims.get(index));
  const boxes = read?.boxes ?? null;
  // A box of Type 3 text asks before it opens (editing-text.md "Missing glyphs").
  const confirm = useConfirm();
  const [open, setOpen] = useState<{ box: TextBox; laid: TextBoxLaidOut } | null>(null);
  const [selection, setSelection] = useState<Selection>(COLLAPSED);
  // The box another person holds under the pointer: their name shows over it.
  const [hoveredTaken, setHoveredTaken] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const svg = useRef<HTMLDivElement>(null);
  // Whether the box open now was changed: its change is counted once.
  const typed = useRef(false);
  // The keys typed while a box opens, its layout not yet answered: placed at its caret once it opens.
  // A box opening: the keys typed before it is laid out, and whether it was left meanwhile (Escape).
  const opening = useRef<{ keys: string; left: boolean } | null>(null);

  const key = open ? textEditKey(index, open.box) : null;
  const words = open ? (edits.texts.get(key!) ?? open.box.runs) : [];
  const text = BoxText.plain(words);
  const laid = key ? (edits.laid.get(key) ?? open!.laid) : null;

  const select = (start: number, end: number, backward = false) => {
    const target = field.current;
    if (!target) return;
    target.setSelectionRange(start, end, backward ? 'backward' : 'forward');
    setSelection({ start, end, backward });
  };

  const placeCaret = usePdfTextFieldPlace(text, ({ value, start, end }) => {
    if (field.current) field.current.value = value;
    select(start, end);
  });
  // The box's change counted once.
  const typedOnce = () => {
    if (typed.current) return;
    typed.current = true;
    track('Pdf', 'Changed', 'Text.Typed');
  };

  // The box left with focus elsewhere: its words written, no caret.
  const close = () => {
    edits.settle();
    setOpen(null);
  };
  // editing-text.md "Split and Join": boxes chosen to join, and the caret's box left once split or joined.
  const join = usePdfPageTextJoin({
    ...{ edits, index, editing, boxes, field },
    open: open?.box ?? null,
    leave: close,
  });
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
    place: placeCaret,
  });

  // editing-text.md "Missing glyphs": the caret's box set partly in a face of LiveDoc's says so, once.
  const fontNotice = usePdfFontNotice(editing ? key : null, laid?.substitutes);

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
    const pending = { keys: '', left: false };
    opening.current = pending;
    void (
      known
        ? Promise.resolve(known)
        : engine.layTextBox({
            page: index,
            lines: box.lines,
            text: current,
            ...(box.added ? { added: box.added.look } : {}),
          })
    )
      .then(async (answer) => {
        // Still opening until the keys typed meanwhile are in the box: until then keys and Escape reach `pending`.
        const opened = () => {
          if (opening.current === pending) opening.current = null;
        };
        if (!answer) {
          opened();
          debugLog(`[pdf] text-edit-failed page=${index + 1} reason=gone`);
          return;
        }
        const words = await wordsToChange(confirm, edits, index, box, answer, current);
        if (!words) {
          opened();
          field.current?.blur();
          return;
        }
        opened();
        typed.current = false;
        const plain = BoxText.plain(words);
        const at = place(answer, plain);
        const { keys } = pending;
        const next = keys
          ? BoxText.replace(words, at.start, at.end, keys, firstLookOf(box))
          : words;
        if (keys) {
          edits.edit(index, box, next);
          typedOnce();
        }
        // Left before it was laid out: what was typed is written, and the box keeps focus, as a leave does.
        if (pending.left) {
          edits.settle();
          field.current?.blur();
          focusBox(textBoxId(box));
          return;
        }
        // Shown open before another key is read: a key finds the box opening or open, never neither.
        flushSync(() => setOpen({ box, laid: answer }));
        const target = field.current;
        if (!target) return;
        // The field holds the box's words before the caret is set in them.
        target.value = BoxText.plain(next);
        if (keys) select(at.start + keys.length, at.start + keys.length);
        else select(at.start, at.end, at.backward);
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
    if (event.shiftKey) {
      join.choose(box);
      return;
    }
    join.clear();
    const view = viewOf(event);
    const clicks = event.detail;
    const placed = (at: TextBoxLaidOut, plain: string): Selection =>
      pressedSelection(matrix, at, plain, view, clicks);
    if (!open || textBoxId(open.box) !== textBoxId(box) || !laid) {
      openBox(box, placed);
      return;
    }
    const first = placed(laid, text);
    select(first.start, first.end);
    field.current?.focus();
    if (clicks > 1) return;
    // A drag from the press selects to wherever it goes.
    const anchor = first.start;
    followPointer(event.currentTarget, event.pointerId, {
      move: (moved) => {
        const at = indexAtView(matrix, laid, text, viewOf(moved));
        select(Math.min(anchor, at), Math.max(anchor, at), at < anchor);
      },
      end: () => undefined,
    });
  };

  // A press on a box's edge that never became a drag is a press in the box.
  const onTap = (box: TextBox, view: PagePoint) => {
    if (open && textBoxId(open.box) === textBoxId(box) && laid) {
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
  // editing-text.md "Boxes as objects": a box added with the Text box tool opens with the caret in it.
  const onAdd = (from: PagePoint, to: PagePoint, dragged: boolean) => {
    edits.tool.set(false);
    const look = addedLookOf(matrix, from, to, dragged, pdfDefaultFont(readUserPreferences()));
    if (!look) return;
    openBox(AddedTextBox.box(AddedName.fresh(), look, []), () => COLLAPSED);
  };
  const objects = usePdfTextBoxObjects({
    ...{ engine, edits, index, matrix, viewOf, onTap },
    outlines: svg,
  });

  const onBoxKey = (box: TextBox, event: ReactKeyboardEvent<SVGPolygonElement>): boolean =>
    join.onKey(event) || objects.onBoxKey(box, event);

  // "Boxes as objects": Selected. A focused box is the one Edit > Copy, Cut and Duplicate reach, kept while focus is
  // in the menus.
  const onFocusBox = (box: TextBox) => edits.selection.set({ page: index, box });
  const onBlurBox = (box: TextBox, event: ReactFocusEvent<SVGPolygonElement>) => {
    if (inOfficeChrome(event.relatedTarget)) return;
    if (PdfTextBoxSelection.is(edits.selection.get(), index, box)) edits.selection.set(null);
  };
  // "Boxes as objects": Paste. A box pasted on this page is selected once it shows.
  const toSelect = useSyncExternalStore(
    edits.selection.subscribe,
    edits.selection.waiting,
    () => null,
  );
  useEffect(() => {
    if (!editing || toSelect?.page !== index) return;
    const outline = svg.current?.querySelector<SVGElement>(
      `[data-pdf-text-box="${CSS.escape(toSelect.name)}"]`,
    );
    if (!outline) return;
    edits.selection.selected();
    outline.focus();
  }, [editing, toSelect, index, edits.selection, edits.added, boxes]);

  const onOpen = (box: TextBox) =>
    openBox(box, (_, plain) => ({ start: plain.length, end: plain.length, backward: false }));

  // "Together": a press in a box another person holds places no caret.
  const onTaken = (_: TextBox, event: ReactPointerEvent<SVGPolygonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    debugLog(`[pdf] text-box-held page=${index + 1}`);
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    edits.caret.keyed();
    if (opening.current) {
      opening.current.keys += changeOf(text, event.target.value).typed;
      return;
    }
    if (!open) return;
    const next = event.target.value;
    const { from, to, typed: inserted } = changeOf(text, next);
    const fallback = firstLookOf(open.box);
    edits.edit(index, open.box, BoxText.replace(words, from, to, inserted, fallback));
    typedOnce();
    setSelection({
      start: event.target.selectionStart,
      end: event.target.selectionEnd,
      backward: event.target.selectionDirection === 'backward',
    });
  };

  // The box left keeps focus: its outline, or, for a box just written, its outline once the page shows it.
  const focusBox = (id: string) => {
    const outline = svg.current?.querySelector<SVGElement>(
      `[data-pdf-text-box="${CSS.escape(id)}"]`,
    );
    if (outline) outline.focus();
    else edits.selection.select(index, id);
  };

  // editing-text.md "Together": the words typed are written as the caret leaves the box.
  const leave = () => {
    // A box still opening is left once it is laid out, with what was typed in it.
    if (opening.current) opening.current.left = true;
    const first = open ? textBoxId(open.box) : null;
    edits.settle();
    setOpen(null);
    field.current?.blur();
    if (first) focusBox(first);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    edits.caret.keyed();
    if (event.key === 'Escape') {
      event.preventDefault();
      leave();
      return;
    }
    if (!laid || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.currentTarget;
    // editing-text.md "Lists": Enter, ⇥ and ⇧⇥ in a list item; elsewhere they do what they do.
    const listed = open ? listKeyOf(event, words) : null;
    if (listed) {
      event.preventDefault();
      if (!listed.changed || !listFits(listed)) return;
      edits.edit(index, open!.box, listed.words);
      typedOnce();
      logList(index, listed.change);
      placeCaret({ value: BoxText.plain(listed.words), start: listed.start, end: listed.end });
      return;
    }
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
  const openFirst = open ? textBoxId(open.box) : null;
  const shown = textBoxesShown({
    boxes,
    edits,
    index,
    open: open?.box ?? null,
    draft: objects.draft,
  });
  const openShown = shown.find((box) => textBoxId(box) === openFirst);
  const taken = takenBoxesOf(peerTyping, shown);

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
        held={openFirst}
        chosen={join.chosen}
        taken={taken}
        onTaken={onTaken}
        onHover={setHoveredTaken}
        onPress={onPress}
        onOpen={onOpen}
        onChoose={join.choose}
        onEdge={(box, event) => objects.startDrag(box, 'move', event)}
        onKey={onBoxKey}
        onFocusBox={onFocusBox}
        onBlurBox={onBlurBox}
      />
      <PdfTextBoxTakers
        boxes={shown}
        taken={taken}
        hovered={hoveredTaken}
        matrix={matrix}
        width={width}
        height={height}
      />
      <PdfTextBoxDraw
        tool={edits.tool}
        width={width}
        height={height}
        viewOf={viewOf}
        onAdd={onAdd}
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
        lang={open ? (open.box.lang ?? read?.language) : undefined}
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
          if (join.choosing()) return;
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
