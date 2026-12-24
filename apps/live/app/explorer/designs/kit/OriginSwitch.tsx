'use client';

// The origin switch (docs/specs/013-workspace/explorer-designs.md "Whose work it is"): All, By You, Generated and
// Others over any list of documents, each with its count; the mark glides to the one chosen.
import { useRef, type KeyboardEvent } from 'react';
import { ORIGIN_LABELS, ORIGINS, setOrigin, type Origin, type OriginCounts } from './origin';
import { useGlide } from './useGlide';

export type OriginSwitchLook = {
  /** The row of choices. */
  host: string;
  choice: string;
  chosen: string;
  /** The mark that glides behind or under the choice. */
  mark: string;
  count: string;
};

export function OriginSwitch({
  origin,
  counts,
  look,
}: {
  origin: Origin;
  counts: OriginCounts;
  look: OriginSwitchLook;
}) {
  const host = useRef<HTMLDivElement>(null);
  const glide = useGlide(
    host,
    '[aria-checked="true"]',
    `${origin} ${Object.values(counts).join()}`,
  );
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const next = ORIGINS[(ORIGINS.indexOf(origin) + step + ORIGINS.length) % ORIGINS.length]!;
    setOrigin(next);
    host.current?.querySelector<HTMLElement>(`[data-origin="${next}"]`)?.focus();
  };
  return (
    <div
      ref={host}
      role="radiogroup"
      aria-label="Whose documents"
      onKeyDown={move}
      // With nothing to split, its place is kept and it says nothing.
      className={`relative isolate flex items-center ${look.host} ${counts.all === 0 && origin === 'all' ? 'invisible' : ''}`}
    >
      <span
        ref={glide}
        aria-hidden
        className={`pointer-events-none absolute left-0 top-0 -z-10 opacity-0 motion-safe:transition-[transform,width] motion-safe:duration-short motion-safe:ease-out ${look.mark}`}
      />
      {ORIGINS.map((choice) => {
        const chosen = choice === origin;
        const none = counts[choice] === 0 && !chosen;
        return (
          <button
            key={choice}
            type="button"
            role="radio"
            data-origin={choice}
            aria-checked={chosen}
            tabIndex={chosen ? 0 : -1}
            onClick={() => setOrigin(choice)}
            className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-body transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 pointer-coarse:min-h-11 ${look.choice} ${
              chosen
                ? look.chosen
                : none
                  ? 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            {ORIGIN_LABELS[choice]}
            <span className={`tabular-nums ${look.count}`}>{counts[choice]}</span>
          </button>
        );
      })}
    </div>
  );
}
