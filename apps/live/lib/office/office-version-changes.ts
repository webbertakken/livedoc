// What every office kind's version history says and listens for between a version's changes (docs/specs/
// 012-collaboration/review-surfaces.md "Version history", "The keys"): the keys' registry rows, answered inside the
// mode, and what is said when the keys find nothing drawn.

/** Said when the keys find no change drawn (default copy). */
export const NO_CHANGES_SHOWN = 'No changes shown';

/** The registry rows of the keys between changes, answered inside the mode (review-surfaces.md "The keys"). */
export const VERSION_CHANGE_KEY_ROWS = {
  next: 'move-to-next-edit',
  previous: 'move-to-previous-edit',
} as const;
