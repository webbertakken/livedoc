import { beforeEach, describe, expect, it, vi } from 'vitest';
import { noticeLinkToken } from '../auth/notice-links';
import { readNoticeSetting, writeNoticeSetting } from '../db/text-document-notice-settings';
import { readNotificationRules, writeNotificationRules } from '../db/sheet-notification-rules';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleNoticeLink } from './notice-link-routes';
import { makeTestRouteContext } from './test-route-context';

// docs/specs/034-text-documents/review.md "Notifications" (In every email): the signed settings link changes one
// person's setting for one document, without signing in.

const T = 1_700_000_000_000;
const SECRET = 's'.repeat(40);
let db: SqliteD1;
const info = vi.spyOn(console, 'info').mockImplementation(() => {});

function call(method: string, token: string, body?: unknown) {
  return handleNoticeLink(
    makeTestRouteContext(method, `/api/notification-links/${token}`, {
      env: db.env,
      ...(body === undefined ? {} : { body }),
    }),
    token,
  );
}

beforeEach(() => {
  db = sqliteD1({ RESEND_API_KEY: 're_test', BETTER_AUTH_SECRET: SECRET });
  db.sql
    .prepare(
      'INSERT INTO documents (id, owner_id, name, saved_at, created_at, shareable) VALUES (?, ?, ?, ?, ?, 0)',
    )
    .run('D', 'owner', 'Plan', T, T);
  info.mockClear();
});

const token = () =>
  noticeLinkToken(db.env, {
    ownerId: 'ada',
    documentId: 'D',
    kind: 'text-document',
  }) as Promise<string>;
const sheetToken = () =>
  noticeLinkToken(db.env, {
    ownerId: 'ada',
    documentId: 'D',
    kind: 'spreadsheet',
  }) as Promise<string>;

describe('the signed settings link', () => {
  it('reads the document and the person’s setting, writing nothing', async () => {
    const res = await call('GET', await token());
    expect(await res.json()).toEqual({
      kind: 'text-document',
      documentName: 'Plan',
      setting: { comments: 'for-you', edits: 'none' },
    });
    expect(info.mock.calls.flat().join(' ')).not.toContain('[text-document-notices]');
  });

  it('keeps a setting for that person and document alone', async () => {
    await writeNoticeSetting(db.env, 'D', 'bo', { comments: 'all', edits: 'none' }, T);
    const res = await call('PUT', await token(), { comments: 'none', edits: 'added-or-removed' });
    expect(res.status).toBe(200);
    expect(await readNoticeSetting(db.env, 'D', 'ada')).toEqual({
      comments: 'none',
      edits: 'added-or-removed',
    });
    expect(await readNoticeSetting(db.env, 'D', 'bo')).toEqual({ comments: 'all', edits: 'none' });
    expect(info).toHaveBeenCalledWith(
      '[text-document-notices] setting saved from an email doc=D comments=none edits=added-or-removed one-click=false',
    );
  });

  it('turns both off with one click (RFC 8058)', async () => {
    const res = await call('POST', await token());
    expect(await res.json()).toEqual({
      kind: 'text-document',
      documentName: 'Plan',
      setting: { comments: 'none', edits: 'none' },
    });
  });

  it('refuses a body that names no setting', async () => {
    expect((await call('PUT', await token(), { comments: 'some' })).status).toBe(400);
  });

  it('refuses a bad token, a gone document, other methods, and a host without email', async () => {
    expect((await call('GET', 'forged.token')).status).toBe(404);
    const gone = (await noticeLinkToken(db.env, {
      ownerId: 'ada',
      documentId: 'nope',
      kind: 'text-document',
    }))!;
    expect((await call('GET', gone)).status).toBe(404);
    expect((await call('DELETE', await token())).status).toBe(404);
    const good = await token();
    db.env.RESEND_API_KEY = undefined;
    expect(await (await call('GET', good)).json()).toEqual({ error: 'link_not_found' });
  });
});

// docs/specs/029-sheets/settings.md "Notification rules" (The email): a spreadsheet email's link changes one person's
// rules for one spreadsheet, without signing in; its one click sets both to Never.
describe('the signed notification rules link', () => {
  it('reads the spreadsheet and the person’s rules, writing nothing', async () => {
    expect(await (await call('GET', await sheetToken())).json()).toEqual({
      kind: 'spreadsheet',
      documentName: 'Plan',
      rules: { changes: 'never', form: 'never' },
    });
    expect(info.mock.calls.flat().join(' ')).not.toContain('[sheet-notices]');
  });

  it('keeps rules for that person and spreadsheet alone', async () => {
    await writeNotificationRules(db.env, 'D', 'bo', { changes: 'daily', form: 'never' }, T);
    const res = await call('PUT', await sheetToken(), { changes: 'right-away', form: 'daily' });
    expect(res.status).toBe(200);
    expect(await readNotificationRules(db.env, 'D', 'ada')).toEqual({
      changes: 'right-away',
      form: 'daily',
    });
    expect(await readNotificationRules(db.env, 'D', 'bo')).toEqual({
      changes: 'daily',
      form: 'never',
    });
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] rules saved from an email doc=D changes=right-away form=daily one-click=false',
    );
  });

  it('turns both to Never with one click (RFC 8058)', async () => {
    await writeNotificationRules(db.env, 'D', 'ada', { changes: 'daily', form: 'daily' }, T);
    const res = await call('POST', await sheetToken());
    expect(await res.json()).toEqual({
      kind: 'spreadsheet',
      documentName: 'Plan',
      rules: { changes: 'never', form: 'never' },
    });
    expect(await readNotificationRules(db.env, 'D', 'ada')).toEqual({
      changes: 'never',
      form: 'never',
    });
  });

  it('refuses a text document’s setting sent to a spreadsheet’s link', async () => {
    const res = await call('PUT', await sheetToken(), { comments: 'none', edits: 'none' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_rules' });
  });
});
