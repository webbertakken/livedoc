// docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes": a person's sets, owner-scoped, the
// shipped sets given once, each refusal by name.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_REDACTION_CODE_SETS_MAX, SHIPPED_REDACTION_CODES } from '@livedoc/pdf-documents';
import { migrateOwnerId } from '../db/account';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleRedactionCodes } from './redaction-codes';
import { makeTestRouteContext } from './test-route-context';

const ID = 'codes-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a';

type Set = {
  id: string;
  name: string;
  codes: { code: string; meaning: string }[];
  shipped?: string;
};

let db: SqliteD1;
let info: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db = sqliteD1();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
});

const call = (method: string, path: string, opts: { owner?: string; body?: unknown } = {}) =>
  handleRedactionCodes(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner: opts.owner ?? 'ada',
      body: opts.body,
    }),
  );

const list = async (owner = 'ada') =>
  (await (await call('GET', '/api/redaction-codes', { owner })).json<{ sets: Set[] }>()).sets;

const make = (over: Record<string, unknown> = {}, owner = 'ada') =>
  call('POST', '/api/redaction-codes', {
    owner,
    body: { id: ID, name: 'Mine', codes: [{ code: 'C1', meaning: 'Why' }], ...over },
  });

const sets = (owner: string) =>
  db.sql
    .prepare('SELECT name, shipped FROM redaction_code_sets WHERE owner_id = ? ORDER BY created_at')
    .all(owner);

describe('the shipped sets', () => {
  it('are given on the first read, FOIA then the Privacy Act, each with its codes', async () => {
    const read = await list();
    expect(read.map(({ name, shipped }) => [name, shipped])).toEqual([
      ['U.S. FOIA', 'foia'],
      ['U.S. Privacy Act', 'privacy-act'],
    ]);
    expect(read[0]!.codes).toEqual(SHIPPED_REDACTION_CODES[0]!.codes);
    expect(info).toHaveBeenCalledWith('[redaction-codes] shipped sets=2');
  });

  it('are given once, and deleted stay deleted', async () => {
    const [foia] = await list();
    expect((await call('DELETE', `/api/redaction-codes/${foia!.id}`)).status).toBe(204);
    expect((await list()).map(({ name }) => name)).toEqual(['U.S. Privacy Act']);
  });

  it('are given before a set made first, which lists after them', async () => {
    expect((await make()).status).toBe(201);
    expect((await list()).map(({ name }) => name)).toEqual([
      'U.S. FOIA',
      'U.S. Privacy Act',
      'Mine',
    ]);
  });

  it('are the person’s own once changed', async () => {
    const [foia] = await list();
    await call('PATCH', `/api/redaction-codes/${foia!.id}`, { body: { name: 'FOIA' } });
    expect((await list())[0]).not.toHaveProperty('shipped');
  });
});

describe('making a set', () => {
  it('keeps it for its owner, trimmed, and lists nobody else’s', async () => {
    const made = await make({ name: ' Mine ' });
    expect(made.status).toBe(201);
    expect((await made.json<{ set: Set }>()).set).toMatchObject({ id: ID, name: 'Mine' });
    expect(info).toHaveBeenCalledWith(`[redaction-codes] created id=${ID} codes=1`);
    expect((await list('bo')).map(({ id }) => id)).not.toContain(ID);
  });

  it.each([
    ['an id of another form', { id: 'mine' }],
    ['an empty name', { name: ' ' }],
    ['words twice', { codes: [{ code: 'A' }, { code: 'A' }] }],
  ])('refuses %s as redaction_codes_invalid', async (_, over) => {
    const refused = await make(over);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: 'redaction_codes_invalid' });
  });

  it('refuses an id taken as redaction_code_set_exists', async () => {
    await make();
    const again = await make({}, 'bo');
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'redaction_code_set_exists' });
  });

  it('refuses one past the most an owner keeps as too_many_redaction_code_sets', async () => {
    await list();
    const insert = db.sql.prepare(
      `INSERT INTO redaction_code_sets (id, owner_id, name, codes, created_at, updated_at)
       VALUES (?, 'ada', 'n', '[]', 1, 1)`,
    );
    for (let n = 2; n < PDF_REDACTION_CODE_SETS_MAX; n += 1) insert.run(`kept-${n}`);
    const refused = await make();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'too_many_redaction_code_sets' });
  });

  it('refuses a body that is no JSON object', async () => {
    expect((await call('POST', '/api/redaction-codes', { body: [1] })).status).toBe(400);
  });
});

describe('changing and deleting a set', () => {
  it('renames it or replaces its codes whole', async () => {
    await make();
    const renamed = await call('PATCH', `/api/redaction-codes/${ID}`, { body: { name: 'Ours' } });
    expect((await renamed.json<{ set: Set }>()).set).toMatchObject({
      name: 'Ours',
      codes: [{ code: 'C1', meaning: 'Why' }],
    });
    const recoded = await call('PATCH', `/api/redaction-codes/${ID}`, {
      body: { codes: [{ code: 'C2' }] },
    });
    expect((await recoded.json<{ set: Set }>()).set).toMatchObject({
      name: 'Ours',
      codes: [{ code: 'C2', meaning: '' }],
    });
    expect(info).toHaveBeenCalledWith(`[redaction-codes] changed id=${ID} codes=1`);
  });

  it('refuses a change of no form as redaction_codes_invalid', async () => {
    await make();
    const refused = await call('PATCH', `/api/redaction-codes/${ID}`, { body: {} });
    expect(refused.status).toBe(400);
  });

  it('refuses a body that is no JSON object', async () => {
    await make();
    expect((await call('PATCH', `/api/redaction-codes/${ID}`, { body: 'x' })).status).toBe(400);
  });

  it('reads another’s set as none, redaction_code_set_not_found', async () => {
    await make();
    for (const method of ['PATCH', 'DELETE']) {
      const refused = await call(method, `/api/redaction-codes/${ID}`, {
        owner: 'bo',
        body: { name: 'X' },
      });
      expect(refused.status).toBe(404);
      expect(await refused.json()).toEqual({ error: 'redaction_code_set_not_found' });
    }
  });

  it('deletes it', async () => {
    await make();
    expect((await call('DELETE', `/api/redaction-codes/${ID}`)).status).toBe(204);
    expect(info).toHaveBeenCalledWith(`[redaction-codes] deleted id=${ID}`);
    expect((await list()).map(({ id }) => id)).not.toContain(ID);
  });

  it('reads codes kept in no set’s form as none', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await make();
    db.sql.prepare("UPDATE redaction_code_sets SET codes = '{' WHERE id = ?").run(ID);
    expect((await list()).find(({ id }) => id === ID)!.codes).toEqual([]);
    db.sql.prepare("UPDATE redaction_code_sets SET codes = '[1]' WHERE id = ?").run(ID);
    expect((await list()).find(({ id }) => id === ID)!.codes).toEqual([]);
    expect(error).toHaveBeenCalledWith(`[redaction-codes] codes-unreadable id=${ID}`);
  });
});

describe('the routes', () => {
  it.each([
    ['PUT', '/api/redaction-codes'],
    ['GET', `/api/redaction-codes/${ID}`],
    ['GET', `/api/redaction-codes/${ID}/codes`],
    ['GET', '/api/redaction-code'],
  ])('answer %s %s with not found', async (method, path) => {
    await make();
    expect((await call(method, path)).status).toBe(404);
  });

  it('refuse a caller with no owner', async () => {
    const refused = await handleRedactionCodes(
      makeTestRouteContext('GET', '/api/redaction-codes', { env: db.env }),
    );
    expect(refused.status).toBe(400);
  });
});

describe('at sign-up', () => {
  it('moves a guest’s own sets, and their shipped sets as given where the account has none', async () => {
    await list('guest');
    await make({}, 'guest');
    await migrateOwnerId(db.env, 'guest', 'acct');
    expect(sets('acct').map((row) => row.name)).toEqual(['U.S. FOIA', 'U.S. Privacy Act', 'Mine']);
    expect(sets('guest')).toEqual([]);
    expect(await list('acct')).toHaveLength(3);
  });

  it('leaves the guest’s shipped sets as given where the account was given its own', async () => {
    await list('acct');
    await list('guest');
    await make({}, 'guest');
    const [foia] = await list('guest');
    await call('PATCH', `/api/redaction-codes/${foia!.id}`, {
      owner: 'guest',
      body: { name: 'FOIA' },
    });
    await migrateOwnerId(db.env, 'guest', 'acct');
    expect(
      sets('acct')
        .map((row) => row.name)
        .sort(),
    ).toEqual(['FOIA', 'Mine', 'U.S. FOIA', 'U.S. Privacy Act']);
    expect(sets('guest')).toEqual([]);
  });
});
