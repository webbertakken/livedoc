'use client';

// The year ribbon (docs/specs/013-workspace/explorer-designs.md "Daybook"): a bar a week for a year, longer for more
// documents, solid by hand and pale for generated. A press goes to a week; a bracket follows the days on screen.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { track } from '@/lib/telemetry';
import type { PaneDocument } from '../../views';
import { barShare, RIBBON_WEEKS, ribbonWeeks, weekIndexOf, type RibbonWeek } from './year';
import { textPx } from '../kit/text-size';
import { DAYBOOK_ROW_PX } from './DaybookStream';

const WEEK_PX = 9;
const BAR_MAX_PX = 88;
const LABEL_PX = 36;

const readout = (week: RibbonWeek): string => {
  const from = new Date(week.from).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const all = week.byHand + week.generated;
  if (all === 0) return `${from}: nothing`;
  return week.generated > 0 ? `${from}: ${all}, ${week.generated} generated` : `${from}: ${all}`;
};

export function YearRibbon({
  documents,
  now,
  stream,
  onJump,
}: {
  documents: PaneDocument[];
  now: number;
  stream: RefObject<HTMLDivElement | null>;
  /** Goes to the newest document changed before an instant. */
  onJump: (until: number) => void;
}) {
  const weeks = useMemo(() => ribbonWeeks(documents, now), [documents, now]);
  const most = Math.max(...weeks.map((w) => w.byHand + w.generated));
  const [hovered, setHovered] = useState<number | null>(null);
  const bracket = useRef<HTMLSpanElement>(null);
  useBracket(bracket, stream, documents, now);
  const go = (index: number) => {
    const week = weeks[index];
    if (!week) return;
    track('Explorer', 'Selected', 'RibbonWeek');
    onJump(index === 0 ? Number.POSITIVE_INFINITY : weeks[index - 1]!.from);
  };
  const weekAt = (e: { clientY: number; currentTarget: Element }) =>
    Math.min(
      RIBBON_WEEKS - 1,
      Math.max(0, Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / WEEK_PX)),
    );
  return (
    <aside aria-label="The past year" className="hidden lg:block">
      <div className="sticky top-22 pt-1">
        <p className="mb-3 h-icon-row truncate text-supporting tabular-nums text-slate-500 dark:text-slate-400">
          {hovered === null ? 'The past year' : readout(weeks[hovered]!)}
        </p>
        <div
          className="relative cursor-pointer"
          style={{ height: RIBBON_WEEKS * WEEK_PX }}
          onPointerMove={(e) => setHovered(weekAt(e))}
          onPointerLeave={() => setHovered(null)}
          onClick={(e) => go(weekAt(e))}
        >
          <span
            ref={bracket}
            aria-hidden
            className="pointer-events-none absolute left-7 right-0 top-0 origin-top rounded-control bg-slate-200/60 opacity-0 motion-safe:transition-[transform,height] motion-safe:duration-micro motion-safe:ease-out dark:bg-slate-700/50"
          />
          {weeks.map((week, i) => (
            <span
              key={week.from}
              aria-hidden
              className="absolute left-0 flex items-center"
              style={{ top: i * WEEK_PX, height: WEEK_PX }}
            >
              <span style={{ width: LABEL_PX }} />
              <Bar week={week} most={most} hovered={hovered === i} />
            </span>
          ))}
          {weeks.map((week, i) =>
            week.month ? (
              <button
                key={week.month + i}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  go(i);
                }}
                aria-label={`Go to ${new Date(week.from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`}
                className="absolute left-0 -translate-y-1/2 rounded-control text-supporting text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-400 dark:hover:text-slate-50"
                style={{ top: i * WEEK_PX + WEEK_PX / 2 }}
              >
                {week.month}
              </button>
            ) : null,
          )}
        </div>
        <p className="mt-4 flex flex-col gap-1 text-supporting text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-1 w-4 rounded-full bg-brand-600 dark:bg-brand-400" />
            By hand
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-1 w-4 rounded-full bg-[var(--daybook-generated)]" />
            Generated
          </span>
        </p>
      </div>
    </aside>
  );
}

function Bar({ week, most, hovered }: { week: RibbonWeek; most: number; hovered: boolean }) {
  const all = week.byHand + week.generated;
  const length = barShare(all, most) * BAR_MAX_PX;
  const hand = all === 0 ? 0 : (week.byHand / all) * length;
  const height = hovered ? 'h-1.5' : 'h-1';
  return all === 0 ? (
    <span className="size-0.5 rounded-full bg-slate-300 dark:bg-slate-600" />
  ) : (
    <span
      className={`flex gap-0.5 overflow-hidden rounded-full ${height}`}
      style={{ width: Math.max(4, length) }}
    >
      {hand > 0 ? (
        <span className="h-full bg-brand-600 dark:bg-brand-400" style={{ width: hand }} />
      ) : null}
      <span
        className="h-full flex-1 bg-[var(--daybook-generated)] empty:block"
        hidden={week.generated === 0}
      />
    </span>
  );
}

/** Keeps the bracket on the weeks whose documents are on screen, moving it once a frame at most. */
function useBracket(
  bracket: RefObject<HTMLSpanElement | null>,
  stream: RefObject<HTMLDivElement | null>,
  documents: PaneDocument[],
  now: number,
) {
  useEffect(() => {
    let frame = 0;
    const place = () => {
      frame = 0;
      const mark = bracket.current;
      const rows = stream.current?.querySelectorAll<HTMLElement>('[data-rows]');
      if (!mark || !rows) return;
      const rowPx = textPx(DAYBOOK_ROW_PX);
      let index = 0;
      let first = -1;
      let last = -1;
      for (const group of rows) {
        const box = group.getBoundingClientRect();
        const count = Math.round(box.height / rowPx);
        if (box.bottom > 64 && box.top < window.innerHeight) {
          const from = Math.max(0, Math.floor((64 - box.top) / rowPx));
          const to = Math.min(count - 1, Math.floor((window.innerHeight - box.top) / rowPx));
          if (first === -1) first = index + from;
          last = index + to;
        } else if (first !== -1) break;
        index += count;
      }
      const newest = documents[first];
      const oldest = documents[Math.min(last, documents.length - 1)];
      if (!newest || !oldest) {
        mark.style.opacity = '0';
        return;
      }
      const top = weekIndexOf(newest.savedAt, now);
      const bottom = Math.min(RIBBON_WEEKS - 1, weekIndexOf(oldest.savedAt, now));
      mark.style.opacity = '1';
      mark.style.transform = `translateY(${top * WEEK_PX}px)`;
      mark.style.height = `${Math.max(1, bottom - top + 1) * WEEK_PX}px`;
    };
    const ask = () => {
      frame ||= requestAnimationFrame(place);
    };
    ask();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
    };
  }, [bracket, stream, documents, now]);
}
