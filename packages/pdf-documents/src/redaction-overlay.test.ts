// redaction-and-protection.md "A redaction mark": where a redaction's overlay words sit once it is applied.
import { describe, expect, it } from 'vitest';
import { RedactionLook } from './redaction-look';
import { RedactionOverlayLayout } from './redaction-overlay';

const overlay = RedactionLook.overlay('Exemption 6')!;

describe('RedactionOverlayLayout', () => {
  it('sets the words once, centred across and up and down the box', () => {
    const [line] = RedactionOverlayLayout.place([100, 100, 300, 140], overlay);
    expect(line!.text).toBe('Exemption 6');
    expect(line!.x + line!.width / 2).toBeCloseTo(200, 5);
    // Its ascent's top and descent's foot equally far from the box's edges.
    expect(140 - (line!.y + 7.18)).toBeCloseTo(line!.y - 2.07 - 100, 5);
  });

  it('sets them from the side chosen, cut where they pass the box', () => {
    const [left] = RedactionOverlayLayout.place([100, 100, 300, 140], {
      ...overlay,
      align: 'left',
    });
    expect(left!.x).toBe(100);
    const [right] = RedactionOverlayLayout.place([100, 100, 300, 140], {
      ...overlay,
      align: 'right',
    });
    expect(right!.x + right!.width).toBeCloseTo(300, 5);
    const [cut] = RedactionOverlayLayout.place([100, 100, 130, 140], overlay);
    expect(cut!.text).toBe('Exem');
    expect(cut!.width).toBeLessThanOrEqual(30);
  });

  it('repeats them in rows from the top until the box is full', () => {
    const lines = RedactionOverlayLayout.place([100, 100, 300, 140], { ...overlay, repeat: true });
    expect(lines).toHaveLength(3);
    expect(lines[0]!.text.startsWith('Exemption 6 Exemption 6')).toBe(true);
    expect(lines.every((line) => line.width <= 200)).toBe(true);
    expect(lines[0]!.y - lines[1]!.y).toBeCloseTo(12, 5);
  });

  it('sets nothing in a box too low for a line, or too narrow for a character', () => {
    expect(RedactionOverlayLayout.place([100, 100, 300, 105], overlay)).toEqual([]);
    expect(RedactionOverlayLayout.place([100, 100, 102, 140], overlay)).toEqual([]);
  });
});
