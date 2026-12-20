'use client';

// The background's dialogs (docs/specs/035-pdf-documents/document-tools.md "A background"): Editing's question on a signed
// file first; which to update or remove where theirs stands beside LiveDoc's, Remove also offering All; and the
// background's fields beside the preview of the page in view, Add or Update dimmed while a picture or page has no
// file, a problem with the fields said under them. What was done is said politely.
import {
  BACKGROUND_OTHERS,
  Background,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfBackgroundCopy, PdfBackgroundForm } from '@/lib/pdf-document/pdf-background';
import type { PdfBackgrounds } from '@/lib/pdf-document/usePdfBackgrounds';
import { PdfArtifactChooseDialog } from './PdfArtifactChooseDialog';
import { PdfArtifactPreview } from './PdfArtifactPreview';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfBackgroundFields } from './PdfBackgroundFields';

export function PdfBackgroundDialogs({
  backgrounds,
  engine,
  pages,
  page,
}: {
  backgrounds: PdfBackgrounds;
  engine: Pick<PdfEngine, 'drawPage'> | null;
  pages: readonly PageInfo[];
  // The page in view, by index.
  page: number;
}) {
  const { view } = backgrounds;
  return (
    <>
      <PdfEditAnywayDialog
        sentence={backgrounds.invalidating}
        onEditAnyway={backgrounds.editAnyway}
        onCancel={backgrounds.close}
      />
      {view.phase === 'choosing' ? (
        <PdfArtifactChooseDialog
          op={view.op}
          named={backgrounds.sets.map(({ id, set }) => ({ id, label: Background.named(set) }))}
          others={backgrounds.others ? BACKGROUND_OTHERS : null}
          copy={PdfBackgroundCopy}
          onChoose={backgrounds.choose}
          onClose={backgrounds.close}
        />
      ) : null}
      {view.phase === 'editing' && engine ? (
        <OfficeDialog
          open
          wide
          onClose={backgrounds.close}
          title={
            view.id || view.replacing ? PdfBackgroundCopy.updateTitle : PdfBackgroundCopy.addTitle
          }
          primary={{
            label: view.replacing
              ? PdfBackgroundCopy.replace
              : view.id
                ? PdfBackgroundCopy.update
                : PdfBackgroundCopy.add,
            onPress: backgrounds.write,
            disabled: !PdfBackgroundForm.isComplete(view.form),
          }}
        >
          <div
            className="flex min-h-0 gap-6 overflow-y-auto max-sm:flex-col"
            data-pdf-background-dialog=""
          >
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {view.replacing ? (
                <p className="text-body" data-pdf-background-replacing="">
                  {PdfBackgroundCopy.replaceNote}
                </p>
              ) : null}
              <PdfBackgroundFields
                form={view.form}
                picker={backgrounds.source}
                onChange={backgrounds.change}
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
              drawn={backgrounds.drawn}
              caption={(at) => {
                const set = backgrounds.draft;
                return set && Background.standsOn(set, at)
                  ? PdfBackgroundCopy.draws(Background.named(set))
                  : '';
              }}
            />
          </div>
        </OfficeDialog>
      ) : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-background-said="">
        {backgrounds.said}
      </p>
    </>
  );
}
