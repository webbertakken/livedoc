// docs/specs/029-sheets/standard-mapping.md "Print settings in the file" (D597): the nearest the model holds.
import { describe, expect, it } from 'vitest';
import {
  bandWithin,
  fitOfPages,
  marginsOfInches,
  paperOfPoints,
  scaleOfPercent,
} from './print-nearest';

describe('the nearest print settings', () => {
  it('finds a paper either way round, within 2 pt', () => {
    expect(paperOfPoints(595.3, 841.9)).toEqual({ paper: 'a4', landscape: false });
    expect(paperOfPoints(792, 612)).toEqual({ paper: 'letter', landscape: true });
    expect(paperOfPoints(300, 400)).toBeNull();
  });

  it('brings fits to other page counts to the nearest', () => {
    expect(fitOfPages(3, 0)).toEqual({ value: 'width', nearest: true });
    expect(fitOfPages(0, 2)).toEqual({ value: 'height', nearest: true });
    expect(fitOfPages(2, 2)).toEqual({ value: 'page', nearest: true });
  });

  it('bounds a scale and makes it whole', () => {
    expect(scaleOfPercent(450)).toEqual({ value: { percent: 400 }, nearest: true });
    expect(scaleOfPercent(55.4)).toEqual({ value: { percent: 55 }, nearest: true });
    expect(scaleOfPercent(Number.NaN)).toEqual({ value: 'normal', nearest: true });
  });

  it('bounds margins and names a named set', () => {
    expect(marginsOfInches({ t: 1, r: 1, b: 1, l: 1 })).toEqual({ value: 'wide', nearest: false });
    expect(marginsOfInches({ t: -1, r: Number.NaN, b: 0.5, l: 0.5 })).toEqual({
      value: { t: 0, r: 0, b: 0.5, l: 0.5 },
      nearest: true,
    });
  });

  it('cuts a place’s words at 200 characters', () => {
    expect(bandWithin({ r: 'x'.repeat(201), c: '' })).toEqual({
      value: { r: 'x'.repeat(200) },
      nearest: true,
    });
  });
});
