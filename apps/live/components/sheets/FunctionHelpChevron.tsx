'use client';

// The function help card's chevron (docs/specs/029-sheets/surface.md "Formula bar", D813): makes the card compact,
// its syntax alone, and full again, as F1 does. Taken on the pointer's press so the edit keeps its focus; the keys
// reach it through F1, as Tab in an edit saves the cell.
import { ChevronDownIcon, Tooltip } from '@livedoc/ui';
import { debugLog } from '@/lib/debug-log';
import { useSheetController } from './sheet-controller';
import { toggleFunctionHelpSize } from './function-help-pref';

export function FunctionHelpChevron({ compact }: { compact: boolean }) {
  const c = useSheetController();
  return (
    <Tooltip label={compact ? 'Full help (F1)' : 'Compact help (F1)'}>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Full help"
        aria-expanded={!compact}
        className="absolute right-1 top-1 grid h-chip w-chip place-items-center rounded-control hover:bg-black/5 dark:hover:bg-white/10"
        style={{ color: c.palette.muted }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          debugLog('[sheet] function help', { key: 'chevron', compact: !compact });
          toggleFunctionHelpSize();
        }}
      >
        <span aria-hidden style={compact ? undefined : { transform: 'rotate(180deg)' }}>
          <ChevronDownIcon size={12} />
        </span>
      </button>
    </Tooltip>
  );
}
