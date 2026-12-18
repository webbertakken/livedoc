// A named place (docs/specs/035-pdf-documents/objects.md "Named places"; live-editing-and-storage.md "The layout": A
// named place): a spot in the document under a name, which a link, a bookmark or a reader's `#nameddest=` goes to.
// The file's own places are named by their name in the file (`f:<name>`), one added in Editing by a fresh id
// (`n:<id>`). Their live entries, read as they arrive from other people's browsers; the places listed, from the
// file's as read and the live changes; a name checked; and where a link to one goes. Pure.
import { PDF_MAX_COORDINATE, PDF_PLACE_NAME_MAX } from './limits';
import type { LinkTarget } from './link-target';
import { PageName } from './page-name';

export type PlaceId = `n:${string}` | `f:${string}`;

/** A named place of the file as the reader reads it: its name, its page, and its point where the file names one. */
export type FilePlace = {
  readonly name: string;
  readonly page: PageName;
  readonly x: number | null;
  readonly y: number | null;
};

/** The file's named places as read (objects.md "Named places"): at most PDF_PLACES_MAX, and those left out. */
export type PlacesRead = {
  readonly places: readonly FilePlace[];
  /** Whether the file holds more places than were read. */
  readonly cut: boolean;
  /** Entries not read as a place: a destination no reader reaches, on no page of the file, or a name read before. */
  readonly skipped: number;
};

/** A place's live entry: one added, or a place of the file renamed. */
export type PlaceEntry =
  | {
      readonly kind: 'added';
      readonly name: string;
      readonly page: PageName;
      readonly at: readonly [number, number] | null;
    }
  | { readonly kind: 'renamed'; readonly name: string };

/** A place as listed: its id, its name, its page, and its point in page space where it names one. */
export type NamedPlace = {
  readonly id: PlaceId;
  readonly name: string;
  readonly page: PageName;
  readonly at: readonly [number, number] | null;
};

/** Why a name is refused (objects.md "Errors"). */
export type PlaceNameRefusal = 'empty' | 'long' | 'taken';

const FRESH = /^n:[A-Za-z0-9_-]{1,64}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

/** A name as held: trimmed of nothing, never empty or only spaces, at most PDF_PLACE_NAME_MAX characters. */
const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= PDF_PLACE_NAME_MAX;

const hasOnly = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key));

export const PlaceId = {
  /** The id of the file's place of that name. */
  ofFile: (name: string): PlaceId => `f:${name}`,
  /** A fresh id for a place added now. */
  fresh: (): PlaceId => `n:${crypto.randomUUID()}`,
  parse: (value: unknown): PlaceId | null => {
    if (typeof value !== 'string') return null;
    if (FRESH.test(value)) return value as PlaceId;
    return value.startsWith('f:') && isName(value.slice(2)) ? (value as PlaceId) : null;
  },
  isFile: (id: PlaceId): boolean => id.startsWith('f:'),
  /** The name in the file of the file's place; null for one added. */
  fileName: (id: PlaceId): string | null => (id.startsWith('f:') ? id.slice(2) : null),
} as const;

const PROBLEMS: Readonly<Record<PlaceNameRefusal, string>> = {
  empty: 'Give the place a name.',
  long: `Use a shorter name (${PDF_PLACE_NAME_MAX} characters at most).`,
  taken: 'Another place has this name.',
};

const byName = (a: string, b: string): number => a.localeCompare(b);

export const NamedPlace = {
  /** A place's live entry under its id; null where it is malformed, or past its limits. */
  parse: (id: unknown, value: unknown): PlaceEntry | null => {
    const placeId = PlaceId.parse(id);
    if (!placeId || !isRecord(value) || !isName(value.name)) return null;
    if (PlaceId.isFile(placeId))
      return hasOnly(value, ['name']) ? { kind: 'renamed', name: value.name } : null;
    if (!hasOnly(value, ['name', 'page', 'at'])) return null;
    const page = PageName.parse(value.page);
    const { at } = value;
    if (!page || at === undefined) return null;
    if (at === null) return { kind: 'added', name: value.name, page, at: null };
    if (!Array.isArray(at) || at.length !== 2 || !at.every(coordinate)) return null;
    return { kind: 'added', name: value.name, page, at: [at[0] as number, at[1] as number] };
  },

  /**
   * The places listed (objects.md "Named places": The Places tab): the file's, a renamed one under its new name, a
   * deleted one left out, then those added; none on a page not in `pages`. By page in the document's order, then by
   * name as the reader compares text, then by id.
   */
  list: (
    file: readonly FilePlace[],
    entries: ReadonlyMap<PlaceId, PlaceEntry>,
    removed: ReadonlySet<string>,
    pages: readonly PageName[],
  ): NamedPlace[] => {
    const order = new Map(pages.map((page, at) => [page, at]));
    const listed: NamedPlace[] = [];
    for (const place of file) {
      const id = PlaceId.ofFile(place.name);
      if (removed.has(id)) continue;
      const entry = entries.get(id);
      const at: NamedPlace['at'] = place.x === null || place.y === null ? null : [place.x, place.y];
      listed.push({
        id,
        name: entry?.kind === 'renamed' ? entry.name : place.name,
        page: place.page,
        at,
      });
    }
    for (const [id, entry] of entries)
      if (entry.kind === 'added' && !removed.has(id))
        listed.push({ id, name: entry.name, page: entry.page, at: entry.at });
    return listed
      .filter((place) => order.has(place.page))
      .sort(
        (a, b) =>
          order.get(a.page)! - order.get(b.page)! ||
          byName(a.name, b.name) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
  },

  /** The listed place of an id; null where none is listed. */
  find: (listed: readonly NamedPlace[], id: PlaceId): NamedPlace | null =>
    listed.find((place) => place.id === id) ?? null,

  /**
   * A name typed for a place (`id`, null for a new one), trimmed; refused where empty, too long, or another listed
   * place's already (objects.md "Named places": Rename).
   */
  named: (
    typed: string,
    listed: readonly NamedPlace[],
    id: PlaceId | null,
  ):
    | { readonly ok: true; readonly name: string }
    | { readonly ok: false; readonly reason: PlaceNameRefusal } => {
    const name = typed.trim();
    if (name === '') return { ok: false, reason: 'empty' };
    if (name.length > PDF_PLACE_NAME_MAX) return { ok: false, reason: 'long' };
    if (listed.some((place) => place.id !== id && place.name === name))
      return { ok: false, reason: 'taken' };
    return { ok: true, name };
  },

  /** What a refused name shows under its field (objects.md "Errors"). */
  problem: (reason: PlaceNameRefusal): string => PROBLEMS[reason],

  /** A new place's name (objects.md "Named places": Add place): "Place <n>", the lowest n no listed place has. */
  freshName: (listed: readonly NamedPlace[]): string => {
    const taken = new Set(listed.map((place) => place.name));
    let n = 1;
    while (taken.has(`Place ${n}`)) n += 1;
    return `Place ${n}`;
  },

  /** Where a link to the place of `id` goes: its page and point, or nowhere where it is no longer listed. */
  target: (id: PlaceId, listed: readonly NamedPlace[]): LinkTarget => {
    const place = NamedPlace.find(listed, id);
    return place
      ? {
          kind: 'place',
          page: place.page,
          x: place.at?.[0] ?? null,
          y: place.at?.[1] ?? null,
          place: id,
        }
      : { kind: 'place-deleted' };
  },

  /**
   * Where a link or a bookmark of the file goes as the places stand now: one naming a place goes where the place
   * listed is, or nowhere where it was deleted; any other target as it is.
   */
  resolve: <T extends LinkTarget | null>(
    target: T,
    listed: readonly NamedPlace[],
  ): T | LinkTarget =>
    target?.kind === 'place' && target.place ? NamedPlace.target(target.place, listed) : target,
} as const;
