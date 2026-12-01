'use client';

// The comments panel's refining, where a kind turns it on (docs/specs/012-collaboration/review-surfaces.md "The comments
// panel"; for a PDF docs/specs/035-pdf-documents/comments.md "The comments panel"): the search; a Filters button opening
// Author, Kind, Colour and a range of places, each shown where it has a choice to make; and a line with how many are
// shown, Clear all, the sort, and Expand all. It holds only whether the filters are open; the kind holds the rest.
import { useId, useState, type ReactNode } from 'react';
import { ChevronDownIcon, HoverCard } from '@livedoc/ui';
import { OFFICE_PANEL_CONTROL, OFFICE_PANEL_SELECT } from '@/components/office/OfficePanel';
import { OfficeDialogSearch } from '@/components/office/OfficeDialogFields';
import {
  REVIEW_SORT_WORDS,
  REVIEW_SORTS,
  type ReviewChoice,
  type ReviewRefine,
  type ReviewSort,
} from '@/lib/office/review/comment-refine';

const ANY = '';
const TEXT_BUTTON =
  'relative touch-target rounded-control px-1 text-supporting text-(--office-primary) outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** How many of the four filters are in force: Author, Kind, Colour and Pages. */
export const filtersInForce = (refine: ReviewRefine): number =>
  [refine.author, refine.kind, refine.colour].filter((v) => v !== null).length +
  (refine.from !== null || refine.to !== null ? 1 : 0);

/** A page box's value: blank for open-ended, else a whole page within the PDF. */
export const pageOf = (typed: string, pageCount: number): number | null => {
  const page = Number.parseInt(typed, 10);
  return Number.isNaN(page) ? null : Math.min(Math.max(page, 1), pageCount);
};

function Labelled({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="w-14 shrink-0 text-supporting text-(--office-muted)">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

function ChoiceSelect({
  label,
  any,
  choices,
  value,
  onChange,
}: {
  label: string;
  any: string;
  choices: readonly ReviewChoice[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  // A filter with one choice or none has nothing to choose between, unless it is the one in force.
  if (choices.length < 2 && value === null) return null;
  return (
    <Labelled label={label}>
      {(id) => (
        <select
          id={id}
          value={value ?? ANY}
          onChange={(e) => onChange(e.target.value === ANY ? null : e.target.value)}
          className={OFFICE_PANEL_SELECT}
        >
          <option value={ANY}>{any}</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );
}

export function OfficeCommentsRefine({
  refine,
  onRefine,
  authors,
  kinds,
  colours,
  pageCount,
  count,
  clearKeys,
  onClearAll,
  expand,
}: {
  refine: ReviewRefine;
  onRefine: (next: ReviewRefine) => void;
  authors: readonly ReviewChoice[];
  kinds: readonly ReviewChoice[];
  colours: readonly ReviewChoice[];
  pageCount: number;
  /** "3 of 12 comments" where something narrows the list, else null. */
  count: string | null;
  /** Clear all's keys as shown ("⌘8") and as `aria-keyshortcuts` reads them ("Meta+8"). */
  clearKeys: { readonly shown: string; readonly aria: string };
  onClearAll: () => void;
  /** Expand all's state, or null where no listed thread has a reply. */
  expand: { readonly allOpen: boolean; readonly toggle: () => void } | null;
}) {
  const [open, setOpen] = useState(false);
  const region = useId();
  const inForce = filtersInForce(refine);
  const set = (next: Partial<ReviewRefine>) => onRefine({ ...refine, ...next });
  const pageBox = (which: 'from' | 'to', label: string) => (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={pageCount}
      aria-label={label}
      value={refine[which] ?? ''}
      onChange={(e) => set({ [which]: pageOf(e.target.value, pageCount) })}
      className={`${OFFICE_PANEL_CONTROL} w-16 min-w-0 px-2`}
    />
  );

  return (
    <div className="flex flex-col gap-2 px-2">
      <div className="flex items-center gap-2">
        <OfficeDialogSearch
          label="Search comments"
          value={refine.search}
          onChange={(search) => set({ search })}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={region}
          onClick={() => setOpen(!open)}
          className="relative touch-target inline-flex shrink-0 items-center gap-1 rounded-control px-2 text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        >
          {inForce > 0 ? `Filters (${inForce})` : 'Filters'}
          <ChevronDownIcon size={14} aria-hidden className={open ? 'rotate-180' : undefined} />
        </button>
      </div>
      {open ? (
        <div id={region} role="group" aria-label="Filters" className="flex flex-col gap-2">
          <ChoiceSelect
            label="Author"
            any="Anyone"
            choices={authors}
            value={refine.author}
            onChange={(author) => set({ author })}
          />
          <ChoiceSelect
            label="Kind"
            any="Any kind"
            choices={kinds}
            value={refine.kind}
            onChange={(kind) => set({ kind })}
          />
          <ChoiceSelect
            label="Colour"
            any="Any colour"
            choices={colours}
            value={refine.colour}
            onChange={(colour) => set({ colour })}
          />
          {pageCount > 1 ? (
            <div role="group" aria-label="Pages" className="flex items-center gap-2">
              <span aria-hidden className="w-14 shrink-0 text-supporting text-(--office-muted)">
                Pages
              </span>
              {pageBox('from', 'From page')}
              <span aria-hidden className="text-supporting text-(--office-muted)">
                to
              </span>
              {pageBox('to', 'To page')}
            </div>
          ) : null}
        </div>
      ) : (
        <div id={region} hidden />
      )}
      <div className="flex min-h-field items-center gap-2">
        {count ? (
          <>
            <span className="text-supporting text-(--office-muted)">{count}</span>
            <HoverCard title="Clear all" description={clearKeys.shown}>
              <button
                type="button"
                aria-keyshortcuts={clearKeys.aria}
                onClick={onClearAll}
                className={TEXT_BUTTON}
              >
                Clear all
              </button>
            </HoverCard>
          </>
        ) : null}
        <span className="flex-1" />
        <select
          aria-label="Sort comments by"
          value={refine.sort}
          onChange={(e) => set({ sort: e.target.value as ReviewSort })}
          className={`${OFFICE_PANEL_CONTROL} shrink-0 cursor-pointer px-2 [&>option]:bg-(--office-menu)`}
        >
          {REVIEW_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {REVIEW_SORT_WORDS[sort]}
            </option>
          ))}
        </select>
        {expand ? (
          <button type="button" onClick={expand.toggle} className={TEXT_BUTTON}>
            {expand.allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
