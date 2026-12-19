'use client';

// Inserting pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Moving and duplicating"):
// Insert a blank page and Insert from the clipboard, each asking where, after the page in view chosen first, the
// clipboard's refusals said under the places; on a signed file Editing's question first (signing.md "Changes after a
// signature"); and a polite status saying what was inserted.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfClipboardPagesCopy } from '@/lib/pdf-document/pdf-clipboard-pages';
import type { BlankPagePlace } from '@/lib/pdf-document/pdf-page-insert';
import type { PdfInsertFromClipboard } from '@/lib/pdf-document/usePdfInsertFromClipboard';
import { PdfPageInsertsCopy, type PdfPageInserts } from '@/lib/pdf-document/usePdfPageInserts';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const PLACES: readonly BlankPagePlace[] = ['after', 'before', 'start', 'end'];

export function PdfPageInsertDialogs({
  inserts,
  fromClipboard,
}: {
  inserts: PdfPageInserts;
  fromClipboard?: PdfInsertFromClipboard;
}) {
  return (
    <>
      {inserts.askingBlank ? (
        <WhereDialog
          title={PdfPageInsertsCopy.blankTitle}
          page={inserts.askingBlank.page}
          onInsert={inserts.insertBlank}
          onCancel={inserts.cancel}
          data={{ 'data-pdf-blank-page-where': '' }}
        />
      ) : null}
      {fromClipboard?.asking ? (
        <WhereDialog
          title={PdfClipboardPagesCopy.title}
          page={fromClipboard.asking.page}
          busy={fromClipboard.busy}
          problem={fromClipboard.problem}
          onInsert={(where) => void fromClipboard.insert(where)}
          onCancel={fromClipboard.cancel}
          data={{ 'data-pdf-clipboard-where': '' }}
        />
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

/** Asks where pages go beside the page at `page`, after it chosen first; `problem` said under the places. */
function WhereDialog({
  title,
  page,
  busy = false,
  problem = null,
  onInsert,
  onCancel,
  data,
}: {
  title: string;
  page: number;
  busy?: boolean;
  problem?: string | null;
  onInsert: (where: BlankPagePlace) => void;
  onCancel: () => void;
  data: Readonly<Record<`data-${string}`, string>>;
}) {
  const name = useId();
  const [where, setWhere] = useState<BlankPagePlace>('after');
  const labels = PdfPageInsertsCopy.places(page);
  return (
    <OfficeDialog
      open
      onClose={onCancel}
      title={title}
      primary={{
        label: busy ? PdfClipboardPagesCopy.busy : PdfPageInsertsCopy.action,
        onPress: () => onInsert(where),
        disabled: busy,
      }}
    >
      <fieldset className="grid gap-1" {...data}>
        <legend className="mb-1 text-body">{PdfPageInsertsCopy.where}</legend>
        {PLACES.map((place) => (
          <label key={place} className={PAGES_OPTION}>
            <input
              type="radio"
              name={name}
              value={place}
              className={PAGES_RADIO}
              checked={where === place}
              disabled={busy}
              onChange={() => setWhere(place)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                if (!busy) onInsert(where);
              }}
            />
            {labels[place]}
          </label>
        ))}
      </fieldset>
      {problem ? (
        <p role="alert" className="mt-2 text-body text-(--office-error)">
          {problem}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
