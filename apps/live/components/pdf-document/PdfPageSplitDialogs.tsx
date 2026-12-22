'use client';

// Splitting a PDF's dialog (docs/specs/035-pdf-documents/organising-pages.md "Splitting", "Errors"): Split pages, by
// number of pages, top-level bookmarks (dimmed with its reason where there are none) or after pages typed, each
// field beside its choice; how many documents it makes, as chosen; that this PDF stays as it is; Split reads
// "Splitting…" while the documents are made; and a polite status saying what was made.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  PDF_SPLIT_MB_FIRST,
  PDF_SPLIT_PAGES_FIRST,
  pdfSplitParts,
  PdfPageSplitsCopy,
  type PdfSplitBy,
} from '@/lib/pdf-document/pdf-page-split';
import type { PdfPageSplits, PdfSplitAsking } from '@/lib/pdf-document/usePdfPageSplits';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const BY: readonly PdfSplitBy[] = ['pages', 'bookmarks', 'size', 'after'];

/** Each field's name. */
const LABELS = {
  pages: PdfPageSplitsCopy.pagesField,
  size: PdfPageSplitsCopy.sizeField,
  after: PdfPageSplitsCopy.afterField,
} as const;

const FIELD =
  'block h-field w-28 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 aria-invalid:border-(--office-error) pointer-coarse:h-11 pointer-coarse:text-base';

export function PdfPageSplitDialogs({ splits }: { splits: PdfPageSplits }) {
  return (
    <>
      {splits.asking ? <SplitPagesDialog splits={splits} asking={splits.asking} /> : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-split-said="">
        {splits.said}
      </p>
    </>
  );
}

function SplitPagesDialog({ splits, asking }: { splits: PdfPageSplits; asking: PdfSplitAsking }) {
  const byName = useId();
  const fieldId = useId();
  const problemId = useId();
  const reasonId = useId();
  // The organise view's selection: after those pages, chosen first.
  const [by, setBy] = useState<PdfSplitBy>(asking.after ? 'after' : 'pages');
  const [typed, setTyped] = useState<Record<PdfSplitBy, string>>({
    pages: String(PDF_SPLIT_PAGES_FIRST),
    bookmarks: '',
    size: String(PDF_SPLIT_MB_FIRST),
    after: asking.after,
  });
  const [refused, setRefused] = useState<string | null>(null);
  const { busy } = splits;
  const none = asking.bookmarks.length === 0;
  const parted = pdfSplitParts({ by, typed: typed[by] }, asking.count, asking.bookmarks);

  const submit = async () => setRefused(await splits.split({ by, typed: typed[by] }));

  const field = (choice: 'pages' | 'size' | 'after') => (
    <span className="ml-8 flex items-center gap-2">
      <label htmlFor={`${fieldId}-${choice}`} className="text-supporting text-(--office-muted)">
        {LABELS[choice]}
      </label>
      <input
        id={`${fieldId}-${choice}`}
        type="text"
        inputMode={choice === 'pages' ? 'numeric' : choice === 'size' ? 'decimal' : 'text'}
        autoComplete="off"
        value={typed[choice]}
        disabled={by !== choice || busy}
        aria-invalid={by === choice && refused ? true : undefined}
        aria-describedby={by === choice && refused ? problemId : undefined}
        onChange={(event) => {
          const value = event.target.value;
          setTyped((was) => ({ ...was, [choice]: value }));
          setRefused(null);
        }}
        className={FIELD}
      />
    </span>
  );

  return (
    <OfficeDialog
      helpArticle="pdfEditing"
      open
      onClose={splits.cancel}
      title={PdfPageSplitsCopy.title}
      primary={{
        label: busy ? PdfPageSplitsCopy.busy : PdfPageSplitsCopy.action,
        onPress: () => void submit(),
        disabled: busy,
      }}
    >
      <fieldset className="grid gap-1" data-pdf-split-by="" disabled={busy}>
        <legend className="mb-1 text-body">{PdfPageSplitsCopy.splitBy}</legend>
        {BY.map((choice) => (
          <div key={choice} className="grid gap-1">
            <label className={`${PAGES_OPTION} has-disabled:opacity-40`}>
              <input
                type="radio"
                name={byName}
                value={choice}
                className={PAGES_RADIO}
                checked={by === choice}
                disabled={choice === 'bookmarks' && none}
                aria-describedby={choice === 'bookmarks' && none ? reasonId : undefined}
                onChange={() => {
                  setBy(choice);
                  setRefused(null);
                }}
              />
              {PdfPageSplitsCopy.by[choice]}
            </label>
            {choice === 'bookmarks' && none ? (
              <p id={reasonId} className="ml-8 text-supporting text-(--office-muted)">
                {PdfPageSplitsCopy.noBookmarks}
              </p>
            ) : null}
            {choice !== 'bookmarks' ? field(choice) : null}
          </div>
        ))}
      </fieldset>
      <p className="mt-3 text-body" data-pdf-split-makes="">
        {!parted.ok
          ? null
          : parted.parts
            ? PdfPageSplitsCopy.makes(parted.parts.length)
            : PdfPageSplitsCopy.sizeMakes}
      </p>
      <p className="text-supporting text-(--office-muted)">{PdfPageSplitsCopy.unchanged}</p>
      {refused ? (
        <p id={problemId} role="alert" className="mt-2 text-body text-(--office-error)">
          {refused}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
