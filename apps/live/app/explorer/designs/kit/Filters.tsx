'use client';

// The lens's chips behind one button (docs/specs/013-workspace/explorer-filters.md "The chip row"): a design shows them
// when they are asked for, or already narrow the list.
import { BAR_BUTTON } from '@/components/chrome/bar-button';
import { useMemo, useState } from 'react';
import { lensChips } from '@livedoc/explorer-lens';
import { Tooltip } from '@livedoc/ui';
import { FilterIcon } from '@/components/primitives/explorer-icons';
import { useExplorer } from '../../ExplorerContext';
import { chooseChipValue } from '../../lens/field-model';
import { LensChips } from '../../lens/LensChips';

export function useFilters(): { open: boolean; toggle: () => void } {
  const { lens } = useExplorer();
  const [asked, setAsked] = useState(false);
  const set = Object.values(lens.parsed.lens.filters).some((values) => values.length > 0);
  // A word that is no filter is said beside the chips, so they show for it too.
  const open = asked || set || lens.parsed.issues.length > 0;
  return { open, toggle: () => setAsked((a) => !a) };
}

export function FilterToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Tooltip label="Filter">
      <button
        type="button"
        aria-label="Filter"
        aria-expanded={open}
        onClick={onToggle}
        className={BAR_BUTTON}
      >
        <FilterIcon />
      </button>
    </Tooltip>
  );
}

export function FilterChips({ open, wrap = false }: { open: boolean; wrap?: boolean }) {
  const { lens, lensResult } = useExplorer();
  const chips = useMemo(() => lensChips(lens.parsed, lens.context), [lens.parsed, lens.context]);
  if (!open) return null;
  // The state in an empty list's place names those words itself (ListState.tsx).
  const saidBelow = lensResult.active && lensResult.shown === 0 && !lensResult.empty;
  return (
    <LensChips
      chips={chips}
      issues={saidBelow ? [] : lens.parsed.issues}
      active={lensResult.active || lens.input.trim() !== ''}
      onChoose={(dimension, value) =>
        lens.setInput(chooseChipValue(lens.input, dimension, value, lens.context))
      }
      onClear={() => lens.setInput('')}
      wrap={wrap}
    />
  );
}
