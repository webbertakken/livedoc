'use client';

// The left panel's Outline (docs/specs/035-pdf-documents/reading-surface.md "Outline"; objects.md "Named places"): two
// tabs, the shell's, Bookmarks (the file's outline) chosen first and Places (its named places).
import { useId, useState } from 'react';
import { NamedPlace, type LinkTarget, type PageInfo, type PdfEngine } from '@livedoc/pdf-documents';
import { OfficeDialogTabs, officeTabPanel } from '@/components/office/OfficeDialogTabs';
import type { PdfPlaceEditing } from '@/lib/pdf-document/usePdfPlaceEditing';
import type { PdfPlaces } from '@/lib/pdf-document/usePdfPlaces';
import { PdfBookmarksList, type PdfBookmarkChanging } from './PdfBookmarksList';
import type * as Y from 'yjs';
import { PdfPlacesList } from './PdfPlacesList';

type OutlineTab = 'bookmarks' | 'places';

const TABS = [
  ['bookmarks', 'Bookmarks'],
  ['places', 'Places'],
] as const;

export function PdfOutlinePanel({
  engine,
  pages,
  page,
  places,
  placeEditing,
  liveChanges = null,
  bookmarkChanging = null,
  onFollow,
}: {
  engine: Pick<PdfEngine, 'outline'>;
  pages: readonly PageInfo[];
  /** The page in view, by its index. */
  page: number;
  places: PdfPlaces;
  placeEditing: PdfPlaceEditing | null;
  /** The live changes: bookmarks changed here, shown over the file's. */
  liveChanges?: Y.Doc | null;
  /** Changing bookmarks, in Editing for a session that may; null elsewhere. */
  bookmarkChanging?: PdfBookmarkChanging | null;
  /** A bookmark or a place pressed: where it leads. */
  onFollow: (target: LinkTarget | null) => void;
}) {
  const id = useId();
  const [tab, setTab] = useState<OutlineTab>('bookmarks');
  return (
    <>
      <OfficeDialogTabs id={id} label="Outline" tabs={TABS} value={tab} onChange={setTab} />
      <div {...officeTabPanel(id, tab)}>
        {tab === 'bookmarks' ? (
          <PdfBookmarksList
            engine={engine}
            pages={pages}
            page={page}
            places={places.listed}
            doc={liveChanges}
            changing={bookmarkChanging}
            onFollow={onFollow}
          />
        ) : (
          <PdfPlacesList
            places={places}
            pages={pages}
            editing={placeEditing}
            onGo={(place) => onFollow(NamedPlace.target(place.id, places.listed))}
          />
        )}
      </div>
    </>
  );
}
