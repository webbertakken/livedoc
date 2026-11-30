import { describe, expect, it } from 'vitest';
import { templateStartMode } from './template-start-mode';

// docs/specs/007-editor/start-diagramming.md "When it shows"
const base = {
  hydrated: true,
  zen: false,
  embed: false,
  readOnly: false,
  drawToolArmed: false,
  mode: 'diagram' as 'diagram' | 'draw' | 'pages' | 'plan',
  workshop: false,
  elementCount: 0,
};

describe('templateStartMode', () => {
  it('offers each mode with templates its own start on an empty tab', () => {
    expect(templateStartMode(base)).toBe('diagram');
    expect(templateStartMode({ ...base, workshop: true })).toBe('workshop');
  });

  it('keeps Sketch its own start with the Workshop control on', () => {
    expect(templateStartMode({ ...base, mode: 'draw', workshop: true })).toBe('draw');
  });

  // docs/specs/007-editor/editor-modes.md "Stored in Pages": no start is made for Pages any more.
  it('offers no start on a tab still stored in Pages', () => {
    expect(templateStartMode({ ...base, mode: 'pages' })).toBeNull();
  });

  it('offers Start Sketching with the pen in hand, and none on a Plan start (Start Planning is its own)', () => {
    expect(templateStartMode({ ...base, mode: 'draw', drawToolArmed: true })).toBe('draw');
    expect(templateStartMode({ ...base, mode: 'plan' })).toBeNull();
  });

  it('offers none once the tab has content', () => {
    expect(templateStartMode({ ...base, elementCount: 1 })).toBeNull();
  });

  it('offers none to someone who cannot edit, nor in zen, an embed, under the Quick Start or with a tool armed', () => {
    for (const k of ['readOnly', 'zen', 'embed', 'drawToolArmed'] as const)
      expect(templateStartMode({ ...base, [k]: true }), k).toBeNull();
    expect(templateStartMode({ ...base, hydrated: false })).toBeNull();
  });
});
