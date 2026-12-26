// What the saves after a signature changed of a file's form, by its objects (docs/specs/035-pdf-documents/signing.md
// "What came after a signature is said whole"): a field's value and look, and a signature, in a new field or an empty
// one. Any other change to the form or a field is another change.
import { PdfDict, PdfRef, PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import { changedKeys, dictIn, itemsIn, reachedBy, same, type LaterJudging } from './later-judging';

const DEPTH_MOST = 32;
/** What filling a field in writes: its value, and how its place shows it. */
const FILLS = new Set(['V', 'AS', 'AP', 'MK', 'RV', 'I', 'M', 'DA', 'Q']);
/** What signing an empty signature field writes. */
const SIGNS = new Set(['V', 'AP', 'Lock', 'M']);
/** What a signature's own new field may not hold. */
const NOT_IN_NEW_FIELD = ['A', 'AA', 'Kids', 'Parent'];
const READ_ONLY = 1;

/** The nearest value of `key` a field has, its own or one it inherits. */
function inherited(pdf: PDF, field: PdfDict | null, key: string): PdfObject | null {
  let node = field;
  for (let depth = 0; node && depth < DEPTH_MOST; depth += 1) {
    const own = node.get(key);
    if (own) return own;
    node = dictIn(pdf, node.get('Parent'));
  }
  return null;
}

/** A field's full name: its own part and each it stands in, as the form joins them. */
function fullName(pdf: PDF, field: PdfDict | null): string {
  const parts: string[] = [];
  let node = field;
  for (let depth = 0; node && depth < DEPTH_MOST; depth += 1) {
    const part = node.getString('T')?.asString();
    if (part !== undefined) parts.unshift(part);
    node = dictIn(pdf, node.get('Parent'));
  }
  return parts.join('.');
}

const isSignature = (pdf: PDF, field: PdfDict | null): boolean => {
  const type = inherited(pdf, field, 'FT');
  return type?.type === 'name' && type.value === 'Sig';
};

const numberIn = (dict: PdfDict | null, key: string): number => {
  const value = dict?.get(key);
  return value?.type === 'number' ? value.value : 0;
};

/** Whether an annotation's look names resources without holding any, so it may take them from the form. */
function borrowsLook(pdf: PDF, place: PdfDict | null): boolean {
  const looks = [...(dictIn(pdf, place?.get('AP')) ?? [])].map(([, value]) => dictIn(pdf, value));
  const drawings = looks.flatMap((each) =>
    each instanceof PdfStream ? [each] : [...(each ?? [])].map(([, value]) => dictIn(pdf, value)),
  );
  return drawings.some((each) => each instanceof PdfStream && !each.has('Resources'));
}

/**
 * Whether `next` holds all of `old`'s resources as they were, others only added. The pictures a program keeps there
 * for its signatures may be others, where `pictures` says no field's look can take them.
 */
function onlyAdds(
  { before, now }: LaterJudging,
  old: PdfObject | undefined,
  next: PdfObject | undefined,
  pictures: boolean,
): boolean {
  if (same(old, next) || old === undefined) return true;
  const [was, is] = [dictIn(before, old), dictIn(now, next)];
  if (!was || !is) return false;
  return [...was].every(([key, value]) => {
    if (same(value, is.get(key.value)) || (pictures && key.value === 'XObject')) return true;
    const [kindWas, kindIs] = [dictIn(before, value), dictIn(now, is.get(key.value))];
    return (
      kindWas !== null &&
      kindIs !== null &&
      [...kindWas].every(([name, each]) => same(each, kindIs.get(name.value)))
    );
  });
}

/** Whether the field at `ref`, or the one it is a place of, was an empty signature field and is signed now. */
export function gainsSignature({ before, now }: Pick<LaterJudging, 'before' | 'now'>, ref: PdfRef) {
  const was = dictIn(before, ref);
  return (
    isSignature(before, was) &&
    !inherited(before, was, 'V') &&
    dictIn(now, inherited(now, dictIn(now, ref), 'V')) !== null
  );
}

/** The fields filled and the signatures added, `fields` being the signed version's fields and their places. */
export function judgeForm(
  judging: LaterJudging,
  fields: ReadonlySet<number>,
): { readonly fields: readonly string[]; readonly signatures: number } {
  const { before, now, moved, look, explain, other } = judging;
  const filled = new Set<string>();
  let signatures = 0;
  const formBefore = before.getCatalog().get('AcroForm');
  const formNow = now.getCatalog().get('AcroForm');
  const old = dictIn(before, formBefore);
  const form = dictIn(now, formNow);
  if (!form) {
    if (old || formNow) other('form');
    return { fields: [], signatures };
  }
  if (formBefore && (formBefore instanceof PdfRef || formNow instanceof PdfRef)) {
    if (!same(formBefore, formNow)) other('form');
  }

  // The form's own keys.
  const allowed = new Set(['Fields', 'SigFlags', 'DR', 'DA', 'NeedAppearances']);
  if (changedKeys(old, form).some((key) => !allowed.has(key))) other('form-key');
  if (reachedBy(judging, form, (key) => !allowed.has(key)).size > 0) other('form-key');
  if (old?.has('DA') && !same(old.get('DA'), form.get('DA'))) other('form-look');
  // Asking readers to make every look anew, or no longer, changes looks no object says.
  const needs = (dict: PdfDict | null) => {
    const value = dict?.get('NeedAppearances');
    return value?.type === 'bool' && value.value;
  };
  if (needs(old) !== needs(form)) other('form-look');
  const resources = form.get('DR');
  const borrowed = [...fields].some((number) =>
    borrowsLook(before, dictIn(before, PdfRef.of(number, 0))),
  );
  if (!onlyAdds(judging, old?.get('DR'), resources, !borrowed)) other('resources');
  const added = look.reached([resources]);
  if (
    [...added].some(
      (number) =>
        before.getObject(PdfRef.of(number, 0)) &&
        !(resources instanceof PdfRef && resources.objectNumber === number),
    )
  )
    other('resources');
  explain(added);
  for (const part of [formNow, form.get('Fields')])
    if (part instanceof PdfRef) explain(part.objectNumber);

  // Its fields: those it had stand first, as they stood; each new one is a signature's.
  const listBefore = itemsIn(before, old?.get('Fields'));
  const listNow = itemsIn(now, form.get('Fields'));
  if (!listBefore.every((item, at) => same(item, listNow[at]))) other('fields');
  if (look.reached(listNow.filter((item) => !(item instanceof PdfRef))).size > 0) other('fields');
  for (const item of listNow.slice(listBefore.length)) {
    const field = dictIn(now, item);
    const value = field?.get('V');
    const subtype = field?.getName('Subtype')?.value;
    if (
      !(item instanceof PdfRef) ||
      !field ||
      field.type === 'stream' ||
      before.getObject(item) !== null ||
      !isSignature(now, field) ||
      !dictIn(now, value) ||
      (subtype !== undefined && subtype !== 'Widget') ||
      NOT_IN_NEW_FIELD.some((key) => field.has(key))
    ) {
      other('new-field');
      continue;
    }
    signatures += 1;
    explain(
      item.objectNumber,
      reachedBy(judging, field, () => true),
    );
  }

  // Each field and place the signed version had.
  let locked = false;
  const judgeField = (ref: PdfRef) => {
    const was = dictIn(before, ref);
    const is = dictIn(now, ref);
    const keys = moved.has(ref.objectNumber) ? changedKeys(was, is) : [];
    const signs = isSignature(before, was);
    const own = signs ? SIGNS : FILLS;
    const hits = reachedBy(judging, is, (key) => own.has(key));
    if (reachedBy(judging, is, (key) => !own.has(key)).size > 0) other('field-key');
    if (keys.length === 0 && hits.size === 0) return;
    const foreign = keys.filter((key) => !own.has(key));
    const lockedNow =
      foreign.length === 1 &&
      foreign[0] === 'Ff' &&
      (numberIn(is, 'Ff') ^ numberIn(was, 'Ff')) === READ_ONLY &&
      (numberIn(is, 'Ff') & READ_ONLY) === READ_ONLY;
    if (lockedNow) locked = true;
    else if (foreign.length > 0) other('field-key');
    explain(ref.objectNumber, hits);
    if (!signs) {
      if (keys.some((key) => own.has(key)) || hits.size > 0) filled.add(fullName(now, is));
      return;
    }
    // Only an empty one is signed; a signature's own field stays as it was signed.
    if (!gainsSignature(judging, ref)) other('signature-field');
    else if (keys.includes('V')) signatures += 1;
  };
  for (const number of fields) judgeField(PdfRef.of(number, 0));
  // A place a page shows that no field of the form lists.
  for (const page of before.getPages())
    for (const item of itemsIn(before, page.dict.get('Annots')))
      if (
        item instanceof PdfRef &&
        !fields.has(item.objectNumber) &&
        dictIn(before, item)?.getName('Subtype')?.value === 'Widget'
      )
        judgeField(item);
  // Only a signature locks a field.
  if (locked && signatures === 0) other('lock');
  return { fields: [...filled], signatures };
}
