// A comments file read as FDF (docs/specs/035-pdf-documents/comments.md "Import comments"): PDF syntax from its
// `%FDF-` header, read by LiveDoc's own bounded reader of that syntax; the catalog's `/FDF /Annots` read into the same
// bounded records as XFDF's. A reference is followed only so far, so no loop holds it; what it cannot read is counted.
import {
  blankAnnotation,
  COMMENTS_FILE_KINDS,
  type CommentsFileKind,
  type CommentsFileRead,
  type ImportedAnnotation,
} from '../comments-file';
import { cutText, withinReach } from '../comments-bounds';
import {
  PDF_DRAWING_MAX_POINTS,
  PDF_IMPORT_COMMENTS_MAX,
  PDF_MARK_MAX_QUADS,
  PDF_MARK_TEXT_MAX_CHARS,
  PDF_NAME_MAX_CHARS,
  PDF_POLYGON_MAX_CORNERS,
} from '../limits';
import { readPdfSyntax, textOfBytes, type SyntaxDict, type SyntaxValue } from './pdf-syntax-read';

/** How many references in a row are followed before a value is read as none. */
export const FDF_REFERENCES_FOLLOWED = 8;

const KINDS = new Set<string>(COMMENTS_FILE_KINDS);

/** Whether the bytes begin as FDF does, white space aside. */
export function isFdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).trimStart();
  return head.startsWith('%FDF-');
}

type Objects = ReadonlyMap<number, SyntaxValue>;

/** The value a reference names, followed a few times at most; the value itself where it is no reference. */
function resolved(value: SyntaxValue | undefined, objects: Objects): SyntaxValue | undefined {
  let at = value;
  for (let n = 0; at?.kind === 'ref'; n += 1)
    at = n < FDF_REFERENCES_FOLLOWED ? objects.get(at.object) : undefined;
  return at;
}

const dictOf = (value: SyntaxValue | undefined, objects: Objects): SyntaxDict | null => {
  const read = resolved(value, objects);
  return read?.kind === 'dict' ? read : null;
};

/** What one annotation's entries say, each resolved, bounded and typed. */
function entries(dict: SyntaxDict, objects: Objects) {
  const get = (key: string) => resolved(dict.entries.get(key), objects);
  const number = (key: string, from: SyntaxDict = dict): number | null => {
    const read = resolved(from.entries.get(key), objects);
    return read?.kind === 'number' ? withinReach(read.value) : null;
  };
  const numbers = (value: SyntaxValue | undefined, most: number): number[] | null => {
    const read = resolved(value, objects);
    if (read?.kind !== 'array') return null;
    const items = read.items.slice(0, most).map((item) => resolved(item, objects));
    if (items.some((item) => item?.kind !== 'number')) return null;
    return items.map((item) => withinReach((item as { value: number }).value) ?? 0);
  };
  const text = (key: string, most = PDF_NAME_MAX_CHARS): string | null => {
    const read = get(key);
    if (read?.kind === 'string') return cutText(textOfBytes(read.bytes), most);
    if (read?.kind === 'name') return cutText(read.value, most);
    return null;
  };
  const name = (value: SyntaxValue | undefined): string | null => {
    const read = resolved(value, objects);
    return read?.kind === 'name' ? cutText(read.value, PDF_NAME_MAX_CHARS) : null;
  };
  return { get, number, numbers, text, name };
}

/** One annotation read; null where it is not one LiveDoc reads (a kind it does not carry, no page or box). */
function annotationOf(
  dict: SyntaxDict,
  self: number | null,
  objects: Objects,
  nameOf: (ref: SyntaxValue | undefined) => string | null,
): ImportedAnnotation | null {
  const { get, number, numbers, text, name } = entries(dict, objects);
  const kind = name(dict.entries.get('Subtype'));
  const page = number('Page');
  const rect = numbers(dict.entries.get('Rect'), 4);
  if (!kind || !KINDS.has(kind) || page === null || !Number.isInteger(page) || page < 0)
    return null;
  if (!rect || rect.length !== 4) return null;
  const border = dictOf(dict.entries.get('BS'), objects);
  const legacy = numbers(dict.entries.get('Border'), 3);
  const strokes = resolved(dict.entries.get('InkList'), objects);
  let left = PDF_DRAWING_MAX_POINTS * 2;
  const ink =
    strokes?.kind === 'array'
      ? strokes.items.flatMap((stroke) => {
          const points = left > 0 ? numbers(stroke, left) : null;
          if (!points || points.length < 2) return [];
          const even = points.slice(0, points.length - (points.length % 2));
          left -= even.length;
          return [even];
        })
      : [];
  const line = numbers(dict.entries.get('L'), 4);
  const ends = resolved(dict.entries.get('LE'), objects);
  const endNames = ends?.kind === 'array' ? ends.items.slice(0, 2).map(name) : [];
  const opacity = number('CA');
  const width = border ? number('W', border) : (legacy?.[2] ?? null);
  const justification = number('Q');
  const rt = name(dict.entries.get('RT'));
  return {
    ...blankAnnotation(kind as CommentsFileKind, page, rect as [number, number, number, number]),
    name: text('NM') ?? (self === null ? null : `o:${self}`),
    irt: nameOf(dict.entries.get('IRT')),
    grouped: rt === 'Group',
    colour: numbers(dict.entries.get('C'), 4),
    interior: numbers(dict.entries.get('IC'), 4),
    opacity: opacity === null ? null : Math.max(0, Math.min(1, opacity)),
    flags: Math.max(0, Math.trunc(number('F') ?? 0)),
    title: text('T'),
    subject: text('Subj'),
    contents: text('Contents', PDF_MARK_TEXT_MAX_CHARS),
    modified: text('M'),
    created: text('CreationDate'),
    state: text('State'),
    stateModel: text('StateModel'),
    icon: name(get('Name')),
    quads: numbers(dict.entries.get('QuadPoints'), PDF_MARK_MAX_QUADS * 8),
    ink: ink.length > 0 ? ink : null,
    line: line && line.length === 4 ? (line as [number, number, number, number]) : null,
    ends: endNames.length === 2 && endNames.every(Boolean) ? (endNames as [string, string]) : null,
    vertices: numbers(dict.entries.get('Vertices'), PDF_POLYGON_MAX_CORNERS * 2),
    width: width === null ? null : Math.max(0, width),
    style: border ? name(border.entries.get('S')) : null,
    dashes: border ? numbers(border.entries.get('D'), 8) : null,
    justification:
      justification !== null && [0, 1, 2].includes(justification) ? justification : null,
    appearance: text('DA'),
    textStyle: text('DS'),
    rotation: number('Rotate'),
  };
}

/** An FDF file's annotations, at most `PDF_IMPORT_COMMENTS_MAX`; refused where it is not FDF or holds none. */
export function readFdf(bytes: Uint8Array): CommentsFileRead {
  if (!isFdf(bytes)) return { ok: false, refusal: 'format' };
  const read = readPdfSyntax(bytes);
  if (!read.ok) return { ok: false, refusal: 'format' };
  const { objects } = read;
  const root =
    dictOf(read.trailer?.entries.get('Root'), objects) ??
    [...objects.values()].find(
      (value): value is SyntaxDict => value.kind === 'dict' && value.entries.has('FDF'),
    ) ??
    null;
  const fdf = root ? dictOf(root.entries.get('FDF'), objects) : null;
  const list = fdf ? resolved(fdf.entries.get('Annots'), objects) : undefined;
  if (list?.kind !== 'array') return { ok: false, refusal: 'empty' };
  // What an annotation answers is named as the annotation names itself.
  const named = (ref: SyntaxValue | undefined): string | null => {
    if (ref?.kind !== 'ref') return null;
    const target = dictOf(ref, objects);
    if (!target) return null;
    return entries(target, objects).text('NM') ?? `o:${ref.object}`;
  };
  const annotations: ImportedAnnotation[] = [];
  let skipped = 0;
  for (const item of list.items) {
    const dict = annotations.length < PDF_IMPORT_COMMENTS_MAX ? dictOf(item, objects) : null;
    const annotation = dict
      ? annotationOf(dict, item.kind === 'ref' ? item.object : null, objects, named)
      : null;
    if (annotation) annotations.push(annotation);
    else skipped += 1;
  }
  return annotations.length === 0
    ? { ok: false, refusal: 'empty' }
    : { ok: true, annotations, skipped };
}
