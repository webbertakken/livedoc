// signing.md "The visible appearance": the lines each a line of their own at the largest size from
// PDF_CERTIFICATE_TEXT_MAX_PT down to PDF_CERTIFICATE_TEXT_MIN_PT at which they fit the box, cut at the box below it;
// set in Helvetica, or in the mark faces where Helvetica lacks a character; drawn in a thin frame within the box.
import { describe, expect, it } from 'vitest';
import {
  PDF_CERTIFICATE_GRAPHIC_INSET_PT,
  PDF_CERTIFICATE_GRAPHIC_SHARE,
  PDF_CERTIFICATE_TEXT_MAX_PT,
  PDF_CERTIFICATE_TEXT_MIN_PT,
} from '../limits';
import {
  certificateAppearance,
  certificateLayout,
  certificateRuns,
  certificateTextSize,
  certificateWords,
} from './certificate-appearance';

const LINES = ['Signed by Ada Lovelace', '4 December 2026, 17:20 GMT', 'Reason: I approve'];

describe('a visible signature’s appearance', () => {
  it('sets its lines as large as the box holds them, each on a line of its own', () => {
    expect(certificateTextSize([0, 0, 400, 200], LINES)).toBe(PDF_CERTIFICATE_TEXT_MAX_PT);
    const size = certificateTextSize([0, 0, 120, 40], LINES);
    expect(size).toBeLessThan(PDF_CERTIFICATE_TEXT_MAX_PT);
    expect(size).toBeGreaterThan(PDF_CERTIFICATE_TEXT_MIN_PT);
    expect(certificateTextSize([0, 0, 20, 10], LINES)).toBe(PDF_CERTIFICATE_TEXT_MIN_PT);
  });

  it('draws a frame and the words within the box, cut at it', () => {
    const box = [72, 600, 252, 654] as const;
    const drawn = certificateAppearance(box, certificateWords(box, LINES), null);
    expect(drawn.box).toEqual(box);
    expect(drawn.fonts).toEqual(['Helv']);
    expect(drawn.content).toContain('72.25 600.25 m 251.75 600.25 l');
    expect(drawn.content.match(/ Tj/g)).toHaveLength(3);
  });

  it('needs the mark faces only for a character Helvetica lacks', () => {
    const box = [0, 0, 180, 54] as const;
    expect(certificateRuns(certificateWords(box, LINES))).toEqual([]);
    expect(certificateRuns(certificateWords(box, ['Signed by 王小明'])).length).toBeGreaterThan(0);
  });
});

// signing.md "The visible appearance": Its graphic, in the box's left part, its shape kept, the lines in the rest.
describe('a visible signature’s graphic', () => {
  const INSET = PDF_CERTIFICATE_GRAPHIC_INSET_PT;

  it('gives the whole box to the lines where there is no graphic', () => {
    expect(certificateLayout([10, 20, 190, 74], null)).toEqual({
      graphic: null,
      text: [10, 20, 190, 74],
    });
  });

  it('fits a wide graphic to its share of the width, centred in the height', () => {
    const { graphic, text } = certificateLayout([0, 0, 200, 60], 4);
    const width = 200 * PDF_CERTIFICATE_GRAPHIC_SHARE - 2 * INSET;
    expect(graphic).toEqual([INSET, 30 - width / 8, INSET + width, 30 + width / 8]);
    expect(text).toEqual([200 * PDF_CERTIFICATE_GRAPHIC_SHARE, 0, 200, 60]);
  });

  it('fits a tall graphic to the height, the lines starting just past it', () => {
    const { graphic, text } = certificateLayout([0, 0, 200, 60], 0.5);
    const height = 60 - 2 * INSET;
    expect(graphic).toEqual([INSET, INSET, INSET + height / 2, 60 - INSET]);
    expect(text).toEqual([height / 2 + 2 * INSET, 0, 200, 60]);
  });

  it('leaves out a graphic with no room or no shape', () => {
    expect(certificateLayout([0, 0, 8, 60], 1).graphic).toBeNull();
    expect(certificateLayout([0, 0, 200, 60], 0).graphic).toBeNull();
    expect(certificateLayout([0, 0, 200, 60], Number.NaN).graphic).toBeNull();
  });
});
