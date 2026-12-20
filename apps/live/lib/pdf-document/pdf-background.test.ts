// docs/specs/035-pdf-documents/document-tools.md "A background": the dialog's fields, every number as typed, and the
// background they make or the problem said under them.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  Background,
  PDF_BACKGROUND_DEFAULT_COLOUR,
  type BackgroundSet,
} from '@livedoc/pdf-documents';
import { PdfBackgroundCopy, PdfBackgroundForm } from './pdf-background';
import { PdfWatermarkCopy } from './pdf-watermark';

const KEY = 'f'.repeat(64) as BlobKey;

describe('PdfBackgroundForm', () => {
  it('opens a new background on the default colour, complete, its file fields relative at 100%', () => {
    const form = PdfBackgroundForm.of(null);
    expect(form).toMatchObject({
      source: 'colour',
      colour: PDF_BACKGROUND_DEFAULT_COLOUR,
      opacity: '100',
      turn: 'none',
      scale: '100',
      relative: true,
    });
    expect(PdfBackgroundForm.isComplete(form)).toBe(true);
    expect(PdfBackgroundForm.isComplete({ ...form, source: 'picture' })).toBe(false);
  });

  it('reads back the background it opened on', () => {
    const colour: BackgroundSet = {
      ...Background.defaults(),
      colour: '#112233',
      opacity: 40,
      added: 3,
    };
    const { colour: _, ...placing } = colour;
    const page: BackgroundSet = {
      ...placing,
      turn: 30,
      offset: [28.35, 0],
      file: KEY,
      index: 1,
      name: 'paper.pdf',
      scale: { percent: 90 },
    };
    for (const each of [colour, page])
      expect(PdfBackgroundForm.read(PdfBackgroundForm.of(each), 3, 3)).toEqual({
        ok: true,
        set: each,
      });
  });

  it('fills the page with a colour, whatever turn or place was typed', () => {
    const form = {
      ...PdfBackgroundForm.of(null),
      turn: 'custom' as const,
      degrees: '30',
      right: '10',
    };
    expect(PdfBackgroundForm.read(form, 1, 1)).toMatchObject({ set: { turn: 0, offset: [0, 0] } });
  });

  it('says the first problem with the fields', () => {
    const problem = (over: Partial<PdfBackgroundForm>) =>
      (
        PdfBackgroundForm.read({ ...PdfBackgroundForm.of(null), ...over }, 3, 1) as {
          problem: string;
        }
      ).problem;
    expect(problem({ opacity: '101' })).toBe(PdfWatermarkCopy.notAnOpacity);
    expect(problem({ source: 'picture', scale: '0' })).toBe(PdfWatermarkCopy.notAScale);
    expect(PdfBackgroundCopy.draws('#112233')).toBe('Background: #112233');
  });
});
