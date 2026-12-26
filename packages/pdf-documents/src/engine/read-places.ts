// The file's named places (docs/specs/035-pdf-documents/objects.md "Named places"): the catalogue's `Names` `Dests`
// tree, then its older `Dests`, as the reader lists them, each name once, the tree's first; and where a destination
// lies. The reader answers a destination named by a link or a bookmark with the very object the place names, so a
// destination is known to name a place by that object: the walk is kept for the open file.
import type { LinkTarget } from '../link-target';
import { PDF_PLACES_MAX } from '../limits';
import { PlaceId, type FilePlace, type PlacesRead } from '../named-place';
import { PageName } from '../page-name';
import type { ReaderFile } from './reader-file';

/** The file's places as read, and the name of the place each destination object is. */
export type PlacesWalked = PlacesRead & { readonly names: ReadonlyMap<number, string> };

const NONE: PlacesWalked = { places: [], cut: false, skipped: 0, names: new Map() };

/** A destination's page and its point in page space where it names one; null where its page is not in the file. */
export function locationOf(
  file: ReaderFile,
  destination: number,
  /** How many of the file's pages may be led to: those shown, or the deleted ones hidden after them too. */
  among = file.count,
): { page: PageName; x: number | null; y: number | null } | null {
  const { p } = file;
  const index = p.FPDFDest_GetDestPageIndex(file.doc, destination);
  if (index < 0 || index >= among) return null;
  // Three flags (whether x, y and zoom are named), then the three numbers.
  const out = file.alloc(24);
  const located = p.FPDFDest_GetLocationInPage(
    destination,
    out,
    out + 4,
    out + 8,
    out + 12,
    out + 16,
    out + 20,
  );
  const named = (flag: number, value: number): number | null => {
    const read = file.runtime.getValue(value, 'float');
    return located && file.runtime.getValue(flag, 'i32') !== 0 && Number.isFinite(read)
      ? file.held(read)
      : null;
  };
  const location = {
    page: file.pageName(index),
    x: named(out, out + 12),
    y: named(out + 4, out + 16),
  };
  file.free(out);
  return location;
}

/** The name and destination object of the reader's `at`-th named place; null where it names no destination. */
function entryAt(
  file: ReaderFile,
  at: number,
  size: number,
): { name: string; destination: number } | null {
  const { p } = file;
  // The name's length in bytes, its terminator too, then the name itself, UTF-16.
  file.runtime.HEAPU8.fill(0, size, size + 4);
  const destination = p.FPDF_GetNamedDest(file.doc, at, 0, size);
  const length = file.runtime.getValue(size, 'i32');
  if (!destination || length <= 2) return null;
  const buffer = file.alloc(length);
  p.FPDF_GetNamedDest(file.doc, at, buffer, size);
  const name = file.runtime.UTF16ToString(buffer);
  file.free(buffer);
  return { name, destination };
}

/**
 * Walks the named places, at most `most`, visiting at most twice that many entries: a name read before, too long to
 * hold, or naming no destination on a page of the file is skipped and counted.
 */
function walk(file: ReaderFile, most: number): PlacesWalked {
  const { p } = file;
  if (!file.doc) return NONE;
  const count = p.FPDF_CountNamedDests(file.doc);
  const places: FilePlace[] = [];
  const names = new Map<number, string>();
  const seen = new Set<string>();
  let skipped = 0;
  let cut = false;
  const size = file.alloc(4);
  for (let at = 0; at < count; at += 1) {
    // One more place than the most, or entries past twice the most, and the list is cut.
    if (at >= 2 * most) {
      cut = true;
      break;
    }
    const entry = entryAt(file, at, size);
    const location = entry ? locationOf(file, entry.destination) : null;
    if (
      !entry ||
      !location ||
      seen.has(entry.name) ||
      PlaceId.parse(PlaceId.ofFile(entry.name)) === null
    ) {
      skipped += 1;
      continue;
    }
    if (places.length >= most) {
      cut = true;
      break;
    }
    seen.add(entry.name);
    places.push({ name: entry.name, ...location });
    if (!names.has(entry.destination)) names.set(entry.destination, entry.name);
  }
  file.free(size);
  if (cut) file.clamped('list');
  return { places, cut, skipped, names };
}

/** The file's named places, at most `most`; walked once for the open file at the limit, again for another most. */
export function readPlaces(file: ReaderFile, most = PDF_PLACES_MAX): PlacesWalked {
  if (most !== PDF_PLACES_MAX) return walk(file, most);
  file.places ??= walk(file, most);
  return file.places;
}

/**
 * Where a destination of a link or a bookmark leads: its page and point, and the place it names where it is the
 * very destination of one; null where its page is not in the file.
 */
export function placeOf(file: ReaderFile, destination: number, among?: number): LinkTarget | null {
  const location = locationOf(file, destination, among);
  if (!location) return null;
  const name = readPlaces(file).names.get(destination);
  return name === undefined
    ? { kind: 'place', ...location }
    : { kind: 'place', ...location, place: PlaceId.ofFile(name) };
}
