// The changes after a signature (docs/specs/035-pdf-documents/signing.md "The signatures panel"): its signed version
// and the stored file, each read, compared. A mark of the file's own is the same by its name in the file; a field by
// its name, a signature field aside; pages by their count, and each page's name, size and turn. Pure.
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

/** What changed after a signature; a mark's page numbers from 1, one per mark. */
export type LaterChanges = {
  readonly marksAdded: readonly number[];
  readonly marksChanged: readonly number[];
  readonly marksRemoved: readonly number[];
  readonly fieldsFilled: number;
  readonly signatures: number;
  readonly pages: boolean;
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

export const LaterChanges = {
  /** What changed from the signed version (`earlier`) to the stored file (`now`). */
  of: (earlier: FileReading, now: FileReading): LaterChanges => {
    const before = marksOf(earlier);
    const after = marksOf(now);
    const marksAdded: number[] = [];
    const marksChanged: number[] = [];
    const marksRemoved: number[] = [];
    for (const [id, mark] of after) {
      const was = before.get(id);
      if (!was) marksAdded.push(mark.page);
      else if (was.look !== mark.look) marksChanged.push(mark.page);
    }
    for (const [id, mark] of before) if (!after.has(id)) marksRemoved.push(mark.page);
    const fieldsBefore = fieldsOf(earlier);
    let fieldsFilled = 0;
    for (const [name, value] of fieldsOf(now))
      if (
        fieldsBefore.has(name)
          ? fieldsBefore.get(name) !== value
          : value !== JSON.stringify(['', null])
      )
        fieldsFilled += 1;
    return {
      marksAdded: marksAdded.sort((a, b) => a - b),
      marksChanged: marksChanged.sort((a, b) => a - b),
      marksRemoved: marksRemoved.sort((a, b) => a - b),
      fieldsFilled,
      signatures: Math.max(0, now.signatures - earlier.signatures),
      pages: pagesDiffer(earlier, now),
    };
  },
  /** Whether nothing the comparison lists changed. */
  isEmpty: (changes: LaterChanges): boolean =>
    changes.marksAdded.length === 0 &&
    changes.marksChanged.length === 0 &&
    changes.marksRemoved.length === 0 &&
    changes.fieldsFilled === 0 &&
    changes.signatures === 0 &&
    !changes.pages,
} as const;
