'use client';

// Format > Align & indent > Tab stops (docs/specs/034-text-documents/text-and-paragraphs.md "Tab stops"): the stops of
// the paragraphs the selection touches, and the document's default interval, in the ruler's unit. The full-size
// equivalent of the ruler's tab stop markers (WCAG 2.5.8): a list box, one keyboard stop, Up and Down choosing a stop
// and Delete removing it; Set, Remove and Clear all, each said politely. Nothing changes until Apply.
import { useId, useState, type KeyboardEvent } from 'react';
import type { TabAlign, TabLeader, TabStop } from '@livedoc/text-documents';
import {
  INDENT_FIELD_MAX,
  ptOf,
  readIndentField,
  unitOf,
  type IndentUnit,
} from '@/lib/text-document/indent-units';
import {
  ALIGN_WORDS,
  LEADER_WORDS,
  TabStopList,
  tabStopWords,
  type TabStopsReading,
} from '@/lib/text-document/text-document-tab-stops';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { TextDocumentLengthField } from './TextDocumentLengthField';

const SELECT =
  'h-field cursor-pointer rounded-control border border-(--office-line) bg-transparent px-3 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) [&>option]:bg-(--office-menu)';
const BUTTON =
  'h-field rounded-control border border-(--office-line) px-3 text-body text-(--office-ink) hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) outline-none disabled:opacity-40 disabled:hover:bg-transparent';

const ALIGNS = Object.keys(ALIGN_WORDS) as TabAlign[];
const LEADERS = Object.keys(LEADER_WORDS) as TabLeader[];
const capital = (words: string) => words[0]!.toUpperCase() + words.slice(1);

/** What Apply sets: the list, and the interval in points. */
export type TabStopsApplied = { readonly stops: readonly TabStop[]; readonly interval: number };

export function TextDocumentTabStopsDialog({
  open,
  reading,
  unit,
  onApply,
  onClose,
}: {
  open: boolean;
  reading: TabStopsReading;
  unit: IndentUnit;
  onApply: (applied: TabStopsApplied) => void;
  onClose: () => void;
}) {
  const [stops, setStops] = useState<readonly TabStop[]>(reading.stops);
  const [chosen, setChosen] = useState<number | null>(null);
  const [position, setPosition] = useState('');
  const [align, setAlign] = useState<TabAlign>('start');
  const [leader, setLeader] = useState<TabLeader | ''>('');
  const shownInterval = String(unitOf(reading.interval, unit));
  const [interval, setInterval] = useState(shownInterval);
  const [said, setSaid] = useState('');
  const id = useId();

  const choose = (index: number | null, list: readonly TabStop[] = stops) => {
    const stop = index === null ? undefined : list[index];
    setChosen(stop ? index : null);
    if (!stop) return;
    setPosition(String(unitOf(stop.position, unit)));
    setAlign(stop.align);
    setLeader(stop.leader ?? '');
  };
  const removeAt = (index: number) => {
    const next = TabStopList.remove(stops, stops[index]!.position);
    setStops(next);
    choose(next.length === 0 ? null : Math.min(index, next.length - 1), next);
    setSaid('Tab stop removed');
  };
  const typed = readIndentField(position, unit);
  const set = () => {
    if (typeof typed !== 'number') return;
    const stop: TabStop = { position: ptOf(typed, unit), align, ...(leader ? { leader } : {}) };
    const result = TabStopList.set(stops, stop);
    if (!result.ok) return setSaid(result.message);
    setStops(result.stops);
    setChosen(result.stops.findIndex((s) => Math.abs(s.position - stop.position) < 0.05));
    setSaid(`Tab stop set at ${tabStopWords({ ...stop, leader: undefined }, unit)}`);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = stops.length - 1;
    if (last < 0) return;
    const to =
      e.key === 'ArrowDown'
        ? chosen === null
          ? 0
          : Math.min(chosen + 1, last)
        : e.key === 'ArrowUp'
          ? chosen === null
            ? last
            : Math.max(chosen - 1, 0)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (to !== null) {
      e.preventDefault();
      choose(to);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && chosen !== null) {
      e.preventDefault();
      removeAt(chosen);
    }
  };

  const intervalValue = readIndentField(interval, unit);
  const intervalProblem =
    intervalValue === 0 ? `Enter a number from 0.01 to ${INDENT_FIELD_MAX[unit]}.` : null;
  const intervalBad = intervalValue === 'invalid' || intervalValue === 0 || intervalValue === null;
  const apply = () =>
    onApply({
      stops,
      // A field left as shown keeps the interval as it was, unrounded.
      interval:
        interval === shownInterval || typeof intervalValue !== 'number'
          ? reading.interval
          : ptOf(intervalValue, unit),
    });

  return (
    <OfficeDialog
      open={open}
      onClose={onClose}
      title="Tab stops"
      primary={{ label: 'Apply', onPress: apply, disabled: intervalBad }}
    >
      <div className="flex flex-col gap-4 pt-1">
        {reading.differ ? (
          <p className="text-supporting text-(--office-muted)">
            The paragraphs have different tab stops. Apply gives them these.
          </p>
        ) : null}
        <div
          role="listbox"
          aria-label="Tab stops"
          tabIndex={0}
          aria-activedescendant={chosen === null ? undefined : `${id}-stop-${chosen}`}
          onKeyDown={onKeyDown}
          className="max-h-48 min-h-24 overflow-y-auto rounded-control border border-(--office-line) py-1 outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        >
          {stops.length === 0 ? (
            <p className="px-3 py-1 text-body text-(--office-muted)">No tab stops</p>
          ) : (
            stops.map((stop, index) => (
              <div
                key={stop.position}
                id={`${id}-stop-${index}`}
                role="option"
                aria-selected={chosen === index}
                onClick={() => choose(index)}
                className={`cursor-pointer px-3 py-1 text-body text-(--office-ink) tabular-nums ${chosen === index ? 'bg-(--office-hover)' : ''}`}
              >
                {tabStopWords(stop, unit)}
              </div>
            ))
          )}
        </div>
        <div className="grid grid-cols-[auto_1fr] items-start gap-x-6 gap-y-3">
          <span className="pt-2 text-body">Position</span>
          {/* Enter in Position sets the stop typed, rather than applying the dialog. */}
          <div
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              e.stopPropagation();
              set();
            }}
          >
            <TextDocumentLengthField
              label="Position"
              value={position}
              unit={unit}
              onChange={setPosition}
            />
          </div>
          <label htmlFor={`${id}-align`} className="pt-2 text-body">
            Alignment
          </label>
          <select
            id={`${id}-align`}
            value={align}
            onChange={(e) => setAlign(e.target.value as TabAlign)}
            className={SELECT}
          >
            {ALIGNS.map((a) => (
              <option key={a} value={a}>
                {ALIGN_WORDS[a]}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-leader`} className="pt-2 text-body">
            Leader
          </label>
          <select
            id={`${id}-leader`}
            value={leader}
            onChange={(e) => setLeader(e.target.value as TabLeader | '')}
            className={SELECT}
          >
            <option value="">None</option>
            {LEADERS.map((l) => (
              <option key={l} value={l}>
                {capital(LEADER_WORDS[l])}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BUTTON}
            disabled={typeof typed !== 'number'}
            onClick={set}
          >
            Set
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={chosen === null}
            onClick={() => chosen !== null && removeAt(chosen)}
          >
            Remove
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={stops.length === 0}
            onClick={() => {
              setStops(TabStopList.clear());
              setChosen(null);
              setSaid('Every tab stop cleared');
            }}
          >
            Clear all
          </button>
        </div>
        <div className="grid grid-cols-[auto_1fr] items-start gap-x-6">
          <span className="pt-2 text-body">Default tab stops</span>
          <TextDocumentLengthField
            label="Default tab stops"
            value={interval}
            unit={unit}
            problem={intervalProblem}
            onChange={setInterval}
          />
        </div>
        <p role="status" className="sr-only">
          {said}
        </p>
      </div>
    </OfficeDialog>
  );
}
