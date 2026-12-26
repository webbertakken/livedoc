// The words a redaction removed, taken out of where else the file says them (docs/specs/035-pdf-documents/
// redaction-and-protection.md "Names that repeat the words"): bookmarks, structure elements, named places, page labels,
// layers, fields' tooltips and the document's own title, subject and keywords. A name that says no more than what was
// taken keeps a neutral word, so nothing that must have a name is without one. Read and written with the writer.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_REDACTION_NAME_INSIDE_MIN_CHARS, PDF_REDACTION_PLACE_ABOVE_PT } from '../limits';
import { RedactedNames, type RedactedPhrases } from '../redaction-names';
import { infoDictOf } from './info-entries';
import { resolved } from './page-content';
import { reachedFrom } from './reached-objects';
import type { RedactionPages } from './redaction-annotations-file';

/** What stands for a name with nothing left to say. */
export const NEUTRAL_NAME = 'Redacted';
/** What a place is named by, before its number, where its own name said what was taken. */
const NEUTRAL_PLACE = 'redacted-';

/** A structure element's entries that name it, and those that are read in its content's place. */
const ELEMENT_NAMES = ['T', 'Alt'] as const;
const ELEMENT_READINGS = ['ActualText', 'E'] as const;
const INFO_NAMES = ['Title', 'Subject', 'Keywords'] as const;

/** `name` as it may stand, or null where it says nothing of what was taken. */
function renamed(name: string, phrases: RedactedPhrases): string | null {
  const left = RedactedNames.without(name, phrases);
  if (left !== name) return RedactedNames.saysNothing(left, name) ? NEUTRAL_NAME : left;
  return RedactedNames.isRepeated(name, phrases) ? NEUTRAL_NAME : null;
}

/** What is read in content's place as it may stand: nothing, where it said what was taken. */
function reread(text: string, phrases: RedactedPhrases): string | null {
  const left = RedactedNames.without(text, phrases);
  if (left !== text) return RedactedNames.saysNothing(left, text) ? '' : left;
  return RedactedNames.isRepeated(text, phrases, PDF_REDACTION_NAME_INSIDE_MIN_CHARS) ? '' : null;
}

/** Sets each of `dict`'s texts under `keys` as `to` answers it; whether any changed. */
function scrub(
  pdf: PDF,
  dict: PdfDict,
  keys: readonly string[],
  to: (text: string) => string | null,
): boolean {
  let changed = false;
  for (const key of keys) {
    const held = resolved(pdf, dict.get(key));
    if (!(held instanceof PdfString)) continue;
    const text = to(held.asString());
    if (text === null) continue;
    dict.set(key, PdfString.fromString(text));
    changed = true;
  }
  return changed;
}

/** Every dictionary reached from `root` through `next` keys, each once. */
function reached(
  pdf: PDF,
  root: PdfObject | undefined,
  next: (dict: PdfDict) => (PdfObject | undefined)[],
): PdfDict[] {
  const seen = new Set<PdfObject>();
  const found: PdfDict[] = [];
  const waiting = [root];
  while (waiting.length > 0) {
    const value = resolved(pdf, waiting.pop());
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const inner =
      value instanceof PdfArray ? value.toArray() : value instanceof PdfDict ? next(value) : [];
    if (value instanceof PdfDict) found.push(value);
    for (const each of inner) waiting.push(each);
  }
  return found;
}

const nameOfPlace = (value: PdfObject | undefined): string | null =>
  value instanceof PdfString ? value.asString() : value instanceof PdfName ? value.value : null;

/** One place of the name tree: its name as the file writes it, which every link to it repeats byte for byte. */
type TreePlace = { readonly name: string; readonly key: PdfObject; readonly value: PdfObject };

/** The file's named places: its name tree's, in order, and its older list's. */
type Places = {
  readonly root: PdfDict | null;
  readonly tree: readonly TreePlace[];
  readonly list: PdfDict | null;
};

function placesOf(pdf: PDF): Places {
  const catalog = pdf.getCatalog();
  const names = resolved(pdf, catalog.get('Names'));
  const root = names instanceof PdfDict ? resolved(pdf, names.get('Dests')) : undefined;
  const list = resolved(pdf, catalog.get('Dests'));
  const tree: TreePlace[] = [];
  for (const node of reached(pdf, root, (dict) => [dict.get('Kids')])) {
    const pairs = resolved(pdf, node.get('Names'));
    if (!(pairs instanceof PdfArray)) continue;
    for (let at = 0; at + 1 < pairs.length; at += 2) {
      const key = resolved(pdf, pairs.at(at));
      const name = nameOfPlace(key);
      if (key && name !== null) tree.push({ name, key, value: pairs.at(at + 1)! });
    }
  }
  return {
    root: root instanceof PdfDict ? root : null,
    tree,
    list: list instanceof PdfDict ? list : null,
  };
}

/** Each place by its name, the tree's first. */
const byName = ({ tree, list }: Places): Map<string, PdfObject> =>
  new Map([
    ...[...(list ?? [])].map(([name, value]) => [name.value, value] as const),
    ...tree.map(({ name, value }) => [name, value] as const),
  ]);

/** Where a destination leads: its page, and how far up it, null where it does not say. */
function placeOf(
  pdf: PDF,
  destination: PdfObject | undefined,
  named: ReadonlyMap<string, PdfObject>,
): { readonly page: number; readonly up: number | null } | null {
  let value = resolved(pdf, destination);
  const name = nameOfPlace(value);
  if (name !== null) value = resolved(pdf, named.get(name));
  if (value instanceof PdfDict) value = resolved(pdf, value.get('D'));
  if (!(value instanceof PdfArray)) return null;
  const page = value.at(0);
  const fit = resolved(pdf, value.at(1));
  const how = fit instanceof PdfName ? fit.value : '';
  const at = { XYZ: 3, FitH: 2, FitBH: 2, FitR: 5 }[how];
  const up = at === undefined ? undefined : resolved(pdf, value.at(at));
  if (!(page instanceof PdfRef)) return null;
  return { page: page.objectNumber, up: up instanceof PdfNumber ? up.value : null };
}

/**
 * Whether a bookmark leads to what a redaction covers and shares a word with what it took, or there was none to read:
 * then its title, however worded, is likeliest to say it again.
 */
function leadsUnder(
  pdf: PDF,
  bookmark: PdfDict,
  title: string,
  phrases: RedactedPhrases,
  under: ReadonlyMap<number, readonly PageUnder[]>,
  named: ReadonlyMap<string, PdfObject>,
): boolean {
  const action = resolved(pdf, bookmark.get('A'));
  const destination =
    bookmark.get('Dest') ?? (action instanceof PdfDict ? action.get('D') : undefined);
  const place = placeOf(pdf, destination, named);
  if (!place || place.up === null) return false;
  const { up } = place;
  const isAt = ({ bottom, top }: PageUnder, above: number) => up >= bottom && up <= top + above;
  const boxes = under.get(place.page) ?? [];
  return (
    boxes.some((box) => box.isBare && isAt(box, 0)) ||
    (boxes.some((box) => isAt(box, PDF_REDACTION_PLACE_ABOVE_PT)) &&
      RedactedNames.sharesWord(title, phrases))
  );
}

/** One box on a page, and whether no text was read under it. */
type PageUnder = { readonly bottom: number; readonly top: number; readonly isBare: boolean };

/** What a file's names are held against. */
export type RedactedWords = {
  readonly phrases: RedactedPhrases;
  readonly pages: RedactionPages;
  /** Each page's boxes no text was read under, by their place in its list. */
  readonly bare: ReadonlyMap<number, ReadonlySet<number>>;
};

/** The order a name tree keeps: by the bytes of its names. */
function byBytes({ key: a }: TreePlace, { key: b }: TreePlace): number {
  if (!(a instanceof PdfString) || !(b instanceof PdfString)) return 0;
  const at = a.bytes.findIndex((byte, index) => byte !== b.bytes[index]);
  return at < 0 ? a.bytes.length - b.bytes.length : a.bytes[at]! - (b.bytes[at] ?? -1);
}

/** Names each place anew whose name says what was taken, wherever the file leads to it; answers how many. */
function renamePlaces(pdf: PDF, places: Places, phrases: RedactedPhrases): number {
  const names = [...byName(places).keys()];
  const taken = new Set(names);
  const to = new Map<string, string>();
  let number = 0;
  for (const name of names) {
    if (renamed(name, phrases) === null) continue;
    do number += 1;
    while (taken.has(`${NEUTRAL_PLACE}${number}`));
    to.set(name, `${NEUTRAL_PLACE}${number}`);
  }
  if (to.size === 0) return 0;
  const { root, tree, list } = places;
  for (const [name, neutral] of to) {
    const value = list?.get(name);
    if (!list || value === undefined) continue;
    list.set(neutral, value);
    list.delete(name);
  }
  if (root && tree.some(({ name }) => to.has(name))) {
    const anew = tree.map((place) => {
      const neutral = to.get(place.name);
      return neutral === undefined ? place : { ...place, key: PdfString.fromString(neutral) };
    });
    for (const key of ['Kids', 'Limits']) root.delete(key);
    root.set(
      'Names',
      new PdfArray(anew.toSorted(byBytes).flatMap(({ key, value }) => [key, value])),
    );
  }
  const lead = (dict: PdfDict, key: string) => {
    const held = resolved(pdf, dict.get(key));
    const neutral = to.get(nameOfPlace(held) ?? '');
    if (neutral === undefined) return;
    dict.set(key, held instanceof PdfName ? PdfName.of(neutral) : PdfString.fromString(neutral));
  };
  for (const value of reachedFrom(pdf, pdf.getCatalog())) {
    if (!(value instanceof PdfDict)) continue;
    lead(value, 'Dest');
    if (value.getName('S')?.value === 'GoTo') lead(value, 'D');
  }
  return to.size;
}

/** What XMP says of the document in words: elements, or attributes in a shorter writing of the same. */
const XMP_NAMES = /<(dc:title|dc:description|dc:subject|pdf:Keywords)\b[^>]*>[\s\S]*?<\/\1>/g;
const XMP_NAMES_AS_ATTRIBUTES =
  /(\s(?:dc:title|dc:description|dc:subject|pdf:Keywords)=")([^"<>]*)(")/g;

const unescaped = (text: string): string =>
  text.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,
    (all: string, hex?: string, digits?: string, name?: string) => {
      if (name) return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[name.toLowerCase()]!;
      const code = parseInt(hex ?? digits ?? '', hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    },
  );
const escaped = (text: string): string =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  );

/** The document's own words of itself: its information, and its XMP, whose text says it again. */
function renameDocument(pdf: PDF, phrases: RedactedPhrases): number {
  const info = infoDictOf(pdf);
  const to = (text: string) => renamed(text, phrases);
  let count = info ? INFO_NAMES.filter((key) => scrub(pdf, info, [key], to)).length : 0;
  const metadata = resolved(pdf, pdf.getCatalog().get('Metadata'));
  if (!(metadata instanceof PdfStream)) return count;
  const before = new TextDecoder().decode(metadata.getDecodedData());
  const replace = (all: string, lead: string, text: string, end: string): string => {
    const plain = unescaped(text);
    const left = plain.trim() === '' ? null : to(plain);
    return left === null ? all : `${lead}${escaped(left)}${end}`;
  };
  const after = before
    .replace(XMP_NAMES, (named) => named.replace(/(>)([^<>]+)(<\/)/g, replace))
    .replace(XMP_NAMES_AS_ATTRIBUTES, replace);
  if (after === before) return count;
  metadata.setData(new TextEncoder().encode(after));
  if (count === 0) count = 1;
  return count;
}

/** Takes what was redacted out of every name of `pdf` that repeats it; answers how many changed. */
export function removeRedactedWords(pdf: PDF, { phrases, pages, bare }: RedactedWords): number {
  const catalog = pdf.getCatalog();
  const to = (text: string) => renamed(text, phrases);
  const all = pdf.getPages();
  const under = new Map(
    [...pages].map(([at, { boxes }]) => [
      all[at]!.ref.objectNumber,
      boxes.map(([, bottom, , top], index) => ({
        bottom,
        top,
        isBare: bare.get(at)?.has(index) ?? false,
      })),
    ]),
  );
  const outline = resolved(pdf, catalog.get('Outlines'));
  const places = placesOf(pdf);
  const named = byName(places);
  let count = 0;
  if (outline instanceof PdfDict)
    for (const bookmark of reached(pdf, outline.get('First'), (dict) => [
      dict.get('First'),
      dict.get('Next'),
    ])) {
      const title = resolved(pdf, bookmark.get('Title'));
      if (!(title instanceof PdfString)) continue;
      const text = title.asString();
      const left =
        to(text) ?? (leadsUnder(pdf, bookmark, text, phrases, under, named) ? NEUTRAL_NAME : null);
      if (left === null) continue;
      bookmark.set('Title', PdfString.fromString(left));
      count += 1;
    }
  if (phrases.length === 0) return count;
  const structure = resolved(pdf, catalog.get('StructTreeRoot'));
  if (structure instanceof PdfDict)
    for (const element of reached(pdf, structure.get('K'), (dict) => [dict.get('K')])) {
      const names = scrub(pdf, element, ELEMENT_NAMES, to);
      const readings = scrub(pdf, element, ELEMENT_READINGS, (text) => reread(text, phrases));
      const summaries = reached(pdf, element.get('A'), () => []).filter((attributes) =>
        scrub(pdf, attributes, ['Summary'], to),
      );
      if (names || readings || summaries.length > 0) count += 1;
    }
  count += renamePlaces(pdf, places, phrases);
  for (const label of reached(pdf, catalog.get('PageLabels'), (dict) => [
    dict.get('Kids'),
    dict.get('Nums'),
  ]))
    if (scrub(pdf, label, ['P'], to)) count += 1;
  const layers = resolved(pdf, catalog.get('OCProperties'));
  if (layers instanceof PdfDict)
    for (const layer of reached(pdf, layers.get('OCGs'), () => []))
      if (scrub(pdf, layer, ['Name'], to)) count += 1;
  const fields = resolved(pdf, catalog.get('AcroForm'));
  if (fields instanceof PdfDict)
    for (const field of reached(pdf, fields.get('Fields'), (dict) => [dict.get('Kids')]))
      if (scrub(pdf, field, ['TU'], to)) count += 1;
  return count + renameDocument(pdf, phrases);
}
