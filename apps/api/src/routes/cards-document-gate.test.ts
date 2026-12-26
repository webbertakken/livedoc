// Cards From names only a document whoever saves it may open (docs/specs/029-sheets/plan-links.md "Who names the
// cards' document"), wherever a workbook's settings come in: the settings route, a create, a copy, a restored version.
import type { DocumentResponse, SheetVersionWriteDto } from '@livedoc/api-schema';
import type { WorkbookSettings } from '@livedoc/sheets';
import { WorkbookRecord } from '@livedoc/sheets';
import { beforeEach, describe, expect, it } from 'vitest';
import { workbookKit, type WorkbookKit } from './workbook-test-kit';

let kit: WorkbookKit;
const BASE = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'Europe/London' });
const naming = (cardsDocument?: string): WorkbookSettings => ({
  ...BASE.settings,
  ...(cardsDocument ? { cardsDocument } : {}),
});
const make = (id: string, owner: string, cards?: string) =>
  kit.call({
    path: '',
    owner,
    body: { ...kit.document(id, true), workbook: { ...BASE, settings: naming(cards) } },
  });
const save = (id: string, owner: string, settings: WorkbookSettings, code?: string) =>
  kit.call({
    method: 'PUT',
    path: `/${id}/workbook/settings`,
    owner,
    body: { settings },
    ...(code ? { code } : {}),
  });
const named = (id: string) =>
  (
    kit.sql.sql
      .prepare(
        "SELECT json_extract(settings, '$.cardsDocument') AS cards FROM workbook WHERE document_id = ?",
      )
      .get(id) as { cards: string | null }
  ).cards;
const store = (id: string, cards: string) =>
  kit.sql.sql
    .prepare(
      "UPDATE workbook SET settings = json_set(settings, '$.cardsDocument', ?) WHERE document_id = ?",
    )
    .run(cards, id);

beforeEach(async () => {
  kit = workbookKit();
  kit.sql.sql.exec(
    "INSERT INTO participants (id, name, color, created_at) VALUES ('stranger', 'Stranger', '#000000', 1);",
  );
  await kit.call({ path: '', body: kit.document('plan1', false) });
  await make('book', 'stranger');
});

describe('saving the settings', () => {
  it('refuses a document the Editor may not open, and one that is not there, in the same words', async () => {
    const refusals = await Promise.all(
      ['plan1', 'nowhere'].map(async (id) => {
        const res = await save('book', 'stranger', naming(id));
        return [res.status, await res.json()];
      }),
    );
    expect(refusals).toEqual([
      [403, { error: 'cards_document_refused' }],
      [403, { error: 'cards_document_refused' }],
    ]);
    expect(named('book')).toBeNull();
  });

  it('names a document the Editor may open', async () => {
    await make('mine', 'owner');
    expect((await save('mine', 'owner', naming('plan1'))).status).toBe(200);
    expect(named('mine')).toBe('plan1');
  });

  it('never opens it through the spreadsheet’s own share link', async () => {
    await make('mine', 'owner');
    kit.sql.sql.exec(
      "INSERT INTO share_links (code, document_id, role, tab_id, created_at) VALUES ('EDIT', 'mine', 'edit', NULL, 1);",
    );
    expect((await save('mine', 'stranger', naming('plan1'), 'EDIT')).status).toBe(403);
  });

  it('keeps the one already named, whoever saves the other settings, and lets anyone take it away', async () => {
    store('book', 'plan1');
    const res = await save('book', 'stranger', { ...naming('plan1'), recalc: 'hour' });
    expect(res.status).toBe(200);
    expect(named('book')).toBe('plan1');
    expect((await save('book', 'stranger', naming())).status).toBe(200);
    expect(named('book')).toBeNull();
  });
});

describe('a new spreadsheet', () => {
  it('names no document its maker may not open, and is made all the same', async () => {
    expect((await make('trap', 'stranger', 'plan1')).status).toBe(201);
    expect(named('trap')).toBeNull();
  });

  it('names one its maker may open', async () => {
    expect((await make('mine', 'owner', 'plan1')).status).toBe(201);
    expect(named('mine')).toBe('plan1');
  });
});

describe('a copy', () => {
  const copied = async (id: string, owner: string) => {
    const res = await kit.call({ path: `/${id}/copy`, owner, body: {} });
    expect(res.status).toBe(201);
    return named((await res.json<DocumentResponse>()).document.id);
  };

  it('reads the same cards when the copier may open them, and none when not', async () => {
    await make('mine', 'owner', 'plan1');
    expect(await copied('mine', 'owner')).toBe('plan1');
    store('book', 'plan1');
    expect(await copied('book', 'stranger')).toBeNull();
  });
});

describe('a restored version', () => {
  const version = async (id: string, owner: string) =>
    (
      await (
        await kit.call({ path: `/${id}/workbook/versions`, owner, body: { name: 'Before' } })
      ).json<SheetVersionWriteDto>()
    ).version.id;

  it('brings back only a document the restorer may open, else the one named now stays', async () => {
    store('book', 'plan1');
    const before = await version('book', 'stranger');
    await save('book', 'stranger', { ...naming(), recalc: 'hour' });
    const res = await kit.call({ path: `/book/workbook/versions/${before}`, owner: 'stranger' });
    expect(res.status).toBe(200);
    expect(named('book')).toBeNull();

    await make('mine', 'owner', 'plan1');
    const mine = await version('mine', 'owner');
    await save('mine', 'owner', naming());
    await kit.call({ path: `/mine/workbook/versions/${mine}`, owner: 'owner' });
    expect(named('mine')).toBe('plan1');
  });

  it('keeps the one named now beside the other settings as they were', async () => {
    store('book', 'plan1');
    const before = await version('book', 'stranger');
    await kit.call({ path: '', owner: 'stranger', body: kit.document('own', false) });
    expect((await save('book', 'stranger', { ...naming('own'), recalc: 'hour' })).status).toBe(200);
    await kit.call({ path: `/book/workbook/versions/${before}`, owner: 'stranger' });
    expect(named('book')).toBe('own');
    const row = kit.sql.sql
      .prepare(
        "SELECT json_extract(settings, '$.recalc') AS recalc FROM workbook WHERE document_id = 'book'",
      )
      .get() as { recalc: string };
    expect(row.recalc).toBe(BASE.settings.recalc);
  });
});
