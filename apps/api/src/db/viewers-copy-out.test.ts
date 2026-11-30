// docs/specs/013-workspace/copy-out.md "The api", "Data and lifecycle": on for every document until whoever may share
// it turns it off; a document missing reads as on, its door refusing it on its own terms.
import { describe, expect, it } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import { readViewersCopyOut, setViewersCopyOut } from './documents';

describe('viewers copy out', () => {
  it('is on by default, turns off and on again, and reads a missing document as on', async () => {
    const db = sqliteD1();
    db.sql.exec(`INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at)
      VALUES ('d1', 'owner', 'Doc', 1, 1, 1)`);
    expect(await readViewersCopyOut(db.env, 'd1')).toBe(true);
    await setViewersCopyOut(db.env, 'd1', false);
    expect(await readViewersCopyOut(db.env, 'd1')).toBe(false);
    await setViewersCopyOut(db.env, 'd1', true);
    expect(await readViewersCopyOut(db.env, 'd1')).toBe(true);
    expect(await readViewersCopyOut(db.env, 'missing')).toBe(true);
  });
});
