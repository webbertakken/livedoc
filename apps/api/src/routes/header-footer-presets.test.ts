// docs/specs/035-pdf-documents/document-tools.md "Presets": a person's header and footer presets, owner-scoped, oldest
// first, each refusal by name; taken to the account at sign-up, deleted with it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_HEADER_PRESETS_MAX } from '@livedoc/pdf-documents';
import { deleteAccount, migrateOwnerId } from '../db/account';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleHeaderFooterPresets } from './header-footer-presets';
import { makeTestRouteContext } from './test-route-context';

const ID = 'preset-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a';
const idOf = (n: number) => `preset-0b7c3c2e-5a8f-4f21-9a43-${String(n).padStart(12, '0')}`;

const SETTINGS = {
  boxes: { footerCentre: 'Page <<page>> of <<pages>>' },
  font: 'Arimo',
  size: 10,
  colour: '#000000',
  margins: [36, 36, 72, 72],
  pages: {},
  dateFormat: 'dd/mm/yyyy',
};

type Preset = { id: string; name: string; settings: typeof SETTINGS; createdAt: number };

let db: SqliteD1;
let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db = sqliteD1();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const call = (method: string, path: string, opts: { owner?: string; body?: unknown } = {}) =>
  handleHeaderFooterPresets(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner: opts.owner ?? 'ada',
      body: opts.body,
    }),
  );

const list = async (owner = 'ada') =>
  (await (await call('GET', '/api/header-footer-presets', { owner })).json<{ presets: Preset[] }>())
    .presets;

const make = (over: Record<string, unknown> = {}, owner = 'ada') =>
  call('POST', '/api/header-footer-presets', {
    owner,
    body: { id: ID, name: 'Report footer', settings: SETTINGS, ...over },
  });

describe('making a preset', () => {
  it('keeps it for its owner and lists it, oldest first, logging its id alone', async () => {
    const made = await make();
    expect(made.status).toBe(201);
    expect((await made.json<{ preset: Preset }>()).preset).toMatchObject({
      id: ID,
      name: 'Report footer',
      settings: SETTINGS,
    });
    await make({ id: idOf(2), name: 'Second' });
    expect((await list()).map(({ name }) => name)).toEqual(['Report footer', 'Second']);
    expect(await list('grace')).toEqual([]);
    expect(info).toHaveBeenCalledWith(`[header-footer-presets] created id=${ID}`);
  });

  it('refuses what is no preset, an id taken and a name taken, case aside', async () => {
    expect((await make({ name: '' })).status).toBe(400);
    expect((await make({ settings: { boxes: {} } })).status).toBe(400);
    await make();
    const again = await make({ name: 'Other' });
    expect([again.status, await again.json()]).toEqual([
      409,
      { error: 'header_footer_preset_exists' },
    ]);
    expect((await make({ id: idOf(2), name: ' report FOOTER' })).status).toBe(409);
    expect(warn).toHaveBeenCalledWith(
      '[header-footer-presets] refused reason=header_footer_preset_exists owner=ada',
    );
  });

  it('refuses one past the most an owner keeps', async () => {
    for (let n = 0; n < PDF_HEADER_PRESETS_MAX; n += 1) await make({ id: idOf(n), name: `P${n}` });
    const past = await make({ id: idOf(999), name: 'One more' });
    expect([past.status, await past.json()]).toEqual([
      409,
      { error: 'too_many_header_footer_presets' },
    ]);
  });

  it('leaves out a preset whose kept settings are no set’s, saying so', async () => {
    await make();
    db.sql.prepare('UPDATE header_footer_presets SET settings = ?').run('{"boxes":1}');
    expect(await list()).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      `[header-footer-presets] settings-unreadable id=${ID}`,
    );
  });
});

describe('deleting a preset', () => {
  it('deletes the owner’s, and reads another’s as none', async () => {
    await make();
    expect(
      (await call('DELETE', `/api/header-footer-presets/${ID}`, { owner: 'grace' })).status,
    ).toBe(404);
    expect((await call('DELETE', `/api/header-footer-presets/${ID}`)).status).toBe(204);
    expect(await list()).toEqual([]);
    expect(info).toHaveBeenCalledWith(`[header-footer-presets] deleted id=${ID}`);
  });
});

describe('the routes', () => {
  it.each([
    ['PUT', '/api/header-footer-presets'],
    ['GET', `/api/header-footer-presets/${ID}`],
    ['GET', `/api/header-footer-presets/${ID}/x`],
    ['GET', '/api/header-footer-preset'],
  ])('answer %s %s with not found', async (method, path) => {
    await make();
    expect((await call(method, path)).status).toBe(404);
  });

  it('refuse a caller with no owner', async () => {
    const refused = await handleHeaderFooterPresets(
      makeTestRouteContext('GET', '/api/header-footer-presets', { env: db.env }),
    );
    expect(refused.status).toBe(400);
  });
});

describe('the account', () => {
  it('takes a guest’s presets at sign-up, names kept', async () => {
    await make({}, 'guest');
    await make({ id: idOf(2) }, 'acct');
    await migrateOwnerId(db.env, 'guest', 'acct');
    expect((await list('acct')).map(({ name }) => name)).toEqual([
      'Report footer',
      'Report footer',
    ]);
    expect(await list('guest')).toEqual([]);
  });

  it('deletes them with the account', async () => {
    await make();
    await deleteAccount(db.env, 'ada');
    expect(await list()).toEqual([]);
  });
});
