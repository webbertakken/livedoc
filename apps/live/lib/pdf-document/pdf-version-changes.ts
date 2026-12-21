// What a PDF's version changed, as Show changes draws it (docs/specs/035-pdf-documents/version-history.md "Show
// changes"; editing-text.md "Together"): each change in the colour of whoever wrote it, by the version's own record of
// who each Yjs client is and whose deletions it holds; what was deleted counted by its deleter; and the order the keys
// between changes go in: page by page, each page's own change first, then its marks top to bottom, then its text boxes
// and its fields in the file's order (default).
import { createContext } from 'react';
import type { PdfVersionReadDto } from '@livedoc/api-schema';
import {
  ObjectKey,
  ObjectName,
  type PageName,
  type PdfVersionChange,
  type PdfVersionWriter,
} from '@livedoc/pdf-documents';
import {
  UNRECORDED_EDITOR,
  VERSION_UNRECORDED_COLOUR,
  versionAuthorship,
} from '@/lib/text-document/text-document-version-authorship';
import { VERSION_SOMEONE } from '@/lib/office/office-version-list';

/** A change the keys go to: what it is, by kind and key, and its page's index in the version's page order. */
export type PdfVersionStop = { readonly key: string; readonly page: number };

/** What one person deleted in the version: not drawn, counted (default copy). */
export type PdfVersionDeletions = {
  readonly name: string;
  readonly colour: string;
  readonly marks: number;
  readonly pages: number;
};

/** The changes drawn, by kind, each its writer's colour; the deletions counted; and the change gone to. */
export type PdfVersionChangesShown = {
  readonly marks: ReadonlyMap<string, string>;
  /** Each mark drawn, its page and the top of its bounds in page space: where the keys find it. */
  readonly markPlaces: ReadonlyMap<string, { readonly page: PageName; readonly top: number }>;
  /** By the box's object key: its page and first fragment's or own name. */
  readonly boxes: ReadonlyMap<string, string>;
  readonly fields: ReadonlyMap<string, string>;
  readonly pages: ReadonlyMap<PageName, string>;
  readonly deleted: readonly PdfVersionDeletions[];
  /** The stop gone to with the keys; none before the first. */
  readonly current: string | null;
};

/** Drawn beside a version's pages, read by each page and thumbnail; none outside version history. */
export const PdfVersionChangesContext = createContext<PdfVersionChangesShown | null>(null);

/** Each stop's key: one per thing drawn. */
export const PdfVersionStopKey = {
  mark: (id: string) => `mark:${id}`,
  box: (key: string) => `box:${key}`,
  field: (name: string) => `field:${name}`,
  page: (name: PageName) => `page:${name}`,
} as const;

type Read = Pick<PdfVersionReadDto, 'clients' | 'deletedBy'>;

/** The changes as Show changes draws them, each in its writer's colour. */
export function pdfVersionChangesShown(
  changes: readonly PdfVersionChange[],
  read: Read,
): PdfVersionChangesShown {
  const authorship = versionAuthorship(read);
  const { getUserByClientId, getUserByDeletedId } = authorship.permanentUserData;
  const names = new Map<string, string>();
  for (const editor of Object.values(read.clients)) {
    if (editor.key && editor.name) names.set(editor.key, editor.name);
  }
  const userOf = (writer: PdfVersionWriter): string =>
    writer === null
      ? UNRECORDED_EDITOR
      : 'client' in writer
        ? getUserByClientId(writer.client)
        : getUserByDeletedId(writer.deleted);
  const colourOf = (user: string): string =>
    authorship.colorMapping.get(user)?.light ?? VERSION_UNRECORDED_COLOUR;

  const marks = new Map<string, string>();
  const markPlaces = new Map<string, { page: PageName; top: number }>();
  const boxes = new Map<string, string>();
  const fields = new Map<string, string>();
  const pages = new Map<PageName, string>();
  const deleted = new Map<string, { marks: number; pages: number }>();
  const count = (user: string, kind: 'marks' | 'pages') => {
    const was = deleted.get(user) ?? { marks: 0, pages: 0 };
    deleted.set(user, { ...was, [kind]: was[kind] + 1 });
  };
  for (const change of changes) {
    const user = userOf(change.writer);
    if (change.kind === 'mark') {
      if (change.deleted) count(user, 'marks');
      else {
        marks.set(change.id, colourOf(user));
        markPlaces.set(change.id, { page: change.page, top: change.top });
      }
    } else if (change.kind === 'page') {
      if (change.deleted) count(user, 'pages');
      else pages.set(change.page, colourOf(user));
    } else if (change.kind === 'text-box') {
      boxes.set(ObjectKey.of(change.page, change.box), colourOf(user));
    } else {
      fields.set(change.field, colourOf(user));
    }
  }
  return {
    marks,
    markPlaces,
    boxes,
    fields,
    pages,
    deleted: [...deleted].map(([user, counts]) => ({
      name: names.get(user) ?? VERSION_SOMEONE,
      colour: colourOf(user),
      ...counts,
    })),
    current: null,
  };
}

/** What the panel says of the deletions: one line a person (default copy). */
export function pdfVersionDeletionsLine({ name, marks, pages }: PdfVersionDeletions): string {
  const parts = [
    ...(marks > 0 ? [`${marks} ${marks === 1 ? 'mark' : 'marks'}`] : []),
    ...(pages > 0 ? [`${pages} ${pages === 1 ? 'page' : 'pages'}`] : []),
  ];
  return `${name} deleted ${parts.join(' and ')}`;
}

/** Whether Show changes has anything to draw. */
export const pdfVersionDrawsChanges = (shown: PdfVersionChangesShown): boolean =>
  shown.marks.size + shown.boxes.size + shown.fields.size + shown.pages.size > 0;

/** An object's rank on its page: a stored fragment by its index, an added box after every one, by its name. */
function objectRank(key: string): [number, string] {
  const named = ObjectKey.parse(key);
  const index = named ? ObjectName.parse(named.object) : null;
  return index ? [ObjectName.index(index), ''] : [Number.MAX_SAFE_INTEGER, named?.object ?? key];
}

/**
 * The stops in the order the keys go: page by page in the version's page order, each page's own change first, then its
 * marks top to bottom, its text boxes in the file's order, its fields by name. What stands on no page of the order (a
 * field whose page is not known) is left out.
 */
export function pdfVersionStops(
  shown: PdfVersionChangesShown,
  {
    order,
    fieldPages,
  }: {
    order: readonly PageName[];
    /** Each field's page index, as the file's pages hold them. */
    fieldPages: ReadonlyMap<string, number>;
  },
): PdfVersionStop[] {
  const at = new Map(order.map((name, index) => [name, index]));
  type Ranked = PdfVersionStop & { rank: [number, number, string] };
  const stops: Ranked[] = [];
  for (const page of shown.pages.keys()) {
    const index = at.get(page);
    if (index !== undefined)
      stops.push({ key: PdfVersionStopKey.page(page), page: index, rank: [0, 0, ''] });
  }
  for (const id of shown.marks.keys()) {
    const mark = shown.markPlaces.get(id);
    const index = mark ? at.get(mark.page) : undefined;
    if (mark && index !== undefined)
      stops.push({ key: PdfVersionStopKey.mark(id), page: index, rank: [1, -mark.top, id] });
  }
  for (const key of shown.boxes.keys()) {
    const index = at.get(ObjectKey.parse(key)?.page ?? ('' as PageName));
    const [object, name] = objectRank(key);
    if (index !== undefined)
      stops.push({ key: PdfVersionStopKey.box(key), page: index, rank: [2, object, name] });
  }
  for (const field of shown.fields.keys()) {
    const index = fieldPages.get(field);
    if (index !== undefined)
      stops.push({ key: PdfVersionStopKey.field(field), page: index, rank: [3, 0, field] });
  }
  const before = (a: Ranked, b: Ranked): number =>
    a.page - b.page ||
    a.rank[0] - b.rank[0] ||
    a.rank[1] - b.rank[1] ||
    (a.rank[2] < b.rank[2] ? -1 : a.rank[2] > b.rank[2] ? 1 : 0);
  return stops.sort(before).map(({ key, page }) => ({ key, page }));
}

/** The stop after or before `current`; the first or the last where none was gone to yet. Past either end it stays. */
export function pdfVersionStep(
  stops: readonly PdfVersionStop[],
  current: string | null,
  forward: boolean,
): { stop: PdfVersionStop; index: number } | null {
  if (stops.length === 0) return null;
  const was = current === null ? -1 : stops.findIndex((stop) => stop.key === current);
  const index =
    was < 0
      ? forward
        ? 0
        : stops.length - 1
      : Math.min(stops.length - 1, Math.max(0, was + (forward ? 1 : -1)));
  return { stop: stops[index]!, index };
}

/** What a screen reader hears on arriving (default copy). */
export const pdfVersionChangeSaid = (index: number, count: number, page: number): string =>
  `Change ${index + 1} of ${count}, page ${page + 1}`;
