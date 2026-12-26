// docs/specs/009-elements/images.md "Placement grants", "Carried by a create".
import { describe, expect, it, vi } from 'vitest';
import { upsertTab } from '../db/tabs';
import { images, liveDoc, NOW, setup, tabWith } from '../db/test-image-fixtures';
import { carriedFrom, carryImages } from './carried-images';
import { makeTestRouteContext } from './test-route-context';

describe('carriedFrom', () => {
  it('reads at most two document ids, each once, and nothing of anything else', () => {
    expect(carriedFrom(['a', 'a', 7, 'b', 'c'])).toEqual(['a', 'b']);
    expect(carriedFrom('a')).toEqual([]);
    expect(carriedFrom(undefined)).toEqual([]);
  });
});

describe('carryImages', () => {
  const granted = (db: ReturnType<typeof setup>) =>
    db.sql
      .prepare('SELECT image_id FROM image_grants ORDER BY image_id')
      .all()
      .map((row) => row.image_id);

  it('grants what the seed’s elements, cells and objects took of the source', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const db = setup();
    liveDoc(db.sql, 'source');
    liveDoc(db.sql, 'copy', 'ben');
    images(db.sql, NOW, 'on-board', 'in-cell', 'over-cells', 'left-behind');
    await upsertTab(
      db.env,
      'source',
      tabWith('t1', 'on-board', 'in-cell', 'over-cells', 'left-behind'),
      0,
    );
    const ctx = makeTestRouteContext('POST', '/api/documents', { env: db.env, owner: 'owner' });

    await carryImages(ctx, 'copy', ['source'], {
      tabs: [tabWith('c1', 'on-board', 'data:image/png;base64,AA')],
      sheets: [
        {
          layout: { objects: [{ kind: 'image', imageId: 'over-cells' }] },
          cells: [{ i: { img: { id: 'in-cell' } } }, { i: { img: null } }],
        },
      ],
      textDocuments: [{ tabId: 'c2', format: 'odf', file: new Uint8Array() }],
    });

    expect(granted(db)).toEqual(['in-cell', 'on-board', 'over-cells']);
  });

  it('grants nothing where no source is named, nothing was taken, or the maker cannot read it', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = setup();
    liveDoc(db.sql, 'source');
    liveDoc(db.sql, 'copy', 'ben');
    images(db.sql, NOW, 'on-board');
    await upsertTab(db.env, 'source', tabWith('t1', 'on-board'), 0);
    const ctx = makeTestRouteContext('POST', '/api/documents', { env: db.env, owner: 'ben' });
    const seed = { tabs: [tabWith('c1', 'on-board')], sheets: undefined, textDocuments: [] };

    await carryImages(ctx, 'copy', [], seed);
    await carryImages(ctx, 'copy', ['source'], { ...seed, tabs: [] });
    expect(warned).not.toHaveBeenCalled();
    await carryImages(ctx, 'copy', ['source', 'nowhere'], seed);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const reader = makeTestRouteContext('POST', '/api/documents', { env: db.env, owner: 'owner' });
    await carryImages(reader, 'copy', ['source'], { ...seed, tabs: [tabWith('c1', 'unknown')] });

    expect(warned).toHaveBeenCalledTimes(2);
    expect(granted(db)).toEqual([]);
  });
});
