import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createShareLink } from '../db/share';
import { handleDocuments } from './documents';
import { makeTestRouteContext } from './test-route-context';
import { workbookKit, type WorkbookKit } from './workbook-test-kit';

// docs/specs/029-sheets/settings.md "Notification rules" (The rules): a signed-in Editor's own, per spreadsheet, only
// where email is configured; never a Participant's, a Viewer's or a guest's (D563).

let kit: WorkbookKit;
const PATH = '/api/documents/book/notification-rules';
const info = vi.spyOn(console, 'info').mockImplementation(() => {});

type Caller = { account?: string | null; code?: string; path?: string; rawBody?: string };

function call(
  method: string,
  body: unknown,
  { account = 'owner', code, path = PATH, rawBody }: Caller = {},
) {
  return handleDocuments(
    makeTestRouteContext(method, path, {
      env: kit.sql.env,
      owner: account ?? 'owner',
      verifiedAccountId: account,
      ...(body === undefined ? {} : { body }),
      ...(rawBody === undefined ? {} : { rawBody }),
      ...(code ? { headers: { 'X-Share-Code': code } } : {}),
    }),
  );
}

const make = (id: string, spreadsheet = true) =>
  kit.call({ path: '', body: kit.document(id, spreadsheet) });

beforeEach(async () => {
  kit = workbookKit();
  kit.sql.env.RESEND_API_KEY = 're_test';
  kit.sql.sql
    .prepare('INSERT INTO email_lifecycle (owner_id, email, created_at) VALUES (?, ?, 1)')
    .run('owner', 'webber@example.com');
  await make('book');
  info.mockClear();
});

describe('notification rules', () => {
  it('answers no rule and the address, then keeps what is chosen', async () => {
    expect(await (await call('GET', undefined)).json()).toEqual({
      rules: { changes: 'never', form: 'never' },
      address: 'webber@example.com',
    });
    const put = await call('PUT', { changes: 'right-away', form: 'daily' });
    expect(put.status).toBe(200);
    expect(await (await call('GET', undefined)).json()).toEqual({
      rules: { changes: 'right-away', form: 'daily' },
      address: 'webber@example.com',
    });
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] rules saved doc=book changes=right-away form=daily',
    );
  });

  it('refuses a body that names no rules', async () => {
    const res = await call('PUT', { changes: 'hourly', form: 'never' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_rules' });
    expect((await call('PUT', undefined, { rawBody: '{not json' })).status).toBe(400);
  });

  it('refuses a guest, who has no address', async () => {
    const res = await call('GET', undefined, { account: null });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'account_required' });
  });

  it('is not there where email is not configured', async () => {
    kit.sql.env.RESEND_API_KEY = undefined;
    const res = await call('GET', undefined);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'email_off' });
  });

  it('is a spreadsheet’s only', async () => {
    await make('plan', false);
    const res = await call('GET', undefined, { path: '/api/documents/plan/notification-rules' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'workbook_not_found' });
  });

  it('answers a missing document as missing', async () => {
    const res = await call('GET', undefined, { path: '/api/documents/nope/notification-rules' });
    expect(res.status).toBe(404);
  });

  it('leaves other methods to other routes', async () => {
    expect((await call('DELETE', undefined)).status).not.toBe(200);
  });

  describe('through a share link', () => {
    beforeEach(async () => {
      await createShareLink(kit.sql.env, 'book', 'EDITCODE', 'edit');
      await createShareLink(kit.sql.env, 'book', 'PARTCODE', 'participate');
      await createShareLink(kit.sql.env, 'book', 'VIEWCODE', 'view');
    });

    it.each([
      ['EDITCODE', 200],
      ['PARTCODE', 403],
      ['VIEWCODE', 403],
    ])('a visitor through %s is answered %i', async (code, status) => {
      const res = await call('PUT', { changes: 'daily', form: 'never' }, { account: 'ada', code });
      expect(res.status).toBe(status);
    });

    it('keeps each person’s own, answering no address for one without', async () => {
      await call('PUT', { changes: 'daily', form: 'never' }, { account: 'ada', code: 'EDITCODE' });
      expect(
        await (await call('GET', undefined, { account: 'bo', code: 'EDITCODE' })).json(),
      ).toEqual({ rules: { changes: 'never', form: 'never' }, address: null });
    });
  });
});
