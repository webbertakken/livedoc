import { describe, expect, it } from 'vitest';
import { legendPlace } from './legend-place';

// docs/specs/006-document/offline-mode.md "The visibility legend".
const DESKTOP = { width: 1280, height: 720 };
const badge = (left: number, top: number) => ({ left, right: left + 28, top, bottom: top + 28 });

describe('legendPlace', () => {
  it('stands above a badge on the bottom line, centred on it', () => {
    expect(legendPlace(badge(600, 675), DESKTOP)).toEqual({ left: 454, bottom: 45 });
  });

  it('stands below a badge in the upper half', () => {
    expect(legendPlace(badge(600, 100), DESKTOP)).toEqual({ left: 454, top: 128 });
  });

  it('stays whole within the window at either edge, and on a phone', () => {
    expect(legendPlace(badge(10, 100), DESKTOP).left).toBe(16);
    expect(legendPlace(badge(1240, 100), DESKTOP).left).toBe(944);
    expect(legendPlace(badge(180, 600), { width: 340, height: 640 }).left).toBe(16);
  });
});
