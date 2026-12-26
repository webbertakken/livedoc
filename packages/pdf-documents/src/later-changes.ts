// The changes after a signature (docs/specs/035-pdf-documents/signing.md "The signatures panel"): its signed version
// and the stored file, each read, compared. A mark of the file's own is the same by its name in the file; a field by
// its name, a signature field aside; pages by their count, and each page's name, size and turn. What the file's own
// objects say changed (engine/later-objects.ts) is joined to it: a comparison of what is seen alone misses what no
// reader lists. Pure.
import type { FileMark, PageInfo } from './engine-contract';
import type { PageField } from './file-field';

/** A page as read for the comparison: its name, size and turn, its own marks and its fields. */
export type PageReadingForChanges = Pick<PageInfo, 'name' | 'width' | 'height' | 'rotation'> & {
  readonly marks: readonly FileMark[];
  readonly fields: readonly PageField[];
};

/** A file as read for the comparison: its pages, and how many signatures it holds. */
export type FileReading = {
  readonly pages: readonly PageReadingForChanges[];
  readonly signatures: number;
};

/**
 * What changed by the file's own objects (engine/later-objects.ts): each kind the panel lists, and whether anything
 * else did.
 */
export type ObjectChanges = {
  readonly marksAdded: readonly MarkListed[];
  readonly marksChanged: readonly MarkListed[];
  readonly marksRemoved: readonly MarkListed[];
  /** The full name of each field whose value or look changed. */
  readonly fields: readonly string[];
  readonly signatures: number;
  /** The pages whose own drawing changed, from 1. */
  readonly drawn: readonly number[];
  readonly pages: boolean;
  readonly verification: boolean;
  readonly other: boolean;
};

/** A mark by its name, and the page it is on, from 1. */
export type MarkListed = { readonly id: string; readonly page: number };

/** What the objects say where they can't be read: another change, whatever else is found. */
export const OBJECTS_UNREAD: ObjectChanges = {
  marksAdded: [],
  marksChanged: [],
  marksRemoved: [],
  fields: [],
  signatures: 0,
  drawn: [],
  pages: false,
  verification: false,
  other: true,
};

/** What changed after a signature; a mark's page numbers from 1, one per mark. */
export type LaterChanges = {
  readonly marksAdded: readonly number[];
  readonly marksChanged: readonly number[];
  readonly marksRemoved: readonly number[];
  readonly fieldsFilled: number;
  readonly signatures: number;
  readonly pages: boolean;
  /** The pages whose own drawing changed: their words, pictures, fonts and forms. */
  readonly drawn: readonly number[];
  /** Whether verification information was added. */
  readonly verification: boolean;
  /** Whether anything else changed, or could not be read. */
  readonly other: boolean;
};

/** What makes a mark the same mark, unchanged. */
const markLook = (mark: FileMark): string =>
  JSON.stringify([
    mark.subtype,
    mark.rect,
    mark.colour,
    mark.opacity,
    mark.words,
    mark.state,
    mark.modified,
  ]);

/** Each mark by its name, with the page it is on, from 1. */
const marksOf = (file: FileReading): Map<string, { page: number; look: string }> => {
  const out = new Map<string, { page: number; look: string }>();
  file.pages.forEach((page, at) => {
    for (const mark of page.marks) out.set(mark.id, { page: at + 1, look: markLook(mark) });
  });
  return out;
};

/** Each field's value by its name, a signature field aside; the first page's widget speaks for its field. */
const fieldsOf = (file: FileReading): Map<string, string> => {
  const out = new Map<string, string>();
  for (const page of file.pages)
    for (const field of page.fields)
      if (field.type !== 'signature' && !out.has(field.name))
        out.set(field.name, JSON.stringify([field.value, field.on]));
  return out;
};

const pagesDiffer = (earlier: FileReading, now: FileReading): boolean =>
  earlier.pages.length !== now.pages.length ||
  earlier.pages.some((page, at) => {
    const later = now.pages[at]!;
    return (
      page.name !== later.name ||
      page.width !== later.width ||
      page.height !== later.height ||
      page.rotation !== later.rotation
    );
  });

const byNumber = (a: number, b: number) => a - b;

export const LaterChanges = {
  /**
   * What changed from the signed version (`earlier`) to the stored file (`now`): what a person sees of both, and what
   * the `objects` of the saves between them say, so nothing one of the two finds goes unsaid.
   */
  of: (earlier: FileReading, now: FileReading, objects: ObjectChanges): LaterChanges => {
    const before = marksOf(earlier);
    const after = marksOf(now);
    const added = new Map<string, number>();
    const changed = new Map<string, number>();
    const removed = new Map<string, number>();
    for (const [id, mark] of after) {
      const was = before.get(id);
      if (!was) added.set(id, mark.page);
      else if (was.look !== mark.look) changed.set(id, mark.page);
    }
    for (const [id, mark] of before) if (!after.has(id)) removed.set(id, mark.page);
    for (const [into, listed] of [
      [added, objects.marksAdded],
      [removed, objects.marksRemoved],
      [changed, objects.marksChanged],
    ] as const)
      for (const { id, page } of listed)
        if (![added, changed, removed].some((found) => found.has(id))) into.set(id, page);
    const filled = new Set(objects.fields);
    const fieldsBefore = fieldsOf(earlier);
    for (const [name, value] of fieldsOf(now))
      if (
        fieldsBefore.has(name)
          ? fieldsBefore.get(name) !== value
          : value !== JSON.stringify(['', null])
      )
        filled.add(name);
    return {
      marksAdded: [...added.values()].sort(byNumber),
      marksChanged: [...changed.values()].sort(byNumber),
      marksRemoved: [...removed.values()].sort(byNumber),
      fieldsFilled: filled.size,
      signatures: Math.max(0, now.signatures - earlier.signatures, objects.signatures),
      pages: objects.pages || pagesDiffer(earlier, now),
      drawn: [...objects.drawn].sort(byNumber),
      verification: objects.verification,
      other: objects.other,
    };
  },
  /** Whether verification information was added and nothing else: it changes nothing a person sees or signed. */
  verifiesOnly: (changes: LaterChanges): boolean =>
    changes.verification && LaterChanges.isEmpty({ ...changes, verification: false }),
  /** Whether nothing the comparison lists changed. */
  isEmpty: (changes: LaterChanges): boolean =>
    changes.marksAdded.length === 0 &&
    changes.marksChanged.length === 0 &&
    changes.marksRemoved.length === 0 &&
    changes.fieldsFilled === 0 &&
    changes.signatures === 0 &&
    !changes.pages &&
    changes.drawn.length === 0 &&
    !changes.verification &&
    !changes.other,
} as const;
