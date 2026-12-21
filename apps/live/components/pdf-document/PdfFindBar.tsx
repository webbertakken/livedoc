'use client';

// Find's field on a PDF's pages (docs/specs/035-pdf-documents/reading-surface.md "Find"): at the top right of the
// pages, the query, the count as a polite live region, Previous and Next, Options (Match case, Whole words, Include
// comments and marks' text, Include bookmarks), All results and Close. Enter and Shift+Enter step; Escape closes.
// Opened by Find and replace (editing-text.md "Find and replace") it has a second row: Replace with, Replace and
// Replace all, Enter in the field replacing; its options are then Match case and Whole words alone. Scanned pages
// waiting to be recognised are said under it once a query is asked, with Recognise text where this person may.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  lucideChevronDown,
  lucideChevronUp,
  lucideList,
  lucideSlidersHorizontal,
  lucideX,
} from '@livedoc/icons/lucide';
import type { IconPrim } from '@livedoc/icons';
import { Glyph, Prims, Tooltip } from '@livedoc/ui';
import type { PdfFindOptions } from '@/lib/pdf-document/pdf-find';
import type { PdfFind } from '@/lib/pdf-document/usePdfFind';
import type { PdfReplace } from '@/lib/pdf-document/usePdfReplace';

/** Find's options, in the spec's order, with their words. */
export const PDF_FIND_OPTION_NAMES: readonly (readonly [keyof PdfFindOptions, string])[] = [
  ['matchCase', 'Match case'],
  ['wholeWords', 'Whole words'],
  ['marks', 'Include comments and marks’ text'],
  ['bookmarks', 'Include bookmarks'],
];

/** The options that apply to the text boxes' words while replacing. */
const REPLACE_OPTIONS: ReadonlySet<keyof PdfFindOptions> = new Set(['matchCase', 'wholeWords']);

const FIELD =
  'h-field min-w-0 flex-1 rounded-control border border-(--office-line) bg-transparent px-2 text-(--office-ink) pointer-coarse:h-11 pointer-coarse:text-base outline-none placeholder:text-(--office-muted) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

const WORD_BUTTON =
  'touch-target-y inline-flex h-field shrink-0 items-center rounded-control border border-(--office-line) px-2 text-supporting text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent pointer-coarse:h-11';

const BUTTON =
  'relative flex size-row touch-target-y shrink-0 items-center justify-center rounded-control text-(--office-icon) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-(--office-pressed) aria-pressed:text-(--office-pressed-ink) aria-expanded:bg-(--office-pressed) aria-expanded:text-(--office-pressed-ink)';

function BarButton({
  label,
  icon,
  onPress,
  disabled = false,
  pressed,
  expanded,
  controls,
}: {
  label: string;
  icon: readonly IconPrim[];
  onPress: () => void;
  disabled?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  controls?: string;
}): ReactNode {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-expanded={expanded}
        aria-controls={controls}
        disabled={disabled}
        onClick={onPress}
        className={BUTTON}
      >
        <Glyph size={18} units={24}>
          <Prims prims={icon} />
        </Glyph>
      </button>
    </Tooltip>
  );
}

/** The Replace row: what replaces, Replace (the current match) and Replace all. */
function ReplaceRow({ find, replace }: { find: PdfFind; replace: PdfReplace }): ReactNode {
  const current = find.progress?.results[find.current ?? 0];
  return (
    <div className="mt-1 flex items-center gap-1">
      <input
        type="text"
        aria-label="Replace with"
        placeholder="Replace with"
        value={replace.replacement}
        onChange={(event) => replace.setReplacement(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          void replace.replace();
        }}
        className={FIELD}
      />
      <button
        type="button"
        disabled={replace.busy || current?.kind !== 'box'}
        onClick={() => void replace.replace()}
        className={WORD_BUTTON}
      >
        Replace
      </button>
      <button
        type="button"
        disabled={replace.busy || find.query.trim().length === 0}
        onClick={() => void replace.replaceAll()}
        className={WORD_BUTTON}
      >
        Replace all
      </button>
    </div>
  );
}

/** The scanned pages Find could not search (reading-surface.md "Find"). */
export const unsearchedScans = (count: number): string =>
  count === 1
    ? "1 page is a scan and wasn't searched."
    : `${count.toLocaleString('en-GB')} pages are scans and weren't searched.`;

export function PdfFindBar({
  find,
  replace = null,
  scans = null,
  onClosed,
}: {
  find: PdfFind;
  // Find and replace's row, where this person may replace the text boxes' words.
  replace?: PdfReplace | null;
  // The scanned pages waiting to be recognised, and Recognise text where this person may recognise.
  scans?: { readonly waiting: number; readonly recognise: (() => void) | null } | null;
  onClosed: () => void;
}) {
  const field = useRef<HTMLInputElement | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const optionsId = useId();
  const { focusNonce } = find;
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, [focusNonce]);
  const results = find.progress?.results.length ?? 0;
  const replacing = find.replacing && replace !== null;
  const options = replacing
    ? PDF_FIND_OPTION_NAMES.filter(([name]) => REPLACE_OPTIONS.has(name))
    : PDF_FIND_OPTION_NAMES;
  const close = () => {
    find.close();
    onClosed();
  };

  return (
    <div
      role="search"
      aria-label={replacing ? 'Find and replace in this PDF' : 'Find in this PDF'}
      className="absolute top-2 right-4 z-20 w-[22rem] max-w-[calc(100%-2rem)] rounded-menu bg-(--office-toolbar) p-1 text-body text-(--office-ink) shadow-md outline outline-1 outline-(--office-line)"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <div className="flex items-center gap-0.5">
        <input
          ref={field}
          type="search"
          aria-label="Find"
          placeholder="Find in this PDF"
          value={find.query}
          onChange={(event) => find.ask(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            find.step(event.shiftKey ? -1 : 1);
          }}
          className={FIELD}
        />
        <span
          role="status"
          aria-live="polite"
          className="min-w-16 shrink-0 px-1 text-right text-supporting text-(--office-muted) tabular-nums"
        >
          {find.count}
        </span>
        <BarButton
          label="Previous result"
          icon={lucideChevronUp}
          disabled={results === 0}
          onPress={() => find.step(-1)}
        />
        <BarButton
          label="Next result"
          icon={lucideChevronDown}
          disabled={results === 0}
          onPress={() => find.step(1)}
        />
        <BarButton
          label="Options"
          icon={lucideSlidersHorizontal}
          expanded={showOptions}
          controls={optionsId}
          onPress={() => setShowOptions((shown) => !shown)}
        />
        <BarButton
          label="All results"
          icon={lucideList}
          pressed={find.listOpen}
          onPress={() => find.setListOpen(!find.listOpen)}
        />
        <BarButton label="Close find" icon={lucideX} onPress={close} />
      </div>
      {replacing ? <ReplaceRow find={find} replace={replace} /> : null}
      {scans && scans.waiting > 0 && find.query.trim().length > 0 ? (
        <div className="mt-1 flex items-center gap-2 px-1 pb-0.5">
          <p className="min-w-0 flex-1 text-supporting text-(--office-muted)">
            {unsearchedScans(scans.waiting)}
          </p>
          {scans.recognise ? (
            <button type="button" onClick={scans.recognise} className={WORD_BUTTON}>
              Recognise text
            </button>
          ) : null}
        </div>
      ) : null}
      {showOptions ? (
        <fieldset id={optionsId} className="mt-1.5 grid gap-1 px-1 pb-0.5 pointer-coarse:gap-0">
          <legend className="sr-only">Options</legend>
          {options.map(([name, words]) => (
            <label
              key={name}
              className="flex h-row cursor-pointer items-center gap-2 pointer-coarse:h-11"
            >
              <input
                type="checkbox"
                checked={find.options[name] ?? false}
                onChange={(event) => find.setOption(name, event.target.checked)}
                className="size-icon-row accent-(--office-primary)"
              />
              {words}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
