// Taking annotations out of a file (docs/specs/035-pdf-documents/files-print-and-sync.md "Taken out of the file"): off
// their page's list, and out of everything else that names them, a tag, a mark they answer, a field, an action, an
// article, since the writer writes whatever the file still leads to, words and all. The one way out for every feature
// that promises an annotation is gone: PDF without comments, flattening, redactions and hidden information.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { RedactedNames, type RedactedPhrases } from '../redaction-names';
import { isMarkup, isReply, markupLabel, commentWords, subtypeOf } from './comment-entries';
import { forgetObjects } from './forget-objects';
import { resolved } from './page-content';
import { reachedFrom } from './reached-objects';
import {
  elementsOf,
  kidsOf,
  leaveStructure,
  numberNodes,
  structureRoot,
} from './structure-leaving';
import { CONTENT_WORDS } from './tagged-words';
import type { TakenWords } from './taken-words';

/** The entries an element says itself, or what it holds, in words by. */
const ELEMENT_WORDS = [...CONTENT_WORDS, 'T', 'Phoneme'] as const;

/** The elements a table or a list is not whole without, and the one all others stand in. */
const STAY_EMPTY: ReadonlySet<string> = new Set(['Document', 'TH', 'TD', 'Lbl', 'LBody']);

/** The annotations a file leads to, on a page or not, each with whether a page lists it. */
export type AnnotationsHeld = ReadonlyMap<PdfDict, boolean>;

const resolvedDict = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

/** Whether a dictionary no page lists is an annotation all the same. */
const isAnnotation = (dict: PdfDict): boolean => {
  const type = dict.getName('Type')?.value;
  return type === 'Annot' || (type === undefined && dict.has('Subtype') && dict.has('Rect'));
};

const dictsIn = (pdf: PDF, list: unknown): PdfDict[] =>
  list instanceof PdfArray
    ? list.toArray().flatMap((each) => {
        const dict = resolved(pdf, each);
        return dict instanceof PdfDict ? [dict] : [];
      })
    : [];

/** Every annotation `pdf` leads to, by whatever way. */
export function annotationsHeld(pdf: PDF): AnnotationsHeld {
  const held = new Map<PdfDict, boolean>();
  for (const value of reachedFrom(pdf, pdf.context.info.trailer)) {
    if (!(value instanceof PdfDict)) continue;
    for (const listed of dictsIn(pdf, resolved(pdf, value.get('Annots')))) held.set(listed, true);
    if (!held.has(value) && isAnnotation(value)) held.set(value, false);
  }
  return held;
}

/** The marks and pop-ups the file still names and no page lists: what an earlier change left of what it deleted. */
export function unlistedMarks(held: AnnotationsHeld): PdfDict[] {
  return [...held].flatMap(([dict, isListed]) => (isMarkup(dict) && !isListed ? [dict] : []));
}

/** `leaving` with the pop-ups and the replies of each, and the replies to those. */
function withAnswers(pdf: PDF, held: AnnotationsHeld, leaving: Iterable<PdfDict>): Set<PdfDict> {
  const gone = new Set(leaving);
  const answers = new Map<PdfDict, PdfDict[]>();
  const answer = (to: unknown, dict: PdfDict): void => {
    if (!(to instanceof PdfDict)) return;
    const known = answers.get(to);
    if (known) known.push(dict);
    else answers.set(to, [dict]);
  };
  for (const dict of held.keys()) {
    if (subtypeOf(dict) === 'Popup') answer(resolved(pdf, dict.get('Parent')), dict);
    else if (isReply(dict) && subtypeOf(dict) !== 'Widget')
      answer(resolved(pdf, dict.get('IRT')), dict);
    const popup = resolved(pdf, dict.get('Popup'));
    if (popup instanceof PdfDict) answer(dict, popup);
  }
  // A set is walked on into what is added to it.
  for (const dict of gone) for (const each of answers.get(dict) ?? []) gone.add(each);
  return gone;
}

/** Takes `phrases` out of the words of an element; words that said no more than one go. */
function dropSaying(pdf: PDF, element: PdfDict, phrases: RedactedPhrases): void {
  for (const key of ELEMENT_WORDS) {
    const said = resolved(pdf, element.get(key));
    if (!(said instanceof PdfString)) continue;
    const before = said.asString();
    const left = RedactedNames.without(before, phrases);
    if (left === before) continue;
    if (RedactedNames.saysNothing(left, before)) element.delete(key);
    else element.set(key, PdfString.fromString(left.replace(/\s+/gu, ' ').trim()));
  }
}

const dropWords = (element: PdfDict): void => {
  for (const key of ELEMENT_WORDS) element.delete(key);
};

/** Takes what the elements around `element` say of a comment: they may say again all they hold. */
function dropSayingAround(pdf: PDF, element: PdfDict, phrases: RedactedPhrases): void {
  if (phrases.length === 0) return;
  const seen = new Set<PdfDict>();
  let at = resolved(pdf, element.get('P'));
  while (at instanceof PdfDict && !seen.has(at)) {
    seen.add(at);
    dropSaying(pdf, at, phrases);
    at = resolved(pdf, at.get('P'));
  }
}

/** Whether an element, kept though nothing is left in it, holds a place in a table or a list. */
function keepsPlace(pdf: PDF): (element: PdfDict) => boolean {
  const roles = resolved(pdf, structureRoot(pdf)?.get('RoleMap'));
  return (element) => {
    const own = element.getName('S')?.value ?? '';
    const role = roles instanceof PdfDict ? roles.getName(own)?.value : undefined;
    return STAY_EMPTY.has(own) || STAY_EMPTY.has(role ?? '');
  };
}

/**
 * Takes the annotations `leaving` out of `pdf`, with the pop-ups and replies of each: off their pages, and out of the
 * structure tree, the form, the actions and all else that names them. An element that held nothing else goes, its words
 * with it; one that stays loses the words that spoke for them. A mark grouped with one stands by itself. Answers every
 * annotation taken; `words` notes what they said, for the file written to be looked through.
 */
export function takeOutAnnotations(
  pdf: PDF,
  leaving: Iterable<PdfDict>,
  {
    held = annotationsHeld(pdf),
    words,
  }: { readonly held?: AnnotationsHeld; readonly words?: TakenWords } = {},
): ReadonlySet<PdfDict> {
  const gone = withAnswers(pdf, held, leaving);
  if (gone.size === 0) return gone;
  for (const dict of gone) words?.take(dict);
  const isGone = (value: unknown): boolean => gone.has(value as PdfDict);
  for (const dict of held.keys())
    if (!gone.has(dict) && isGone(resolved(pdf, dict.get('IRT')))) {
      dict.delete('IRT');
      dict.delete('RT');
    }
  const objectKeys = [...gone].flatMap((dict) => dict.getNumber('StructParent')?.value ?? []);
  const said = RedactedNames.phrases([...gone].flatMap((dict) => commentWords(pdf, dict)));
  const hasMarks = [...gone].some(isMarkup);
  const structure = leaveStructure(pdf, {
    isPageGone: () => false,
    isObjectGone: (object) => isGone(resolved(pdf, object)),
    staysEmpty: keepsPlace(pdf),
    pageKeys: new Set(),
    objectKeys: new Set(objectKeys),
  });
  for (const element of structure.emptied) dropWords(element);
  // What a link or a field leaves behind is the text it stood on, which its element still speaks for.
  if (hasMarks) for (const element of structure.parted) dropWords(element);
  for (const element of [...structure.gone, ...structure.emptied, ...structure.parted])
    dropSayingAround(pdf, element, said);
  forgetObjects(pdf, (value) => {
    const read = resolved(pdf, value);
    return isGone(read) || structure.gone.has(read as PdfDict);
  });
  return gone;
}

/** Sets the element the parent tree names for the object numbered `key`. */
function setParent(pdf: PDF, key: number, element: PdfRef): void {
  for (const node of numberNodes(pdf, structureRoot(pdf)?.get('ParentTree'))) {
    const pairs = resolved(pdf, node.get('Nums'));
    if (!(pairs instanceof PdfArray)) continue;
    for (let at = 0; at + 1 < pairs.length; at += 2) {
      const number = resolved(pdf, pairs.at(at));
      if (number instanceof PdfNumber && number.value === key) pairs.set(at + 1, element);
    }
  }
}

/**
 * Has the structure tree say of each mark in `marks` what kind it is, in place of what it said: its comment, taken from
 * the mark, may be repeated there. `sayings`: each mark's own words, as it held them. A mark that shares its element
 * with other content gets one of its own, so that content is still read for itself. Answers the words written.
 */
export function describeMarks(pdf: PDF, marks: ReadonlyMap<PdfDict, readonly string[]>): string[] {
  const root = structureRoot(pdf);
  if (!root || marks.size === 0) return [];
  const written: string[] = [];
  for (const { dict: element } of elementsOf(pdf, root)) {
    const kids = kidsOf(pdf, element);
    const objects = kids.flatMap((kid) => {
      const dict = resolved(pdf, kid);
      if (!(dict instanceof PdfDict) || dict.getName('Type')?.value !== 'OBJR') return [];
      const mark = resolved(pdf, dict.get('Obj'));
      return mark instanceof PdfDict && marks.has(mark) ? [{ kid, dict, mark }] : [];
    });
    if (objects.length === 0) continue;
    dropWords(element);
    dropSayingAround(
      pdf,
      element,
      RedactedNames.phrases(objects.flatMap(({ mark }) => marks.get(mark)!)),
    );
    const isAlone = kids.length === 1;
    if (isAlone) element.set('Alt', PdfString.fromString(markupLabel(objects[0]!.mark)));
    const own = pdf.context.registry.getRef(element);
    const apart = new Map(
      isAlone || !own
        ? []
        : objects.map(({ kid, dict, mark }) => {
            const ref = pdf.register(
              PdfDict.of({
                Type: PdfName.of('StructElem'),
                S: PdfName.of('Annot'),
                P: own,
                Alt: PdfString.fromString(markupLabel(mark)),
                K: dict,
              }),
            );
            const page = element.get('Pg');
            if (page) resolvedDict(pdf, ref)!.set('Pg', page);
            const key = mark.getNumber('StructParent');
            if (key) setParent(pdf, key.value, ref);
            return [kid, ref] as const;
          }),
    );
    if (apart.size > 0) element.set('K', new PdfArray(kids.map((kid) => apart.get(kid) ?? kid)));
    written.push(...objects.map(({ mark }) => markupLabel(mark)));
  }
  return written;
}
