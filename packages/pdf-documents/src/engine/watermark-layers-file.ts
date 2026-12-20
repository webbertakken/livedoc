// Watermarks shown only when printing, or only on screen, in the file (docs/specs/035-pdf-documents/document-tools.md
// "A watermark in the file"): each drawn inside optional content of its own, marked content `/OC` around its
// artifact naming an optional content group `/Name (Watermark)` with its id in `/LiveDocSet` and the usage Acrobat
// writes for a watermark, listed in the catalog's `/OCProperties` and in its default configuration's `/AS` for the
// View and Print events, so a reader shows it on screen and in a print as its ticks say. The file's own layers are
// kept as they are; a group of LiveDoc's whose watermark no longer needs one is taken out. Written with the writer.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { Watermark, type ShownWatermark } from '../watermark';
import { HEADER_SET_KEY } from './header-artifacts';

/** The name a layered watermark's group goes by in a page's `/Properties`. */
const PROPERTY = 'LdWm';
// An artifact's opening naming its set: its properties hold no dictionary within, so the first `>>` closes them.
const OPENING = /\/Artifact\s*<<([^>]*?)\/LiveDocSet\s*\(([^)]*)\)([^>]*?)>>\s*BDC/g;
const LATIN1 = new TextDecoder('latin1');

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

const resolved = (pdf: PDF, value: unknown): unknown =>
  value instanceof PdfRef ? pdf.getObject(value) : value;

const dictAt = (pdf: PDF, dict: PdfDict | null | undefined, key: string): PdfDict | null => {
  const value = resolved(pdf, dict?.get(key));
  return value instanceof PdfDict ? value : null;
};

const listAt = (pdf: PDF, dict: PdfDict | null | undefined, key: string): unknown[] => {
  const value = resolved(pdf, dict?.get(key));
  return value instanceof PdfArray ? value.toArray() : [];
};

/** A group's set, where it is one of LiveDoc's watermarks'; null for any other. */
function setOfGroup(pdf: PDF, value: unknown): string | null {
  const group = resolved(pdf, value);
  const set = group instanceof PdfDict ? group.get(HEADER_SET_KEY) : undefined;
  return set instanceof PdfString ? set.asString() : null;
}

/** Where `text` holds the end of the marked content opened just before `from`: the index after its `EMC`; -1 if none. */
export function closingOf(text: string, from: number): number {
  let depth = 1;
  let at = from;
  while (at < text.length) {
    const character = text[at]!;
    if (character === '(') {
      // A literal string, its own parentheses nested and any escaped.
      let nested = 1;
      at += 1;
      while (at < text.length && nested > 0) {
        if (text[at] === '\\') at += 1;
        else if (text[at] === '(') nested += 1;
        else if (text[at] === ')') nested -= 1;
        at += 1;
      }
      continue;
    }
    if (character === '<' && text[at + 1] !== '<') {
      const end = text.indexOf('>', at);
      at = end < 0 ? text.length : end + 1;
      continue;
    }
    if (/[A-Za-z]/.test(character) && !/[A-Za-z0-9_/]/.test(text[at - 1] ?? ' ')) {
      const word = /^[A-Za-z0-9_*'"]+/.exec(text.slice(at, at + 16))?.[0] ?? character;
      if (word === 'BDC' || word === 'BMC') depth += 1;
      else if (word === 'EMC') {
        depth -= 1;
        if (depth === 0) return at + 3;
      }
      at += word.length;
      continue;
    }
    at += 1;
  }
  return -1;
}

/** The content with each artifact of a set `names` holds wrapped in marked content `/OC` naming its group. */
export function layered(text: string, names: ReadonlyMap<string, string>): string {
  let out = '';
  let at = 0;
  for (const match of text.matchAll(OPENING)) {
    const name = names.get(match[2]!);
    if (name === undefined || match.index < at) continue;
    const end = closingOf(text, match.index + match[0].length);
    if (end < 0) continue;
    out += `${text.slice(at, match.index)}/OC /${name} BDC ${text.slice(match.index, end)} EMC`;
    at = end;
  }
  return at === 0 ? text : out + text.slice(at);
}

/** A group's usage: a watermark's, printed and shown on screen as its ticks say. */
function usageOf(watermark: ShownWatermark): PdfDict {
  const state = (on: boolean) => PdfName.of(on ? 'ON' : 'OFF');
  return PdfDict.of({
    PageElement: PdfDict.of({ Subtype: PdfName.of('W') }),
    Print: PdfDict.of({ PrintState: state(watermark.set.print !== false) }),
    View: PdfDict.of({ ViewState: state(watermark.set.screen !== false) }),
  });
}

/**
 * The watermarks shown only when printing or only on screen given groups of their own, and every page's artifacts of
 * theirs wrapped in them; LiveDoc's groups no longer needed taken out. Answers how many watermarks were layered.
 */
export function layerWatermarks(pdf: PDF, watermarks: readonly ShownWatermark[]): number {
  const catalog = pdf.getCatalog();
  const properties = dictAt(pdf, catalog, 'OCProperties');
  const groups = listAt(pdf, properties, 'OCGs');
  const kept = new Map<string, PdfRef>();
  for (const group of groups) {
    const set = setOfGroup(pdf, group);
    if (set !== null && group instanceof PdfRef) kept.set(set, group);
  }
  const standing = watermarks.filter(({ set }) => Watermark.isLayered(set));
  if (standing.length === 0 && kept.size === 0) return 0;

  // Each layered watermark's group: the one it had, its usage set again, or a new one.
  const refs = new Map<string, PdfRef>();
  for (const watermark of standing) {
    const own = kept.get(watermark.id);
    const group = own ? resolved(pdf, own) : null;
    if (own && group instanceof PdfDict) {
      group.set('Usage', usageOf(watermark));
      group.dirty = true;
      refs.set(watermark.id, own);
      continue;
    }
    const made = PdfDict.of({
      Type: PdfName.of('OCG'),
      Name: PdfString.fromString('Watermark'),
      [HEADER_SET_KEY]: PdfString.fromString(watermark.id),
      Usage: usageOf(watermark),
    });
    refs.set(watermark.id, pdf.register(made));
  }

  // The catalog's lists: every other group as it was, LiveDoc's standing now after them.
  const ours = new Set([...kept.values(), ...refs.values()].map(keyOf));
  const others = (list: unknown[]) =>
    list.filter((each) => !(each instanceof PdfRef && ours.has(keyOf(each))));
  const own = (list: unknown[]) => PdfArray.of(...(list as PdfObject[]));
  const settings = dictAt(pdf, properties, 'D') ?? new PdfDict();
  for (const key of ['ON', 'OFF', 'Order', 'Locked']) {
    const list = resolved(pdf, settings.get(key));
    if (list instanceof PdfArray) settings.set(key, own(others(list.toArray())));
  }
  const events = listAt(pdf, settings, 'AS').flatMap((each) => {
    const usage = resolved(pdf, each);
    if (!(usage instanceof PdfDict)) return [each];
    const named = others(listAt(pdf, usage, 'OCGs'));
    // An event naming only LiveDoc's groups was LiveDoc's own: it is written again below.
    if (named.length === 0) return [];
    usage.set('OCGs', own(named));
    return [usage];
  });
  const fresh = [...refs.values()];
  if (fresh.length > 0)
    for (const event of ['View', 'Print'])
      events.push(
        PdfDict.of({
          Event: PdfName.of(event),
          OCGs: PdfArray.of(...fresh),
          Category: PdfArray.of(PdfName.of(event)),
        }),
      );
  const all = [...others(groups), ...fresh];
  if (all.length === 0) catalog.delete('OCProperties');
  else {
    if (events.length > 0) settings.set('AS', own(events));
    else settings.delete('AS');
    const written = properties ?? new PdfDict();
    written.set('OCGs', own(all));
    written.set('D', settings);
    written.dirty = true;
    catalog.set('OCProperties', written);
  }
  catalog.dirty = true;

  // Each page's artifacts of a layered watermark wrapped in its group, named in the page's properties.
  const names = new Map([...refs.keys()].map((id, at) => [id, `${PROPERTY}${at}`]));
  for (const page of pdf.getPages()) {
    let touched = false;
    for (const stream of streamsOf(pdf, page.dict)) {
      const text = LATIN1.decode(stream.getDecodedData());
      const wrapped = layered(text, names);
      if (wrapped === text) continue;
      stream.setData(Uint8Array.from(wrapped, (character) => character.charCodeAt(0)));
      touched = true;
    }
    if (!touched) continue;
    const resources = dictAt(pdf, page.dict, 'Resources') ?? new PdfDict();
    const named = dictAt(pdf, resources, 'Properties') ?? new PdfDict();
    for (const [id, name] of names) named.set(name, refs.get(id)!);
    resources.set('Properties', named);
    resources.dirty = true;
    page.dict.set('Resources', resources);
  }
  return standing.length;
}

/** The content streams a page draws from. */
function streamsOf(pdf: PDF, page: PdfDict): PdfStream[] {
  const contents = resolved(pdf, page.get('Contents'));
  const list = contents instanceof PdfArray ? [...contents] : [contents];
  return list.flatMap((each) => {
    const stream = resolved(pdf, each);
    return stream instanceof PdfStream ? [stream] : [];
  });
}
