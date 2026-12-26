// docs/specs/013-workspace/empty-document-cleanup.md "Which documents": what a sheet holds beside its cells.
import { describe, expect, it } from 'vitest';
import { emptyLayout } from './sheet';
import { SHEET_LAYOUT_LOOK } from './sheet-content';

describe('SHEET_LAYOUT_LOOK', () => {
  it('names everything a new sheet is laid out with', () => {
    expect(Object.keys(emptyLayout()).filter((part) => !SHEET_LAYOUT_LOOK.includes(part))).toEqual(
      [],
    );
  });

  it.each(['objects', 'tables', 'rules', 'formatRules', 'names', 'filterViews', 'print'])(
    'never names %s, which somebody made',
    (part) => {
      expect(SHEET_LAYOUT_LOOK).not.toContain(part);
    },
  );
});
