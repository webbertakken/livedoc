// The office title row's round button, its shape and focus alone: 32 px, 44 px reach on touch.
export const OFFICE_ROUND_BUTTON =
  'relative flex size-field shrink-0 items-center justify-center rounded-full outline-none touch-target focus-visible:ring-2 focus-visible:ring-(--office-focus)';

// A round icon button of the office title row, in the row's icon ink.
export const OFFICE_ICON_BUTTON = `${OFFICE_ROUND_BUTTON} text-(--office-icon) hover:bg-(--office-hover) aria-pressed:text-(--office-ink)`;
