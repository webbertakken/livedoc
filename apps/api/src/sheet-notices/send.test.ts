import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { itemPersonId } from '@livedoc/items';
import { TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR } from '@livedoc/text-documents';
import { createShareLink } from '../db/share';
import { recordSharedAccess } from '../db/shared';
import { writeNotificationRules } from '../db/sheet-notification-rules';
import { workbookKit, type WorkbookKit } from '../routes/workbook-test-kit';
import { newestWriteSeq } from './read-writes';
import { sendSheetNotices, type NoticeFrequency } from './send';

// docs/specs/029-sheets/settings.md "Notification rules" (What each rule hears; Who is emailed; The email): read when
// the email goes, an Editor's only, never the person's own writes, from when the rule was saved, under the cap.

let kit: WorkbookKit;
let sent: { to: string; subject: string; html: string; headers?: Record<string, string> }[];
let r0: string, c0: string;
// The last write before each test's own: the making of the spreadsheet is its maker's write.
let base: number;
const info = vi.spyOn(console, 'info').mockImplementation(() => {});
afterAll(() => info.mockRestore());
const env = () => kit.sql.env;
const run = (sql: string, ...args: (string | number | null)[]) =>
  kit.sql.sql.prepare(sql).run(...args);

/** A write by `who`: one cell of the sheet, under their key, as a stamped write leaves it. */
async function writeBy(who: string, name: string, sheetId = 'bookSheet') {
  const seq = (await newestWriteSeq(env(), 'book'))! + 1;
  run(
    'INSERT INTO sheet_history_writes (document_id, seq, at, by_key, by_name) VALUES (?, ?, ?, ?, ?)',
    'book',
    seq,
    Date.now(),
    who.startsWith('form:') ? who : await itemPersonId(who),
    name,
  );
  run(
    `INSERT INTO sheet_history_cells (document_id, seq, sheet_id, row_id, col_id, existed) VALUES ('book', ?, ?, 'r', 'c', 1)`,
    seq,
    sheetId,
  );
  run("UPDATE sheet_history_stamp SET seq = ? WHERE document_id = 'book'", seq + 1);
}

const rule = (who: string, changes: string, form = 'never') =>
  writeNotificationRules(env(), 'book', who, { changes, form } as never, 0);

const close = async (frequency: NoticeFrequency = 'right-away', after = base) => {
  const through = (await newestWriteSeq(env(), 'book'))!;
  const count = await sendSheetNotices(
    { env: env(), documentId: 'book', frequency, now: Date.now() },
    after,
    through,
  );
  return { through, sent: count };
};

beforeEach(async () => {
  kit = workbookKit();
  Object.assign(env(), {
    RESEND_API_KEY: 're_test',
    BETTER_AUTH_SECRET: 's'.repeat(40),
    APP_BASE_URL: 'https://docs.test',
  });
  [r0] = kit.layout.rows as [string];
  [c0] = kit.layout.cols as [string];
  await kit.call({ path: '', body: kit.document('book', true, [{ r: r0, c: c0, i: { n: 1 } }]) });
  for (const [id, email] of [
    ['owner', 'owner@x.test'],
    ['ed', 'ed@x.test'],
    ['pat', 'pat@x.test'],
  ])
    run('INSERT INTO email_lifecycle (owner_id, email, created_at) VALUES (?, ?, 1)', id!, email!);
  await createShareLink(env(), 'book', 'EDIT', 'edit');
  await createShareLink(env(), 'book', 'PART', 'participate');
  await recordSharedAccess(env(), 'ed', 'book', 'edit', null, 'EDIT');
  await recordSharedAccess(env(), 'pat', 'book', 'participate', null, 'PART');
  base = (await newestWriteSeq(env(), 'book'))!;
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as {
        to: string[];
        subject: string;
        html: string;
        headers?: Record<string, string>;
      };
      sent.push({ to: body.to[0]!, subject: body.subject, html: body.html, headers: body.headers });
      return new Response('{}', { status: 200 });
    }),
  );
  info.mockClear();
});

describe('a closed notice window’s emails', () => {
  it('tell each person with a rule what others changed, never their own', async () => {
    await rule('owner', 'right-away');
    await rule('ed', 'right-away');
    await writeBy('ed', 'Ed');
    expect((await close()).sent).toBe(1);
    expect(sent.map((s) => s.to)).toEqual(['owner@x.test']);
    expect(sent[0]!.subject).toBe('Changes in Budget');
    expect(sent[0]!.html).toContain('<strong>Ed</strong> changed 1 cell in Sheet1');
    expect(sent[0]!.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] sent doc=book frequency=right-away people=1',
    );
  });

  it('read only the writes after the cursor', async () => {
    await rule('owner', 'right-away');
    await writeBy('ed', 'Ed');
    const { through } = await close();
    sent = [];
    expect((await close('right-away', through)).sent).toBe(0);
    expect(sent).toEqual([]);
  });

  it('send nothing where no one has a rule of the frequency', async () => {
    await rule('owner', 'daily');
    await writeBy('ed', 'Ed');
    expect((await close('right-away')).sent).toBe(0);
    expect((await close('daily')).sent).toBe(1);
    expect(sent[0]!.subject).toBe('Daily digest: Changes in Budget');
  });

  it('tell a form’s responses to a person whose rule is a form’s', async () => {
    await rule('owner', 'never', 'right-away');
    await writeBy('ed', 'Ed');
    await writeBy('form:abcd1234', 'Survey form');
    await writeBy('form:abcd1234', 'Survey form');
    expect((await close()).sent).toBe(1);
    expect(sent[0]!.subject).toBe('Form responses in Budget');
    expect(sent[0]!.html).toContain('<strong>Survey form</strong> received 2 responses in Sheet1');
    expect(sent[0]!.html).not.toContain('Ed');
  });

  it('hear only the writes after the rule was saved', async () => {
    await writeBy('ed', 'Ed');
    await writeNotificationRules(
      env(),
      'book',
      'owner',
      { changes: 'right-away', form: 'never' },
      Date.now() + 1,
    );
    expect((await close()).sent).toBe(0);
  });

  it('never email a Participant, whose rule outlived their level', async () => {
    await rule('pat', 'right-away');
    await writeBy('ed', 'Ed');
    expect((await close()).sent).toBe(0);
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] skipped doc=book frequency=right-away reason=not-editor',
    );
  });

  it('never email someone who can no longer open the spreadsheet', async () => {
    await rule('stranger', 'right-away');
    run(
      'INSERT INTO email_lifecycle (owner_id, email, created_at) VALUES (?, ?, 1)',
      'stranger',
      's@x.test',
    );
    await writeBy('ed', 'Ed');
    expect((await close()).sent).toBe(0);
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] skipped doc=book frequency=right-away reason=no-access',
    );
  });

  it('keep to the hourly cap a text document’s emails share', async () => {
    await rule('owner', 'right-away');
    for (let i = 0; i < TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR; i++)
      run(
        'INSERT INTO text_document_notice_sends (owner_id, sent_at) VALUES (?, ?)',
        'owner',
        Date.now(),
      );
    await writeBy('ed', 'Ed');
    expect((await close()).sent).toBe(0);
    expect(info).toHaveBeenCalledWith(
      '[sheet-notices] skipped doc=book frequency=right-away reason=cap',
    );
  });

  it('send nothing where email is not configured', async () => {
    await rule('owner', 'right-away');
    await writeBy('ed', 'Ed');
    env().RESEND_API_KEY = undefined;
    expect((await close()).sent).toBe(0);
    expect(sent).toEqual([]);
  });
});
