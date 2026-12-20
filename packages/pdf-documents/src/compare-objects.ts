// The pictures and marks of two matched pages compared (docs/specs/035-pdf-documents/document-tools.md "Pictures and
// marks"): a picture by its pixels, as a digest, and its box; a mark by its name, else by its kind and its box. What one
// side has and the other does not is a difference; pictures whose boxes overlap pair as one changed.
import { PDF_COMPARE_MARK_TOLERANCE_PT } from './limits';

/** A box in page space: left, bottom, right, top. */
export type CompareBox = readonly [number, number, number, number];

/** A picture a page draws, as Compare weighs it: its box, and a digest of its pixels (or its size, where too large). */
export type ComparedPicture = { readonly box: CompareBox; readonly digest: string };

/** A mark of a page, as Compare weighs it: its name in the file, the file's word for its kind, and its box. */
export type ComparedMark = { readonly id: string; readonly kind: string; readonly box: CompareBox };

/** A page's pictures and marks, as the engine reads them for Compare. */
export type ComparedObjects = {
  readonly pictures: readonly ComparedPicture[];
  readonly marks: readonly ComparedMark[];
};

/** The marks Compare leaves out: links, popups and fields, which are not marks a person made. */
export const COMPARE_SKIPPED_MARKS: ReadonlySet<string> = new Set(['link', 'popup', 'widget']);

/** A picture or mark that differs between a pair, pages from 0, each box on its own side. */
export type ObjectDifference =
  | {
      readonly kind: 'picture-changed';
      readonly left: number;
      readonly right: number;
      readonly leftBox: CompareBox;
      readonly rightBox: CompareBox;
    }
  | {
      readonly kind: 'picture-added';
      readonly left: number;
      readonly right: number;
      readonly rightBox: CompareBox;
    }
  | {
      readonly kind: 'picture-removed';
      readonly left: number;
      readonly right: number;
      readonly leftBox: CompareBox;
    }
  | {
      readonly kind: 'mark-added';
      readonly left: number;
      readonly right: number;
      readonly mark: string;
      readonly rightBox: CompareBox;
    }
  | {
      readonly kind: 'mark-removed';
      readonly left: number;
      readonly right: number;
      readonly mark: string;
      readonly leftBox: CompareBox;
    };

const overlap = (a: CompareBox, b: CompareBox): boolean =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const near = (a: CompareBox, b: CompareBox, tolerance: number): boolean =>
  a.every((edge, at) => Math.abs(edge - b[at]!) <= tolerance);

/** What is left of `items` once each `other` holds one of the same has taken it: as many as each holds. */
function unmatched<T>(
  items: readonly T[],
  others: readonly T[],
  same: (a: T, b: T) => boolean,
): T[] {
  const taken = new Set<number>();
  return items.filter((item) => {
    const at = others.findIndex((other, n) => !taken.has(n) && same(item, other));
    if (at < 0) return true;
    taken.add(at);
    return false;
  });
}

/** The pictures of a pair that differ: overlapping ones changed, the rest added or removed, in the right's order. */
export function comparePictures(
  left: readonly ComparedPicture[],
  right: readonly ComparedPicture[],
  pages: { readonly left: number; readonly right: number },
): ObjectDifference[] {
  const sameDigest = (a: ComparedPicture, b: ComparedPicture) => a.digest === b.digest;
  const gone = unmatched(left, right, sameDigest);
  const come = unmatched(right, left, sameDigest);
  const paired = new Set<ComparedPicture>();
  const found: ObjectDifference[] = come.map((picture) => {
    const was = gone.find((old) => !paired.has(old) && overlap(old.box, picture.box));
    if (!was) return { kind: 'picture-added', ...pages, rightBox: picture.box };
    paired.add(was);
    return { kind: 'picture-changed', ...pages, leftBox: was.box, rightBox: picture.box };
  });
  return [
    ...found,
    ...gone
      .filter((picture) => !paired.has(picture))
      .map((picture): ObjectDifference => ({
        kind: 'picture-removed',
        ...pages,
        leftBox: picture.box,
      })),
  ];
}

/** The marks of a pair that differ: added on the right, then removed from the left. */
export function compareMarks(
  left: readonly ComparedMark[],
  right: readonly ComparedMark[],
  pages: { readonly left: number; readonly right: number },
  tolerance = PDF_COMPARE_MARK_TOLERANCE_PT,
): ObjectDifference[] {
  const shown = (marks: readonly ComparedMark[]) =>
    marks.filter((mark) => !COMPARE_SKIPPED_MARKS.has(mark.kind));
  const [before, after] = [shown(left), shown(right)];
  // By name first, where both sides name it; then by kind and box.
  const named = (a: ComparedMark, b: ComparedMark) => !a.id.startsWith('o:') && a.id === b.id;
  const alike = (a: ComparedMark, b: ComparedMark) =>
    named(a, b) || (a.kind === b.kind && near(a.box, b.box, tolerance));
  return [
    ...unmatched(after, before, alike).map((mark): ObjectDifference => ({
      kind: 'mark-added',
      ...pages,
      mark: mark.kind,
      rightBox: mark.box,
    })),
    ...unmatched(before, after, alike).map((mark): ObjectDifference => ({
      kind: 'mark-removed',
      ...pages,
      mark: mark.kind,
      leftBox: mark.box,
    })),
  ];
}

/** A digest of a picture's bytes, FNV-1a over every byte with its length: equal pixels, equal digest. */
export function pictureDigest(bytes: Uint8Array, width: number, height: number): string {
  let h = 0x811c9dc5;
  for (let at = 0; at < bytes.length; at += 1) h = Math.imul(h ^ bytes[at]!, 0x01000193);
  return `${width}x${height}:${bytes.length}:${(h >>> 0).toString(16)}`;
}
