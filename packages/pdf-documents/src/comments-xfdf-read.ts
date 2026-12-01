// A comments file read as XFDF (docs/specs/035-pdf-documents/comments.md "Import comments"): XML in XFDF's own
// namespace, never resolving an entity, each annotation element read into a bounded record. Every number is finite and
// held within a page's reach, every list and string cut at the engine's own bounds; what cannot be read is counted.
import {
  attributeOf,
  childElements,
  parseXml,
  textContent,
  type XmlElement,
} from '@livedoc/office-packages';
import {
  blankAnnotation,
  COMMENTS_FILE_KINDS,
  XFDF_FLAG_NAMES,
  XFDF_JUSTIFICATIONS,
  XFDF_NAMESPACE,
  XFDF_STYLE_NAMES,
  type CommentsFileKind,
  type CommentsFileRead,
  type ImportedAnnotation,
} from './comments-file';
import {
  PDF_DRAWING_MAX_POINTS,
  PDF_IMPORT_COMMENTS_MAX,
  PDF_MARK_MAX_QUADS,
  PDF_MARK_TEXT_MAX_CHARS,
  PDF_MAX_COORDINATE,
  PDF_NAME_MAX_CHARS,
  PDF_POLYGON_MAX_CORNERS,
} from './limits';

/** Each kind by its XFDF element: its PDF name in lower case. */
const KIND_OF: ReadonlyMap<string, CommentsFileKind> = new Map(
  COMMENTS_FILE_KINDS.map((kind) => [kind.toLowerCase(), kind]),
);

const STYLE_OF: ReadonlyMap<string, string> = new Map(
  Object.entries(XFDF_STYLE_NAMES).map(([letter, word]) => [word, letter]),
);

/** A number from the file, held within a page's reach; null where it is none. */
export function boundedNumber(text: string | undefined): number | null {
  if (text === undefined || text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? Math.max(-PDF_MAX_COORDINATE, Math.min(PDF_MAX_COORDINATE, n)) : null;
}

/** Numbers separated by commas, semicolons or spaces, at most `most`; null where any is not a number. */
export function numberList(text: string | undefined, most: number): number[] | null {
  if (text === undefined) return null;
  const parts = text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .slice(0, most);
  const numbers = parts.map(boundedNumber);
  return numbers.some((n) => n === null) ? null : (numbers as number[]);
}

/** `#RRGGBB` as three parts from 0 to 1; null where it is not one. */
export function colourOf(text: string | undefined): number[] | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(text?.trim() ?? '')?.[1];
  if (!hex) return null;
  return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
}

/** XFDF's flag names as the bits they set; a name it does not know sets none. */
export function flagsOf(text: string | undefined): number {
  const names = new Set((text ?? '').split(/[\s,]+/).map((name) => name.toLowerCase()));
  return XFDF_FLAG_NAMES.reduce(
    (bits, name, bit) => (names.has(name) ? bits | (1 << bit) : bits),
    0,
  );
}

const cut = (text: string | undefined, most: number): string | null =>
  text === undefined ? null : text.slice(0, most);

const pairOf = (text: string | undefined): [number, number] | null => {
  const pair = numberList(text, 2);
  return pair && pair.length === 2 ? [pair[0]!, pair[1]!] : null;
};

/** One annotation element read; null where it is not one LiveDoc reads (an unknown kind, no page or box). */
export function annotationOf(element: XmlElement): ImportedAnnotation | null {
  const kind = KIND_OF.get(element.local);
  if (element.uri !== XFDF_NAMESPACE || !kind) return null;
  const said = (local: string) => attributeOf(element, '', local);
  const page = Number(said('page'));
  const rect = numberList(said('rect'), 4);
  if (!Number.isInteger(page) || page < 0 || !rect || rect.length !== 4) return null;
  const child = (local: string) =>
    childElements(element).find((c) => c.uri === XFDF_NAMESPACE && c.local === local);
  const childText = (local: string) => {
    const found = child(local);
    return found ? textContent(found) : undefined;
  };
  const start = pairOf(said('start'));
  const end = pairOf(said('end'));
  const head = said('head');
  const tail = said('tail');
  const opacity = boundedNumber(said('opacity'));
  const width = boundedNumber(said('width'));
  const justification = XFDF_JUSTIFICATIONS.indexOf(
    (said('justification') ?? '') as (typeof XFDF_JUSTIFICATIONS)[number],
  );
  const inklist = child('inklist');
  const strokes = inklist ? inkOf(inklist) : [];
  const contents = childText('contents') ?? childText('contents-richtext');
  const style = said('style');
  return {
    ...blankAnnotation(kind, page, rect as [number, number, number, number]),
    name: cut(said('name'), PDF_NAME_MAX_CHARS),
    irt: cut(said('inreplyto'), PDF_NAME_MAX_CHARS),
    grouped: said('replyType')?.toLowerCase() === 'group',
    colour: colourOf(said('color')),
    interior: colourOf(said('interior-color')),
    opacity: opacity === null ? null : Math.max(0, Math.min(1, opacity)),
    flags: flagsOf(said('flags')),
    title: cut(said('title'), PDF_NAME_MAX_CHARS),
    subject: cut(said('subject'), PDF_NAME_MAX_CHARS),
    contents: cut(contents, PDF_MARK_TEXT_MAX_CHARS),
    modified: cut(said('date'), PDF_NAME_MAX_CHARS),
    created: cut(said('creationdate'), PDF_NAME_MAX_CHARS),
    state: cut(said('state'), PDF_NAME_MAX_CHARS),
    stateModel: cut(said('statemodel'), PDF_NAME_MAX_CHARS),
    icon: cut(said('icon'), PDF_NAME_MAX_CHARS),
    quads: numberList(said('coords'), PDF_MARK_MAX_QUADS * 8),
    ink: strokes.length > 0 ? strokes : null,
    line: start && end ? [...start, ...end] : null,
    ends: head || tail ? [head ?? 'None', tail ?? 'None'] : null,
    vertices: numberList(childText('vertices'), PDF_POLYGON_MAX_CORNERS * 2),
    width: width === null ? null : Math.max(0, width),
    style: style === undefined ? null : (STYLE_OF.get(style.toLowerCase()) ?? null),
    dashes: numberList(said('dashes'), 8),
    justification: justification < 0 ? null : justification,
    appearance: cut(childText('defaultappearance'), PDF_NAME_MAX_CHARS),
    textStyle: cut(childText('defaultstyle'), PDF_NAME_MAX_CHARS),
    rotation: boundedNumber(said('rotation')),
  };
}

/** A drawing's strokes, all of them within the points one drawing holds. */
function inkOf(inklist: XmlElement): number[][] {
  let left = PDF_DRAWING_MAX_POINTS * 2;
  const strokes: number[][] = [];
  for (const gesture of childElements(inklist)) {
    if (gesture.uri !== XFDF_NAMESPACE || gesture.local !== 'gesture' || left <= 0) continue;
    const points = numberList(textContent(gesture), left);
    if (!points || points.length < 2) continue;
    const even = points.slice(0, points.length - (points.length % 2));
    strokes.push(even);
    left -= even.length;
  }
  return strokes;
}

/** An XFDF file's annotations, at most `PDF_IMPORT_COMMENTS_MAX`; refused where it is not XFDF or holds none. */
export function readXfdf(text: string): CommentsFileRead {
  const parsed = parseXml(text);
  if (!parsed.ok || parsed.root.uri !== XFDF_NAMESPACE || parsed.root.local !== 'xfdf')
    return { ok: false, refusal: 'format' };
  const elements = childElements(parsed.root)
    .filter((c) => c.uri === XFDF_NAMESPACE && c.local === 'annots')
    .flatMap(childElements);
  const annotations: ImportedAnnotation[] = [];
  let skipped = 0;
  for (const element of elements) {
    const read = annotations.length < PDF_IMPORT_COMMENTS_MAX ? annotationOf(element) : null;
    if (read) annotations.push(read);
    else skipped += 1;
  }
  return annotations.length === 0
    ? { ok: false, refusal: 'empty' }
    : { ok: true, annotations, skipped };
}
