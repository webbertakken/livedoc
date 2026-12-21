// Files combined into one new PDF (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): each file's
// pages chosen, in the order the files are given. A file first keeps its pages chosen as an extract keeps them, the
// rest gone with what only they reach, and loses its protection; then its pages are copied across with what they
// reach, nothing twice: their marks, links and fields, a field whose name an earlier file took renamed "name#2", a
// signature field emptied, a link or bookmark to a named place led to the place's page instead, its PDF layers joined.
// Its structure, page labels, open action, attachments, scripts and properties stay behind. One bookmark a file,
// titled for it and leading to its first page, holds the file's own. The bytes handed in are never touched.
import {
  PDF,
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '@libpdf/core';
import type { CombineSource, PdfsCombined } from '../engine-contract';
import { PDF_MAX_TREE_DEPTH, PDF_OUTLINE_MAX_ITEMS } from '../limits';
import { infoDictOf } from './info-entries';
import { inherited } from './inherited';
import { removePages } from './remove-pages';
import { filePlaces } from './write-places';
import { openWriter } from './writer';

/** What a page takes from the pages above it where it does not say (ISO 32000-2, 7.7.3.4). */
const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;
/** What a page leaves behind: its place in the tree, the structure, article beads and a thumbnail. */
const PAGE_LEFT = new Set(['Parent', 'StructParents', 'B', 'Thumb']);
/** The objects that stand for a file as a whole: never copied by what refers to them. */
const WHOLE = new Set(['Page', 'Pages', 'Catalog']);
/** The form's resource kinds merged by name, the first file's kept on a clash. */
const FORM_RESOURCES = [
  'Font',
  'XObject',
  'ColorSpace',
  'ExtGState',
  'Pattern',
  'Shading',
  'ProcSet',
];

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

const direct = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = direct(pdf, value);
  return read instanceof PdfDict ? read : null;
};

const nameText = (value: PdfObject | undefined): string | null =>
  value instanceof PdfString ? value.asString() : value instanceof PdfName ? value.value : null;

/** A source file made plain: its pages chosen kept, the rest gone, its protection lifted; null where it cannot be. */
export async function plainOf(
  source: Pick<CombineSource, 'bytes' | 'pages' | 'password' | 'own'>,
): Promise<PDF | null> {
  const pdf = await openWriter(source.bytes, source.password);
  if (!pdf) return null;
  // A file's permissions are honoured here too: the list asks for its permissions password first.
  if (!source.own && !pdf.getPermissions().assemble) return null;
  const count = pdf.getPageCount();
  const kept = new Set(source.pages);
  if (kept.size === 0 || [...kept].some((at) => !Number.isInteger(at) || at < 0 || at >= count))
    return null;
  try {
    const others = Array.from({ length: count }, (_, at) => at).filter((at) => !kept.has(at));
    if (others.length > 0) removePages(pdf, others, 'left-out');
    if (pdf.isEncrypted) pdf.removeProtection({ ignorePermissions: true });
    return await PDF.load(await pdf.save());
  } catch {
    return null;
  }
}

/** Copies one plain source's objects into `dest`, each once, its pages mapped to their copies before anything else. */
export function copierFor(source: PDF, dest: PDF) {
  const copied = new Map<string, PdfRef>();
  const places = filePlaces(source);
  // A named place's destination as the file has it, an array or a dictionary's `D`; undefined where none is.
  const placeOf = (value: PdfObject | undefined): PdfObject | undefined => {
    const name = nameText(direct(source, value));
    const entry = name === null ? undefined : places.get(name);
    const found = entry ? direct(source, entry.value) : undefined;
    return found instanceof PdfDict ? direct(source, found.get('D')) : found;
  };
  const copyValue = (value: PdfObject): PdfObject => {
    if (value instanceof PdfRef) return copyRef(value);
    if (value instanceof PdfStream) return copyStream(value);
    if (value instanceof PdfDict) return copyDict(value);
    if (value instanceof PdfArray) return new PdfArray(value.toArray().map(copyValue));
    return value;
  };
  // A destination by name led to its place's page and spot instead; none where the name leads nowhere.
  const copyDestination = (value: PdfObject): PdfObject | null => {
    const read = direct(source, value);
    if (!(read instanceof PdfString || read instanceof PdfName)) return copyValue(value);
    const found = placeOf(read);
    return found ? copyValue(found) : null;
  };
  const fill = (into: PdfDict, from: PdfDict, left: ReadonlySet<string> = new Set()): PdfDict => {
    const goTo = nameText(direct(source, from.get('S'))) === 'GoTo';
    for (const [key, value] of from) {
      if (left.has(key.value) || key.value === 'StructParent') continue;
      if (key.value === 'Dest' || (goTo && key.value === 'D')) {
        const destination = copyDestination(value);
        if (destination) into.set(key.value, destination);
      } else into.set(key.value, copyValue(value));
    }
    return into;
  };
  const copyDict = (dict: PdfDict): PdfDict => fill(new PdfDict(), dict);
  const copyStream = (stream: PdfStream): PdfStream => {
    const copy = new PdfStream(new PdfDict(), stream.data);
    fill(copy, stream);
    return copy;
  };
  const copyRef = (ref: PdfRef): PdfObject => {
    const known = copied.get(keyOf(ref));
    if (known) return known;
    const read = source.getObject(ref);
    // A page not chosen, the page tree or the catalogue: what refers to them goes nowhere.
    if (!read || (read instanceof PdfDict && WHOLE.has(nameText(read.get('Type')) ?? '')))
      return PdfNull.instance;
    if (read instanceof PdfStream) {
      const copy = new PdfStream(new PdfDict(), read.data);
      copied.set(keyOf(ref), dest.register(copy));
      fill(copy, read);
      return copied.get(keyOf(ref))!;
    }
    if (read instanceof PdfDict) {
      const copy = new PdfDict();
      copied.set(keyOf(ref), dest.register(copy));
      fill(copy, read);
      return copied.get(keyOf(ref))!;
    }
    const made = dest.register(copyValue(read));
    copied.set(keyOf(ref), made);
    return made;
  };
  /** The pages, mapped first so every mark, link and field reaching one reaches its copy; answers the copies. */
  const copyPages = (): PdfRef[] => {
    const pages = source.getPages();
    const made = pages.map(({ ref }) => {
      const copy = dest.register(new PdfDict());
      copied.set(keyOf(ref), copy);
      return copy;
    });
    pages.forEach(({ dict }, at) => {
      const copy = dest.getObject(made[at]!) as PdfDict;
      fill(copy, dict, PAGE_LEFT);
      for (const key of INHERITED) {
        const value = copy.has(key) ? undefined : inherited(source, dict, key);
        if (value !== undefined) copy.set(key, copyValue(value));
      }
      dest.insertPage(-1, made[at]!);
    });
    return made;
  };
  return { copyValue, copyRef, copyDestination, copied, copyPages };
}

export type Copier = ReturnType<typeof copierFor>;

/**
 * The form files join: its own dictionary, its list of fields, its fields by top-level partial name, and the name a
 * field joining takes where its own is taken.
 */
export type Form = {
  readonly dict: PdfDict;
  readonly fields: PdfArray;
  readonly names: Set<string>;
  readonly rename: (name: string, taken: ReadonlySet<string>) => string;
  renamed: number;
};

/** The first name free of "name#2", "name#3", … */
export function freeName(name: string, names: ReadonlySet<string>): string {
  let n = 2;
  while (names.has(`${name}#${n}`)) n += 1;
  return `${name}#${n}`;
}

/** A field and the fields under it, emptied where they are signatures: their value and their widgets' look. */
function emptySignatures(dest: PDF, field: PdfDict, signature: boolean, depth: number): void {
  if (depth >= PDF_MAX_TREE_DEPTH) return;
  const isSignature = signature || nameText(field.get('FT')) === 'Sig';
  if (isSignature) {
    field.delete('V');
    field.delete('AP');
  }
  for (const kid of field.getArray('Kids')?.toArray() ?? []) {
    const dict = dictOf(dest, kid);
    if (dict) emptySignatures(dest, dict, isSignature, depth + 1);
  }
}

/** A source's form joins the combined one: its top-level fields, renamed on a clash, and its resources by name. */
export function joinForm(source: PDF, dest: PDF, copier: Copier, form: Form): void {
  const acro = dictOf(source, source.getCatalog().get('AcroForm'));
  if (!acro) return;
  const { fields } = form;
  for (const field of direct(source, acro.get('Fields')) instanceof PdfArray
    ? (direct(source, acro.get('Fields')) as PdfArray).toArray()
    : []) {
    const copy = copier.copyValue(field);
    const dict = dictOf(dest, copy);
    if (!dict) continue;
    const name = nameText(dict.get('T'));
    if (name !== null) {
      const free = form.names.has(name) ? form.rename(name, form.names) : name;
      if (free !== name) {
        dict.set('T', PdfString.fromString(free));
        form.renamed += 1;
      }
      form.names.add(free);
    }
    emptySignatures(dest, dict, false, 0);
    fields.push(copy);
  }
  const resources = dictOf(source, acro.get('DR'));
  if (resources) {
    const joined = dictOf(dest, form.dict.get('DR')) ?? new PdfDict();
    form.dict.set('DR', joined);
    for (const kind of FORM_RESOURCES) {
      const theirs = dictOf(source, resources.get(kind));
      if (!theirs) continue;
      const ours = dictOf(dest, joined.get(kind)) ?? new PdfDict();
      joined.set(kind, ours);
      for (const [name, value] of theirs)
        if (!ours.has(name.value)) ours.set(name.value, copier.copyValue(value));
    }
  }
  const look = acro.get('DA');
  if (look && !form.dict.has('DA')) form.dict.set('DA', copier.copyValue(look));
  if (
    direct(source, acro.get('NeedAppearances')) instanceof PdfBool &&
    acro.getBool('NeedAppearances')?.value
  )
    form.dict.set('NeedAppearances', PdfBool.of(true));
  const order = direct(source, acro.get('CO'));
  if (order instanceof PdfArray) {
    const ours = form.dict.getArray('CO') ?? new PdfArray([]);
    form.dict.set('CO', ours);
    for (const field of order.toArray()) ours.push(copier.copyValue(field));
  }
}

/** A source's PDF layers join the combined file's: those its pages reach, and which of them start hidden. */
export function joinLayers(source: PDF, dest: PDF, copier: Copier): void {
  const theirs = dictOf(source, source.getCatalog().get('OCProperties'));
  const groups = theirs ? direct(source, theirs.get('OCGs')) : undefined;
  if (!theirs || !(groups instanceof PdfArray)) return;
  const reached = (value: PdfObject): PdfRef | null =>
    value instanceof PdfRef ? (copier.copied.get(keyOf(value)) ?? null) : null;
  const joined = groups.toArray().flatMap((group) => reached(group) ?? []);
  if (joined.length === 0) return;
  const catalog = dest.getCatalog();
  const ours =
    dictOf(dest, catalog.get('OCProperties')) ??
    PdfDict.of({ OCGs: new PdfArray([]), D: new PdfDict() });
  catalog.set('OCProperties', ours);
  ours.getArray('OCGs')!.push(...joined);
  const shown = dictOf(source, theirs.get('D'));
  const off = shown ? direct(source, shown.get('OFF')) : undefined;
  const hidden =
    off instanceof PdfArray ? off.toArray().flatMap((group) => reached(group) ?? []) : [];
  const start = dictOf(dest, ours.get('D'))!;
  if (hidden.length > 0) {
    const list = start.getArray('OFF') ?? new PdfArray([]);
    start.set('OFF', list);
    list.push(...hidden);
  }
  const order = shown ? direct(source, shown.get('Order')) : undefined;
  if (order instanceof PdfArray) {
    const list = start.getArray('Order') ?? new PdfArray([]);
    start.set('Order', list);
    list.push(...order.toArray().map(copier.copyValue));
  }
}

/** The outline being written: how many bookmarks so far, within the outline's most. */
export type Outline = { count: number };

/**
 * The bookmarks under `from` in the source, written anew under `parent` in the combined file, each level linked and
 * counted, open or closed as it was; never deeper than the tree's depth or past the outline's most, never through a
 * bookmark twice. Answers how many are shown under `parent` while it is open.
 */
export function copyBookmarks(
  source: PDF,
  dest: PDF,
  copier: Copier,
  from: PdfDict,
  parent: { readonly ref: PdfRef; readonly dict: PdfDict },
  outline: Outline,
  seen: Set<PdfDict>,
  depth: number,
): number {
  const made: { ref: PdfRef; dict: PdfDict; shown: number }[] = [];
  for (
    let at = dictOf(source, from.get('First'));
    at && !seen.has(at) && depth < PDF_MAX_TREE_DEPTH && outline.count < PDF_OUTLINE_MAX_ITEMS;
    at = dictOf(source, at.get('Next'))
  ) {
    seen.add(at);
    outline.count += 1;
    const dict = PdfDict.of({
      Title: PdfString.fromString(nameText(at.get('Title')) ?? ''),
      Parent: parent.ref,
    });
    const destination = at.get('Dest');
    const led = destination ? copier.copyDestination(destination) : null;
    if (led) dict.set('Dest', led);
    for (const key of ['A', 'C', 'F'] as const) {
      const value = at.get(key);
      if (value) dict.set(key, copier.copyValue(value));
    }
    const ref = dest.register(dict);
    const shown = copyBookmarks(source, dest, copier, at, { ref, dict }, outline, seen, depth + 1);
    if (shown > 0 || dict.has('First')) {
      const closed = (at.getNumber('Count')?.value ?? 0) < 0;
      dict.set('Count', PdfNumber.of(closed ? -shown : shown));
      made.push({ ref, dict, shown: closed ? 0 : shown });
    } else made.push({ ref, dict, shown: 0 });
  }
  return link(parent.dict, made);
}

/** Links the bookmarks under `parent` in order; answers how many are shown under it while it is open. */
export function link(
  parent: PdfDict,
  kids: readonly { ref: PdfRef; dict: PdfDict; shown: number }[],
): number {
  kids.forEach(({ dict }, at) => {
    const before = kids[at - 1];
    const after = kids[at + 1];
    if (before) dict.set('Prev', before.ref);
    if (after) dict.set('Next', after.ref);
  });
  if (kids.length === 0) return 0;
  parent.set('First', kids[0]!.ref);
  parent.set('Last', kids.at(-1)!.ref);
  return kids.reduce((sum, kid) => sum + 1 + kid.shown, 0);
}

/**
 * The files combined into one new PDF titled `name`, each its pages chosen (in the file's order), in the order given; or the first
 * file that cannot be: unread with its password, asking not to have its pages organised, or a page not there.
 */
export async function combinePdfs(
  sources: readonly CombineSource[],
  name: string,
): Promise<PdfsCombined> {
  const dest = PDF.create();
  // The new document's properties are its own: its title is its name, and no author is made up.
  dest.setTitle(name);
  infoDictOf(dest)?.delete('Author');
  const fields = new PdfArray([]);
  const form: Form = {
    dict: PdfDict.of({ Fields: fields }),
    fields,
    names: new Set(),
    rename: freeName,
    renamed: 0,
  };
  const root = PdfDict.of({ Type: PdfName.of('Outlines') });
  const rootRef = dest.register(root);
  const outline: Outline = { count: 0 };
  const files: { ref: PdfRef; dict: PdfDict; shown: number }[] = [];
  for (const [at, source] of sources.entries()) {
    const plain = await plainOf(source);
    if (!plain) return { ok: false, file: at };
    const copier = copierFor(plain, dest);
    const pages = copier.copyPages();
    joinForm(plain, dest, copier, form);
    joinLayers(plain, dest, copier);
    const dict = PdfDict.of({
      Title: PdfString.fromString(source.title),
      Parent: rootRef,
      Dest: PdfArray.of(pages[0]!, PdfName.of('Fit')),
    });
    const ref = dest.register(dict);
    outline.count += 1;
    const theirs = dictOf(plain, plain.getCatalog().get('Outlines'));
    const shown = theirs
      ? copyBookmarks(plain, dest, copier, theirs, { ref, dict }, outline, new Set(), 1)
      : 0;
    if (shown > 0) dict.set('Count', PdfNumber.of(shown));
    files.push({ ref, dict, shown });
  }
  const catalog = dest.getCatalog();
  root.set('Count', PdfNumber.of(link(root, files)));
  catalog.set('Outlines', rootRef);
  if (fields.length > 0) catalog.set('AcroForm', dest.register(form.dict));
  return {
    ok: true,
    bytes: (await dest.save()) as Uint8Array<ArrayBuffer>,
    pages: dest.getPageCount(),
    renamed: form.renamed,
    bookmarks: outline.count,
  };
}
