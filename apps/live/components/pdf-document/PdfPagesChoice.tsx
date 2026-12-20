'use client';

// Which pages a PDF tool acts on (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing"; document-tools.md
// "Flattening": as Print asks): All, the current page, or a range typed ("1-3, 8"), which is chosen as it is typed. A
// range that is none says so under its field.
import { useId, useState } from 'react';
import { pageRangeProblem, parsePageRange } from '@/lib/pdf-document/pdf-page-range';

/** Which pages are chosen: all, the current page, or the range typed. */
export type Pages = 'all' | 'current' | 'range';

export const PAGES_RADIO = 'size-icon-row shrink-0 accent-(--office-primary)';
export const PAGES_OPTION = 'flex min-h-row items-center gap-3 text-body pointer-coarse:min-h-11';

/** The pages chosen, by index: null for all; `undefined` where the range is none, said under its field. */
export type PagesChosen = () => readonly number[] | null | undefined;

/**
 * The choice's state, and what it chose: kept by the dialog that asks, so it lasts while it is open. `labels`: each
 * page's label, which a range may name pages by (organising-pages.md "Page labels"); `starting`, the choice it opens at.
 */
export function usePagesChoice(
  count: number,
  current: number,
  labels: readonly (string | null)[] = [],
  starting: Pages = 'all',
) {
  const [pages, setPages] = useState<Pages>(starting);
  const [range, setRange] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const chosen: PagesChosen = () => {
    if (pages === 'all') return null;
    if (pages === 'current') return [current];
    const parsed = parsePageRange(range, count, labels);
    if (!parsed) setProblem(pageRangeProblem(count));
    return parsed ?? undefined;
  };
  return { pages, setPages, range, setRange, problem, setProblem, chosen };
}

export function PdfPagesChoice({
  choice,
  rangeLabel,
  withCurrent = true,
}: {
  choice: ReturnType<typeof usePagesChoice>;
  /** The range field's name, "Pages to print". */
  rangeLabel: string;
  /** Whether "Current page" is offered: not where the current page is the one acted from. */
  withCurrent?: boolean;
}) {
  const name = useId();
  const problemId = useId();
  const { pages, setPages, range, setRange, problem, setProblem } = choice;
  const option = (value: Pages, label: string) => (
    <label className={PAGES_OPTION}>
      <input
        type="radio"
        name={`${name}-pages`}
        className={PAGES_RADIO}
        checked={pages === value}
        onChange={() => setPages(value)}
      />
      {label}
    </label>
  );
  return (
    <fieldset className="grid gap-1">
      <legend className="mb-1 text-body">Pages</legend>
      {option('all', 'All')}
      {withCurrent ? option('current', 'Current page') : null}
      <div className={PAGES_OPTION}>
        <label className="flex items-center gap-3">
          <input
            type="radio"
            name={`${name}-pages`}
            className={PAGES_RADIO}
            checked={pages === 'range'}
            onChange={() => setPages('range')}
          />
          Pages
        </label>
        <input
          type="text"
          aria-label={rangeLabel}
          placeholder="1-3, 8"
          value={range}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? problemId : undefined}
          onFocus={() => setPages('range')}
          onChange={(event) => {
            setRange(event.target.value);
            setProblem(null);
          }}
          className="h-field min-w-0 flex-1 rounded-control border border-(--office-line) bg-transparent px-2 text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-invalid:border-(--office-error) pointer-coarse:h-11 pointer-coarse:text-base"
        />
      </div>
      {problem ? (
        <p id={problemId} role="alert" className="text-body text-(--office-error)">
          {problem}
        </p>
      ) : null}
    </fieldset>
  );
}
