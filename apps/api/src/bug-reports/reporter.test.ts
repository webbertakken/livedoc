import { describe, expect, it } from 'vitest';
import { reporterTag } from './reporter';

// docs/specs/016-platform/bug-reports.md "Screenshots": where a reporter's screenshots sit.

const GUEST = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('reporterTag', () => {
  it('is 32 hex characters of the id hashed, the same each time', async () => {
    const tag = await reporterTag({ kind: 'guest', id: GUEST });
    expect(tag).toMatch(/^[0-9a-f]{32}$/);
    expect(await reporterTag({ kind: 'account', id: GUEST })).toBe(tag);
    expect(tag).not.toContain(GUEST.slice(0, 8));
  });

  it('is anonymous without an id', async () => {
    expect(await reporterTag({ kind: 'anonymous', id: null })).toBe('anonymous');
  });
});
