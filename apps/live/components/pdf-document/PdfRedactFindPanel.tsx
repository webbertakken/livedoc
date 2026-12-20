'use client';

// Find text to redact's panel (docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to redact"): on
// the right, Words, A list or Patterns with Match case and Whole words; Search; its progress; the results by page, each
// a tick and its line with the match marked, a press on the line going to it; Tick all, Tick none and Mark.
import { useId, useState } from 'react';
import {
  REDACTION_PATTERNS,
  type PageInfo,
  type RedactionPattern,
  type RedactionSearch,
} from '@livedoc/pdf-documents';
import {
  OfficePanel,
  OFFICE_PANEL_CONTROL,
  OFFICE_PANEL_START,
} from '@/components/office/OfficePanel';
import {
  OFFICE_PANEL_WIDTH,
  clampPanelWidth,
  type OfficePanelSpec,
} from '@/lib/office/office-panels';
import { REDACT_FIND } from '@/lib/pdf-document/pdf-menus';
import {
  redactFindGroups,
  redactFindStatus,
  REDACTION_PATTERN_NAMES,
} from '@/lib/pdf-document/pdf-redaction-find-copy';
import type { PdfRedactFind } from '@/lib/pdf-document/usePdfRedactFind';

export const REDACT_FIND_PANEL: OfficePanelSpec = {
  id: 'find-to-redact',
  title: 'Find text to redact',
  side: 'right',
  item: REDACT_FIND,
};

type By = RedactionSearch['by'];

const BY_NAMES: Readonly<Record<By, string>> = {
  words: 'Words',
  list: 'A list',
  patterns: 'Patterns',
};

const OPTION = 'flex min-h-row items-center gap-3 text-body pointer-coarse:min-h-11';
const TICK = 'size-icon-row shrink-0 accent-(--office-primary)';
const BUTTON =
  'touch-target relative h-field rounded-full border border-(--office-line) px-3 text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40';
const PRIMARY =
  'touch-target relative h-field rounded-full bg-(--office-primary) px-4 text-body font-medium text-(--office-primary-ink) outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40';

export function PdfRedactFindPanel({
  finding,
  pages,
}: {
  finding: PdfRedactFind;
  pages: readonly PageInfo[];
}) {
  const [width, setWidth] = useState<number>(OFFICE_PANEL_WIDTH.initial);
  const name = useId();
  const [by, setBy] = useState<By>('words');
  const [words, setWords] = useState('');
  const [list, setList] = useState('');
  const [patterns, setPatterns] = useState<readonly RedactionPattern[]>([]);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWords, setWholeWords] = useState(false);
  const options = { matchCase, wholeWords };
  const asked: RedactionSearch =
    by === 'words'
      ? { by, words, options }
      : by === 'list'
        ? { by, list, options }
        : { by, patterns };
  const { progress, ticked, marked } = finding;
  const tickedCount = progress?.results.filter(
    (result) => ticked.has(result.id) && !marked.has(result.id),
  ).length;
  const status = redactFindStatus(progress, pages.length);
  return (
    <OfficePanel
      spec={REDACT_FIND_PANEL}
      width={width}
      onWidth={(next) => setWidth(clampPanelWidth(next))}
      onClose={finding.close}
      focusNonce={finding.focusNonce}
    >
      <form
        className="flex flex-col gap-2 px-2"
        onSubmit={(event) => {
          event.preventDefault();
          finding.search(asked);
        }}
      >
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="sr-only">Search for</legend>
          {(Object.keys(BY_NAMES) as By[]).map((each) => (
            <label key={each} className={OPTION}>
              <input
                type="radio"
                name={`${name}-by`}
                className={TICK}
                checked={by === each}
                onChange={() => setBy(each)}
              />
              {BY_NAMES[each]}
            </label>
          ))}
        </fieldset>
        {by === 'words' ? (
          <input
            {...{ [OFFICE_PANEL_START]: '' }}
            aria-label="Words to redact"
            placeholder="A word or phrase"
            className={`${OFFICE_PANEL_CONTROL} w-full`}
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        ) : by === 'list' ? (
          <textarea
            aria-label="Words to redact, one a line"
            placeholder="One a line"
            rows={5}
            className={`${OFFICE_PANEL_CONTROL} h-auto w-full py-1`}
            value={list}
            onChange={(event) => setList(event.target.value)}
          />
        ) : (
          <fieldset className="grid">
            <legend className="sr-only">Patterns</legend>
            {REDACTION_PATTERNS.map((pattern) => (
              <label key={pattern} className={OPTION}>
                <input
                  type="checkbox"
                  className={TICK}
                  checked={patterns.includes(pattern)}
                  onChange={(event) =>
                    setPatterns((before) =>
                      event.target.checked
                        ? [...before, pattern]
                        : before.filter((each) => each !== pattern),
                    )
                  }
                />
                {REDACTION_PATTERN_NAMES[pattern]}
              </label>
            ))}
          </fieldset>
        )}
        {by === 'patterns' ? null : (
          <div className="flex flex-wrap gap-x-4">
            <label className={OPTION}>
              <input
                type="checkbox"
                className={TICK}
                checked={matchCase}
                onChange={(event) => setMatchCase(event.target.checked)}
              />
              Match case
            </label>
            <label className={OPTION}>
              <input
                type="checkbox"
                className={TICK}
                checked={wholeWords}
                onChange={(event) => setWholeWords(event.target.checked)}
              />
              Whole words
            </label>
          </div>
        )}
        <button type="submit" className={`${BUTTON} self-start`}>
          Search
        </button>
      </form>
      {status ? (
        <p role="status" className="px-2 pt-3 pb-1 text-supporting text-(--office-muted)">
          {status}
        </p>
      ) : null}
      {progress && progress.results.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2 px-2 py-2">
            <button type="button" className={BUTTON} onClick={finding.tickAll}>
              Tick all
            </button>
            <button type="button" className={BUTTON} onClick={finding.tickNone}>
              Tick none
            </button>
            <button
              type="button"
              className={`${PRIMARY} ml-auto`}
              disabled={!tickedCount}
              onClick={finding.mark}
            >
              Mark {tickedCount ? tickedCount.toLocaleString('en-GB') : ''}
            </button>
          </div>
          {redactFindGroups(progress.results, pages).map((group) => (
            <section key={group.heading} aria-label={group.heading} className="mb-2">
              <h3 className="px-2 py-1 text-supporting text-(--office-muted)">{group.heading}</h3>
              <ul className="grid gap-0.5 pointer-coarse:gap-0">
                {group.results.map((result) => {
                  const done = result.marked || marked.has(result.id);
                  return (
                    <li
                      key={result.id}
                      data-pdf-redact-found={result.id}
                      className="flex items-start gap-1 px-2"
                    >
                      {done ? (
                        <span className="mt-1.5 shrink-0 text-supporting text-(--office-muted)">
                          Marked
                        </span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={`Mark ‘${result.text}’ on ${group.heading.toLowerCase()}`}
                          className={`${TICK} mt-2`}
                          checked={ticked.has(result.id)}
                          onChange={(event) => finding.tick(result.id, event.target.checked)}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => finding.go(result)}
                        className="min-w-0 flex-1 rounded-control px-1 py-1.5 text-left text-body break-words text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:min-h-11"
                      >
                        {result.snippet.before}
                        <mark className="bg-transparent text-inherit underline decoration-(--office-focus) decoration-2 underline-offset-2">
                          {result.snippet.match}
                        </mark>
                        {result.snippet.after}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      ) : null}
    </OfficePanel>
  );
}
