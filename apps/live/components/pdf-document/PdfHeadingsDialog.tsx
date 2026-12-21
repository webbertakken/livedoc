'use client';

// Bookmarks from headings (docs/specs/035-pdf-documents/document-tools.md "Making bookmarks from headings"): while the
// pages are read it says so; then a line on where the headings came from, and every heading with a tick, indented by
// its level, with its page; Make bookmarks adds those ticked. None found says so, with Close only.
import type { PageInfo } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import type { PdfBookmarksFromHeadings } from '@/lib/pdf-document/usePdfBookmarksFromHeadings';

export const PDF_HEADINGS_COPY = {
  title: 'Bookmarks from headings',
  reading: 'Looking for headings…',
  failed: 'The headings couldn’t be read.',
  none: 'This PDF has no headings LiveDoc can find.',
  fromTags: 'From this PDF’s tags.',
  fromSizes: 'From text set larger than the body. Untick any that is not a heading.',
  cut: 'This PDF has more headings than LiveDoc lists (2,000).',
  make: 'Make bookmarks',
  list: 'Headings',
  page: (label: string) => `Page ${label}`,
} as const;

export function PdfHeadingsDialog({
  headings,
  pages,
}: {
  headings: PdfBookmarksFromHeadings;
  pages: readonly PageInfo[];
}) {
  const { view } = headings;
  const found = view.phase === 'ready' ? view.read.headings : [];
  const offered = view.phase === 'ready' && found.length > 0;
  return (
    <OfficeDialog
      open={view.phase !== 'closed'}
      onClose={headings.close}
      title={PDF_HEADINGS_COPY.title}
      {...(offered
        ? {
            primary: {
              label: PDF_HEADINGS_COPY.make,
              disabled: view.ticked.size === 0,
              onPress: () => void headings.make(),
            },
          }
        : {})}
    >
      {view.phase === 'reading' ? (
        <p role="status" className="text-body text-(--office-muted)">
          {PDF_HEADINGS_COPY.reading}
        </p>
      ) : view.phase === 'failed' ? (
        <p role="alert" className="text-body">
          {PDF_HEADINGS_COPY.failed}
        </p>
      ) : view.phase === 'ready' && !offered ? (
        <p className="text-body">{PDF_HEADINGS_COPY.none}</p>
      ) : view.phase === 'ready' ? (
        <div className="flex flex-col gap-2">
          <p className="text-body text-(--office-muted)">
            {view.read.source === 'tags' ? PDF_HEADINGS_COPY.fromTags : PDF_HEADINGS_COPY.fromSizes}
          </p>
          <ul
            aria-label={PDF_HEADINGS_COPY.list}
            className="flex max-h-80 flex-col overflow-y-auto"
            data-pdf-headings=""
          >
            {found.map((heading, at) => {
              const page = pages[heading.page];
              const label = page?.label ?? String(heading.page + 1);
              return (
                <li key={at} style={{ paddingLeft: (heading.level - 1) * 16 }}>
                  <label className={PANEL_CHECK_ROW}>
                    <input
                      type="checkbox"
                      className={PANEL_CHECK}
                      checked={view.ticked.has(at)}
                      onChange={(event) => headings.tick(at, event.target.checked)}
                    />
                    <span className="min-w-0 flex-1 truncate">{heading.title}</span>
                    <span className="shrink-0 text-supporting text-(--office-muted)">
                      {PDF_HEADINGS_COPY.page(label)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {view.read.cut ? (
            <p className="text-supporting text-(--office-muted)">{PDF_HEADINGS_COPY.cut}</p>
          ) : null}
        </div>
      ) : null}
    </OfficeDialog>
  );
}
