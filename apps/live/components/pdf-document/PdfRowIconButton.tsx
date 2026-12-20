'use client';

// A row's small icon button with its tooltip (docs/specs/035-pdf-documents/reading-surface.md): Move up, Move down or
// Remove beside a row of a list, named for a screen reader by its label, dimmed where it has nothing to do.
import type { ReactNode } from 'react';
import type { IconPrim } from '@livedoc/icons';
import { Glyph, Prims, Tooltip } from '@livedoc/ui';

const ICON_BUTTON =
  'relative flex size-row touch-target-y shrink-0 items-center justify-center rounded-control text-(--office-icon) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent';

export function PdfRowIconButton({
  label,
  icon,
  data,
  disabled,
  onPress,
}: {
  label: string;
  icon: readonly IconPrim[];
  // The data attribute a test finds it by, `data-combine-up`.
  data: `data-${string}`;
  disabled: boolean;
  onPress: () => void;
}): ReactNode {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onPress}
        className={ICON_BUTTON}
        {...{ [data]: '' }}
      >
        <Glyph size={18} units={24}>
          <Prims prims={icon} />
        </Glyph>
      </button>
    </Tooltip>
  );
}
