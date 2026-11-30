import { describe, expect, it } from 'vitest';
import { isOpaqueHex, mixHex } from './page-ink-contrast';

describe('page ink contrast', () => {
  it('reads only #rrggbb', () => {
    expect(isOpaqueHex('#12abEF')).toBe(true);
    for (const v of ['transparent', '#fff', '#12345678', 'red', undefined]) {
      expect(isOpaqueHex(v)).toBe(false);
    }
  });

  it('mixes as a gradient interpolates', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('bad', '#ffffff', 0.5)).toBe('bad');
  });
});
