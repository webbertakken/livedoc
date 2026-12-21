// scans.md "Errors": what a run that ended says.
import { describe, expect, it } from 'vitest';
import {
  recognitionProblem,
  recognitionProgress,
  RECOGNITION_ERRORS,
} from './pdf-recognition-copy';

const ended = (more: object) => ({
  done: 3,
  failed: [],
  empty: [],
  lowConfidence: 0,
  ended: 'done' as const,
  ...more,
});

describe('what recognition says', () => {
  it('says the page being read', () => {
    expect(recognitionProgress(11, 40)).toBe('Recognising text: page 12 of 40');
    expect(recognitionProgress(40, 40)).toBe('Recognising text: page 40 of 40');
  });

  it('says the pages that failed or held no words, and nothing when all went well or it was cancelled', () => {
    expect(recognitionProblem(ended({ failed: [12] }), 3)).toBe("Page 12 couldn't be read.");
    expect(recognitionProblem(ended({ failed: [3, 7, 12], empty: [3] }), 3)).toBe(
      "Pages 3, 7 and 12 couldn't be read. No text was found on page 3.",
    );
    expect(recognitionProblem(ended({ empty: [3, 5] }), 3)).toBe(
      'No text was found on pages 3 and 5.',
    );
    expect(recognitionProblem(ended({}), 3)).toBeNull();
    expect(recognitionProblem(ended({ ended: 'cancelled' }), 3)).toBeNull();
  });

  it('says when the data would not load, memory ran out, or nothing was a scan', () => {
    expect(recognitionProblem(ended({ ended: 'load' }), 3)).toBe(RECOGNITION_ERRORS.load);
    expect(recognitionProblem(ended({ ended: 'memory' }), 3)).toBe(RECOGNITION_ERRORS.memory);
    expect(recognitionProblem(ended({}), 0)).toBe(RECOGNITION_ERRORS.nothing);
  });
});
