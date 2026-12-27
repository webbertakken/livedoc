// What a live state names of what lies beside its writing (docs/specs/034-text-documents/review.md "What the document
// no longer names"): its headers' and notes' stories, its pictures' media and the parts of its file. Read again only
// when a change may have named something or stopped naming it: typing and new paragraphs do neither.
import * as Y from 'yjs';
import { RELATIONSHIP_TYPES } from '@livedoc/office-packages';
import { LINK_MARK, MEDIA_MAP, SOURCE_MAP } from '../live/live-names';
import { readLiveDocument } from '../live/live-read';
import { readSource, type Source } from '../live/live-source';
import { liveStoryIds, STORY_PREFIX } from '../live/live-stories';
import { Pictures } from '../model/pictures';
import { withStandingSource } from '../standing/standing-source';

/** The attributes of a paragraph that name nothing: its formatting, and the formatting its file had. */
const PLAIN_ATTRIBUTES: ReadonlySet<string> = new Set(['style', 'props', 'list', 'text', 'kept']);

/** Whether an item that came or went names nothing: characters, a paragraph and its formatting. */
function isPlain(item: Y.Item): boolean {
  const { content } = item;
  if (content instanceof Y.ContentString || content instanceof Y.ContentDeleted) return true;
  if (content instanceof Y.ContentFormat) return content.key !== LINK_MARK;
  if (content instanceof Y.ContentType) {
    const { type } = content;
    return (
      type instanceof Y.XmlText || (type instanceof Y.XmlElement && type.nodeName === 'paragraph')
    );
  }
  const { parent, parentSub } = item;
  return (
    parent instanceof Y.XmlElement &&
    parent.nodeName === 'paragraph' &&
    parentSub !== null &&
    PLAIN_ATTRIBUTES.has(parentSub)
  );
}

/** Whether a transaction may name something, or stop naming it; asked before Yjs lets deleted content go. */
export function mayRename(transaction: Y.Transaction): boolean {
  const { doc, beforeState, afterState, deleteSet } = transaction;
  let plain = true;
  const look = (struct: Y.Item | Y.GC) => {
    plain &&= struct instanceof Y.Item && isPlain(struct);
  };
  Y.iterateDeletedStructs(transaction, deleteSet, look);
  for (const [client, clock] of afterState) {
    const structs = doc.store.clients.get(client) ?? [];
    for (let i = structs.length - 1; plain && i >= 0; i -= 1) {
      const struct = structs[i]!;
      if (struct.id.clock + struct.length <= (beforeState.get(client) ?? 0) || clock === 0) break;
      look(struct);
    }
  }
  return !plain;
}

export class NamedParts {
  /** The file's source with what is named, and the media's keys. */
  source: Source | undefined;
  media: ReadonlySet<string> = new Set();
  /** The stories that nothing names. */
  #unnamed: ReadonlySet<unknown> = new Set();
  #hasLinks = false;
  readonly #doc: Y.Doc;

  constructor(doc: Y.Doc) {
    this.#doc = doc;
    this.#read();
  }

  /** What a change left named, read again when it may have named or unnamed something; whether it was. */
  follow({ renames, deletes }: { renames: boolean; deletes: boolean }): boolean {
    // A link goes with the characters that carried it.
    if (!renames && !(deletes && this.#hasLinks)) return false;
    this.#read();
    return true;
  }

  isUnnamedStory(type: unknown): boolean {
    return this.#unnamed.has(type);
  }

  #read(): void {
    const doc = this.#doc;
    const stories = [...doc.share.keys()].filter((name) => name.startsWith(STORY_PREFIX));
    const named = new Set(liveStoryIds(doc).map((id) => `${STORY_PREFIX}${id}`));
    this.#unnamed = new Set(
      stories.filter((name) => !named.has(name)).map((name) => doc.getXmlFragment(name)),
    );
    const source = readSource(doc.getMap<unknown>(SOURCE_MAP));
    this.#hasLinks =
      source?.format === 'ooxml' &&
      [...source.relationships.values()]
        .flat()
        .some((r) => r.type === RELATIONSHIP_TYPES.hyperlink);
    const held = doc.getMap<unknown>(MEDIA_MAP);
    if (!source && held.size === 0) {
      this.source = undefined;
      this.media = new Set();
      return;
    }
    const document = readLiveDocument(doc, source?.format ?? 'odf');
    this.source = withStandingSource(document).source;
    this.media = new Set(Pictures.heldMedia(document).map(([key]) => key));
  }
}
