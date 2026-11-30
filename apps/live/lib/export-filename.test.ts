import { describe, expect, it } from 'vitest';
import { sanitizeFilename } from './export-filename';

describe('sanitizeFilename', () => {
  it('turns what a filesystem refuses into one dash and collapses spaces', () => {
    expect(sanitizeFilename('a/b:c')).toBe('a-b-c');
    expect(sanitizeFilename('  Plan  //  Q3  ')).toBe('Plan - Q3');
  });
});
