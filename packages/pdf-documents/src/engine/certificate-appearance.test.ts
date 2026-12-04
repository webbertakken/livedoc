// signing.md "The visible appearance": the lines each a line of their own at the largest size from
// PDF_CERTIFICATE_TEXT_MAX_PT down to PDF_CERTIFICATE_TEXT_MIN_PT at which they fit the box, cut at the box below it;
// set in Helvetica, or in the mark faces where Helvetica lacks a character; drawn in a thin frame within the box.
import { describe, expect, it } from 'vitest';
import { PDF_CERTIFICATE_TEXT_MAX_PT, PDF_CERTIFICATE_TEXT_MIN_PT } from '../limits';
import {
  certificateAppearance,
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
