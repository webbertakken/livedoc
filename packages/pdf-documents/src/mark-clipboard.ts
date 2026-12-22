// Marks on the clipboard (docs/specs/035-pdf-documents/marks.md "Changing a mark": Copy, cut, paste, duplicate): which
// marks a copy takes, each as it travels, who made it left behind; and each made a new mark of the person who pastes,
// moved where it lands, its group made anew. Pure; plain values.
import type { PagePoint } from './engine-contract';
import { Mark, type Box } from './mark';
import { MarkPlace } from './mark-place';
import type { PageName } from './page-name';

/** The kinds a copy takes: the marks drawn on a page of their own, not on its words nor their thread's. */
const TAKEN = new Set<Mark['kind']>([
  'drawing',
  'line',
  'arrow',
  'rectangle',
  'ellipse',
  'area',
  'polygon',
  'cloud',
  'polyline',
  'text',
  'callout',
  'stamp',
]);

/** Who pastes, and when: what a pasted mark is made by. */
export type MarkPaster = {
  readonly author: string;
  readonly authorKey: string | null;
  readonly now: number;
  /** A fresh id, for each mark and each group made. */
  readonly fresh: () => string;
};

export const MarkClipboard = {
  /** Whether a copy takes `mark`: one of its kinds, and no drawn signature or initials. */
  takes: (mark: Mark): boolean =>
    TAKEN.has(mark.kind) && !(mark.kind === 'stamp' && mark.signing !== undefined),

  /** A mark as the clipboard holds it: who made it, its key, its lock and its order left behind. */
  travelling: (mark: Mark): Mark => {
    const { authorKey: _key, locked: _locked, order: _order, ...rest } = mark;
    return { ...rest, author: '' };
  },

  /** A mark the clipboard holds, as read; null where it is none a copy takes. */
  read: (value: unknown): Mark | null => {
    const mark = Mark.parse(value);
    return mark && MarkClipboard.takes(mark) ? MarkClipboard.travelling(mark) : null;
  },

  /** The box around the marks. */
  box: (marks: readonly Mark[]): Box => {
    const boxes = marks.map(Mark.bounds);
    return [
      Math.min(...boxes.map((box) => box[0])),
      Math.min(...boxes.map((box) => box[1])),
      Math.max(...boxes.map((box) => box[2])),
      Math.max(...boxes.map((box) => box[3])),
    ];
  },

  /**
   * The marks made new on `page` by `paster`, moved `by`, held on `bounds` (the page's box): fresh ids, the paster's
   * name and key, made now; marks that shared a group share a new one, a group of one is none.
   */
  pasted: (
    marks: readonly Mark[],
    page: PageName,
    by: PagePoint,
    bounds: Box,
    paster: MarkPaster,
  ): Mark[] => {
    const held = MarkPlace.held(marks, by, bounds);
    const sizes = new Map<string, number>();
    for (const { group } of marks) if (group) sizes.set(group, (sizes.get(group) ?? 0) + 1);
    const groups = new Map(
      [...sizes].filter(([, size]) => size > 1).map(([group]) => [group, paster.fresh()]),
    );
    return marks.map((mark): Mark => {
      const { group, authorKey: _key, locked: _locked, order: _order, ...rest } = mark;
      const regrouped = group ? groups.get(group) : undefined;
      return {
        ...rest,
        ...MarkPlace.moved(mark, held),
        id: paster.fresh(),
        page,
        author: paster.author,
        ...Mark.keyed(paster.authorKey),
        ...(regrouped ? { group: regrouped } : {}),
        createdAt: paster.now,
        modifiedAt: paster.now,
      };
    });
  },
} as const;
