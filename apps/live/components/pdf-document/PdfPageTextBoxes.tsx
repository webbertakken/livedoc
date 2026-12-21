'use client';

// A page's text boxes in Editing (docs/specs/035-pdf-documents/editing-text.md "Text boxes", "Keyboard and
// accessibility"): each box outlined faintly, a hairline in the page's own text-box colour clear of its text, the one
// under the pointer or holding the caret at 3:1, at the box's own angle; a box typed in outlined where its lines now
// lie. Each box that can be edited is a text field to assistive technology, named by its first words and its page:
// a press places the caret, Enter opens it. Text that can't be edited as text says so under the pointer. Nothing of
// the file is drawn as markup: geometry and LiveDoc's own words. A box that can be edited has an edge, a band
// PDF_TEXT_BOX_EDGE_PX wide along its outline, a drag from which moves it ("Boxes as objects"); a focused box takes
// the keys that move and delete it. The edge lies under the boxes, so only its rim outside the outline is reached.
// A box another person types in ("Together") is outlined in their colour and is theirs: no caret, no Enter, no edge
// and no keys; assistive technology hears it unavailable, and who is typing.
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import {
  PageView,
  PDF_TEXT_BOX_EDGE_PX,
  PDF_TEXT_BOX_GAP_PT,
  TextBoxes,
  type PageMatrix,
  type TextBox,
} from '@livedoc/pdf-documents';

import { textBoxId } from '@/lib/pdf-document/pdf-text-edit-changes';
import type { PdfTextBoxTaker } from '@/lib/pdf-document/pdf-text-box-taken';

export const PDF_TEXT_BOX_UNREADABLE = "This text can't be edited as text.";

/** A held box's description: who is typing in it. */
export const pdfTextBoxTaken = (name: string): string => `${name} is typing here.`;

/** A box chosen to join, as assistive technology hears it (editing-text.md "Split and Join"). */
export const PDF_TEXT_BOX_CHOSEN = 'Chosen to join.';

const NONE_CHOSEN: ReadonlySet<string> = new Set();

const NOBODY: ReadonlyMap<string, PdfTextBoxTaker> = new Map();

// How many of a box's words name it.
const NAME_WORDS = 6;

/** A box's name to assistive technology: its first words, and its page. */
export function textBoxName(box: TextBox, pageNumber: number): string {
  const words = box.text.split(' ');
  const first = words.slice(0, NAME_WORDS).join(' ');
  return `${words.length > NAME_WORDS ? `${first}…` : first}, page ${pageNumber}`;
}

export function PdfPageTextBoxes({
  matrix,
  width,
  height,
  boxes,
  pageNumber,
  held = null,
  chosen = NONE_CHOSEN,
  taken = NOBODY,
  onTaken,
  onHover,
  onPress,
  onOpen,
  onChoose,
  onEdge,
  onKey,
  onFocusBox,
  onBlurBox,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  // Each box as it is outlined now: where a box typed in lies after its edit.
  boxes: readonly TextBox[];
  pageNumber: number;
  // The name of the box holding the caret.
  held?: string | null;
  // The names of the boxes chosen to join.
  chosen?: ReadonlySet<string>;
  // The boxes others type in, by name, and a press in one of them; the pointer over one of them, or off them (null).
  taken?: ReadonlyMap<string, PdfTextBoxTaker>;
  onTaken?: (box: TextBox, event: ReactPointerEvent<SVGPolygonElement>) => void;
  onHover?: (first: string | null) => void;
  // A press on a box that can be edited, and Enter on one.
  onPress?: (box: TextBox, event: ReactPointerEvent<SVGPolygonElement>) => void;
  onOpen?: (box: TextBox) => void;
  // ⇧Enter on a box: taken in or out of the boxes to join.
  onChoose?: (box: TextBox) => void;
  // A press on a box's edge; a key on a focused box, which says whether it took it.
  onEdge?: (box: TextBox, event: ReactPointerEvent<SVGPolygonElement>) => void;
  onKey?: (box: TextBox, event: ReactKeyboardEvent<SVGPolygonElement>) => boolean;
  // A box's outline focused, and left (editing-text.md "Boxes as objects": Selected).
  onFocusBox?: (box: TextBox) => void;
  onBlurBox?: (box: TextBox, event: ReactFocusEvent<SVGPolygonElement>) => void;
}) {
  const pointsOf = (box: TextBox) =>
    TextBoxes.outline(box, PDF_TEXT_BOX_GAP_PT)
      .map((corner) => PageView.toView(matrix, corner))
      .map(({ x, y }) => `${x},${y}`)
      .join(' ');
  return (
    <svg
      data-pdf-text-boxes={boxes.length}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {onEdge
        ? boxes
            .filter((box) => box.readable && !taken.has(textBoxId(box)))
            .map((box) => (
              <polygon
                key={`edge-${textBoxId(box)}`}
                aria-hidden="true"
                data-pdf-text-box-edge={textBoxId(box)}
                points={pointsOf(box)}
                vectorEffect="non-scaling-stroke"
                strokeWidth={PDF_TEXT_BOX_EDGE_PX}
                onPointerDown={(event) => onEdge(box, event)}
                // Only the band along the outline takes the pointer, and under the boxes: inside its outline a
                // press is the box's, placing the caret; the rim outside it moves the box.
                style={{ pointerEvents: 'stroke' }}
                className="cursor-move fill-none stroke-transparent"
              />
            ))
        : null}
      {boxes.map((box) => {
        const first = textBoxId(box);
        const taker = taken.get(first);
        const editable = box.readable && Boolean(onPress);
        const isChosen = chosen.has(first);
        const strong = held === first || isChosen;
        return (
          <polygon
            key={first}
            data-pdf-text-box={first}
            data-pdf-text-box-readable={box.readable ? 'true' : 'false'}
            data-pdf-text-box-held={held === first ? 'true' : undefined}
            data-pdf-text-box-chosen={isChosen ? 'true' : undefined}
            data-pdf-text-box-taken={taker?.id}
            points={pointsOf(box)}
            vectorEffect="non-scaling-stroke"
            strokeWidth={taker || isChosen ? 2 : 1}
            style={taker ? { stroke: taker.color } : undefined}
            role={editable ? 'textbox' : undefined}
            aria-label={editable ? textBoxName(box, pageNumber) : undefined}
            aria-disabled={editable && taker ? true : undefined}
            aria-description={
              editable && taker
                ? pdfTextBoxTaken(taker.name)
                : editable && isChosen
                  ? PDF_TEXT_BOX_CHOSEN
                  : undefined
            }
            aria-hidden={editable ? undefined : true}
            tabIndex={editable ? 0 : undefined}
            onPointerDown={
              editable
                ? (event) => (taker ? onTaken?.(box, event) : onPress?.(box, event))
                : undefined
            }
            onPointerEnter={taker ? () => onHover?.(first) : undefined}
            onPointerLeave={taker ? () => onHover?.(null) : undefined}
            onFocus={editable && !taker ? () => onFocusBox?.(box) : undefined}
            onBlur={editable && !taker ? (event) => onBlurBox?.(box, event) : undefined}
            onKeyDown={(event) => {
              if (taker) return;
              if (editable && event.key === 'Enter') {
                event.preventDefault();
                if (event.shiftKey && onChoose) onChoose(box);
                else onOpen?.(box);
                return;
              }
              if (event.ctrlKey || event.metaKey || !onKey?.(box, event)) return;
              event.preventDefault();
              event.stopPropagation();
            }}
            className={`pointer-events-auto fill-transparent outline-none hover:stroke-(--pdf-text-box-hover) focus:stroke-(--pdf-text-box-hover) ${
              strong ? 'stroke-(--pdf-text-box-hover)' : 'stroke-(--pdf-text-box)'
            } ${editable && !taker ? 'cursor-text' : ''}`}
          >
            {box.readable ? null : <title>{PDF_TEXT_BOX_UNREADABLE}</title>}
          </polygon>
        );
      })}
    </svg>
  );
}
