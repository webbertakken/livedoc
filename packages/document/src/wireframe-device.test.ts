import { describe, expect, it } from 'vitest';
import { deviceGeometry } from './wireframe-device';

describe('wireframe devices', () => {
  it('turns a phone or tablet, never a computer or the watch', () => {
    const g = deviceGeometry('iphone', true);
    expect(g.landscape).toBe(true);
    expect([g.width, g.height]).toEqual([
      deviceGeometry('iphone').height,
      deviceGeometry('iphone').width,
    ]);
    expect(g.screen.width).toBe(852);
    expect(g.bars.top).toBe(0);
    expect(deviceGeometry('laptop', true).landscape).toBe(false);
    expect(deviceGeometry('watch', true).landscape).toBe(false);
  });
});
