// Text boxes on the clipboard (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": Copy, Paste, What
// travels): each box as an added box holds it, with the box around its outline as it stood when copied, which holds a
// paste on its page without laying the box out again; read back checked as a string this never wrote, and moved as a
// paste lands. Pure; plain values.
import { AddedTextBox, type AddedTextBoxEntry } from './added-text-box';
import type { PagePoint } from './engine-contract';
import { PDF_MAX_COORDINATE } from './limits';
import type { ObjectBounds } from './object-place';

/** A text box as the clipboard holds it: an added box's entry, and the box around its outline as it stood. */
export type ClipboardTextBox = {
  readonly entry: AddedTextBoxEntry;
  /** `[left, bottom, right, top]` in page space. */
  readonly bounds: ObjectBounds;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

/** Bounds as the clipboard may hold them: four coordinates, left of right and below top; null otherwise. */
function boundsOf(value: unknown): ObjectBounds | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [left, bottom, right, top] = value as unknown[];
  if (!coordinate(left) || !coordinate(bottom) || !coordinate(right) || !coordinate(top))
    return null;
  return left <= right && bottom <= top ? [left, bottom, right, top] : null;
}

export const TextBoxClipboard = {
  /** A box as copied: its entry, and the box around `corners`, its outline as it stands. */
  of: (entry: AddedTextBoxEntry, corners: readonly PagePoint[]): ClipboardTextBox => ({
    entry,
    bounds: [
      Math.min(...corners.map(({ x }) => x)),
      Math.min(...corners.map(({ y }) => y)),
      Math.max(...corners.map(({ x }) => x)),
      Math.max(...corners.map(({ y }) => y)),
    ],
  }),

  /** A box as the clipboard may hold it, its entry rebuilt as an added box reads it; null where it is none. */
  read: (value: unknown): ClipboardTextBox | null => {
    if (!isRecord(value)) return null;
    const entry = AddedTextBox.parse(value.entry);
    const bounds = boundsOf(value.bounds);
    return entry && bounds ? { entry, bounds } : null;
  },

  /** The box moved `by` across and up its page, its words, look and format kept. */
  moved: (box: ClipboardTextBox, by: PagePoint): ClipboardTextBox => {
    const { entry, bounds } = box;
    const [left, bottom, right, top] = bounds;
    return {
      entry: { ...entry, at: [entry.at[0] + by.x, entry.at[1] + by.y] },
      bounds: [left + by.x, bottom + by.y, right + by.x, top + by.y],
    };
  },
} as const;
