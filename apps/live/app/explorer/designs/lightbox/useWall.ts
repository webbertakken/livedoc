'use client';

// The wall's size and the slider that sets it (docs/specs/013-workspace/explorer-designs.md "Lightbox"): kept in this
// browser, moved by the slider, by + and -, and by Ctrl or Cmd with the wheel; every picture on screen glides from
// where and how big it was, and the one the reader looks at stays put.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { track } from '@/lib/telemetry';
import { ENTRY_ATTRIBUTE } from '../../useExplorerSelection';
import { textScale } from '../kit/text-size';
import { WALL_STEPS, wallGrid, type WallGrid } from './wall';

const STORAGE_KEY = 'livedoc:v2:explorer-wall';
const GLIDE_MS = 220;
const WHEEL_STEP = 60;

function storedStep(): number {
  try {
    const step = Number(window.localStorage.getItem(STORAGE_KEY) ?? Number.NaN);
    if (Number.isInteger(step) && WALL_STEPS[step] !== undefined) return step;
  } catch (error) {
    console.warn('[explorer-wall] not readable', error);
  }
  return window.innerWidth < 640 ? 1 : 2;
}

const typing = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('input:not([type="range"]), textarea, [contenteditable="true"], [role="dialog"]');

export function useWall(wall: RefObject<HTMLDivElement | null>): {
  grid: WallGrid | null;
  step: number;
  setStep: (step: number) => void;
} {
  const [width, setWidth] = useState(0);
  const [step, setStepState] = useState(storedStep);
  const before = useRef<{ places: Map<string, DOMRect>; anchor: string | null } | null>(null);

  useLayoutEffect(() => {
    const el = wall.current;
    if (!el) return;
    // Told once at the start too, before the first paint.
    const resized = new ResizeObserver(() => setWidth(el.clientWidth));
    resized.observe(el);
    return () => resized.disconnect();
  }, [wall]);

  const setStep = useCallback(
    (next: number) => {
      const to = Math.min(WALL_STEPS.length - 1, Math.max(0, next));
      if (to === step) return;
      before.current = onScreen(wall.current);
      setStepState(to);
      track('Explorer', 'Changed', 'WallSize');
      try {
        window.localStorage.setItem(STORAGE_KEY, String(to));
      } catch (error) {
        console.warn('[explorer-wall] not kept', error);
      }
    },
    [step, wall],
  );

  // The new layout is there; put the page where the reader was looking, then play each picture from its old place.
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    const el = wall.current;
    if (!was || !el) return;
    if (was.anchor) {
      const now = el.querySelector(`[${ENTRY_ATTRIBUTE}="${CSS.escape(was.anchor)}"]`);
      if (now)
        window.scrollBy(0, now.getBoundingClientRect().top - was.places.get(was.anchor)!.top);
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const tile of el.querySelectorAll<HTMLElement>(`[${ENTRY_ATTRIBUTE}]`)) {
      const from = was.places.get(tile.getAttribute(ENTRY_ATTRIBUTE)!);
      if (!from) continue;
      const to = tile.getBoundingClientRect();
      tile.animate(
        [
          {
            transformOrigin: '0 0',
            transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`,
          },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        { duration: GLIDE_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  }, [step, wall]);

  useEffect(() => {
    let wheeled = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key === '+' || e.key === '=') setStep(step + 1);
      else if (e.key === '-') setStep(step - 1);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (!(e.target instanceof Node) || !wall.current?.contains(e.target)) return;
      e.preventDefault();
      wheeled += e.deltaY;
      if (Math.abs(wheeled) < WHEEL_STEP) return;
      setStep(step + (wheeled < 0 ? 1 : -1));
      wheeled = 0;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [step, setStep, wall]);

  const grid = useMemo(
    () => (width > 0 ? wallGrid(width, step, textScale()) : null),
    [width, step],
  );
  return { grid, step, setStep };
}

/** Where the pictures on screen stand, and the one to hold still: the focused or pointed-at one, else the middle. */
function onScreen(wall: HTMLElement | null) {
  const places = new Map<string, DOMRect>();
  if (!wall) return { places, anchor: null };
  const middle = window.innerHeight / 2;
  let nearest: { id: string; off: number } | null = null;
  for (const tile of wall.querySelectorAll<HTMLElement>(`[${ENTRY_ATTRIBUTE}]`)) {
    const box = tile.getBoundingClientRect();
    if (box.bottom < 0 || box.top > window.innerHeight) continue;
    const id = tile.getAttribute(ENTRY_ATTRIBUTE)!;
    places.set(id, box);
    const off = tile.matches(':hover, :focus-within')
      ? -1
      : Math.abs((box.top + box.bottom) / 2 - middle);
    if (!nearest || off < nearest.off) nearest = { id, off };
  }
  return { places, anchor: nearest?.id ?? null };
}
