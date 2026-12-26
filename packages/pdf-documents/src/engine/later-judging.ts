// What each part of judging the saves after a signature shares (docs/specs/035-pdf-documents/signing.md "What came
// after a signature is said whole"): the file as signed and as stored set side by side, and what was found so far.
import { PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import type { LaterRevisions } from './later-revisions';
import type { ObjectWalk } from './object-walk';
import { sameValue, syntaxOf } from './syntax-values';

export const same = (a: PdfObject | undefined | null, b: PdfObject | undefined | null): boolean =>
  sameValue(a ? syntaxOf(a) : undefined, b ? syntaxOf(b) : undefined);

/** The keys whose values differ between two dictionaries; every key of one alone. */
export const changedKeys = (old: PdfDict | null, now: PdfDict | null): string[] => [
  ...new Set(
    [old, now].flatMap((dict) =>
      dict
        ? [...dict]
            .map(([key]) => key.value)
            .filter((key) => !same(old?.get(key) ?? null, now?.get(key) ?? null))
        : [],
    ),
  ),
];

export const dictIn = (pdf: PDF, object: PdfObject | undefined | null): PdfDict | null => {
  const named = object instanceof PdfRef ? pdf.getObject(object) : object;
  return named instanceof PdfDict ? named : null;
};

/** An array's items, the array read where it stands apart; none where there is no array. */
export const itemsIn = (pdf: PDF, object: PdfObject | undefined | null): readonly PdfObject[] => {
  const named = object instanceof PdfRef ? pdf.getObject(object) : object;
  return named?.type === 'array' ? named.toArray() : [];
};

export const refsIn = (items: readonly PdfObject[]): PdfRef[] =>
  items.filter((item): item is PdfRef => item instanceof PdfRef);

/** The keys by which an annotation or a field names another, never what it shows itself. */
const LINKS: ReadonlySet<string> = new Set(['P', 'Parent', 'Popup', 'IRT', 'Kids']);

/** The file as signed and as stored, and what is found of it, as each part of the judging sees it. */
export type LaterJudging = LaterRevisions & {
  /**
   * The moved objects a value reaches. It stops at the pages, annotations and fields the signed version had: one
   * that is new since, and stands where the signed version pointed at nothing, is reached.
   */
  readonly look: ObjectWalk;
  /** The same for what names another page, annotation or field: it stops at the new ones too. */
  readonly links: ObjectWalk;
  readonly explain: (...numbers: readonly (number | Iterable<number>)[]) => void;
  /** Another change than those listed, by where it stands, for the log. */
  readonly other: (what: string) => void;
};

/** The moved objects the entries of `dict` that `asked` names reach. */
export function reachedBy(
  { look, links }: Pick<LaterJudging, 'look' | 'links'>,
  dict: PdfDict | null,
  asked: (key: string) => boolean,
): ReadonlySet<number> {
  const entries = [...(dict ?? [])].filter(([key]) => asked(key.value));
  const of = (linking: boolean) =>
    entries.flatMap(([key, value]) => (LINKS.has(key.value) === linking ? [value] : []));
  return new Set([...look.reached(of(false)), ...links.reached(of(true))]);
}
