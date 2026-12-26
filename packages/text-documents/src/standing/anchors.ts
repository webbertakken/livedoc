// What a text document still names of what its file brought (docs/specs/034-text-documents/standard-mapping.md "Kept
// content"): the kept XML that stands in its writing, by the part it is written in, its links and its people.
import type { SectionHeaders } from '../model/headers';
import type { TextDocument } from '../model/text-document';

export type Anchors = {
  /** The XML that names things, by the part it stands in. */
  readonly texts: ReadonlyMap<string, readonly string[]>;
  readonly links: ReadonlySet<string>;
  readonly people: ReadonlySet<string>;
};

/** The anchors of a file as it was opened: its XML names all it names. */
export const anchorsOfFile = (texts: Anchors['texts']): Anchors => ({
  texts,
  links: new Set(),
  people: new Set(),
});

/** The parts a document's body and notes are written in. */
export type AnchorParts = { readonly body: string; readonly notes: string };

/** Where a header or footer made here is filed, which has no part of the file's: no part's name starts so. */
const NEW_STORY = '/new-story';

type Held = { readonly [key: string]: unknown };

/** The anchors of a document, whatever its source holds. */
export function anchorsOf(document: TextDocument, { body, notes }: AnchorParts): Anchors {
  const texts = new Map<string, string[]>([[body, []]]);
  const links = new Set<string>();
  const people = new Set<string>();
  const textsOf = (part: string): string[] => {
    const held = texts.get(part) ?? [];
    texts.set(part, held);
    return held;
  };

  const walkStories = (headers: SectionHeaders): void => {
    for (const stories of [headers.header, headers.footer])
      for (const story of Object.values(stories ?? {})) {
        const part = story.part ?? NEW_STORY;
        textsOf(part);
        walk(story.blocks, part);
      }
  };

  const walk = (value: unknown, part: string): void => {
    if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, part);
      return;
    }
    const held = value as Held;
    const at = held.type === 'note' ? notes : part;
    for (const [key, inner] of Object.entries(held)) {
      if (key === 'xml' && typeof inner === 'string') textsOf(at).push(inner);
      else if (key === 'link' && typeof inner === 'string') links.add(inner);
      else if (key === 'headers') walkStories(inner as SectionHeaders);
      else walk(inner, at);
    }
    const author = held.author as Held | undefined;
    if (typeof author?.name === 'string') people.add(author.name);
  };

  const { source: _source, media: _media, ...writing } = document;
  walk(writing, body);
  return { texts, links, people };
}
