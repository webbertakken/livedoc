// A page's own content scaled (docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content"): drawn
// between a matrix set before its first operator and undone after its last, so nothing written in it changes; cut to
// the box it was shown within where the page would show more. A graphics state its content leaves open is closed, and
// one it closes without having opened, which every reader passes over, is taken out: it would close the matrix. The
// page's own patterns and gradients, which stand by the page and not by the matrix (ISO 32000-1, 8.7.3.1), are copied
// and scaled; those of a form stand by the form.
import {
  PdfArray,
  PdfDict,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { Box } from '../mark';
import { PageScale } from '../page-scale';
import { ContentScanner } from './content-scanner';
import { inherited } from './inherited';
import { numbersOf } from './scale-annotations';

const SPACE = 0x20;
const NEW_LINE = 0x0a;
const ascii = new TextEncoder();

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** A number as content writes it: no exponent, no trailing zeros. */
const written = (value: number): string => String(+value.toFixed(6));

/** The graphics states a content stream leaves open, and where it closes one it never opened. */
export function statesOf(content: Uint8Array): {
  readonly open: number;
  readonly surplus: readonly number[];
} {
  const scanner = new ContentScanner(content);
  const surplus: number[] = [];
  let open = 0;
  for (let token = scanner.next(); token; token = scanner.next()) {
    if (token.kind !== 'operator') continue;
    if (token.word === 'ID') scanner.inlineData();
    else if (token.word === 'q') open += 1;
    else if (token.word === 'Q') {
      if (open > 0) open -= 1;
      else surplus.push(scanner.at - 1);
    }
  }
  return { open, surplus };
}

/** The content's streams joined, a white byte between each, as a reader reads them; null where one cannot be read. */
function joined(streams: readonly PdfStream[]): Uint8Array | null {
  try {
    const parts = streams.map((stream) => stream.getDecodedData());
    const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      whole[at + part.length] = NEW_LINE;
      at += part.length + 1;
    }
    return whole;
  } catch {
    // A stream no filter reads draws nothing in any reader: it is left as it is, taken to open and close alike.
    return null;
  }
}

/** The page's content drawn at its new scale; `cut`, the box it is cut to, null where all of it may show. */
export function scaleContent(pdf: PDF, page: PdfDict, to: PageScale, cut: Box | null): void {
  const named = page.get('Contents');
  const contents = resolved(pdf, named);
  const entries =
    contents instanceof PdfArray ? contents.toArray() : contents && named ? [named] : [];
  const streams = entries.flatMap((entry) => {
    const stream = resolved(pdf, entry);
    return stream instanceof PdfStream ? [stream] : [];
  });
  if (streams.length === 0) return;
  const whole = joined(streams);
  const { open, surplus } = whole ? statesOf(whole) : { open: 0, surplus: [] };
  const clip = cut
    ? `${[cut[0], cut[1], cut[2] - cut[0], cut[3] - cut[1]].map(written).join(' ')} re W n\n`
    : '';
  const before = `q\n${[to.scale, 0, 0, to.scale, to.x, to.y].map(written).join(' ')} cm\n${clip}`;
  const after = `\n${'Q\n'.repeat(open + 1)}`;
  const streamOf = (text: string) => pdf.register(new PdfStream(undefined, ascii.encode(text)));
  let drawn = entries;
  if (whole && surplus.length > 0) {
    for (const at of surplus) whole[at] = SPACE;
    drawn = [pdf.register(new PdfStream(undefined, whole))];
  }
  page.set('Contents', new PdfArray([streamOf(before), ...drawn, streamOf(after)]));
}

/** What was copied for one page serves every page scaled alike: by the object copied and the scale. */
export type ScaledCopies = Map<string, PdfRef>;

/** A copy of a dictionary or a stream, its entries its own. */
const copyOf = (value: PdfDict): PdfDict =>
  value instanceof PdfStream ? new PdfStream(value, value.data) : value.clone();

/** A pattern's copy standing where the page's scale puts it. */
function patternTo(pdf: PDF, pattern: PdfDict, { scale, x, y }: PageScale): PdfDict {
  const copy = copyOf(pattern);
  const [a, b, c, d, e, f] = numbersOf(pdf, pattern.get('Matrix')) ?? [1, 0, 0, 1, 0, 0];
  // Eight places: a pattern's cell is repeated across the page, and its rounding with it.
  const matrix = [a! * scale, b! * scale, c! * scale, d! * scale, e! * scale + x, f! * scale + y];
  copy.set('Matrix', new PdfArray(matrix.map((value) => PdfNumber.of(+value.toFixed(8)))));
  return copy;
}

/**
 * The page's own patterns and gradients scaled, in resources of its own; answers how many. A form that names none of
 * its own resources draws from the page's: it keeps the patterns as they were, since it scales what it draws itself.
 */
export function scalePatterns(
  pdf: PDF,
  page: PdfDict,
  to: PageScale,
  copies: ScaledCopies,
): number {
  const resources = resolved(pdf, inherited(pdf, page, 'Resources'));
  const patterns =
    resources instanceof PdfDict ? resolved(pdf, resources.get('Pattern')) : undefined;
  if (!(resources instanceof PdfDict) || !(patterns instanceof PdfDict) || patterns.size === 0)
    return 0;
  const once = (value: PdfObject, make: () => PdfDict): PdfRef => {
    const key =
      value instanceof PdfRef
        ? `${value.objectNumber} ${value.generation} ${to.scale} ${to.x} ${to.y}`
        : null;
    const made = (key ? copies.get(key) : undefined) ?? pdf.register(make());
    if (key) copies.set(key, made);
    return made;
  };
  const own = resources.clone();
  const scaled = new PdfDict();
  for (const [name, entry] of patterns) {
    const pattern = resolved(pdf, entry);
    scaled.set(
      name,
      pattern instanceof PdfDict ? once(entry, () => patternTo(pdf, pattern, to)) : entry,
    );
  }
  own.set('Pattern', scaled);
  const drawn = resolved(pdf, resources.get('XObject'));
  if (drawn instanceof PdfDict) {
    const forms = new PdfDict();
    for (const [name, entry] of drawn) {
      const form = resolved(pdf, entry);
      const borrows =
        form instanceof PdfStream &&
        form.getName('Subtype')?.value === 'Form' &&
        !form.has('Resources');
      forms.set(
        name,
        borrows
          ? once(entry, () => {
              const copy = copyOf(form);
              copy.set('Resources', resources.clone());
              return copy;
            })
          : entry,
      );
    }
    own.set('XObject', forms);
  }
  page.set('Resources', own);
  return patterns.size;
}
