'use client';

// Headers and footers' dialogs (docs/specs/035-pdf-documents/document-tools.md "The dialog"): Editing's question on a
// signed file first; which set to update or remove where there are several, each named by its first words, Remove
// also offering All; and the set's fields beside the preview of the page in view, Add or Update dimmed while every box
// is empty, a problem with the fields said under them. Another program's are one more choice, "Added by another
// program"; Update on them opens empty fields whose set replaces theirs ("Another program's headers and footers").
// What was done is said politely.
import { useId, useState } from 'react';
import {
  HEADER_FOOTER_OTHERS,
  HeaderFooter,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfHeaderFooterCopy, PdfHeaderFooterForm } from '@/lib/pdf-document/pdf-header-footer';
import type { PdfHeaderFooters } from '@/lib/pdf-document/usePdfHeaderFooters';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfHeaderFooterFields } from './PdfHeaderFooterFields';
import { PdfHeaderFooterPreview } from './PdfHeaderFooterPreview';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const ALL = 'all';

export function PdfHeaderFooterDialogs({
  headerFooters,
  engine,
  pages,
  page,
}: {
  headerFooters: PdfHeaderFooters;
  engine: Pick<PdfEngine, 'drawPage'> | null;
  pages: readonly PageInfo[];
  // The page in view, by index.
  page: number;
}) {
  const { view } = headerFooters;
  return (
    <>
      <PdfEditAnywayDialog
        sentence={headerFooters.invalidating}
        onEditAnyway={headerFooters.editAnyway}
        onCancel={headerFooters.close}
      />
      {view.phase === 'choosing' ? (
        <ChooseDialog headerFooters={headerFooters} op={view.op} />
      ) : null}
      {view.phase === 'editing' && engine ? (
        <OfficeDialog
          open
          wide
          onClose={headerFooters.close}
          title={
            view.id || view.replacing
              ? PdfHeaderFooterCopy.updateTitle
              : PdfHeaderFooterCopy.addTitle
          }
          primary={{
            label: view.replacing
              ? PdfHeaderFooterCopy.replace
              : view.id
                ? PdfHeaderFooterCopy.update
                : PdfHeaderFooterCopy.add,
            onPress: headerFooters.write,
            disabled: !PdfHeaderFooterForm.hasWords(view.form),
          }}
        >
          <div
            className="flex min-h-0 gap-6 overflow-y-auto max-sm:flex-col"
            data-pdf-header-dialog=""
          >
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {view.replacing ? (
                <p className="text-body" data-pdf-header-replacing="">
                  {PdfHeaderFooterCopy.replaceNote}
                </p>
              ) : null}
              <PdfHeaderFooterFields
                form={view.form}
                date={view.date}
                numbered={view.numbered}
                onChange={headerFooters.change}
              />
              {view.problem ? (
                <p role="alert" className="text-body text-(--office-error)">
                  {view.problem}
                </p>
              ) : null}
            </div>
            <PdfHeaderFooterPreview
              engine={engine}
              pages={pages}
              page={page}
              drawn={headerFooters.drawn}
              set={headerFooters.draft}
            />
          </div>
        </OfficeDialog>
      ) : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-header-said="">
        {headerFooters.said}
      </p>
    </>
  );
}

function ChooseDialog({
  headerFooters,
  op,
}: {
  headerFooters: PdfHeaderFooters;
  op: 'update' | 'remove';
}) {
  const name = useId();
  const options = [
    ...headerFooters.sets.map(({ id, set }) => ({ id, label: HeaderFooter.named(set) })),
    ...(headerFooters.others
      ? [{ id: HEADER_FOOTER_OTHERS, label: PdfHeaderFooterCopy.others }]
      : []),
    ...(op === 'remove' ? [{ id: ALL, label: PdfHeaderFooterCopy.all }] : []),
  ];
  const [chosen, setChosen] = useState<string>(options[0]?.id ?? '');
  return (
    <OfficeDialog
      open
      onClose={headerFooters.close}
      title={op === 'update' ? PdfHeaderFooterCopy.updateTitle : PdfHeaderFooterCopy.removeTitle}
      primary={{
        label: op === 'update' ? PdfHeaderFooterCopy.update : PdfHeaderFooterCopy.remove,
        onPress: () => headerFooters.choose(chosen === ALL ? null : chosen),
        disabled: chosen === '',
      }}
    >
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-body">
          {op === 'update' ? PdfHeaderFooterCopy.chooseUpdate : PdfHeaderFooterCopy.chooseRemove}
        </legend>
        {options.map(({ id, label }) => (
          <label key={id} className={PAGES_OPTION}>
            <input
              type="radio"
              name={name}
              className={PAGES_RADIO}
              checked={chosen === id}
              onChange={() => setChosen(id)}
            />
            <span className="min-w-0 truncate">{label}</span>
          </label>
        ))}
      </fieldset>
    </OfficeDialog>
  );
}
