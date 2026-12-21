import { describe, expect, it } from 'vitest';
import { parseLiveTabVersionWrite } from './version-write';

const by = { key: 'k', name: 'Ada', color: '#1a73e8' };
const place = { documentId: 'D', tabId: 't1', frame: 'text-document' };

describe('parseLiveTabVersionWrite', () => {
  it('reads each write', () => {
    expect(
      parseLiveTabVersionWrite({ ...place, action: 'name', versionId: 'v1', name: 'A', by }),
    ).toEqual({
      ...place,
      action: 'name',
      versionId: 'v1',
      name: 'A',
      by,
    });
    expect(
      parseLiveTabVersionWrite({ ...place, action: 'name-current', name: null, by }),
    ).toMatchObject({
      action: 'name-current',
      name: null,
    });
    expect(
      parseLiveTabVersionWrite({ ...place, action: 'restore', versionId: 'v1', by }),
    ).toMatchObject({
      action: 'restore',
    });
  });

  // version-history.md "The api": a PDF document's versions are written the same way.
  it('reads a PDF document’s write', () => {
    expect(
      parseLiveTabVersionWrite({ ...place, frame: 'pdf', action: 'restore', versionId: 'v1', by }),
    ).toMatchObject({ frame: 'pdf', action: 'restore' });
  });

  it('refuses what is malformed', () => {
    expect(
      parseLiveTabVersionWrite({
        ...place,
        frame: 'sheet',
        action: 'restore',
        versionId: 'v1',
        by,
      }),
    ).toBeNull();
    expect(parseLiveTabVersionWrite(null)).toBeNull();
    expect(parseLiveTabVersionWrite({ ...place, action: 'restore', by })).toBeNull();
    expect(parseLiveTabVersionWrite({ ...place, action: 'name', versionId: 'v1', by })).toBeNull();
    expect(parseLiveTabVersionWrite({ ...place, action: 'drop', versionId: 'v1', by })).toBeNull();
    expect(parseLiveTabVersionWrite({ action: 'restore', versionId: 'v1', by })).toBeNull();
    expect(
      parseLiveTabVersionWrite({
        ...place,
        action: 'restore',
        versionId: 'v1',
        by: { key: 1 },
      }),
    ).toBeNull();
  });
});
