import { describe, expect, it } from 'vitest';
import { mayCopyOut } from './copy-out';

// docs/specs/013-workspace/copy-out.md "Who may copy out": an Editor always; a Participant or a Viewer only while the
// document's setting is on.
describe('mayCopyOut', () => {
  it.each([
    ['edit', true, true],
    ['edit', false, true],
    ['participate', true, true],
    ['participate', false, false],
    ['view', true, true],
    ['view', false, false],
  ] as const)('lets %s copy out with the setting %s: %s', (level, open, may) => {
    expect(mayCopyOut(level, open)).toBe(may);
  });
});
