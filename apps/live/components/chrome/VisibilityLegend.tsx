'use client';

// The visibility pill's legend (docs/specs/006-document/offline-mode.md "The visibility legend"): who can see
// this document. A hero in the current state's tone draws its reach as rings around you, lit out to how far
// the document goes; under it the audiences sit on one scale from Just You to the Team, the current stop
// filled to, and hovering a stop shows that audience in the hero. A tab somebody else can open in another document is
// named between the two. This Browser stands apart below, the
// deliberate opt-out; then, for someone who may share, Change Who Can See This opens Share. For the eye only:
// the pill carries the current state's words for assistive technology and opens Share itself.
import { useState, type ReactNode } from 'react';
import { ChevronRightIcon, lucideGlyph, SOLID_BRAND_DARK_CONTROL } from '@livedoc/ui';
import { lucideLink, lucideLock, lucideUsers } from '@livedoc/icons/lucide';
import { ThisBrowserIcon } from '@/components/primitives/explorer-icons';
import type { SharedTabReach } from '@livedoc/api-schema';
import { reachException, reachLines } from '@/lib/shared-tabs-reach';
import { SHARE_STATE_META, type ShareState } from './share-states';

const LockGlyph = lucideGlyph(lucideLock, 14);
const LinkGlyph = lucideGlyph(lucideLink, 14);
const TeamGlyph = lucideGlyph(lucideUsers, 14);

// The audiences from narrowest to widest; This Browser is the opt-out beside them.
const LADDER: readonly ShareState[] = ['private', 'shared', 'team'];

// Each state's look: its glyph, its stop on the scale, the hero's wash, and its ink for the rings.
const LOOK: Record<
  ShareState,
  { icon: ReactNode; reach: string; stop: string; hero: string; ink: string; eyebrow: string }
> = {
  private: {
    icon: <LockGlyph />,
    reach: 'Just you',
    stop: 'bg-slate-600 text-white ring-slate-200 dark:bg-slate-300 dark:text-slate-900 dark:ring-slate-600',
    hero: 'from-slate-100 to-white dark:from-slate-800 dark:to-slate-900',
    ink: 'text-slate-500 dark:text-slate-300',
    eyebrow: 'text-slate-500 dark:text-slate-400',
  },
  shared: {
    icon: <LinkGlyph />,
    reach: 'Link',
    stop: 'bg-emerald-600 text-white ring-emerald-200 dark:bg-emerald-400 dark:text-emerald-950 dark:ring-emerald-500/40',
    hero: 'from-emerald-50 to-white dark:from-emerald-500/15 dark:to-slate-900',
    ink: 'text-emerald-600 dark:text-emerald-300',
    eyebrow: 'text-emerald-700 dark:text-emerald-300',
  },
  team: {
    icon: <TeamGlyph />,
    reach: 'Team',
    stop: 'bg-brand-700 text-white ring-brand-200 dark:bg-brand-600 dark:ring-brand-500/40',
    hero: 'from-brand-50 to-white dark:from-brand-500/15 dark:to-slate-900',
    ink: 'text-brand-700 dark:text-brand-300',
    eyebrow: 'text-brand-700 dark:text-brand-300',
  },
  offline: {
    icon: <ThisBrowserIcon size={14} />,
    reach: 'This Browser',
    stop: 'bg-amber-500 text-white ring-amber-200 dark:bg-amber-400 dark:text-amber-950 dark:ring-amber-500/40',
    hero: 'from-amber-50 to-white dark:from-amber-500/15 dark:to-slate-900',
    ink: 'text-amber-600 dark:text-amber-300',
    eyebrow: 'text-amber-700 dark:text-amber-300',
  },
};

// The reach picture: you at the centre and a ring per wider audience, lit out to the state's own. This
// Browser has no reach past you: the browser window holds you, the rings all dark.
function ReachRings({ state }: { state: ShareState }) {
  const lit = LADDER.indexOf(state);
  const look = LOOK[state];
  const radii = [18, 29];
  return (
    <svg viewBox="0 0 72 72" aria-hidden className={`h-[72px] w-[72px] shrink-0 ${look.ink}`}>
      {radii.map((r, i) => {
        const on = i < lit;
        return (
          <circle
            key={r}
            cx="36"
            cy="36"
            r={r}
            fill={on ? 'currentColor' : 'none'}
            fillOpacity={on ? 0.08 + (radii.length - i) * 0.03 : 0}
            stroke="currentColor"
            strokeOpacity={on ? 0.55 : 0.18}
            strokeWidth={on ? 1.5 : 1}
            strokeDasharray={on ? undefined : '2 3'}
            className="transition-[fill-opacity,stroke-opacity] duration-short"
          />
        );
      })}
      {/* The audience on the outermost lit ring: a few people dotted round it. */}
      {lit > 0
        ? [0, 1, 2, 3, 4].slice(0, lit + 1).map((n) => {
            const r = radii[lit - 1]!;
            const a = (-60 + n * 72) * (Math.PI / 180);
            return (
              <circle
                key={n}
                cx={36 + r * Math.cos(a)}
                cy={36 + r * Math.sin(a)}
                r="2.6"
                fill="currentColor"
              />
            );
          })
        : null}
      <circle cx="36" cy="36" r="8" fill="currentColor" />
      <circle cx="36" cy="33.5" r="2.4" fill="white" className="dark:fill-slate-900" />
      <path d="M31.8 40.2a4.6 4.6 0 0 1 8.4 0" fill="white" className="dark:fill-slate-900" />
    </svg>
  );
}

function Hero({
  state,
  current,
  exception,
}: {
  state: ShareState;
  current: ShareState;
  exception: string;
}) {
  const look = LOOK[state];
  return (
    <div
      data-legend-hero={state}
      className={`flex items-center gap-3 rounded-t-surface bg-gradient-to-b px-4 pb-3 pt-4 transition-colors duration-short ${look.hero}`}
    >
      <ReachRings state={state} />
      {/* Every state's words share one grid cell, only the shown one visible, so the hero keeps the tallest's
          height and the popover never changes size as the stops are hovered; each is centred in it, so a shorter
          one sits level with the rings rather than at the top. */}
      <div className="grid min-w-0 flex-1">
        {HERO_STATES.map((s) => (
          <HeroText
            key={s}
            state={s}
            current={s === current}
            shown={s === state}
            exception={s === current && s === 'private' ? exception : ''}
          />
        ))}
      </div>
    </div>
  );
}

const HERO_STATES: readonly ShareState[] = [...LADDER, 'offline'];

function HeroText({
  state,
  current,
  shown,
  exception,
}: {
  state: ShareState;
  current: boolean;
  shown: boolean;
  exception: string;
}) {
  const m = SHARE_STATE_META[state];
  const look = LOOK[state];
  return (
    <div
      className={`min-w-0 self-center [grid-area:1/1] ${shown ? '' : 'invisible'}`}
      aria-hidden={shown ? undefined : true}
    >
      <p className={`text-supporting ${look.eyebrow}`}>
        {current ? 'Who Can See This' : 'If It Were'}
      </p>
      <p className="mt-0.5 flex items-center gap-2 text-panel-title text-slate-900 dark:text-slate-50">
        <span className={look.ink}>{look.icon}</span>
        {m.label}
      </p>
      <p className="mt-1 text-supporting text-slate-600 dark:text-slate-300">
        {exception ? m.description.replace(/\.$/, `${exception}.`) : m.description}
      </p>
    </div>
  );
}

// The audiences on one scale, the track filled up to the current stop.
function ReachScale({
  current,
  peek,
  onPeek,
}: {
  current: ShareState;
  peek: ShareState | null;
  onPeek: (state: ShareState | null) => void;
}) {
  const at = LADDER.indexOf(current);
  const fill = at <= 0 ? 0 : (at / (LADDER.length - 1)) * 100;
  return (
    <div className="px-4 pb-1 pt-3">
      <div className="relative">
        {/* The track runs between the first and last stops' centres. */}
        <span className="absolute left-[16.667%] right-[16.667%] top-[13px] h-1 rounded-full bg-slate-100 dark:bg-slate-800">
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-slate-400 via-emerald-400 to-brand-500 dark:from-slate-500 dark:via-emerald-500 dark:to-brand-400"
            style={{ width: `${fill}%` }}
          />
        </span>
        <ol className="relative grid grid-cols-3" onMouseLeave={() => onPeek(null)}>
          {LADDER.map((s, i) => {
            const on = s === current;
            const reached = at >= 0 && i <= at;
            const peeked = s === peek && !on;
            return (
              <li
                key={s}
                data-current={on ? '' : undefined}
                onMouseEnter={() => onPeek(s)}
                className="group flex cursor-default flex-col items-center gap-2"
              >
                <span
                  className={`flex items-center justify-center rounded-full transition duration-micro group-hover:scale-110 ${
                    on
                      ? `size-row -mt-0.5 shadow-md ring-4 ${LOOK[s].stop}`
                      : peeked
                        ? `size-chip ring-2 ${LOOK[s].stop}`
                        : reached
                          ? 'size-chip bg-white text-slate-600 ring-2 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-600'
                          : 'size-chip bg-white text-slate-400 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700'
                  }`}
                >
                  {LOOK[s].icon}
                </span>
                <span
                  className={`text-supporting ${
                    on ? 'text-slate-900 dark:text-slate-50' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {LOOK[s].reach}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

// This Browser, apart from the scale: the document never leaves this browser.
function ThisBrowserRow({
  current,
  onPeek,
}: {
  current: boolean;
  onPeek: (state: ShareState | null) => void;
}) {
  const m = SHARE_STATE_META.offline;
  return (
    <div
      data-current={current ? '' : undefined}
      onMouseEnter={() => onPeek('offline')}
      onMouseLeave={() => onPeek(null)}
      className={`mx-3 mt-3 flex items-center gap-3 rounded-menu px-3 py-2 transition-colors ${
        current
          ? 'bg-amber-50 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/30'
          : 'bg-slate-50 hover:bg-amber-50/60 dark:bg-slate-800/50 dark:hover:bg-amber-500/10'
      }`}
    >
      <span
        className={`flex size-chip shrink-0 items-center justify-center rounded-full ${
          current
            ? LOOK.offline.stop
            : 'bg-white text-amber-600 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-amber-300 dark:ring-amber-500/30'
        }`}
      >
        {LOOK.offline.icon}
      </span>
      <span className="min-w-0 flex-1 text-supporting text-slate-600 dark:text-slate-300">
        <span className="text-slate-800 dark:text-slate-100">
          {current ? m.label : `Or ${m.label}`}
        </span>
        {': '}
        {current ? 'saved only here, never on our servers.' : 'never leaves this browser.'}
      </span>
    </div>
  );
}

export function VisibilityLegend({
  current,
  onManage,
  align = 'center',
  above = false,
  reach = [],
}: {
  current: ShareState;
  // Centred under the pill (the header), under the top bar's share-state icon (`title`: from its left edge on a phone,
  // where the icon sits beside the brand, centred from `sm` up), or laid out by a host that places it (`floating`: the
  // Explorer's card portals it over the panel, whose scroll would clip it).
  align?: 'center' | 'title' | 'floating';
  // Over the pill rather than under it (a host that places it itself says nothing).
  above?: boolean;
  // Opens Share; absent where the reader may not change who can see the document.
  onManage?: () => void;
  // Where somebody else can open one of its tabs (docs/specs/006-document/tab-document-many-to-many.md "Who else can
  // open a tab").
  reach?: readonly SharedTabReach[];
}) {
  // A hovered stop shows its audience in the hero; leaving puts the current state back.
  const [peek, setPeek] = useState<ShareState | null>(null);
  const shown = peek ?? current;
  return (
    // The padding bridges the gap to the pill, so the pointer can cross into the legend.
    <div
      aria-hidden
      data-visibility-legend=""
      className={`w-[20rem] max-w-[calc(100vw-2rem)] text-left ${above ? 'bottom-full pb-2' : 'top-full pt-2'} ${
        align === 'floating'
          ? ''
          : align === 'title'
            ? 'absolute z-10 -left-2 sm:left-1/2 sm:-translate-x-1/2'
            : 'absolute z-10 left-1/2 -translate-x-1/2'
      }`}
    >
      <div className="animate-dialog-in overflow-hidden rounded-surface border border-slate-200 bg-white pb-3 shadow-2xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/50">
        <Hero state={shown} current={current} exception={reachException(reach)} />
        {reach.length > 0 ? (
          <div className="mx-3 mt-1 flex flex-col gap-1 rounded-menu bg-slate-50 px-3 py-2 text-supporting text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
            {reachLines(reach).map((line) => (
              <p key={line} className="break-words">
                {line}
              </p>
            ))}
          </div>
        ) : null}
        <ReachScale current={current} peek={peek} onPeek={setPeek} />
        <ThisBrowserRow current={current === 'offline'} onPeek={setPeek} />
        {onManage ? (
          <div className="px-3 pt-3">
            <button
              type="button"
              tabIndex={-1}
              onClick={onManage}
              className={`group flex w-full items-center justify-center gap-2 rounded-menu bg-brand-700 px-3 py-2 text-supporting text-white shadow-sm shadow-brand-500/30 transition hover:bg-brand-800 ${SOLID_BRAND_DARK_CONTROL}`}
            >
              Change Who Can See This
              <span className="transition-transform duration-micro group-hover:translate-x-0.5">
                <ChevronRightIcon size={13} />
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
