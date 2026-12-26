import { describe, expect, it } from 'vitest';
import { clipsByWords, type MasksHeld } from './clips-by-words';

// saving.md "A page written anew": each clip words make said as a soft mask of them.

/** Masks by name, `M` sets one and `N` takes it away; each mask made is named by its number, its content kept. */
function masks() {
  const made: string[] = [];
  const held: MasksHeld = {
    maskOf: (name) => ({ M: 'set' as const, N: 'none' as const })[name] ?? null,
    seenWhere: (content) => `Seen${made.push(content)}`,
  };
  return { made, held };
}

const SHEET = [0, 0, 100, 100] as const;
const FILL = '0 0 m 100 0 l 100 100 l 0 100 l f';

function masked(content: string, by?: 'clip' | 'words') {
  const { made, held } = masks();
  const written = clipsByWords(new TextEncoder().encode(content), SHEET, held, by);
  return { content: written && new TextDecoder().decode(written), made };
}

describe('clipsByWords', () => {
  it('ends the clip with its words, and shows what follows through a mask that fills the sheet within it', () => {
    const { content, made } = masked('q /T 9 Tf BT 7 Tr (a) Tj ET 1 0 0 1 0 0 cm f Q');
    expect(content).toBe(
      'q /T 9 Tf q BT 7 Tr (a) Tj ET Q /T 9 Tf 7 Tr /Seen1 gs 1 0 0 1 0 0 cm f Q',
    );
    expect(made).toEqual([`/T 9 Tf\n3 Tr\nBT 7 Tr (a) Tj ET\n${FILL}`]);
  });

  it('draws the words themselves in the mask where it is asked to', () => {
    const { made } = masked('BT 4 Tr (a) Tj 0 Tr (b) Tj ET f', 'words');
    expect(made).toEqual(['3 Tr\nBT 0 Tr (a) Tj 3 Tr (b) Tj ET']);
  });

  it('says again what the text object set for what follows it', () => {
    const { content } = masked('BT 1 0 0 rg /T 9 Tf 0 -12 TD 4 Tr 2 3 (a) " 5 w ET f');
    expect(content).toBe(
      'q BT 1 0 0 rg /T 9 Tf 0 -12 TD 4 Tr 2 3 (a) " 5 w ET Q 1 0 0 rg 5 w /T 9 Tf 12 TL 2 Tw 3 Tc 4 Tr /Seen1 gs f',
    );
  });

  it('leaves marked content and states out of the mask', () => {
    const { made } = masked('BT /P << /MCID 0 >> BDC /G gs 7 Tr (a) Tj EMC ET f');
    expect(made[0]).toMatch(/^3 Tr\nBT\s+7 Tr \(a\) Tj\s+ET\n/);
  });

  it('shows a second clip through the first, and both through a mask set before them', () => {
    const { content, made } = masked('/M gs BT 7 Tr (a) Tj ET BT (b) Tj ET f');
    expect(content).toBe(
      '/M gs q BT 7 Tr (a) Tj ET Q 7 Tr /Seen1 gs q BT (b) Tj ET Q 7 Tr /Seen2 gs f',
    );
    expect(made[0]).toContain('/M gs\n3 Tr\nBT 7 Tr (a) Tj ET');
    expect(made[1]).toContain('/Seen1 gs\n7 Tr\nBT (b) Tj ET');
  });

  it('keeps the clip where a mask is set after it, or taken away', () => {
    const { content, made } = masked('BT 7 Tr (a) Tj ET /M gs f /N gs f');
    expect(content).toBe(
      'q BT 7 Tr (a) Tj ET Q 7 Tr /Seen1 gs /M gs /Seen2 gs f /N gs /Seen3 gs f',
    );
    expect(made[1]).toContain('/M gs\n');
    expect(made[2]).toBe(made[0]);
  });

  it('places a mask set under another matrix as it stood', () => {
    const { content, made } = masked(
      '/M gs 2 0 0 2 10 0 cm BT 7 Tr (a) Tj ET 2 0 0 2 0 0 cm /N gs f',
    );
    expect(made[0]).toContain('0.5 0 0 0.5 -5 0 cm /M gs 2 0 0 2 10 0 cm\n');
    // The sheet as the words' own matrix names it.
    expect(made[0]).toContain('-5 0 m 45 0 l 45 50 l -5 50 l f');
    expect(content).toContain('/N gs 0.5 0 0 0.5 0 0 cm /Seen2 gs 2 0 0 2 0 0 cm f');
  });

  it('forgets a clip with the state it was made in', () => {
    expect(masked('q BT 7 Tr (a) Tj ET f Q /M gs f').content).toMatch(/f Q \/M gs f$/);
  });

  it('leaves words whose clip ends with them, that show nothing, or that clip nothing', () => {
    expect(masked('q BT 7 Tr (a) Tj ET Q f').content).toBeNull();
    expect(masked('BT 7 Tr ET BT 0 Tr (a) Tj ET f').content).toBeNull();
    expect(masked('BT 2 Tr (a) Tj ET f').content).toBeNull();
  });

  it('leaves a page whose words set a mask as it is: none can be put beside it there', () => {
    expect(masked('BT 7 Tr /M gs (a) Tj ET f').content).toBeNull();
    expect(masked('BT 7 Tr (a) Tj ET BT 0 Tr /M gs (b) Tj ET f').content).toBeNull();
  });
});
