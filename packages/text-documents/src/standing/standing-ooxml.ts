// What a Word file's kept parts are, once some of what named them is gone (docs/specs/034-text-documents/
// standard-mapping.md "Kept content"): from the kept XML that stands in the writing, along the relationships it names,
// to every part that is reached. A part LiveDoc writes names what its XML names; a part kept whole names all it has
// relationships to. What nothing in the file named when it was opened is the file's own, and stays.
import {
  attributeOf,
  childElement,
  childElements,
  OOXML_CONTENT_TYPES,
  resolvePartName,
  startTagsIn,
  type Relationship,
} from '@livedoc/office-packages';
import type { FilesOwn, KeptEntry, OoxmlSource } from '../model/text-document';
import { W_NS } from '../ooxml/ooxml-names';
import type { Anchors } from './anchors';
import { entryIds, withStandingEntries, type EntriesOf } from './shared-entries';

const NOTHING_OWN: FilesOwn = { parts: [], relationships: [], entries: [] };
const FOOTNOTES = 'word/footnotes.xml';

/** The parts a Word document's writing is in. */
export const ooxmlAnchorParts = (source: OoxmlSource) => ({
  body: source.mainPart,
  notes: source.footnotes?.part ?? FOOTNOTES,
});

/** The last word of a relationship's type: `chart`, `customXml`, `diagramData`. */
const kindOf = ({ type }: Relationship): string => type.slice(type.lastIndexOf('/') + 1);

/** Named by an object in the writing: in a document opened before `own` was read, one of these unnamed is left over. */
const OBJECT_KINDS =
  /^(?:chart\w*|diagram\w*|image|hyperlink|oleObject|package|aFChunk|control|ctrlProp|subDocument|video|audio|media|model3d\w*|webextension|slicer\w*)$/i;

/** An ink drawing's relationship has custom XML's type, and is named by its id. */
const isInk = ({ target }: Relationship): boolean => /(?:^|\/)ink\//.test(target);

/** The parts that hold an entry for each thing that names one, by their relationship's kind. */
const SHARED: Readonly<Record<string, EntriesOf>> = {
  endnotes: (root) =>
    childElements(root).map((element) => ({
      element,
      // The separators have a type and no reference.
      id:
        attributeOf(element, W_NS, 'type') === undefined
          ? attributeOf(element, W_NS, 'id')
          : undefined,
    })),
  glossaryDocument: (root) =>
    childElements(childElement(root, W_NS, 'docParts') ?? root)
      .filter((element) => element.local === 'docPart')
      .map((element) => {
        const props = childElement(element, W_NS, 'docPartPr');
        const name = props && childElement(props, W_NS, 'name');
        return { element, id: name && attributeOf(name, W_NS, 'val') };
      }),
  people: (root) =>
    childElements(root).map((element) => ({
      element,
      id: element.attributes.find((a) => a.local === 'author')?.value,
    })),
};

/** What XML names, by what it names it as. */
class Named {
  readonly #ids = new Map<string, Set<string>>();
  readonly #entries: Readonly<Record<string, Set<string>>> = {
    endnotes: new Set(),
    footnotes: new Set(),
    glossaryDocument: new Set(),
    people: new Set(),
  };
  /** The custom XML stores controls are bound to, in lower case; `''` for a binding that names none. */
  readonly stores = new Set<string>();
  /** The ids any relationship has: of all a text's attributes, those that may name one. */
  readonly #known: ReadonlySet<string>;

  constructor(anchors: Anchors, relationships: Iterable<readonly Relationship[]>) {
    this.#known = new Set([...relationships].flat().map(({ id }) => id));
    for (const [part, texts] of anchors.texts) {
      this.#ids.set(part, new Set());
      for (const text of texts) this.read(part, text);
    }
    for (const name of anchors.people) this.#entries.people!.add(name);
  }

  read(part: string, xml: string): void {
    const ids = this.#ids.get(part) ?? new Set();
    this.#ids.set(part, ids);
    for (const { element, attributes } of startTagsIn(xml)) {
      const valueOf = (name: string) => attributes.find((a) => a.name === name)?.value;
      for (const { name, value } of attributes) {
        if (this.#known.has(value)) ids.add(value);
        if (name === 'author') this.#entries.people!.add(value);
      }
      if (element === 'endnoteReference') this.#entries.endnotes!.add(valueOf('id') ?? '');
      else if (element === 'footnoteReference') this.#entries.footnotes!.add(valueOf('id') ?? '');
      else if (element === 'docPart') this.#entries.glossaryDocument!.add(valueOf('val') ?? '');
      else if (element === 'dataBinding')
        this.stores.add((valueOf('storeItemID') ?? '').toLowerCase());
    }
  }

  entry(kind: string, id: string): boolean {
    return this.#entries[kind]!.has(id);
  }

  /** Whether the part's XML names this id. */
  id(part: string, id: string): boolean {
    return this.#ids.get(part)?.has(id) ?? false;
  }

  /** Whether its XML says what stands; a part that was not read is kept whole. */
  isRead(part: string): boolean {
    return this.#ids.has(part);
  }
}

/** A walk of a file's kept parts from what is named, `own` beside it; `own` absent where nobody read it. */
class Standing {
  readonly #source: OoxmlSource;
  readonly #anchors: Anchors;
  readonly #own: FilesOwn | undefined;
  readonly #named: Named;
  readonly #byName: ReadonlyMap<string, KeptEntry>;
  /** The parts that hold entries, as they stand. */
  readonly #trimmed = new Map<string, Uint8Array>();
  readonly #emptied = new Set<string>();
  readonly #reached = new Set<string>();

  constructor(source: OoxmlSource, anchors: Anchors, own: FilesOwn | undefined) {
    this.#source = source;
    this.#anchors = anchors;
    this.#own = own;
    this.#named = new Named(anchors, source.relationships.values());
    this.#byName = new Map(source.parts.map((part) => [part.name, part]));
    for (const { xml } of this.footnotes()) this.#named.read(this.#notesPart, xml.xml);
    this.#trimShared();
    this.#visit('');
    for (const part of anchors.texts.keys()) this.#visit(part);
    for (const part of own?.parts ?? this.#neverNamed()) this.#visit(part);
  }

  get #notesPart(): string {
    return ooxmlAnchorParts(this.#source).notes;
  }

  #relationships(part: string): readonly Relationship[] {
    return this.#source.relationships.get(part) ?? [];
  }

  #targetOf(from: string, { target, external }: Relationship): string | undefined {
    return external ? undefined : resolvePartName(from, target);
  }

  /** The parts no relationship leads to, whatever stands: no object can have named them. */
  #neverNamed(): string[] {
    const led = new Set<string>();
    const queue = ['', ...this.#anchors.texts.keys(), this.#source.mainPart];
    for (let from = queue.pop(); from !== undefined; from = queue.pop()) {
      if (led.has(from)) continue;
      led.add(from);
      for (const relationship of this.#relationships(from)) {
        const target = this.#targetOf(from, relationship);
        if (target !== undefined) queue.push(target);
      }
    }
    return [...this.#byName.keys()].filter((name) => !led.has(name));
  }

  /** The kept footnotes that stand: the separators, and those a kept mark names. */
  footnotes() {
    return (this.#source.footnotes?.kept ?? []).filter(({ id, xml }) => {
      const [root] = startTagsIn(xml.xml);
      return (
        root?.attributes.some((a) => a.name === 'type') ||
        this.#named.entry('footnotes', id) ||
        this.#own?.entries.includes(`${this.#notesPart}#${id}`)
      );
    });
  }

  /** The parts that hold entries, each with the kind of the relationship naming it. */
  #shared(): { kind: string; part: KeptEntry }[] {
    return this.#relationships(this.#source.mainPart).flatMap((relationship) => {
      const kind = kindOf(relationship);
      const name = this.#targetOf(this.#source.mainPart, relationship);
      const part = name === undefined ? undefined : this.#byName.get(name);
      return part && Object.hasOwn(SHARED, kind) ? [{ kind, part }] : [];
    });
  }

  /** An entry the file never named; where nobody read which, a building block may be the template's. */
  #isOwnEntry(kind: string, entry: string): boolean {
    return this.#own ? this.#own.entries.includes(entry) : kind === 'glossaryDocument';
  }

  /** Each shared part with the entries still named, again while one that stands names another. */
  #trimShared(): void {
    const shared = this.#shared();
    for (let before = -1, now = 0; now !== before;) {
      before = now;
      now = 0;
      for (const { kind, part } of shared) {
        const { data, text, left } = withStandingEntries(
          part.data,
          SHARED[kind]!,
          (id) => this.#named.entry(kind, id) || this.#isOwnEntry(kind, `${part.name}#${id}`),
        );
        this.#trimmed.set(part.name, data);
        if (left > 0) this.#emptied.delete(part.name);
        else this.#emptied.add(part.name);
        this.#named.read(part.name, kind === 'people' ? '' : text);
        now += left;
      }
    }
  }

  /** The id of a custom XML item, which its properties part has. */
  #storeOf(item: string): string | undefined {
    for (const relationship of this.#relationships(item)) {
      const name = this.#targetOf(item, relationship);
      const props = name === undefined ? undefined : this.#byName.get(name);
      if (kindOf(relationship) !== 'customXmlProps' || !props) continue;
      for (const { attributes } of startTagsIn(new TextDecoder().decode(props.data)))
        for (const { name: attribute, value } of attributes)
          if (attribute === 'itemID') return value.toLowerCase();
    }
    return undefined;
  }

  /** Whether a control is bound to the item: by its id; an item without one by a binding that no item answers. */
  #isBound(item: string): boolean {
    const { stores } = this.#named;
    if (stores.has('')) return true;
    const id = this.#storeOf(item);
    if (id !== undefined) return stores.has(id);
    const known = new Set(
      this.#relationships(this.#source.mainPart).flatMap((relationship) => {
        const name = this.#targetOf(this.#source.mainPart, relationship);
        const store = name === undefined ? undefined : this.#storeOf(name);
        return store === undefined ? [] : [store];
      }),
    );
    return [...stores].some((store) => !known.has(store));
  }

  /** Whether a SmartArt's drawing goes with a diagram that stands: its data names it, or none of the data names one. */
  #isDrawn(from: string, drawing: Relationship): boolean {
    const data = this.#relationships(from).filter((r) => kindOf(r) === 'diagramData');
    const drawingOf = (r: Relationship): string | undefined => {
      const name = this.#targetOf(from, r);
      const part = name === undefined ? undefined : this.#byName.get(name);
      for (const { element, attributes } of startTagsIn(
        part ? new TextDecoder().decode(part.data) : '',
      ))
        if (element === 'dataModelExt') return attributes.find((a) => a.name === 'relId')?.value;
      return undefined;
    };
    const namers = data.filter((r) => drawingOf(r) === drawing.id);
    return (namers.length > 0 ? namers : data).some((r) => this.#stands(from, r));
  }

  /** Whether an object moved out of the part names it, from a header or a note that has no such relationship. */
  #isNamedElsewhere(from: string, id: string): boolean {
    return [...this.#anchors.texts.keys()].some(
      (part) =>
        part !== from &&
        this.#named.id(part, id) &&
        !this.#relationships(part).some((relationship) => relationship.id === id),
    );
  }

  /** Whether a relationship of a part still has what named it. */
  #stands(from: string, relationship: Relationship): boolean {
    // The package's own, and a part kept whole: all it names.
    if (!this.#named.isRead(from)) return true;
    const kind = kindOf(relationship);
    const target = this.#targetOf(from, relationship);
    if (kind === 'header' || kind === 'footer') return this.#anchors.texts.has(target ?? '');
    if (target !== undefined && this.#emptied.has(target)) return false;
    if (this.#named.id(from, relationship.id) || this.#isNamedElsewhere(from, relationship.id))
      return true;
    if (kind === 'hyperlink' && this.#anchors.links.has(relationship.target)) return true;
    if (kind === 'diagramDrawing' && this.#isDrawn(from, relationship)) return true;
    if (kind === 'customXml' && !isInk(relationship) && this.#isBound(target ?? '')) return true;
    if (this.#own) return this.#own.relationships.includes(`${from}#${relationship.id}`);
    return Object.hasOwn(SHARED, kind) || !(OBJECT_KINDS.test(kind) || isInk(relationship));
  }

  #visit(part: string): void {
    if (this.#reached.has(part)) return;
    this.#reached.add(part);
    for (const relationship of this.relationshipsOf(part)) {
      const target = this.#targetOf(part, relationship);
      if (target !== undefined) this.#visit(target);
    }
  }

  relationshipsOf(part: string): Relationship[] {
    return this.#relationships(part).filter((relationship) => this.#stands(part, relationship));
  }

  /** The source as it stands. */
  source(): OoxmlSource {
    const { footnotes } = this.#source;
    return {
      ...this.#source,
      ...(footnotes ? { footnotes: { ...footnotes, kept: this.footnotes() } } : {}),
      parts: this.#source.parts
        .filter(({ name }) => this.#reached.has(name))
        .map((part) => {
          const data = this.#trimmed.get(part.name) ?? part.data;
          return data === part.data ? part : { ...part, data };
        }),
      relationships: new Map(
        [...this.#source.relationships]
          .filter(([part]) => this.#reached.has(part))
          .map(([part]) => [part, this.relationshipsOf(part)]),
      ),
    };
  }

  /** The relationships and entries nothing names. */
  unnamed(): Omit<FilesOwn, 'parts'> {
    const relationships = [...this.#anchors.texts.keys(), ...this.#trimmed.keys()].flatMap((part) =>
      this.#relationships(part)
        .filter((r) => !/^(?:header|footer)$/.test(kindOf(r)) && !this.#stands(part, r))
        .map((r) => `${part}#${r.id}`),
    );
    const standing = new Set(this.footnotes());
    const notes = (this.#source.footnotes?.kept ?? []).filter((note) => !standing.has(note));
    return {
      relationships,
      entries: [
        ...notes.map(({ id }) => `${this.#notesPart}#${id}`),
        ...this.#shared().flatMap(({ kind, part }) =>
          entryIds(part.data, SHARED[kind]!)
            .filter((id) => !this.#named.entry(kind, id))
            .map((id) => `${part.name}#${id}`),
        ),
      ],
    };
  }

  unreached(): string[] {
    return this.#source.parts
      .filter(
        ({ name, mediaType }) =>
          !this.#reached.has(name) &&
          mediaType !== OOXML_CONTENT_TYPES.header &&
          mediaType !== OOXML_CONTENT_TYPES.footer,
      )
      .map(({ name }) => name);
  }
}

/** A Word file's source with what the anchors still reach, and what is the file's own. */
export const standingOoxml = (source: OoxmlSource, anchors: Anchors): OoxmlSource =>
  new Standing(source, anchors, source.own).source();

/** The source with what nothing in the file names, its anchors the XML as the file has it. */
export function withOwnOoxml(source: OoxmlSource, anchors: Anchors): OoxmlSource {
  const unnamed = { ...NOTHING_OWN, ...new Standing(source, anchors, NOTHING_OWN).unnamed() };
  const own = { ...unnamed, parts: new Standing(source, anchors, unnamed).unreached() };
  return { ...source, own };
}
