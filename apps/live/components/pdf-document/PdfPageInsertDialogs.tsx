'use client';

// Inserting pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Moving and duplicating"):
// Insert a blank page, asking where, after the page in view chosen first; on a signed file Editing's question first
// (signing.md "Changes after a signature"); and a polite status saying what was inserted.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { BlankPagePlace } from '@/lib/pdf-document/pdf-page-insert';
import { PdfPageInsertsCopy, type PdfPageInserts } from '@/lib/pdf-document/usePdfPageInserts';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const PLACES: readonly BlankPagePlace[] = ['after', 'before', 'start', 'end'];

export function PdfPageInsertDialogs({ inserts }: { inserts: PdfPageInserts }) {
  return (
    <>
      {inserts.askingBlank ? (
        <BlankPageDialog inserts={inserts} page={inserts.askingBlank.page} />
      ) : null}
      <PdfEditAnywayDialog
        sentence={inserts.invalidating}
        onEditAnyway={inserts.editAnyway}
        onCancel={inserts.cancel}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-inserted-said="">
        {inserts.said}
      </p>
    </>
  );
}

function BlankPageDialog({ inserts, page }: { inserts: PdfPageInserts; page: number }) {
  const name = useId();
  const [where, setWhere] = useState<BlankPagePlace>('after');
  const labels = PdfPageInsertsCopy.places(page);
  return (
    <OfficeDialog
      open
      onClose={inserts.cancel}
      title={PdfPageInsertsCopy.blankTitle}
      primary={{ label: PdfPageInsertsCopy.action, onPress: () => inserts.insertBlank(where) }}
    >
      <fieldset className="grid gap-1" data-pdf-blank-page-where="">
        <legend className="mb-1 text-body">{PdfPageInsertsCopy.where}</legend>
        {PLACES.map((place) => (
          <label key={place} className={PAGES_OPTION}>
            <input
              type="radio"
              name={name}
              value={place}
              className={PAGES_RADIO}
              checked={where === place}
              onChange={() => setWhere(place)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                inserts.insertBlank(where);
              }}
            />
            {labels[place]}
          </label>
        ))}
      </fieldset>
    </OfficeDialog>
  );
}
