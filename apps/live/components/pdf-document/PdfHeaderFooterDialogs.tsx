'use client';

// Headers and footers' dialogs (docs/specs/035-pdf-documents/document-tools.md "The dialog"): Editing's question on a
// signed file first; which set to update or remove where there are several, each named by its first words, Remove
// also offering All; and the set's fields beside the preview of the page in view, Add or Update dimmed while every box
// is empty, a problem with the fields said under them. Another program's are one more choice, "Added by another
// program"; Update on them opens empty fields whose set replaces theirs ("Another program's headers and footers").
// What was done is said politely. The person's presets head the fields (document-tools.md "Presets").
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
import { PdfArtifactPreview } from './PdfArtifactPreview';
import { PdfArtifactChooseDialog } from './PdfArtifactChooseDialog';
import { PdfHeaderFooterPresets } from './PdfHeaderFooterPresets';
import { pdfDefaultFont } from '@/lib/pdf-document/pdf-default-font';
import { readUserPreferences } from '@/lib/user-preferences';

export function PdfHeaderFooterDialogs({
  ownerId,
  headerFooters,
  engine,
  pages,
  page,
}: {
  // Whose presets the dialog offers: the account's, or this browser's guest's.
  ownerId: string;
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
        <PdfArtifactChooseDialog
          op={view.op}
          named={headerFooters.sets.map(({ id, set }) => ({ id, label: HeaderFooter.named(set) }))}
          others={headerFooters.others ? HEADER_FOOTER_OTHERS : null}
          copy={PdfHeaderFooterCopy}
          onChoose={headerFooters.choose}
          onClose={headerFooters.close}
        />
      ) : null}
      {view.phase === 'editing' && engine ? (
        <OfficeDialog
          helpArticle="pdfEditing"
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
              <PdfHeaderFooterPresets
                ownerId={ownerId}
                form={view.form}
                pages={pages.length}
                font={pdfDefaultFont(readUserPreferences())}
                onApply={headerFooters.change}
              />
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
            <PdfArtifactPreview
              engine={engine}
              pages={pages}
              page={page}
              drawn={headerFooters.drawn}
              caption={(at) => {
                const set = headerFooters.draft;
                return set && HeaderFooter.standsOn(set, at) ? HeaderFooter.textEqual(set, at) : '';
              }}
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
