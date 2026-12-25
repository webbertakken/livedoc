'use client';

import { Tooltip } from '@livedoc/ui';
import { ImageIcon } from '@/components/primitives/explorer-icons';
import { WALL_STEPS } from './wall';

/** How large the pictures are (docs/specs/013-workspace/explorer-designs.md "Lightbox"). */
export function WallSlider({ step, setStep }: { step: number; setStep: (step: number) => void }) {
  const end = 'shrink-0 text-slate-600 dark:text-slate-300';
  return (
    <Tooltip label="Picture size">
      <label className="flex items-center gap-2">
        <span aria-hidden className={end}>
          <ImageIcon size={11} />
        </span>
        <input
          type="range"
          aria-label="Picture size"
          min={0}
          max={WALL_STEPS.length - 1}
          step={1}
          value={step}
          onChange={(e) => setStep(Number(e.target.value))}
          className="lightbox-zoom w-24 rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        />
        <span aria-hidden className={end}>
          <ImageIcon size={17} />
        </span>
      </label>
    </Tooltip>
  );
}
