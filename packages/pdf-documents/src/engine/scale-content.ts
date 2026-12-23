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
import { copyOf, type ResourceLender } from './borrowed-resources';
import { written } from './content-operations';
import { ContentScanner } from './content-scanner';
import { inherited } from './inherited';
import { joinedContent, resolved } from './page-content';
import { numbersOf } from './scale-annotations';

const SPACE = 0x20;
const ascii = new TextEncoder();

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
  const whole = joinedContent(streams);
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

/** What was copied for one page serves every page scaled alike: patterns by the one copied and the scale. */
export type ScaledCopies = {
  readonly patterns: Map<string, PdfRef>;
  readonly lender: ResourceLender;
};

/** A pattern's copy standing where the page's scale puts it. */
function patternTo(pdf: PDF, pattern: PdfDict, { scale, x, y }: PageScale): PdfDict {
  const copy = copyOf(pattern);
  const [a, b, c, d, e, f] = numbersOf(pdf, pattern.get('Matrix')) ?? [1, 0, 0, 1, 0, 0];
  const matrix = [a! * scale, b! * scale, c! * scale, d! * scale, e! * scale + x, f! * scale + y];
  copy.set('Matrix', new PdfArray(matrix.map((value) => PdfNumber.of(value))));
  return copy;
}

/**
 * The page's own patterns and gradients scaled, in resources of its own; answers how many. A form that names none of
 * its own resources draws from the page's: it keeps the patterns as they were, since it stands by its own matrix.
 */
export function scalePatterns(
  pdf: PDF,
  page: PdfDict,
  to: PageScale,
  { patterns: copies, lender }: ScaledCopies,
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
  const own = lender.lent(resources).clone();
  const named = resolved(pdf, own.get('Pattern'));
  const scaled = new PdfDict();
  for (const [name, entry] of named instanceof PdfDict ? named : patterns) {
    const pattern = resolved(pdf, entry);
    scaled.set(
      name,
      pattern instanceof PdfDict ? once(entry, () => patternTo(pdf, pattern, to)) : entry,
    );
  }
  own.set('Pattern', scaled);
  page.set('Resources', own);
  return patterns.size;
}
