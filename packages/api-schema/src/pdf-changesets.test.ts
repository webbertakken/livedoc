import { describe, expect, it } from 'vitest';
import { isPdfChangesetId } from './pdf-changesets';

// agents.md "How a changeset is written": its id is `pc_` and ten characters.
describe('isPdfChangesetId', () => {
  it('takes pc_ and ten Crockford characters only', () => {
    expect(isPdfChangesetId('pc_0123456789')).toBe(true);
    expect(isPdfChangesetId('pc_abcdefghjk')).toBe(true);
    expect(isPdfChangesetId('tc_0123456789')).toBe(false);
    expect(isPdfChangesetId('pc_012345678')).toBe(false);
    expect(isPdfChangesetId('pc_01234567ul')).toBe(false);
    expect(isPdfChangesetId(42)).toBe(false);
  });
});
