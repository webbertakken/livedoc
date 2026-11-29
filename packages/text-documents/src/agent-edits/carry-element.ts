// The file's elements carried into the tab (docs/specs/027-repositories/native-files.md "A text document", both moved:
// Tables; Objects in a line): a table, a row, a paragraph or an object copied whole as the tab names things, its
// styles, lists and character styles through the format carrier, its pictures' media as the same image the tab holds
// (by its bytes, or the package part the base read them from), else the file's added. A footnote's mark and what the
// model keeps as it came are never copied.
import * as Y from 'yjs';
import { FOOTNOTE, KEPT_INLINE, MEDIA_MAP, PARAGRAPH } from '../live/live-names';
import { liveMediaOf } from '../live/live-read';
import { writeLiveMedia } from '../live/live-write';
import type { TextDocument } from '../model/text-document';
import { freeId, withoutOwnKept, type FormatCarrier } from './format-carrier';
import { mediaIdentity } from './merge-objects';

/** The attributes of a carried element that are never carried: what the file kept, its tag, and suggestions. */
const UNCARRIED = new Set(['kept', 'tag', 'insertion', 'deletion', 'formatChange']);

export type ElementCarrier = {
  /** The tab's media key for the file's: one holding the same image, else the file's entry added. */
  readonly mediaKey: (fileKey: string) => string | undefined;
  /** A copy of a file's element as the tab names things, not yet in a document. */
  readonly carryElement: (element: Y.XmlElement) => Y.XmlElement;
};

/** What a merge carries from the file: formatting, and whole elements. */
export type MergeCarrier = FormatCarrier & ElementCarrier;

export function elementCarrier(
  doc: Y.Doc,
  format: FormatCarrier,
  file: TextDocument,
  base: TextDocument | null,
): ElementCarrier {
  const media = doc.getMap<unknown>(MEDIA_MAP);
  const carried = new Map<string, string>();

  const mediaKey = (fileKey: string): string | undefined => {
    const known = carried.get(fileKey);
    if (known !== undefined) return known;
    const entry = file.media?.[fileKey];
    if (!entry) return undefined;
    const identity = mediaIdentity(entry);
    // The package parts the base read these bytes from: LiveDoc wrote its own picture there.
    const parts = new Set(
      Object.values(base?.media ?? {}).flatMap((m) =>
        mediaIdentity(m) === identity && m.part !== undefined ? [m.part] : [],
      ),
    );
    let key = [...media.keys()].find((k) => {
      const held = liveMediaOf(doc, k);
      return (
        held !== undefined &&
        (mediaIdentity(held) === identity || (held.part !== undefined && parts.has(held.part)))
      );
    });
    if (key === undefined) {
      key = freeId(fileKey, (k) => media.has(k));
      writeLiveMedia(media, [[key, entry]]);
    }
    carried.set(fileKey, key);
    return key;
  };

  const attributesOf = (element: Y.XmlElement): Record<string, unknown> => {
    if (element.nodeName === PARAGRAPH) return format.paragraphAttributes(element.getAttributes());
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(element.getAttributes())) {
      if (UNCARRIED.has(k)) continue;
      const value =
        k === 'media' && typeof v === 'string'
          ? mediaKey(v)
          : k === 'style' && typeof v === 'string'
            ? format.styleId(v)
            : withoutOwnKept(v);
      if (value !== undefined) out[k] = value;
    }
    return out;
  };

  const carryElement = (element: Y.XmlElement): Y.XmlElement => {
    const out = new Y.XmlElement(element.nodeName);
    for (const [k, v] of Object.entries(attributesOf(element))) out.setAttribute(k, v as string);
    const children = element.toArray().flatMap((child): (Y.XmlElement | Y.XmlText)[] => {
      if (child instanceof Y.XmlText) {
        const run = new Y.XmlText();
        run.applyDelta(
          (child.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[])
            .filter((op) => typeof op.insert === 'string')
            .map((op) => ({
              insert: op.insert,
              attributes: format.runAttributes(op.attributes ?? {}),
            })),
        );
        return [run];
      }
      if (
        !(child instanceof Y.XmlElement) ||
        child.nodeName === FOOTNOTE ||
        child.nodeName === KEPT_INLINE
      )
        return [];
      return [carryElement(child)];
    });
    if (children.length > 0) out.insert(0, children);
    return out;
  };

  return { mediaKey, carryElement };
}
