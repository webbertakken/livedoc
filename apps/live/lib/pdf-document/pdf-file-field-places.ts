// The places of the file's own fields that building changes (docs/specs/035-pdf-documents/building-fields.md "A field
// of the file"): every page's fields as read, those built here set apart, each by its place's name `o:<n>`; a place
// the reader names none of is shown and never changed. Pure.
import type {
  BuiltField,
  BuiltFieldId,
  FileFieldPlaceId,
  PageField,
  PageInfo,
  PageName,
} from '@livedoc/pdf-documents';
import { isBuiltShown } from './pdf-field-naming';

/** A place of a file's field: the page it stands on, and the place as the file shown reads it. */
export type PdfFilePlace = { readonly page: PageName; readonly place: PageField };

const NONE: ReadonlyMap<FileFieldPlaceId, PdfFilePlace> = new Map();

/** The file's own fields' places by name, every page's as read; none until read. */
export function fileFieldPlaces(
  read: readonly (readonly PageField[])[] | null,
  pages: readonly Pick<PageInfo, 'name'>[],
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
): ReadonlyMap<FileFieldPlaceId, PdfFilePlace> {
  if (!read) return NONE;
  const all = [...built.values()];
  const places = new Map<FileFieldPlaceId, PdfFilePlace>();
  read.forEach((fields, at) => {
    const page = pages[at]?.name;
    if (!page) return;
    const here = all.filter((field) => field.page === page);
    for (const place of fields)
      if (place.id && !isBuiltShown(place, here)) places.set(place.id, { page, place });
  });
  return places;
}

/** The other places of the field `id` stands for: those of its full name. */
export const placesOfField = (
  id: FileFieldPlaceId,
  places: ReadonlyMap<FileFieldPlaceId, PdfFilePlace>,
): readonly FileFieldPlaceId[] => {
  const name = places.get(id)?.place.name;
  return [...places].flatMap(([other, { place }]) =>
    other !== id && place.name === name ? [other] : [],
  );
};
