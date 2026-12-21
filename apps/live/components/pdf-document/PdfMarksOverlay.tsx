// LiveDoc's marks over a page's picture (docs/specs/035-pdf-documents/marks.md "Making a mark"): each mark's quads,
// placed through the matrix the page was drawn with, multiplied onto the page so the words under a highlight keep
// their own colour. Geometry LiveDoc draws itself, never markup of the file. The page and its thumbnail share it.
// Under Dark pages (dark-pages.md "The recolouring") a mark takes the colour the step gives the file's own marks, and
// lightens the dark page as multiplying darkens the white one, so the words under it keep their ink. A Text's, a
// Callout's and a stamp's words are set line for line as MarkWords places them, in a face with Helvetica's widths,
// a stamp's name bold; or in the mark faces, as shaped (marks.md "Words in every script"). A selected mark is
// outlined in the shell's focus colour, and marks being dragged are drawn where the drag has them ("Changing a mark").
// Collaborators' strokes as they are drawn sit under this person's own (live-editing-and-storage.md "A mark as it is
// made").
import { useContext, useEffect } from 'react';
import type {
  Box,
  MarkShape,
  PageMatrix,
  PagePoint,
  Quad,
  StampMark,
} from '@livedoc/pdf-documents';
import {
  DarkPages,
  Helvetica,
  Mark,
  MarkDrawing,
  MarkErase,
  MarkTurn,
  MarkPlace,
  MarkWords,
  PageView,
} from '@livedoc/pdf-documents';
import { PdfLookContext } from '@/lib/pdf-document/pdf-look';
import { PdfStampPicture, useMarkPicture } from './PdfStampPicture';
import { addMarkFaces, addMarkFont, facesStackOf } from '@/lib/pdf-document/pdf-mark-faces';
import type { PdfFindTints } from '@/lib/pdf-document/usePdfFind';
import type { PdfMarksMoving } from '@/lib/pdf-document/usePdfPageMarkPress';
import type { PdfPeerDraft } from '@/lib/pdf-document/pdf-draft-store';

/** A quad as an SVG polygon's points, in view space. */
export const pointsOf = (matrix: PageMatrix, quad: Quad): string =>
  // The standard orders a quad upper left, upper right, lower left, lower right: around its edge is 0, 1, 3, 2.
  [0, 1, 3, 2]
    .map((corner) => PageView.quadToView(matrix, quad)[corner]!)
    .map(({ x, y }) => `${x},${y}`)
    .join(' ');

/** Points of page space as an SVG list's, in view space. */
const viewPoints = (matrix: PageMatrix, points: readonly PagePoint[]): string =>
  points
    .map((point) => PageView.toView(matrix, point))
    .map(({ x, y }) => `${x},${y}`)
    .join(' ');

/** Whether Helvetica writes every character of a line, so it is held to Helvetica's width exactly. */
const helveticas = (text: string): boolean =>
  Array.from(text).every((character) => Helvetica.writes(character.codePointAt(0)!));

/**
 * A mark's words as SVG in view space: each line set from its baseline, along the page's own across and
 * down as the matrix turns them, held to the width the file sets it at where Helvetica writes it; a mark in the mark
 * faces drawn in them as shaped, from its own side; a mark in a chosen font in its family first.
 */
export function PdfMarkWords({
  matrix,
  mark,
  words = MarkWords.of(mark),
}: {
  matrix: PageMatrix;
  mark: Mark;
  // The words to set: the mark's own unless given, as a custom stamp's lines under its picture are.
  words?: MarkWords | null;
}) {
  const region = words?.faces === 'embedded' ? words.region : null;
  const faced = region !== null;
  const font = region === null ? undefined : words?.font;
  useEffect(() => {
    if (region) void addMarkFaces(region);
  }, [region]);
  useEffect(() => {
    if (font) addMarkFont(font);
  }, [font]);
  if (!words) return null;
  const [a, b, c, d] = matrix;
  return (
    <g
      stroke="none"
      fontFamily={facesStackOf(words)}
      style={{ whiteSpace: 'pre', ...(faced ? { fontSynthesis: 'none' } : {}) }}
    >
      {words.lines.map((line, at) => {
        if (line.text === '') return null;
        // A right-to-left line is set from its right end.
        const start = PageView.toView(matrix, {
          x: line.rtl ? line.x + line.width : line.x,
          y: line.y,
        });
        const held = !faced && !line.rtl && helveticas(line.text);
        return (
          <text
            key={at}
            transform={`matrix(${a} ${b} ${-c} ${-d} ${start.x} ${start.y})`}
            fontSize={line.size}
            fontWeight={line.bold ? 'bold' : undefined}
            direction={line.rtl ? 'rtl' : undefined}
            textLength={held ? line.width : undefined}
            lengthAdjust={held ? 'spacingAndGlyphs' : undefined}
          >
            {line.text}
          </text>
        );
      })}
    </g>
  );
}

/** What a mark draws, as SVG in view space: a shape's fill in its own colour (stepped on Dark pages), its fills, then
 *  its lines (a Note's in its ink), a closed line a polygon, a styled line dashed by its pattern. */
export function MarkShapes({
  matrix,
  shape,
  dark = false,
}: {
  matrix: PageMatrix;
  shape: MarkShape;
  dark?: boolean;
}) {
  const { fills, strokes, fill, ink } = MarkDrawing.of(shape);
  const inked = ink ? (dark ? DarkPages.hex(ink) : ink) : undefined;
  return (
    <>
      {fill ? (
        <polygon
          stroke="none"
          fill={dark ? DarkPages.hex(fill.colour) : fill.colour}
          points={viewPoints(matrix, fill.points)}
        />
      ) : null}
      {fills.map((points, at) => (
        <polygon key={`f${at}`} stroke="none" points={viewPoints(matrix, points)} />
      ))}
      {strokes.map((stroke, at) => {
        const look = {
          points: viewPoints(matrix, stroke.points),
          strokeWidth: stroke.width,
          strokeLinecap: stroke.round ? ('round' as const) : undefined,
          strokeLinejoin: stroke.round ? ('round' as const) : undefined,
          strokeDasharray: stroke.dash?.join(' '),
          ...(inked ? { stroke: inked } : {}),
        };
        return stroke.closed ? (
          <polygon key={`s${at}`} fill="none" {...look} />
        ) : (
          <polyline key={`s${at}`} fill="none" {...look} />
        );
      })}
    </>
  );
}

/** A mark being resized, and its geometry as the handle's drag has it. */
export type PdfMarkReshaping = {
  readonly id: string;
  readonly place: MarkPlace;
  /** Whether the rotate handle turns it: its box handles stand aside while it does. */
  readonly turning?: boolean;
};

/** A mark where a drag has it: moved by the drag's offset while among the marks dragged, or resized by a handle. */
/** No mark of the file's own. */
const NO_IDS: ReadonlySet<string> = new Set();

/** No strokes erased. */
const NO_ERASED: ReadonlyMap<string, readonly number[]> = new Map();

/** A Drawing as an Erase drag leaves it: its strokes passed over gone, nothing where none is left. */
function unerased(mark: Mark, erased: ReadonlyMap<string, readonly number[]>): Mark[] {
  const gone = erased.get(mark.id);
  if (!gone || mark.kind !== 'drawing') return [mark];
  const left = MarkErase.without(mark, gone);
  return left ? [{ ...mark, ...left }] : [];
}

/** Whether a mark is being dragged or resized now. */
const inHand = (id: string, moving: PdfMarksMoving | null, reshaping: PdfMarkReshaping | null) =>
  reshaping?.id === id || moving?.ids.includes(id) === true;

function placed(
  mark: Mark,
  moving: PdfMarksMoving | null,
  reshaping: PdfMarkReshaping | null,
): Mark {
  if (reshaping?.id === mark.id) return { ...mark, ...reshaping.place };
  return moving?.ids.includes(mark.id) ? { ...mark, ...MarkPlace.moved(mark, moving.by) } : mark;
}

/**
 * The outline round a selected mark, in view space: the box holding it and its line, `gap` points out; a turned mark's
 * its own box turned with it (marks.md "Changing a mark": Rotate).
 */
function MarkOutline({ matrix, mark, gap }: { matrix: PageMatrix; mark: Mark; gap: number }) {
  const out = gap + ('width' in mark ? mark.width / 2 : 0);
  if (MarkTurn.angleOf(mark)) {
    const [left, bottom, right, top] = (mark as Mark & { rect: Box }).rect;
    const turned = MarkTurn.drawnIn(matrix, mark);
    const points = [
      { x: left - out, y: bottom - out },
      { x: right + out, y: bottom - out },
      { x: right + out, y: top + out },
      { x: left - out, y: top + out },
    ].map((corner) => PageView.toView(turned, corner));
    return (
      <polygon
        data-pdf-mark-outline={mark.id}
        points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
        fill="none"
        strokeWidth={1.5}
        strokeDasharray="4 3"
        vectorEffect="non-scaling-stroke"
      />
    );
  }
  const [left, bottom, right, top] = Mark.bounds(mark);
  const corners = [
    { x: left - out, y: bottom - out },
    { x: right + out, y: top + out },
  ].map((corner) => PageView.toView(matrix, corner));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return (
    <rect
      data-pdf-mark-outline={mark.id}
      x={Math.min(...xs)}
      y={Math.min(...ys)}
      width={Math.abs(xs[1]! - xs[0]!)}
      height={Math.abs(ys[1]! - ys[0]!)}
      fill="none"
      strokeWidth={1.5}
      strokeDasharray="4 3"
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** A mark as LiveDoc draws it: its shapes, then its words. */
function MarkDrawn({ matrix, mark, dark }: { matrix: PageMatrix; mark: Mark; dark: boolean }) {
  return (
    <>
      <MarkShapes matrix={matrix} shape={mark} dark={dark} />
      <PdfMarkWords matrix={matrix} mark={mark} />
    </>
  );
}

/** A custom stamp (custom-stamps.md "Placing one"): its picture once read, else its outlined box with its name. */
function PictureStampDrawn({
  matrix,
  mark,
  dark,
}: {
  matrix: PageMatrix;
  mark: StampMark;
  dark: boolean;
}) {
  const src = useMarkPicture(mark);
  return src ? (
    <>
      <PdfStampPicture matrix={matrix} mark={mark} src={src} />
      {/* A custom stamp that shows who and when: its lines under its picture (custom-stamps.md "Placing one"). */}
      <PdfMarkWords matrix={matrix} mark={mark} words={MarkWords.pictured(mark)} />
    </>
  ) : (
    <MarkDrawn matrix={matrix} mark={mark} dark={dark} />
  );
}

// The text caret in the pages' own ink, so it reads on white paper and on Dark pages alike (WCAG 1.4.11, 3:1 and more).
const CARET_ON_PAPER = '#0f172a';
const CARET_ON_DARK = '#f1f5f9';

export function PdfMarksOverlay({
  matrix,
  width,
  height,
  marks,
  fileOwn = NO_IDS,
  preview = [],
  draft = null,
  selected = [],
  caret = null,
  found = null,
  chosen = [],
  outline = 0,
  moving = null,
  reshaping = null,
  peerDrafts = [],
  erased = NO_ERASED,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the overlay's view box.
  width: number;
  height: number;
  marks: readonly Mark[];
  // The marks of the file's own among them: the picture draws them, so they are drawn here only while dragged, and
  // outlined while selected (marks.md "Changing a mark").
  fileOwn?: ReadonlySet<string>;
  // The text a drag would mark, drawn while the drag lasts.
  preview?: readonly Quad[];
  // The mark being drawn or dragged (a Drawing's stroke, a line, a shape), in its tool's look.
  // `turn`: the angle a placed mark's draft will stand at, about its box's middle.
  draft?: { shape: MarkShape; colour: string; opacity: number; turn?: number } | null;
  // The text selected on the page, in the shell's focus colour (reading-surface.md "The pages": Selecting text).
  selected?: readonly Quad[];
  // The text caret placed by keyboard, in the pages' ink (accessibility.md "Keyboard alone"); null where it is not here.
  caret?: Quad | null;
  // Find's results on the page, the current one stronger (reading-surface.md "Find").
  found?: PdfFindTints | null;
  // The marks selected, outlined `outline` points out from them (marks.md "Changing a mark").
  chosen?: readonly string[];
  outline?: number;
  // The marks being dragged, and how far.
  moving?: PdfMarksMoving | null;
  // The mark being resized by a handle, as the drag has it.
  reshaping?: PdfMarkReshaping | null;
  // Collaborators' strokes on the page as they are drawn, each in its Drawing's look.
  peerDrafts?: readonly PdfPeerDraft[];
  // The strokes an Erase drag has passed over so far, by place, of each Drawing by id: drawn gone.
  erased?: ReadonlyMap<string, readonly number[]>;
}) {
  const placedMarks =
    moving || reshaping ? marks.map((mark) => placed(mark, moving, reshaping)) : marks;
  const shown =
    erased.size > 0 ? placedMarks.flatMap((mark) => unerased(mark, erased)) : placedMarks;
  const dark = useContext(PdfLookContext) === 'dark';
  return (
    <svg
      data-pdf-look={dark ? 'dark' : 'paper'}
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`pointer-events-none absolute inset-0 h-full w-full ${dark ? 'mix-blend-lighten' : 'mix-blend-multiply'}`}
    >
      {shown
        .filter((mark) => !fileOwn.has(mark.id) || inHand(mark.id, moving, reshaping))
        .map((mark) => {
          const colour = dark ? DarkPages.hex(mark.colour) : mark.colour;
          return (
            <g
              key={mark.id}
              data-pdf-mark={mark.id}
              data-pdf-mark-kind={mark.kind}
              fill={colour}
              stroke={colour}
              opacity={mark.opacity}
            >
              {mark.kind === 'stamp' && mark.picture ? (
                <PictureStampDrawn
                  matrix={MarkTurn.drawnIn(matrix, mark)}
                  mark={mark}
                  dark={dark}
                />
              ) : (
                <MarkDrawn matrix={MarkTurn.drawnIn(matrix, mark)} mark={mark} dark={dark} />
              )}
            </g>
          );
        })}
      {found && found.found.length > 0 ? (
        <g data-pdf-found="true" className="fill-(--pdf-found)" opacity={0.6}>
          {found.found.map((quad, at) => (
            <polygon key={at} points={pointsOf(matrix, quad)} />
          ))}
        </g>
      ) : null}
      {found && found.current.length > 0 ? (
        <g data-pdf-found-current="true" className="fill-(--pdf-found-current)" opacity={0.6}>
          {found.current.map((quad, at) => (
            <polygon key={at} points={pointsOf(matrix, quad)} />
          ))}
        </g>
      ) : null}
      {selected.length > 0 ? (
        <g data-pdf-text-selection="true" className="fill-(--office-focus)" opacity={0.35}>
          {selected.map((quad, at) => (
            <polygon key={at} points={pointsOf(matrix, quad)} />
          ))}
        </g>
      ) : null}
      {caret ? (
        <polygon
          data-pdf-text-caret="true"
          fill={dark ? CARET_ON_DARK : CARET_ON_PAPER}
          points={pointsOf(matrix, caret)}
        />
      ) : null}
      {chosen.length > 0 ? (
        <g data-pdf-mark-outlines="true" className="stroke-(--office-focus)">
          {shown
            .filter((mark) => chosen.includes(mark.id))
            .map((mark) => (
              <MarkOutline key={mark.id} matrix={matrix} mark={mark} gap={outline} />
            ))}
        </g>
      ) : null}
      {peerDrafts.map((peer) => {
        const colour = dark ? DarkPages.hex(peer.look.colour) : peer.look.colour;
        const { lineStyle } = peer.look;
        return (
          <g
            key={`${peer.person} ${peer.stroke}`}
            data-pdf-peer-draft={peer.stroke}
            fill={colour}
            stroke={colour}
            opacity={peer.look.opacity}
          >
            <MarkShapes
              matrix={matrix}
              shape={{
                kind: 'drawing',
                strokes: [peer.points],
                width: peer.look.width,
                ...(lineStyle ? { lineStyle } : {}),
              }}
            />
          </g>
        );
      })}
      {draft ? (
        <g
          data-pdf-draft={draft.shape.kind}
          fill={dark ? DarkPages.hex(draft.colour) : draft.colour}
          stroke={dark ? DarkPages.hex(draft.colour) : draft.colour}
          opacity={draft.opacity}
        >
          <MarkShapes
            matrix={
              draft.turn && 'rect' in draft.shape
                ? PageView.compose(
                    MarkTurn.matrix({ rect: draft.shape.rect, turn: draft.turn })!,
                    matrix,
                  )
                : matrix
            }
            shape={draft.shape}
          />
        </g>
      ) : null}
      {preview.length > 0 ? (
        <g data-pdf-mark-preview="true" className="fill-(--pdf-mark-preview)">
          {preview.map((quad, at) => (
            <polygon key={at} points={pointsOf(matrix, quad)} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}
