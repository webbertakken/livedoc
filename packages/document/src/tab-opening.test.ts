import { describe, expect, it } from 'vitest';
import {
  TAB_OPENINGS,
  openingEditorMode,
  openingWorkshop,
  parseTabOpening,
  tabOpeningLabel,
  tabOpeningOf,
} from './tab-opening';

// docs/specs/007-editor/templates-by-mode.md "A template's mode": what a template, a blank or a document is made as.
describe('tab openings', () => {
  it('are Sketch, Structured, Workshop and Plan, in that order', () => {
    expect(TAB_OPENINGS).toEqual(['draw', 'diagram', 'workshop', 'plan']);
    expect(TAB_OPENINGS.map(tabOpeningLabel)).toEqual(['Sketch', 'Structured', 'Workshop', 'Plan']);
  });

  it('read every stored name, old ones included', () => {
    expect(parseTabOpening('workshop')).toBe('workshop');
    expect(parseTabOpening('facilitate')).toBe('workshop');
    // Pages mode is gone: a stored Pages opening, by any of its names, reads as Structured (editor-modes.md
    // "Stored in Pages").
    expect(parseTabOpening('pages')).toBe('diagram');
    expect(parseTabOpening('illustrate')).toBe('diagram');
    expect(parseTabOpening('infographic')).toBe('diagram');
    expect(parseTabOpening('plan')).toBe('plan');
    expect(parseTabOpening('Workshop')).toBeUndefined();
    expect(parseTabOpening(3)).toBeUndefined();
  });

  it('open a Workshop in Structured with the control on, everything else in its own mode', () => {
    expect(openingEditorMode('workshop')).toBe('diagram');
    expect(openingWorkshop('workshop')).toBe(true);
    for (const o of ['draw', 'diagram', 'plan'] as const) {
      expect(openingEditorMode(o)).toBe(o);
      expect(openingWorkshop(o)).toBe(false);
    }
  });

  it('say what a tab is made as: a Structured tab with the control on is a Workshop', () => {
    expect(tabOpeningOf({ workshop: true })).toBe('workshop');
    expect(tabOpeningOf({ opensIn: 'workshop' })).toBe('workshop');
    expect(tabOpeningOf({ opensIn: 'draw', workshop: true })).toBe('draw');
    expect(tabOpeningOf({ kind: 'board' })).toBe('plan');
    expect(tabOpeningOf({})).toBe('diagram');
    expect(tabOpeningOf({ opensIn: 'pages' })).toBe('diagram');
  });
});
