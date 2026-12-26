// A part of a file that holds an entry for each thing that names one (standard-mapping.md "Kept content"): endnotes,
// building blocks, people. One entry goes with what named it; the others stay as the file wrote them.
import { parseXml, type XmlElement } from '@livedoc/office-packages';

/** An entry with the id it is named by; an entry without one is the part's own. */
export type SharedEntry = { readonly element: XmlElement; readonly id: string | undefined };

/** The part's entries, read from its root; none when it is no XML that can be read. */
export type EntriesOf = (root: XmlElement) => readonly SharedEntry[];

export type TrimmedPart = {
  readonly data: Uint8Array;
  readonly text: string;
  /** The ids of the entries that stand, and whether any entry does. */
  readonly left: number;
};

/** The ids of the part's entries. */
export function entryIds(data: Uint8Array, entriesOf: EntriesOf): string[] {
  const parsed = parseXml(new TextDecoder().decode(data));
  return parsed.ok
    ? entriesOf(parsed.root).flatMap(({ id }) => (id === undefined ? [] : [id]))
    : [];
}

/** The part without the entries that no longer stand: the same bytes when all do. */
export function withStandingEntries(
  data: Uint8Array,
  entriesOf: EntriesOf,
  stands: (id: string) => boolean,
): TrimmedPart {
  const text = new TextDecoder().decode(data);
  const parsed = parseXml(text);
  if (!parsed.ok) return { data, text, left: 1 };
  const entries = entriesOf(parsed.root);
  const gone = entries.filter(({ id }) => id !== undefined && !stands(id));
  if (gone.length === 0) return { data, text, left: Math.max(1, entries.length) };
  let from = 0;
  const kept: string[] = [];
  for (const { element } of gone) {
    kept.push(parsed.source.slice(from, element.start));
    from = element.end;
  }
  const left = [...kept, parsed.source.slice(from)].join('');
  return { data: new TextEncoder().encode(left), text: left, left: entries.length - gone.length };
}
