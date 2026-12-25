'use client';

import { useExplorer } from '../../ExplorerContext';
import { LensField, type LensFieldLook } from '../../lens/LensField';

/** The lens field (docs/specs/013-workspace/explorer-filters.md "The field") as a design's bar draws it. */
export const BAR_FIELD: LensFieldLook = {
  wrap: 'relative w-full',
  box: 'h-field gap-2 rounded-control border border-slate-300 bg-white pl-2 pr-1 text-body transition-colors focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/40 dark:border-slate-600 dark:bg-slate-900',
  glyph: 16,
  input: 'text-body',
};

export function BarSearch({
  look = BAR_FIELD,
  autoFocus,
}: {
  look?: LensFieldLook;
  autoFocus?: boolean;
}) {
  const { lens, lensResult } = useExplorer();
  return (
    <LensField
      lens={lens}
      subjects={lensResult.subjects}
      look={look}
      {...(autoFocus === undefined ? {} : { autoFocus })}
    />
  );
}
