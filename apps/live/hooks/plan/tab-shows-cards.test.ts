// docs/specs/026-plan/items.md "The Plan strip": the strip shows while the tab has a board or a view; never on an
// empty tab or one of Sheets and diagrams.
import { describe, expect, it } from 'vitest';
import { createShape, type Element } from '@livedoc/document';
import { showsCards } from './tab-shows-cards';

const shape = (kind: Parameters<typeof createShape>[0], extra: object = {}): Element => ({
  ...createShape(kind, 0, 0),
  ...extra,
});

describe('showsCards', () => {
  it('is false for an empty tab and one of diagrams and Sheets', () => {
    expect(showsCards([])).toBe(false);
    const sheet = shape('plan-sheet', { planSheet: { sheetId: 's1' } });
    expect(showsCards([shape('square'), sheet])).toBe(false);
  });

  it('is true for a board or a view', () => {
    expect(showsCards([shape('plan-board')])).toBe(true);
    expect(showsCards([shape('plan-view')])).toBe(true);
  });
});
