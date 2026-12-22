// One mark as its annotation (docs/specs/035-pdf-documents/marks.md "Kinds", "In the file"): each kind as the
// standard's own subtype, with its colour, opacity and author. A line, a shape, a Text, a Callout and a stamp carry
// an appearance stream of LiveDoc's own, drawn as the page shows them: the engine draws no `Line` and no `FreeText`
// that has none, and a stamp is drawn in LiveDoc's style. LibPDF 0.5 has no helper for a `FreeText`, so its dictionary is written here, by the standard.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  rgb,
  type PDF,
  type PdfRef,
  type PdfObject,
  type PDFPage,
  type PDFTextMarkupAnnotation,
  type TextMarkupAnnotationOptions,
} from '@libpdf/core';
import {
  Mark,
  type AreaMark,
  type Box,
  type DrawingMark,
  type InsertMark,
  type PinnedFileMark,
  type LineEnd,
  type LineMark,
  type NoteMark,
  type PolyMark,
  type RedactionMark,
  type ShapeMark,
  type StampMark,
  type Stroke,
  type TextAlign,
  type TextMarkKind,
  type TypedMark,
} from '../mark';
import { MarkDrawing } from '../mark-drawing';
import { NOTE_FILE_NAMES } from '../note-glyphs';
import { MarkWords } from '../mark-words';
import type { PageMatrix } from '../engine-contract';
import { CustomStamp } from '../custom-stamp';
import { Stamps } from '../stamps';
import { StampLayout } from '../stamp-layout';
import { MarkTurn } from '../mark-turn';
import { PageView } from '../page-view';
import {
  APPEARANCE_BOLD_FONT,
  APPEARANCE_FONT,
  APPEARANCE_STATE,
  appearanceOf,
  channelOf,
  defaultAppearanceOf,
  num,
  type Appearance,
  type RunSetter,
} from './appearance';
import type { EmbeddedFaces } from './embedded-faces';
import { redactionDict } from './redaction-annotation';
import { appliedAppearance } from './redaction-applied';

/** How a bake writes words in the mark faces: its typesetter, and the faces it embeds (marks.md "In the file"). */
export type MarkFaceWriting = { readonly setter: RunSetter; readonly faces: EmbeddedFaces };

/** What a bake writes marks with: the mark faces, where marks need them, and each picture the marks name, by key. */
export type MarkWriting = {
  readonly writing: MarkFaceWriting | null;
  readonly pictures: ReadonlyMap<string, Uint8Array>;
};

/**
 * A turned mark's `Rotate`, its angle as MuPDF writes it (marks.md "Changing a mark": Rotate, In the file); nothing
 * upright.
 */
function rotateOf(dict: PdfDict, turn: number | undefined): void {
  if (turn) dict.set('Rotate', PdfNumber.of(turn));
}

/** The annotation flag that prints it (marks.md "In the file": the print flag set). */
const PRINT = 4;
/** The standard's Locked flag (`F` bit 8): the annotation is not moved, changed or deleted. */
export const LOCKED = 128;
/** The `DS` property a combed Text's comb rides, in points (fields.md "Comb spacing"). */
export const COMB_STYLE = '-livedoc-comb';

/** Each kind of text mark as the writer adds it to a page: the standard's own subtype, with its appearance. */
const ANNOTATE_TEXT = {
  highlight: (page, look) => page.addHighlightAnnotation(look),
  underline: (page, look) => page.addUnderlineAnnotation(look),
  strikeout: (page, look) => page.addStrikeOutAnnotation(look),
  squiggly: (page, look) => page.addSquigglyAnnotation(look),
} satisfies Record<
  TextMarkKind,
  (page: PDFPage, look: TextMarkupAnnotationOptions) => PDFTextMarkupAnnotation
>;

// A stroke's flat x, y pairs as the writer's points.
const pathOf = (stroke: Stroke) =>
  Array.from({ length: stroke.length / 2 }, (_, at) => ({
    x: stroke[at * 2]!,
    y: stroke[at * 2 + 1]!,
  }));

const rectOf = ([left, bottom, right, top]: Box) => ({
  x: left,
  y: bottom,
  width: right - left,
  height: top - bottom,
});

/** `dict`, an annotation written here, added to its page's list. */
function listed(pdf: PDF, page: PDFPage, dict: PdfDict): PdfDict {
  const list = page.dict.getArray('Annots');
  if (list) list.push(pdf.register(dict));
  else page.dict.set('Annots', PdfArray.of(pdf.register(dict)));
  return dict;
}

const boxArray = (box: Box): PdfArray => new PdfArray(box.map((n) => PdfNumber.of(n)));

/** The bounds of `box` drawn through `matrix`: where a reader fits an appearance's `BBox` once its `Matrix` turns it. */
function boundsThrough([left, bottom, right, top]: Box, matrix: PageMatrix): Box {
  const corners = [
    { x: left, y: bottom },
    { x: right, y: bottom },
    { x: right, y: top },
    { x: left, y: top },
  ].map((corner) => PageView.toView(matrix, corner));
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** A picture an appearance draws first, across its box: the image's reference. */
type AppearancePicture = { readonly ref: PdfRef; readonly box: Box };

/** The operators that draw the appearance's picture across `box`. */
const pictureDrawn = ([left, bottom, right, top]: Box): string =>
  `q ${right - left} 0 0 ${top - bottom} ${left} ${bottom} cm /${PICTURE} Do Q`;

/** Each font an appearance names, as the standard's own face it is. */
const FACES = { [APPEARANCE_FONT]: 'Helvetica', [APPEARANCE_BOLD_FONT]: 'Helvetica-Bold' } as const;

/** An appearance as the stream an annotation's `AP` names: its box, its graphics state, the fonts it sets words in. */
export function streamOf(
  pdf: PDF,
  appearance: Appearance,
  writing: MarkFaceWriting | null = null,
  matrix: PageMatrix | null = null,
  picture: AppearancePicture | null = null,
): PdfDict {
  const resources = new PdfDict();
  if (picture) resources.set('XObject', PdfDict.of({ [PICTURE]: picture.ref }));
  const standard = appearance.fonts.map((font): [string, PdfObject] => [
    font,
    PdfDict.of({
      Type: PdfName.of('Font'),
      Subtype: PdfName.of('Type1'),
      BaseFont: PdfName.of(FACES[font]),
      Encoding: PdfName.of('WinAnsiEncoding'),
    }),
  ]);
  // An appearance names a mark face only where the bake gave it a typesetter (appearanceOf asks for one).
  const faces = appearance.faces.map(({ name, face, glyphs }): [string, PdfObject] => [
    name,
    writing!.faces.use(face, glyphs),
  ]);
  if (standard.length + faces.length > 0)
    resources.set('Font', PdfDict.of(Object.fromEntries([...standard, ...faces])));
  if (appearance.opacity !== null || appearance.multiplies)
    resources.set(
      'ExtGState',
      PdfDict.of({
        [APPEARANCE_STATE]: PdfDict.of({
          Type: PdfName.of('ExtGState'),
          CA: PdfNumber.of(appearance.opacity ?? 1),
          ca: PdfNumber.of(appearance.opacity ?? 1),
          ...(appearance.multiplies ? { BM: PdfName.of('Multiply') } : {}),
        }),
      }),
    );
  const stream = PdfStream.fromDict(
    {
      Type: PdfName.of('XObject'),
      Subtype: PdfName.of('Form'),
      BBox: boxArray(appearance.box),
      Resources: resources,
      ...(matrix ? { Matrix: new PdfArray(matrix.map((n) => PdfNumber.of(n))) } : {}),
    },
    new TextEncoder().encode(
      picture ? `${pictureDrawn(picture.box)}\n${appearance.content}` : appearance.content,
    ),
  );
  return PdfDict.of({ N: pdf.register(stream) });
}

/** A line style other than Solid as the standard's dashed border, `BS` `S` `D` with `D` its pattern; a fill as `IC`. */
function styleOf(annotation: PdfDict, mark: DrawingMark | LineMark | ShapeMark | PolyMark): void {
  if (mark.lineStyle)
    annotation.set(
      'BS',
      PdfDict.of({
        W: PdfNumber.of(mark.width),
        S: PdfName.of('D'),
        D: new PdfArray(
          MarkDrawing.pattern(mark.lineStyle, mark.width).map((n) => PdfNumber.of(n)),
        ),
      }),
    );
  if ('fill' in mark && mark.fill)
    annotation.set(
      'IC',
      new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.fill!, at)))),
    );
}

/**
 * The annotation drawn as the page shows its mark: the appearance stream as its normal look, its box as its `Rect`. A
 * turned Rectangle or Ellipse is drawn upright, its angle its `Rotate` and its appearance's `Matrix`, `Rect` its
 * grown box as it shows.
 */
function drawAppearance(pdf: PDF, annotation: PdfDict, mark: LineMark | ShapeMark): void {
  const appearance = appearanceOf(MarkDrawing.of(mark), mark);
  if ('line' in mark) {
    annotation.set('AP', streamOf(pdf, appearance));
    annotation.set('Rect', boxArray(appearance.box));
    return;
  }
  // A Rectangle's and an Ellipse's `Rect` is the box grown by half the line: the readers that draw their own draw it
  // inside it.
  annotation.set(
    'AP',
    streamOf(pdf, appearance, null, MarkTurn.matrix({ rect: mark.rect, turn: mark.turn })),
  );
  if (!mark.turn) return;
  const half = mark.width / 2;
  const [left, bottom, right, top] = mark.rect;
  annotation.set(
    'Rect',
    boxArray(MarkTurn.shownBox([left - half, bottom - half, right + half, top + half], mark.turn)),
  );
  rotateOf(annotation, mark.turn);
}

/** An alignment as the file's `Q` holds it: the standard has no justified, so that rides `DS` beside a 0. */
const FILE_ALIGNS = { left: 0, centre: 1, right: 2, justified: 0 } as const satisfies Record<
  TextAlign,
  number
>;

/**
 * A Text's or a Callout's default style, `DS`: a chosen font's family, and Justified, which `Q` cannot hold; null
 * where it has neither. `DA` names Helvetica still, the font every reader holds.
 */
function defaultStyleOf(mark: TypedMark): string | null {
  const { font, align } = mark;
  const comb = mark.kind === 'text' ? mark.comb : undefined;
  const parts = [
    ...(font ? [`font-family:'${font}'`] : []),
    ...(align === 'justified' ? ['text-align:justify'] : []),
    ...(comb ? [`${COMB_STYLE}:${num(comb, 4)}pt`] : []),
  ];
  return parts.length > 0 ? parts.join('; ') : null;
}

/**
 * A Text's or a Callout's `FreeText`, added to its page's list: its words as `Contents`, its font as `DA`, its
 * appearance its words as laid out; a Callout's line as `CL` with an open arrowhead at what is meant, `Rect` the
 * box and the line together, and `RD` the box within it. A turned Text, and a Callout standing at its page's turn, is
 * drawn upright in its own frame about its box's middle, its angle its `Rotate` and its appearance's `Matrix`, `Rect`
 * what it draws as it shows and a Callout's `RD` its box as it shows within that.
 */
function annotateTyped(
  pdf: PDF,
  page: PDFPage,
  mark: TypedMark,
  writing: MarkFaceWriting | null,
): PdfDict {
  const appearance = appearanceOf(MarkDrawing.of(mark), mark, MarkWords.of(mark), writing?.setter);
  const turned = MarkTurn.matrix(mark);
  const shown = turned ? boundsThrough(appearance.box, turned) : appearance.box;
  const dict = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('FreeText'),
    Rect: boxArray(shown),
    Contents: PdfString.fromString(mark.words),
    DA: PdfString.fromString(defaultAppearanceOf(mark.size, mark.colour)),
    F: PdfNumber.of(PRINT),
    BS: PdfDict.of({ W: PdfNumber.of(mark.kind === 'callout' ? 1 : 0) }),
    AP: streamOf(pdf, appearance, writing, turned),
  });
  rotateOf(dict, mark.turn);
  if (mark.align) dict.set('Q', PdfNumber.of(FILE_ALIGNS[mark.align]));
  const style = defaultStyleOf(mark);
  if (style) dict.set('DS', PdfString.fromString(style));
  if (mark.kind === 'callout') {
    const [left, bottom, right, top] = shown;
    const [boxLeft, boxBottom, boxRight, boxTop] = MarkTurn.shownBox(mark.rect, mark.turn);
    dict.set('IT', PdfName.of('FreeTextCallout'));
    dict.set('CL', new PdfArray(mark.callout.map((n) => PdfNumber.of(n))));
    dict.set('LE', PdfName.of('OpenArrow'));
    dict.set('RD', boxArray([boxLeft - left, boxBottom - bottom, right - boxRight, top - boxTop]));
  }
  return listed(pdf, page, dict);
}

/**
 * A stamp's `Stamp`: `Name` the standard's name for it (or LiveDoc's, or its own id for a stamp LiveDoc does not draw),
 * `Contents` its words a line each, its appearance LiveDoc's style, `Rect` that appearance's box. A turned one is drawn
 * upright, its turn the appearance's `Matrix` and its `Rotate`, `Rect` the box as it shows (marks.md "In the file").
 */
function annotateStamp(
  pdf: PDF,
  page: PDFPage,
  mark: StampMark,
  writing: MarkFaceWriting | null,
): PdfDict {
  const appearance = appearanceOf(MarkDrawing.of(mark), mark, MarkWords.of(mark), writing?.setter);
  const shown = MarkTurn.shownBox(appearance.box, mark.turn);
  const dict = page.addStampAnnotation({
    rect: rectOf(shown),
    name: Stamps.of(mark.stamp)?.fileName ?? mark.stamp,
    contents: mark.lines.join('\n'),
  }).dict;
  dict.set(
    'AP',
    streamOf(pdf, appearance, writing, MarkTurn.matrix({ rect: appearance.box, turn: mark.turn })),
  );
  rotateOf(dict, mark.turn);
  dict.set('C', new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.colour, at)))));
  return dict;
}

/**
 * A Note's `Text`: `Name` its glyph, `Rect` its box, `C` its colour, its appearance its glyph as the page draws it
 * (marks.md "In the file"); its words are its thread's, written with the threads.
 */
function annotateNote(pdf: PDF, page: PDFPage, mark: NoteMark): PdfDict {
  const dict = page.addTextAnnotation({
    rect: rectOf(mark.rect),
    icon: NOTE_FILE_NAMES[mark.glyph ?? 'comment'],
  }).dict;
  dict.set(
    'AP',
    streamOf(pdf, appearanceOf(MarkDrawing.of(mark), mark), null, MarkTurn.matrix(mark)),
  );
  dict.set('Rect', boxArray(Mark.shownBox(mark)));
  rotateOf(dict, mark.turn);
  dict.set('C', new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.colour, at)))));
  return dict;
}

/**
 * A custom stamp's `Stamp` (custom-stamps.md "Placing one"): `Name` `#` and its id, so Acrobat keeps its look when it
 * turns it; `Contents` its name, and who and when a line each where it shows them; its appearance its picture across
 * its box, an image of the picture's own pixels (a JPEG's bytes as they are, a PNG's colours with its see-through as a
 * soft mask), and where it shows who and when, the picture in its place and the lines under it as a stamp's words are
 * set. Turned as every stamp is. The engine refuses the bake before a picture is missing, so `bytes` is always the
 * picture's.
 */
function annotatePictureStamp(
  pdf: PDF,
  page: PDFPage,
  mark: StampMark,
  bytes: Uint8Array,
  writing: MarkFaceWriting | null,
): PdfDict {
  const image = mark.picture!.type === 'jpeg' ? pdf.embedJpeg(bytes) : pdf.embedPng(bytes);
  const dict = page.addStampAnnotation({
    rect: rectOf(Mark.shownBox(mark)),
    name: CustomStamp.fileName(mark.stamp),
    contents: mark.lines.join('\n'),
  }).dict;
  const pictured = StampLayout.pictured({ ...mark, picture: mark.picture! });
  const words = MarkWords.pictured(mark);
  // The appearance's box is the stamp's whole box, its words within it.
  const appearance = {
    ...appearanceOf({ fills: [], strokes: [] }, { ...mark, opacity: 1 }, words, writing?.setter),
    box: mark.rect,
  };
  dict.set(
    'AP',
    streamOf(pdf, appearance, writing, MarkTurn.matrix(mark), {
      ref: image.ref,
      box: pictured.picture,
    }),
  );
  rotateOf(dict, mark.turn);
  return dict;
}

/** The name a custom stamp's appearance gives its picture. */
const PICTURE = 'Im0';

/** A Drawing's `Ink`; a styled one drawn as the page shows it, its `Rect` its appearance's box, since a reader draws
 *  an `Ink` of its own solid. */
function annotateDrawing(
  pdf: PDF,
  page: PDFPage,
  mark: DrawingMark,
  color: ReturnType<typeof rgb>,
): PdfDict {
  const annotation = page.addInkAnnotation({
    paths: mark.strokes.map(pathOf),
    color,
    width: mark.width,
  }).dict;
  if (!mark.lineStyle) return annotation;
  const appearance = appearanceOf(MarkDrawing.of(mark), mark);
  annotation.set('AP', streamOf(pdf, appearance));
  annotation.set('Rect', boxArray(appearance.box));
  styleOf(annotation, mark);
  return annotation;
}

/** A Line's, an Arrow's, a Rectangle's or an Ellipse's annotation, drawn as the page shows it. */
function annotateDragged(
  pdf: PDF,
  page: PDFPage,
  mark: LineMark | ShapeMark,
  color: ReturnType<typeof rgb>,
): PdfDict {
  const annotation = subtypeOf(page, mark, color).dict;
  // An Arrow is a Line with the standard's intent for one, so it reads back as an Arrow whatever its end.
  if (mark.kind === 'arrow') annotation.set('IT', PdfName.of('LineArrow'));
  drawAppearance(pdf, annotation, mark);
  styleOf(annotation, mark);
  return annotation;
}

/** LiveDoc's private entry on an Area highlight's `Square` (marks.md "In the file"): any other is a Rectangle. */
export const AREA_HIGHLIGHT_KEY = 'LDh';

/**
 * An Area highlight's `Square` (marks.md "In the file"): `Rect` its box, no border (`BS` `W` 0), its colour as `C` and
 * `IC`, and an appearance that darkens what is under it, so words and a picture's lines stay readable.
 */
function annotateArea(pdf: PDF, page: PDFPage, mark: AreaMark): PdfDict {
  const colour = [1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.colour, at)));
  const dict = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Square'),
    Rect: boxArray(mark.rect),
    C: new PdfArray(colour),
    IC: new PdfArray(colour),
    BS: PdfDict.of({ W: PdfNumber.of(0) }),
    F: PdfNumber.of(PRINT),
    [AREA_HIGHLIGHT_KEY]: PdfBool.TRUE,
    AP: streamOf(pdf, appearanceOf(MarkDrawing.of(mark), mark)),
  });
  return listed(pdf, page, dict);
}

/**
 * A Polygon's or a Cloud's `Polygon`, Connected lines' `PolyLine` (marks.md "In the file"): its corners as
 * `Vertices`, a Cloud's edge as `BE` `S` `C`, Connected lines' last end as `LE`; drawn as the page shows it, its
 * `Rect` that drawing's box. LibPDF 0.5 has no helper for either, so the dictionary is written here.
 */
function annotatePoly(pdf: PDF, page: PDFPage, mark: PolyMark): PdfDict {
  const appearance = appearanceOf(MarkDrawing.of(mark), mark);
  const dict = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of(mark.kind === 'polyline' ? 'PolyLine' : 'Polygon'),
    Rect: boxArray(appearance.box),
    Vertices: new PdfArray(mark.corners.map((n) => PdfNumber.of(n))),
    C: new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.colour, at)))),
    F: PdfNumber.of(PRINT),
    BS: PdfDict.of({ W: PdfNumber.of(mark.width) }),
    AP: streamOf(pdf, appearance),
  });
  if (mark.kind === 'cloud') dict.set('BE', PdfDict.of({ S: PdfName.of('C'), I: PdfNumber.of(1) }));
  if (mark.lineEnd)
    dict.set('LE', new PdfArray([PdfName.of('None'), PdfName.of(FILE_ENDS[mark.lineEnd])]));
  styleOf(dict, mark);
  return listed(pdf, page, dict);
}

/**
 * An Insert text's `Caret` (marks.md "In the file"): `Rect` its box, `Sy` `None`, `C` its colour, its appearance its
 * caret as the page draws it; its words are its thread's, written with the threads. A Replace text's `StrikeOut`
 * answers it, grouped, by the group's own writing.
 */
function annotateInsert(pdf: PDF, page: PDFPage, mark: InsertMark): PdfDict {
  const dict = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Caret'),
    Rect: boxArray(Mark.shownBox(mark)),
    Sy: PdfName.of('None'),
    C: new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.colour, at)))),
    F: PdfNumber.of(PRINT),
    AP: streamOf(pdf, appearanceOf(MarkDrawing.of(mark), mark), null, MarkTurn.matrix(mark)),
  });
  rotateOf(dict, mark.turn);
  return listed(pdf, page, dict);
}

/**
 * A redaction mark's `Redact` (redaction-and-protection.md "A redaction mark"), its appearance its outline and its
 * `RO` its look when applied, where it draws any.
 */
function annotateRedaction(
  pdf: PDF,
  page: PDFPage,
  mark: RedactionMark,
  writing: MarkFaceWriting | null,
): PdfDict {
  const dict = redactionDict(mark);
  dict.set('AP', streamOf(pdf, appearanceOf(MarkDrawing.of(mark), mark)));
  const applied = appliedAppearance(mark, writing?.setter ?? null);
  const overlay = applied ? streamOf(pdf, applied, writing).get('N') : undefined;
  if (overlay) dict.set('RO', overlay);
  return listed(pdf, page, dict);
}

/** LiveDoc's private entry on a Pinned file's `FileAttachment`: the key of the bytes it embeds (marks.md "In the
 *  file"), so it is read back as LiveDoc's only where the bytes are those. */
export const PINNED_FILE_KEY = 'LDk';

/**
 * A Pinned file's `FileAttachment` (marks.md "In the file"): `Name` `Paperclip`, `Rect` its box, `C` its colour, its
 * appearance its paperclip as the page draws it, and `FS` its file: `F` and `UF` its name, `EF` `F` its bytes as an
 * embedded file stream with `Subtype` its type and `Params` `Size`. The engine refuses the bake before its bytes are
 * missing, so `bytes` is always the file's.
 */
function annotatePinned(pdf: PDF, page: PDFPage, mark: PinnedFileMark, bytes: Uint8Array): PdfDict {
  const { file } = mark;
  const embedded = PdfStream.fromDict(
    {
      Type: PdfName.of('EmbeddedFile'),
      ...(file.type ? { Subtype: PdfName.of(file.type) } : {}),
      Params: PdfDict.of({ Size: PdfNumber.of(bytes.byteLength) }),
    },
    bytes,
  );
  const dict = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('FileAttachment'),
    Rect: boxArray(Mark.shownBox(mark)),
    Name: PdfName.of('Paperclip'),
    C: new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(mark.colour, at)))),
    F: PdfNumber.of(PRINT),
    FS: PdfDict.of({
      Type: PdfName.of('Filespec'),
      F: PdfString.fromString(file.name),
      UF: PdfString.fromString(file.name),
      EF: PdfDict.of({ F: pdf.register(embedded) }),
    }),
    [PINNED_FILE_KEY]: PdfString.fromString(file.key),
    AP: streamOf(pdf, appearanceOf(MarkDrawing.of(mark), mark), null, MarkTurn.matrix(mark)),
  });
  rotateOf(dict, mark.turn);
  return listed(pdf, page, dict);
}

/** Each line end as the standard's `LE` names it. */
const FILE_ENDS = {
  none: 'None',
  arrow: 'ClosedArrow',
  'open-arrow': 'OpenArrow',
  circle: 'Circle',
  square: 'Square',
  diamond: 'Diamond',
  bar: 'Butt',
} as const satisfies Readonly<Record<LineEnd, string>>;

/** The annotation as the standard's own subtype for its kind. */
function subtypeOf(page: PDFPage, mark: LineMark | ShapeMark, color: ReturnType<typeof rgb>) {
  if ('line' in mark) {
    const [x1, y1, x2, y2] = mark.line;
    const end = mark.lineEnd ?? Mark.firstEnd(mark.kind);
    return page.addLineAnnotation({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      color,
      width: mark.width,
      ...(end === 'none' ? {} : { startStyle: 'None', endStyle: FILE_ENDS[end] }),
    });
  }
  const half = mark.width / 2;
  const [left, bottom, right, top] = mark.rect;
  const look = {
    rect: rectOf([left - half, bottom - half, right + half, top + half]),
    color,
    borderWidth: mark.width,
  };
  return mark.kind === 'rectangle'
    ? page.addSquareAnnotation(look)
    : page.addCircleAnnotation(look);
}

/**
 * One mark as its annotation on its page, answered as its dictionary: a text mark as its kind's, a Drawing as `Ink`, a
 * line or shape as its own, a Text or a Callout as `FreeText`, a stamp as `Stamp`, a Note as `Text`, an Insert text as `Caret`, a Pinned file as `FileAttachment`, a redaction mark as `Redact`.
 */
export function annotate(
  pdf: PDF,
  page: PDFPage,
  mark: Mark,
  { writing, pictures }: MarkWriting = { writing: null, pictures: new Map() },
): PdfDict {
  const color = rgb(
    channelOf(mark.colour, 1),
    channelOf(mark.colour, 3),
    channelOf(mark.colour, 5),
  );
  if (Mark.isText(mark))
    return ANNOTATE_TEXT[mark.kind](page, {
      quadPoints: mark.quads.map((quad) => [...quad]),
      color,
      opacity: mark.opacity,
      title: mark.author,
    }).dict;
  const annotation = Mark.isTyped(mark)
    ? annotateTyped(pdf, page, mark, writing)
    : mark.kind === 'stamp'
      ? mark.picture
        ? annotatePictureStamp(pdf, page, mark, pictures.get(mark.picture.key)!, writing)
        : annotateStamp(pdf, page, mark, writing)
      : mark.kind === 'note'
        ? annotateNote(pdf, page, mark)
        : mark.kind === 'insert'
          ? annotateInsert(pdf, page, mark)
          : mark.kind === 'pinned'
            ? annotatePinned(pdf, page, mark, pictures.get(mark.file.key)!)
            : mark.kind === 'redaction'
              ? annotateRedaction(pdf, page, mark, writing)
              : mark.kind === 'area'
                ? annotateArea(pdf, page, mark)
                : mark.kind === 'drawing'
                  ? annotateDrawing(pdf, page, mark, color)
                  : Mark.isPoly(mark)
                    ? annotatePoly(pdf, page, mark)
                    : annotateDragged(pdf, page, mark, color);
  // marks.md "In the file": a locked mark carries the standard's Locked flag.
  if (mark.locked)
    annotation.set('F', PdfNumber.of((annotation.getNumber('F')?.value ?? 0) | LOCKED));
  annotation.set('T', PdfString.fromString(mark.author));
  annotation.set('CA', PdfNumber.of(mark.opacity));
  return annotation;
}
