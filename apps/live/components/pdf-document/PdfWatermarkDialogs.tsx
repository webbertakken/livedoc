'use client';

// Watermarks' dialogs (docs/specs/035-pdf-documents/document-tools.md "A watermark"): Editing's question on a signed
// file first; which watermark to update or remove where there are several, each named by its words or file, another
// program's after LiveDoc's, Remove also offering All; and the watermark's fields beside the preview of the page in
// view, Add or Update dimmed while it has no words or file, a problem with the fields said under them. What was done
// is said politely.
import { WATERMARK_OTHERS, Watermark, type PageInfo, type PdfEngine } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfWatermarkCopy, PdfWatermarkForm } from '@/lib/pdf-document/pdf-watermark';
import type { PdfWatermarks } from '@/lib/pdf-document/usePdfWatermarks';
import { PdfArtifactChooseDialog } from './PdfArtifactChooseDialog';
import { PdfArtifactPreview } from './PdfArtifactPreview';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfWatermarkFields } from './PdfWatermarkFields';

export function PdfWatermarkDialogs({
  watermarks,
  engine,
  pages,
  page,
}: {
  watermarks: PdfWatermarks;
  engine: Pick<PdfEngine, 'drawPage'> | null;
  pages: readonly PageInfo[];
  // The page in view, by index.
  page: number;
}) {
  const { view } = watermarks;
  return (
    <>
      <PdfEditAnywayDialog
        sentence={watermarks.invalidating}
        onEditAnyway={watermarks.editAnyway}
        onCancel={watermarks.close}
      />
      {view.phase === 'choosing' ? (
        <PdfArtifactChooseDialog
          op={view.op}
          named={watermarks.sets.map(({ id, set }) => ({ id, label: Watermark.named(set) }))}
          others={watermarks.others ? WATERMARK_OTHERS : null}
          copy={PdfWatermarkCopy}
          onChoose={watermarks.choose}
          onClose={watermarks.close}
        />
      ) : null}
      {view.phase === 'editing' && engine ? (
        <OfficeDialog
          helpArticle="pdfEditing"
          open
          wide
          onClose={watermarks.close}
          title={
            view.id || view.replacing ? PdfWatermarkCopy.updateTitle : PdfWatermarkCopy.addTitle
          }
          primary={{
            label: view.replacing
              ? PdfWatermarkCopy.replace
              : view.id
                ? PdfWatermarkCopy.update
                : PdfWatermarkCopy.add,
            onPress: watermarks.write,
            disabled: !PdfWatermarkForm.isComplete(view.form),
          }}
        >
          <div
            className="flex min-h-0 gap-6 overflow-y-auto max-sm:flex-col"
            data-pdf-watermark-dialog=""
          >
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {view.replacing ? (
                <p className="text-body" data-pdf-watermark-replacing="">
                  {PdfWatermarkCopy.replaceNote}
                </p>
              ) : null}
              <PdfWatermarkFields
                form={view.form}
                picker={watermarks.source}
                onChange={watermarks.change}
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
              drawn={watermarks.drawn}
              caption={(at) => {
                const set = watermarks.draft;
                return set && Watermark.standsOn(set, at)
                  ? PdfWatermarkCopy.draws(Watermark.named(set), set)
                  : '';
              }}
            />
          </div>
        </OfficeDialog>
      ) : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-watermark-said="">
        {watermarks.said}
      </p>
    </>
  );
}
