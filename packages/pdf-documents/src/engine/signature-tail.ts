// Whether what follows the bake in a Participant's signed file is a signature and nothing else
// (docs/specs/035-pdf-documents/signing.md "The signed file is checked by the room"), judged as PDF readers judge the
// changes allowed after signing: new objects, and old objects changed only where a signature changes them (the
// catalogue's `/AcroForm`, `/DSS` and `/Extensions`; the form's `/Fields` gaining signature fields and its
// `/SigFlags`; a page's `/Annots` gaining their widgets; an unsigned signature field gaining its value, appearance and
// lock, and its widget, where it has one apart, gaining its appearance as the field is signed). Each new signature
// field is a signature field, each widget carries no action, and no object is deleted. At most
// `PDF_SIGNATURE_ADDITION_MAX_REVISIONS` revisions follow the bake (a signature, then its verification information),
// each judged against the file before it. The tail is read by LiveDoc's own strict reader; the file before each
// revision, which the room made itself or has judged, by the writer.
import { PDF, PdfRef, type PdfObject } from '@libpdf/core';
import { PDF_SIGNATURE_ADDITION_MAX_BYTES, PDF_SIGNATURE_ADDITION_MAX_REVISIONS } from '../limits';
import type { SyntaxDict, SyntaxValue } from './pdf-syntax-read';
import { readSignatureTail, type TailUnread } from './signature-tail-read';

/** What the room found that is more than a signature. */
export type TailFinding =
  | TailUnread
  | 'too-large'
  | 'revisions'
  | 'bake-unreadable'
  | 'xref-into-bake'
  | 'unlisted-object'
  | 'deleted'
  | 'compressed-object'
  | 'reused-number'
  | 'trailer'
  | 'catalogue'
  | 'form'
  | 'fields'
  | 'page'
  | 'annotations'
  | 'signature-field'
  | 'widget'
  | 'changed-object';

export type TailJudged =
  { readonly ok: true } | { readonly ok: false; readonly found: TailFinding };

class Found extends Error {
  readonly found: TailFinding;
  constructor(found: TailFinding) {
    super(found);
    this.found = found;
  }
}

const NESTING_MOST = 32;
const EMPTY: SyntaxDict = { kind: 'dict', entries: new Map() };

/** One of the writer's values as LiveDoc's reader reads one; a stream as its dictionary. */
function syntaxOf(object: PdfObject, depth = 0): SyntaxValue {
  if (depth > NESTING_MOST) throw new Found('bake-unreadable');
  switch (object.type) {
    case 'number':
    case 'bool':
    case 'name':
      return { kind: object.type, value: object.value } as SyntaxValue;
    case 'null':
      return { kind: 'null' };
    case 'string':
      return { kind: 'string', bytes: object.bytes };
    case 'ref':
      return { kind: 'ref', object: object.objectNumber, generation: object.generation };
    case 'array':
      return { kind: 'array', items: object.toArray().map((item) => syntaxOf(item, depth + 1)) };
    case 'dict':
    case 'stream':
      return {
        kind: 'dict',
        entries: new Map(
          [...object].map(([key, value]) => [key.value, syntaxOf(value, depth + 1)]),
        ),
      };
  }
  // The writer's dictionaries say `dict` or `stream` only at run time; nothing else is a value.
  throw new Found('bake-unreadable');
}

/** A number as a writer writes it: five decimals at most. */
const written = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(5));

function same(a: SyntaxValue | undefined, b: SyntaxValue | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'number':
      return written(a.value) === written((b as typeof a).value);
    case 'bool':
    case 'name':
      return a.value === (b as typeof a).value;
    case 'null':
      return true;
    case 'string': {
      const other = (b as typeof a).bytes;
      return a.bytes.length === other.length && a.bytes.every((byte, at) => byte === other[at]);
    }
    case 'ref':
      return a.object === (b as typeof a).object && a.generation === (b as typeof a).generation;
    case 'array': {
      const other = (b as typeof a).items;
      return a.items.length === other.length && a.items.every((item, at) => same(item, other[at]));
    }
    case 'dict': {
      const other = (b as typeof a).entries;
      return (
        a.entries.size === other.size &&
        [...a.entries].every(([key, value]) => same(value, other.get(key)))
      );
    }
  }
}

const dictOf = (value: SyntaxValue | undefined): SyntaxDict | null =>
  value?.kind === 'dict' ? value : null;
const nameIs = (value: SyntaxValue | undefined, name: string) =>
  value?.kind === 'name' && value.value === name;
const refOf = (value: SyntaxValue | undefined) => (value?.kind === 'ref' ? value : null);

/** Every key but `allowed` holds the same value in both. */
function sameBut(old: SyntaxDict, now: SyntaxDict, allowed: readonly string[]): boolean {
  const keys = new Set([...old.entries.keys(), ...now.entries.keys()]);
  return [...keys].every(
    (key) => allowed.includes(key) || same(old.entries.get(key), now.entries.get(key)),
  );
}

/** The bake's last `startxref`, where the tail's `/Prev` must point. */
function lastStartxref(bake: Uint8Array): number | null {
  const end = String.fromCharCode(...bake.subarray(Math.max(0, bake.length - 1024)));
  const found = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(end);
  return found ? Number(found[1]) : null;
}

/** Judges `tail`, which follows `bake` in a Participant's signed file. */
export async function judgeSignatureTail(
  bake: Uint8Array<ArrayBuffer>,
  tail: Uint8Array,
): Promise<TailJudged> {
  if (tail.length > PDF_SIGNATURE_ADDITION_MAX_BYTES) return { ok: false, found: 'too-large' };
  let before: Uint8Array = bake;
  let rest = tail;
  for (let revision = 1; ; revision += 1) {
    if (revision > PDF_SIGNATURE_ADDITION_MAX_REVISIONS) return { ok: false, found: 'revisions' };
    const read = await readSignatureTail(rest, before.length);
    if (!read.ok) return read;
    let pdf: PDF;
    try {
      pdf = await PDF.load(before);
    } catch {
      return { ok: false, found: 'bake-unreadable' };
    }
    try {
      judge(pdf, before, read);
    } catch (error) {
      if (error instanceof Found) return { ok: false, found: error.found };
      throw error;
    }
    if (read.end >= rest.length) return { ok: true };
    const next = new Uint8Array(before.length + read.end);
    next.set(before);
    next.set(rest.subarray(0, read.end), before.length);
    before = next;
    rest = rest.subarray(read.end);
  }
}

function judge(
  pdf: PDF,
  bake: Uint8Array,
  read: Extract<Awaited<ReturnType<typeof readSignatureTail>>, { ok: true }>,
): void {
  const { objects, entries, trailer } = read;
  if (read.startxref !== read.xrefAt) throw new Found('startxref');
  // Every entry lists an object of the tail, where it is; none frees or compresses one; every object is listed.
  const listed = new Set<number>();
  for (const entry of entries) {
    if (entry.kind === 'compressed') throw new Found('compressed-object');
    if (entry.kind === 'free') {
      if (entry.number !== 0) throw new Found('deleted');
      continue;
    }
    if (entry.offset < bake.length) throw new Found('xref-into-bake');
    const object = objects.get(entry.number);
    if (
      !object ||
      listed.has(entry.number) ||
      object.offset !== entry.offset ||
      object.generation !== entry.generation
    )
      throw new Found('xref');
    listed.add(entry.number);
  }
  if ([...objects.keys()].some((number) => !listed.has(number))) throw new Found('unlisted-object');

  // The trailer names the bake's catalogue and information, follows the bake's own section, and adds nothing.
  const old = syntaxOf(pdf.context.info.trailer) as SyntaxDict;
  const before = old.entries;
  const size = before.get('Size');
  const oldSize = size?.kind === 'number' ? size.value : 0;
  const xrefStream = new Set(['Type', 'W', 'Index', 'Filter', 'DecodeParms', 'Length']);
  const stream = [...objects.values()].find((object) => object.offset === read.xrefAt);
  const keysAllowed = new Set([
    'Size',
    'Prev',
    'Root',
    'Info',
    'ID',
    ...(stream ? xrefStream : []),
  ]);
  const prev = trailer.entries.get('Prev');
  const newSize = trailer.entries.get('Size');
  const ids = trailer.entries.get('ID');
  const oldIds = before.get('ID');
  const highest = Math.max(0, ...objects.keys());
  if (
    [...trailer.entries.keys()].some((key) => !keysAllowed.has(key)) ||
    prev?.kind !== 'number' ||
    prev.value !== lastStartxref(bake) ||
    !same(trailer.entries.get('Root'), before.get('Root')) ||
    !same(trailer.entries.get('Info'), before.get('Info')) ||
    newSize?.kind !== 'number' ||
    newSize.value <= highest ||
    (oldIds?.kind === 'array' &&
      (ids?.kind !== 'array' || ids.items.length !== 2 || !same(ids.items[0], oldIds.items[0])))
  )
    throw new Found('trailer');

  // An object numbered within the bake redefines the bake's own, at its generation; a new one is numbered after.
  const oldOf = new Map<number, { value: SyntaxValue; stream: boolean }>();
  for (const object of objects.values()) {
    if (object === stream) continue;
    if (object.number >= oldSize) {
      if (object.generation !== 0) throw new Found('reused-number');
      continue;
    }
    const was = pdf.getObject(PdfRef.of(object.number, object.generation));
    if (!was) throw new Found('reused-number');
    oldOf.set(object.number, { value: syntaxOf(was), stream: was.type === 'stream' });
  }
  const isNew = (value: SyntaxValue | undefined): value is Extract<SyntaxValue, { kind: 'ref' }> =>
    value?.kind === 'ref' &&
    objects.has(value.object) &&
    !oldOf.has(value.object) &&
    objects.get(value.object) !== stream;
  const tailValue = (ref: { object: number }): SyntaxValue | undefined =>
    objects.get(ref.object)?.value;
  /** A value as the whole file holds it: a reference followed into the tail, else the bake. */
  const resolved = (value: SyntaxValue | undefined): SyntaxValue | undefined => {
    const ref = refOf(value);
    if (!ref) return value;
    if (objects.has(ref.object)) return tailValue(ref);
    const was = pdf.getObject(PdfRef.of(ref.object, ref.generation));
    return was ? syntaxOf(was) : undefined;
  };

  /** An old value as the bake holds it. */
  const resolvedInBake = (ref: { object: number; generation: number }): SyntaxValue | undefined => {
    const was = pdf.getObject(PdfRef.of(ref.object, ref.generation));
    return was ? syntaxOf(was) : undefined;
  };
  /** A signature field the bake holds unsigned. */
  const unsignedField = (dict: SyntaxDict) =>
    nameIs(dict.entries.get('FT'), 'Sig') && !dict.entries.has('V');
  /** Whether `next` is unchanged, or gains a new signature as its value: nothing else signs it. */
  const signs = (next: SyntaxDict, was: SyntaxValue, now: SyntaxValue) => {
    const value = next.entries.get('V');
    if (value === undefined) return same(was, now);
    return isNew(value) && signatureValue(tailValue(value));
  };

  const newFields: SyntaxValue[] = [];
  const newWidgets: SyntaxValue[] = [];
  /** `now` is `old` with only new objects after it, each collected into `into`. */
  const grows = (
    old: SyntaxValue | undefined,
    now: SyntaxValue | undefined,
    into: SyntaxValue[],
    found: TailFinding,
  ) => {
    const was = old === undefined ? [] : old.kind === 'array' ? old.items : null;
    if (!was || now?.kind !== 'array' || now.items.length < was.length) throw new Found(found);
    if (!was.every((item, at) => same(item, now.items[at]))) throw new Found(found);
    const added = now.items.slice(was.length);
    if (!added.every(isNew)) throw new Found(found);
    into.push(...added);
  };

  const catalogueRef = refOf(before.get('Root'));
  const catalogue = catalogueRef ? syntaxOf(pdf.getCatalog()) : null;
  const oldForm = catalogue?.kind === 'dict' ? catalogue.entries.get('AcroForm') : undefined;
  const oldFields = dictOf(resolved(oldForm))?.entries.get('Fields');
  const pages = pdf.getPages().map((page) => page.ref);
  const pageNumbers = new Set(pages.map((ref) => ref.objectNumber));
  // A page's list of annotations held as an object of its own, by number.
  const annotsArrays = new Set(
    pages.flatMap((ref) => {
      const page = pdf.getObject(ref);
      const annots = page?.type === 'dict' ? page.get('Annots') : undefined;
      return annots?.type === 'ref' ? [annots.objectNumber] : [];
    }),
  );
  const dss = refOf(dictOf(catalogue ?? undefined)?.entries.get('DSS'));

  /** A form as a signature leaves it (old is the empty form where the catalogue had none). */
  const formChange = (old: SyntaxDict, now: SyntaxDict) => {
    if (!sameBut(old, now, ['Fields', 'SigFlags', 'DR', 'DA', 'NeedAppearances']))
      throw new Found('form');
    for (const key of ['DR', 'DA'])
      if (old.entries.has(key) && !same(old.entries.get(key), now.entries.get(key)))
        throw new Found('form');
    const needs = now.entries.get('NeedAppearances');
    if (
      !same(needs, old.entries.get('NeedAppearances')) &&
      !(needs === undefined || (needs.kind === 'bool' && !needs.value))
    )
      throw new Found('form');
    const flags = now.entries.get('SigFlags');
    if (flags !== undefined && (flags.kind !== 'number' || ![0, 1, 2, 3].includes(flags.value)))
      throw new Found('form');
    const fields = now.entries.get('Fields');
    const wereFields = old.entries.get('Fields');
    // An indirect list of fields is judged where it is redefined; a list new with the form holds only new fields.
    if (refOf(wereFields) && same(wereFields, fields)) return;
    if (!wereFields && isNew(fields)) grows(undefined, tailValue(fields), newFields, 'fields');
    else grows(wereFields, fields, newFields, 'fields');
  };

  for (const [number, was] of oldOf) {
    const now = objects.get(number)!.value;
    if (dss && number === dss.object) continue;
    if (was.stream) throw new Found('changed-object');
    const old = dictOf(was.value);
    const next = dictOf(now);
    if (catalogueRef && number === catalogueRef.object) {
      if (!old || !next || !sameBut(old, next, ['AcroForm', 'DSS', 'Extensions']))
        throw new Found('catalogue');
      const form = next.entries.get('AcroForm');
      if (refOf(oldForm)) {
        if (!same(oldForm, form)) throw new Found('catalogue');
      } else if (form !== undefined) {
        const nowForm = dictOf(isNew(form) ? tailValue(form) : form);
        if (!nowForm || (form.kind === 'ref' && !isNew(form))) throw new Found('form');
        formChange(dictOf(oldForm) ?? EMPTY, nowForm);
      } else if (oldForm !== undefined) throw new Found('catalogue');
      continue;
    }
    if (refOf(oldForm)?.object === number) {
      if (!old || !next) throw new Found('form');
      formChange(old, next);
      continue;
    }
    if (refOf(oldFields)?.object === number) {
      grows(was.value, now, newFields, 'fields');
      continue;
    }
    if (pageNumbers.has(number)) {
      if (!old || !next || !sameBut(old, next, ['Annots'])) throw new Found('page');
      const annots = old.entries.get('Annots');
      if (refOf(annots) && same(annots, next.entries.get('Annots'))) continue;
      if (refOf(annots)) throw new Found('annotations');
      grows(annots, next.entries.get('Annots'), newWidgets, 'annotations');
      continue;
    }
    if (annotsArrays.has(number)) {
      grows(was.value, now, newWidgets, 'annotations');
      continue;
    }
    if (old && unsignedField(old)) {
      if (!next || !sameBut(old, next, ['V', 'AP', 'Lock']) || !signs(next, was.value, now))
        throw new Found('signature-field');
      continue;
    }
    const parent = refOf(old?.entries.get('Parent'));
    const field = parent ? dictOf(resolvedInBake(parent)) : null;
    if (old && parent && field && unsignedField(field)) {
      // The field it belongs to is signed in the tail.
      const value = dictOf(objects.get(parent.object)?.value)?.entries.get('V');
      if (
        !next ||
        !sameBut(old, next, ['AP']) ||
        !isNew(value) ||
        !signatureValue(tailValue(value))
      )
        throw new Found('widget');
      continue;
    }
    if (!same(was.value, now)) throw new Found('changed-object');
  }

  // Each new field is a signature field, its own widget where it has one; each new widget is a new field's, carrying
  // no action.
  const newFieldNumbers = new Set(newFields.map((ref) => (ref as { object: number }).object));
  for (const ref of newFields) {
    const field = dictOf(tailValue(ref as { object: number }));
    const value = field?.entries.get('V');
    if (
      !field ||
      !nameIs(field.entries.get('FT'), 'Sig') ||
      ['A', 'AA', 'Kids', 'Parent'].some((key) => field.entries.has(key)) ||
      (field.entries.has('Subtype') && !nameIs(field.entries.get('Subtype'), 'Widget')) ||
      (value !== undefined && !(isNew(value) && signatureValue(tailValue(value))))
    )
      throw new Found('signature-field');
  }
  for (const ref of newWidgets) {
    const widget = dictOf(tailValue(ref as { object: number }));
    if (
      !widget ||
      !nameIs(widget.entries.get('Subtype'), 'Widget') ||
      !newFieldNumbers.has((ref as { object: number }).object)
    )
      throw new Found('widget');
  }
}

/**
 * A signature's value: a signature dictionary, or a document time stamp's. One that certifies is no Participant's
 * (signing.md "Certified files": Certify is an Editor's): each reference it carries is written in place and none is
 * DocMDP's.
 */
const signatureValue = (value: SyntaxValue | undefined): boolean => {
  const dict = dictOf(value);
  const type = dict?.entries.get('Type');
  return (
    dict !== null &&
    (type === undefined || nameIs(type, 'Sig') || nameIs(type, 'DocTimeStamp')) &&
    !certifies(dict)
  );
};

/** Whether a signature dictionary's references name DocMDP, or one is not written in place where it can be read. */
const certifies = (signature: SyntaxDict): boolean => {
  const references = signature.entries.get('Reference');
  if (references === undefined) return false;
  if (references.kind !== 'array') return true;
  return references.items.some((item) => {
    const reference = dictOf(item);
    return !reference || nameIs(reference.entries.get('TransformMethod'), 'DocMDP');
  });
};
