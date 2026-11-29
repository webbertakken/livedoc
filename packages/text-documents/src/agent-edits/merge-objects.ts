// Objects in a line merged (docs/specs/027-repositories/native-files.md "A text document", both moved: Objects in a
// line): a picture, an equation, a field or a bookmark the base, the tab and the file all still hold merges one property
// at a time, as formatting does; a picture's image by what it holds, never by the key a file gave it. Pure but for the
// tab's paragraph it writes.
import * as Y from 'yjs';
import { stableKey } from '../compare/compare-tokens';
import { FOOTNOTE, KEPT_INLINE } from '../live/live-names';
import type { DocumentMedia, PictureMedia } from '../model/pictures';
import type { MergeCarrier } from './carry-element';
import { valueWords } from './formatting-words';
import { mergeProperty } from './merge-property';
import { normalAttributes, type SideNames } from './merge-normal';

/** An object's attributes that are never merged: what the file kept, its tag, and suggestions. */
const UNMERGED = new Set(['kept', 'tag', 'insertion', 'deletion']);

/** The objects a merge writes: every element in a line but a footnote's mark and what the model keeps as it came. */
export const isWritableObject = (node: unknown): node is Y.XmlElement =>
  node instanceof Y.XmlElement && node.nodeName !== FOOTNOTE && node.nodeName !== KEPT_INLINE;

/** FNV-1a of bytes, as eight hex digits: enough to tell two pictures' images apart. */
function fnv1a(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

/** What a picture's media holds: its bytes, or the gallery image it is; none when there is no entry. */
export function mediaIdentity(entry: PictureMedia | undefined): string {
  if (!entry) return 'none';
  return entry.bytes instanceof Uint8Array
    ? `bytes:${entry.bytes.length}:${fnv1a(entry.bytes)}`
    : `image:${entry.image}`;
}

/** Each side's media: the base's and the file's as read, the tab's as it stands. */
export type MergeMedia = {
  readonly base: DocumentMedia;
  readonly ours: (key: string) => PictureMedia | undefined;
  readonly file: DocumentMedia;
};

/** An object of one side, with what its ids mean. */
export type SideObject = { readonly element: Y.XmlElement; readonly names: SideNames };

type ObjectTriple = {
  readonly base: SideObject;
  readonly ours: SideObject;
  readonly file: SideObject;
};

const mediaKeyOf = (element: Y.XmlElement): string | undefined => {
  const key = element.getAttribute('media') as unknown;
  return typeof key === 'string' ? key : undefined;
};

/**
 * Each side's object by attribute, as it means: a picture's media by its identity (the tab's is the base's when both
 * name one package part, as LiveDoc writes the part it read; else its bytes, when it holds them), the rest as
 * formatting is read.
 */
function meaningsOf(
  t: ObjectTriple,
  media: MergeMedia,
): [Map<string, string>, Map<string, string>, Map<string, string>] {
  const read = (o: SideObject, mediaOf: (key: string) => string) => {
    const attributes = Object.fromEntries(
      Object.entries(o.element.getAttributes()).filter(([k]) => !UNMERGED.has(k) && k !== 'media'),
    );
    const out = new Map(
      Object.entries(normalAttributes(attributes, o.names)).map(([k, v]) => [k, stableKey(v)]),
    );
    const key = mediaKeyOf(o.element);
    if (key !== undefined) out.set('media', mediaOf(key));
    return out;
  };
  const baseKey = mediaKeyOf(t.base.element);
  const baseEntry = baseKey === undefined ? undefined : media.base[baseKey];
  return [
    read(t.base, (k) => mediaIdentity(media.base[k])),
    read(t.ours, (k) => {
      const entry = media.ours(k);
      // The tab's gallery image is the base's picture when both name one package part; bytes it holds tell themselves.
      if (entry?.part !== undefined && entry.part === baseEntry?.part)
        return mediaIdentity(baseEntry);
      return entry?.bytes instanceof Uint8Array ? mediaIdentity(entry) : `live:${k}`;
    }),
    read(t.file, (k) => mediaIdentity(media.file[k])),
  ];
}

/** Whether the tab's object means otherwise than the base's: LiveDoc changed it. */
export function objectChanged(base: SideObject, ours: SideObject, media: MergeMedia): boolean {
  if (base.element.nodeName !== ours.element.nodeName) return true;
  const [b, o] = meaningsOf({ base, ours, file: base }, media);
  return stableKey(Object.fromEntries(b)) !== stableKey(Object.fromEntries(o));
}

/** An object's name in a note: a picture, an equation, a field, a bookmark. */
const objectName = (element: Y.XmlElement) => element.nodeName.replace(/_/g, ' ');

/** One object both still hold merged, attribute by attribute, into the tab's. */
export function mergeObject(
  t: ObjectTriple,
  media: MergeMedia,
  carrier: MergeCarrier,
): { changed: boolean; conflicts: string[] } {
  const [base, ours, file] = meaningsOf(t, media);
  const none = '\u0000none';
  let changed = false;
  const conflicts: string[] = [];
  for (const key of new Set([...base.keys(), ...ours.keys(), ...file.keys()])) {
    const merged = mergeProperty(
      base.get(key) ?? none,
      ours.get(key) ?? none,
      file.get(key) ?? none,
    );
    const raw = t.file.element.getAttribute(key) as unknown;
    if (merged === 'conflict')
      conflicts.push(
        key === 'media'
          ? `${objectName(t.file.element)} image`
          : `${objectName(t.file.element)} ${key} ${valueWords(file.has(key) ? normalAttributes({ [key]: raw }, t.file.names)[key] : undefined)}`,
      );
    if (merged !== 'take') continue;
    changed = true;
    const value =
      raw === undefined
        ? undefined
        : key === 'media'
          ? carrier.mediaKey(raw as string)
          : key === 'style'
            ? carrier.styleId(raw as string)
            : raw;
    if (value === undefined) t.ours.element.removeAttribute(key);
    else t.ours.element.setAttribute(key, value as string);
  }
  return { changed, conflicts };
}
