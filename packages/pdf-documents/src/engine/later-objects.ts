// What the saves after a signature changed, by their objects (docs/specs/035-pdf-documents/signing.md "What came after
// a signature is said whole"): every object changed, added or freed is explained by a kind the panel lists (what a
// page draws, its boxes, a mark, a field's value and look, a signature, verification information), or it is another
// change. Two rules hold together. Each change is judged where it stands: a page, a mark, the form. And whatever the
// signed version already pointed at is looked through again, so an object explained in one place is named in every
// other place that shows it too. What can't be read counts as another change.
import { PdfRef, type PDF, type PdfDict, type PdfObject } from '@libpdf/core';
import type { PdfEngineLog } from '../engine-contract';
import type { ObjectChanges } from '../later-changes';
import { PDF_LATER_OBJECTS_MAX, PDF_NAME_MAX_CHARS } from '../limits';
import { gainsSignature, judgeForm } from './later-form';
import {
  changedKeys,
  dictIn,
  itemsIn,
  reachedBy,
  refsIn,
  same,
  type LaterJudging,
} from './later-judging';
import { sameButDates } from './later-metadata';
import type { LaterRevisions } from './later-revisions';
import { objectWalk, type WalkBudget } from './object-walk';
import { nameOf } from './page-annotations';
import { sameContent } from './same-content';

const TREE_DEPTH_MOST = 32;
/** The annotations the reader lists as marks (read-marks.ts), as the file writes them. */
const MARKS: ReadonlySet<string> = new Set([
  ...['Text', 'FreeText', 'Line', 'Square', 'Circle', 'Polygon', 'PolyLine', 'Highlight'],
  ...['Underline', 'Squiggly', 'StrikeOut', 'Stamp', 'Caret', 'Ink', 'FileAttachment', 'Redact'],
]);
/** What makes an annotation do something, or show only sometimes: no part of a mark's look. */
const ACTS = ['A', 'AA', 'Dest', 'PA', 'OC'];
/** What a page draws of its own, and the boxes and turn it is shown in; each inherited but `Group` and `UserUnit`. */
const DRAWS = ['Contents', 'Resources', 'Group', 'UserUnit'];
const STANDS = ['MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox', 'Rotate'];
/** What a pop-up holds that shows nothing by itself. */
const POPUP_KEYS: ReadonlySet<string> = new Set([
  ...['Type', 'Subtype', 'Rect', 'Parent', 'Open', 'F', 'NM', 'M', 'P', 'C', 'CA'],
]);

type Listed = { id: string; page: number };

/** The value `key` has for a page, its own or the nearest it inherits. */
function effective(pdf: PDF, page: PdfDict | null, key: string): PdfObject | undefined {
  let node = page;
  for (let depth = 0; node && depth < TREE_DEPTH_MOST; depth += 1) {
    const own = node.get(key);
    if (own) return own;
    node = dictIn(pdf, node.get('Parent'));
  }
  return undefined;
}

/** The page tree's nodes above every page. */
function treeOf(pdf: PDF, pages: readonly PdfRef[]): Set<number> {
  const nodes = new Set<number>();
  for (const page of pages) {
    let up = dictIn(pdf, page)?.get('Parent');
    while (up instanceof PdfRef && !nodes.has(up.objectNumber)) {
      nodes.add(up.objectNumber);
      up = dictIn(pdf, up)?.get('Parent');
    }
  }
  return nodes;
}

/** The form's fields and widgets, by number. */
function fieldsOf(pdf: PDF): Set<number> {
  const found = new Set<number>();
  const form = dictIn(pdf, pdf.getCatalog().get('AcroForm'));
  const left = [...refsIn(itemsIn(pdf, form?.get('Fields')))];
  for (let ref = left.pop(); ref; ref = left.pop()) {
    if (found.has(ref.objectNumber)) continue;
    found.add(ref.objectNumber);
    left.push(...refsIn(itemsIn(pdf, dictIn(pdf, ref)?.get('Kids'))));
  }
  return found;
}

/** What the saves after a signature changed, each change explained by a kind the panel lists or as another one. */
export function laterObjects(
  revisions: LaterRevisions,
  log: PdfEngineLog = () => {},
): ObjectChanges {
  const { before, now, moved, bearing } = revisions;
  const budget: WalkBudget = { left: PDF_LATER_OBJECTS_MAX };
  const explained = new Set<number>();
  const explain: LaterJudging['explain'] = (...numbers) => {
    for (const each of numbers)
      for (const number of typeof each === 'number' ? [each] : each) explained.add(number);
  };
  let pagesChanged = false;
  const others = new Set<string>();
  const other = (what: string) => {
    others.add(what);
  };
  const drawn = new Set<number>();
  const marks = { added: [] as Listed[], changed: [] as Listed[], removed: [] as Listed[] };

  // A stream that lists or packs the objects takes no other object's number.
  for (const number of bearing) {
    const old = dictIn(before, PdfRef.of(number, 0));
    const type = old?.getName('Type')?.value;
    if (!before.getObject(PdfRef.of(number, 0)) || type === 'XRef' || type === 'ObjStm')
      explain(number);
  }

  const pagesBefore = before.getPages().map((page) => page.ref);
  const pagesNow = now.getPages().map((page) => page.ref);
  const annotationsOf = (pdf: PDF, page: PdfRef) => itemsIn(pdf, dictIn(pdf, page)?.get('Annots'));
  const pageNumbers = new Set([...pagesBefore, ...pagesNow].map((ref) => ref.objectNumber));
  const tree = new Set([...treeOf(before, pagesBefore), ...treeOf(now, pagesNow)]);
  const annotations = new Set(
    [
      ...pagesBefore.flatMap((page) => refsIn(annotationsOf(before, page))),
      ...pagesNow.flatMap((page) => refsIn(annotationsOf(now, page))),
    ].map((ref) => ref.objectNumber),
  );
  const fields = new Set([...fieldsOf(before), ...fieldsOf(now)]);
  const root = now.context.info.trailer.get('Root');
  const standing = new Set([
    ...pageNumbers,
    ...tree,
    ...(root instanceof PdfRef ? [root.objectNumber] : []),
  ]);
  const known = new Set([...standing, ...annotations, ...fields]);
  const knownBefore = new Set(
    [...known].filter((number) => before.getObject(PdfRef.of(number, 0)) !== null),
  );
  const drawing = objectWalk(now, moved, standing, budget);
  const look = objectWalk(now, moved, knownBefore, budget);
  const links = objectWalk(now, moved, known, budget);
  const lookBefore = objectWalk(before, moved, known, budget);
  const judging: LaterJudging = { ...revisions, look, links, explain, other };

  // The pages, in the order the file has them.
  if (
    pagesBefore.length !== pagesNow.length ||
    pagesBefore.some((ref, at) => ref.objectNumber !== pagesNow[at]!.objectNumber)
  )
    pagesChanged = true;
  for (const node of tree) {
    const ref = PdfRef.of(node, 0);
    if (!moved.has(node)) continue;
    const keys = changedKeys(dictIn(before, ref), dictIn(now, ref));
    if (keys.some((key) => !['Kids', 'Count', 'Parent', 'Type', ...DRAWS, ...STANDS].includes(key)))
      other('page-tree');
    explain(node);
  }
  const stood = new Set(pagesBefore.map((ref) => ref.objectNumber));
  const stands = new Set(pagesNow.map((ref) => ref.objectNumber));
  for (const ref of pagesBefore) {
    if (stands.has(ref.objectNumber)) continue;
    explain(ref.objectNumber, lookBefore.reached([dictIn(before, ref)]));
  }

  const isMark = (dict: PdfDict | null) => MARKS.has(dict?.getName('Subtype')?.value ?? '');
  const idIn = (pdf: PDF, ref: PdfRef) =>
    (nameOf(pdf, ref) ?? `o:${ref.objectNumber}`).slice(0, PDF_NAME_MAX_CHARS);
  /** What an annotation of the stored file reaches that is its look, and whether what it does moved. */
  const partsOf = (dict: PdfDict) => ({
    look: reachedBy(judging, dict, (key) => !ACTS.includes(key)),
    acts: reachedBy(judging, dict, (key) => ACTS.includes(key)).size > 0,
  });

  const judgeAnnotations = (page: PdfRef, at: number) => {
    const listBefore = annotationsOf(before, page);
    const listNow = annotationsOf(now, page);
    const apart = dictIn(now, page)?.get('Annots');
    if (apart instanceof PdfRef) explain(apart.objectNumber);
    const were = refsIn(listBefore).map((ref) => ref.objectNumber);
    const are = refsIn(listNow).map((ref) => ref.objectNumber);
    // One written in the page itself has no object to go by: it stays as it was, or it is another change.
    const inPlace = (items: readonly PdfObject[]) => items.filter((it) => !(it instanceof PdfRef));
    const heldNow = inPlace(listNow);
    if (
      inPlace(listBefore).length !== heldNow.length ||
      !inPlace(listBefore).every((item, n) => same(item, heldNow[n])) ||
      look.reached(heldNow).size > 0
    )
      other('in-page');
    // Which one lies over which is what a page shows too; and none stands on a page twice.
    const stayed = were.filter((number) => are.includes(number));
    if (are.filter((number) => were.includes(number)).join() !== stayed.join()) other('order');
    if (new Set(are).size !== are.length) other('twice');

    const listed = new Set<number>();
    const popups: { popup: PdfDict; number: number; hits: ReadonlySet<number> }[] = [];
    for (const ref of refsIn(listNow)) {
      const number = ref.objectNumber;
      const dict = dictIn(now, ref);
      const old = were.includes(number) ? dictIn(before, ref) : null;
      const subtype = dict?.getName('Subtype')?.value;
      if (!dict || dict.type === 'stream' || subtype === undefined) {
        if (moved.has(number)) other('annotation');
        continue;
      }
      // A widget is its field's to judge.
      if (subtype === 'Widget' && (old === null || old.getName('Subtype')?.value === 'Widget')) {
        // One new on the page is a new field's own, or an empty one's signed now: never another that stood off the page.
        const placed = !knownBefore.has(number) || gainsSignature(revisions, ref);
        if (old === null && !(fields.has(number) && placed)) other('widget');
        continue;
      }
      const keys = changedKeys(old, dict);
      const parts = partsOf(dict);
      if (old && keys.length === 0 && parts.look.size === 0 && !parts.acts) continue;
      if (keys.includes('Subtype') && old) other('mark-kind');
      if (parts.acts || keys.some((key) => ACTS.includes(key))) other('mark-acts');
      if (isMark(dict)) {
        const listing = { id: idIn(now, ref), page: at + 1 };
        (old ? marks.changed : marks.added).push(listing);
        listed.add(number);
        explain(number, parts.look);
      } else if (subtype === 'Popup') popups.push({ popup: dict, number, hits: parts.look });
      else other('annotation');
    }
    for (const { popup, number, hits } of popups) {
      const parent = popup.get('Parent');
      const mark = parent instanceof PdfRef ? dictIn(now, parent) : null;
      if ([...popup].some(([key]) => !POPUP_KEYS.has(key.value)) || !isMark(mark)) other('pop-up');
      else if (parent instanceof PdfRef && !listed.has(parent.objectNumber)) {
        marks.changed.push({ id: idIn(now, parent), page: at + 1 });
        listed.add(parent.objectNumber);
      }
      explain(number, hits);
    }
    for (const ref of refsIn(listBefore)) {
      if (are.includes(ref.objectNumber)) continue;
      const dict = dictIn(before, ref);
      if (isMark(dict)) marks.removed.push({ id: idIn(before, ref), page: at + 1 });
      else if (dict?.getName('Subtype')?.value !== 'Popup') other('annotation-removed');
      explain(ref.objectNumber, lookBefore.reached([dict]));
    }
  };

  pagesNow.forEach((ref, at) => {
    const number = ref.objectNumber;
    const page = dictIn(now, ref);
    explain(number);
    if (!stood.has(number)) {
      // A page added is named as pages changed, with all it holds.
      pagesChanged = true;
      explain(drawing.reached([page]));
      return;
    }
    const old = dictIn(before, ref);
    const allowed = new Set([...DRAWS, ...STANDS, 'Annots', 'Parent', 'LastModified']);
    if (changedKeys(old, page).some((key) => !allowed.has(key))) other('page-key');
    /** Whether what the page has for `keys` changed: written anew, or pointing at what moved, and not the same. */
    const changed = (keys: readonly string[]) => {
      const pairs = keys.map((key) => [effective(before, old, key), effective(now, page, key)]);
      const hits = drawing.reached(pairs.map(([, value]) => value));
      explain(hits);
      if (hits.size === 0 && pairs.every(([was, is]) => same(was, is))) return false;
      return !pairs.every(([was, is]) => sameContent(before, was, now, is, moved, budget));
    };
    if (changed(DRAWS)) drawn.add(at + 1);
    if (changed(STANDS)) pagesChanged = true;
    // Whatever else of the page it points at from before.
    if (reachedBy(judging, page, (key) => !allowed.has(key)).size > 0) other('page-key');
    judgeAnnotations(ref, at);
  });

  // The document itself.
  const catalogueBefore = before.getCatalog();
  const catalogue = now.getCatalog();
  if (root instanceof PdfRef) explain(root.objectNumber);
  const judgedApart = new Set(['Pages', 'AcroForm', 'DSS', 'Metadata', 'Extensions']);
  explain(look.reached([catalogue.get('Extensions')]));
  const signings = new Set(['AcroForm', 'DSS', 'Extensions', 'Version', 'Metadata']);
  if (changedKeys(catalogueBefore, catalogue).some((key) => !signings.has(key))) other('catalogue');
  if (reachedBy(judging, catalogue, (key) => !judgedApart.has(key)).size > 0) other('catalogue');
  if (!sameButDates(judging)) other('information');

  const form = judgeForm(judging, fieldsOf(before));

  const dss = catalogue.get('DSS');
  const evidence = look.reached([dss]);
  const verification = evidence.size > 0 || !same(catalogueBefore.get('DSS'), dss);
  if (verification) {
    // Evidence is added, never taken away or written over.
    const taken = [...evidence].some(
      (number) => before.getObject(PdfRef.of(number, 0))?.type === 'stream',
    );
    if (!dictIn(now, dss) || taken) other('evidence');
    explain(evidence);
  }

  // What nothing in the stored file points at shows nothing: an earlier save's evidence, replaced by a later one's.
  const left = [...moved].filter((number) => !explained.has(number));
  if (left.length > 0) {
    const everything = objectWalk(now, new Set(left), new Set(), budget);
    if (everything.reached([now.context.info.trailer]).size > 0) other('unexplained');
  }
  if (others.size > 0) log(`[pdf] later-objects-other found=${[...others].join()}`);
  return {
    marksAdded: marks.added,
    marksChanged: marks.changed,
    marksRemoved: marks.removed,
    fields: form.fields,
    signatures: form.signatures,
    drawn: [...drawn],
    pages: pagesChanged,
    verification,
    other: others.size > 0,
  };
}
