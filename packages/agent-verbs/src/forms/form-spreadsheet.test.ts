import { describe, expect, it } from 'vitest';
import type { FormDefinition } from '@livedoc/forms';
import { AGENT_LOCALE, WorkbookRecord } from '@livedoc/sheets';
import { fakeApi } from '../testing/fake-api';
import { bugForm, formPlan, formTabBody } from '../testing/forms';
import { sheetJson, sheetServer, type SheetServer } from '../testing/sheets';
import { addForm, changeForm } from './form-calls';
import { spreadsheetLeft } from './form-spreadsheet';

// A form's responses spreadsheet for agents (docs/specs/030-forms/forms.md "Agents", D580-D582): made as
// create_spreadsheet makes one, connected before the form is written, binned when either fails, and the old
// connection taken back when the form moves.
const WORKBOOK = WorkbookRecord.create({ locale: AGENT_LOCALE, timeZone: 'UTC' });
const UUID = '[0-9a-f-]{36}';

type Write = { method: string; path: string; body: Record<string, unknown> | null };

interface Options {
  form?: FormDefinition;
  // The form document's placement.
  placement?: { folderId: string | null; teamId: string | null };
  // The api's answer to a create that names a folder, a spreadsheet's create, a connection, a take-back, a form write.
  folderRefused?: boolean;
  createRefused?: string;
  // A create of the form's own document refused, and every write to a new spreadsheet's sheet.
  formDocRefused?: boolean;
  headerRefused?: boolean;
  connectStatus?: number;
  unlinkStatus?: number;
  formWriteStatus?: number;
}

// The form document "doc" (its Form tab "form"), the spreadsheet "ss" ("Party": Guests, Food), and every
// spreadsheet the calls make, each with its own sheet store.
function world(o: Options = {}) {
  const writes: Write[] = [];
  const servers: SheetServer[] = [];
  const docs = new Map<string, unknown>([
    [
      'doc',
      { id: 'doc', name: 'Doc', tabs: [], ...(o.placement ?? { folderId: 'f1', teamId: null }) },
    ],
    [
      'ss',
      {
        id: 'ss',
        name: 'Party',
        // Guests has no place of its own (first), and Notes' tab is not listed: both come before Food.
        tabs: [{ id: 't-food', orderIndex: 1 }, { id: 't-guests' }],
      },
    ],
  ]);
  const party = sheetServer(
    'ss',
    [
      sheetJson({ id: 'sheet_food', tabId: 't-food', title: 'Food' }),
      sheetJson({ id: 'sheet_guests', tabId: 't-guests', title: 'Guests' }),
      sheetJson({ id: 'sheet_notes', tabId: 't-notes', title: 'Notes' }),
    ],
    { workbook: WORKBOOK },
  );
  servers.push(party, sheetServer('doc', []));
  const record = async (r: Request, path: string) => {
    const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    writes.push({ method: r.method, path: path + new URL(r.url).search, body });
    return body;
  };
  const refusal = (status: number, error = 'forbidden') => Response.json({ error }, { status });
  const handlers: [RegExp, (r: Request, path: string) => Promise<Response> | Response][] = [
    [/^\/documents\/doc\/plan$/, () => Response.json(formPlan())],
    [/^\/documents\/doc\/tabs\/form$/, () => Response.json({ tab: formTabBody(o.form) })],
    [
      /^\/documents\/doc\/tabs\/form\/form-link$/,
      () =>
        Response.json({ link: null, responses: 0, unseen: 0, suspendedAt: null, canPublish: true }),
    ],
    [
      /^\/documents\/doc\/tabs\/form\/form$/,
      async (r, path) => {
        await record(r, path);
        return o.formWriteStatus
          ? refusal(o.formWriteStatus, 'form_changed')
          : Response.json({ tabId: 'form', rev: 8, name: 'x' });
      },
    ],
    [
      /\/tabs\/[^/]+\/changesets$/,
      async (r, path) => {
        await record(r, path);
        return o.formWriteStatus
          ? refusal(o.formWriteStatus, 'form_changed')
          : Response.json({ changeset: { id: 'cs_0000000001', rev: 1 } });
      },
    ],
    [/\/item-types$/, async (r, path) => (await record(r, path), Response.json({ ok: true }))],
    [
      /^\/documents$/,
      async (r, path) => {
        const body = (await record(r, path))!;
        if (body['workbook']) {
          if (o.createRefused) return refusal(400, o.createRefused);
          if (o.folderRefused && body['folderId']) return refusal(404, 'folder_not_found');
          const [sheet] = body['sheets'] as { id: string; tabId: string; title: string }[];
          servers.push(
            sheetServer(body['id'] as string, [sheetJson(sheet!)], {
              workbook: WORKBOOK,
              ...(o.headerRefused ? { refuse: 'sheet_full' } : {}),
            }),
          );
        } else if (o.formDocRefused) return refusal(400, 'document_invalid');
        docs.set(body['id'] as string, { id: body['id'], name: body['name'], tabs: [] });
        return Response.json({ document: { id: body['id'] } }, { status: 201 });
      },
    ],
    [
      new RegExp(`^/documents/(ss|${UUID})/workbook/link$`),
      async (r, path) => {
        await record(r, path);
        const status = r.method === 'POST' ? o.connectStatus : o.unlinkStatus;
        return status
          ? refusal(status, status === 404 ? 'sheet_not_found' : 'forbidden')
          : Response.json({ forms: [] });
      },
    ],
    [
      new RegExp(`^/documents/(doc|ss|${UUID})$`),
      async (r, path) => {
        if (r.method === 'DELETE') {
          await record(r, path);
          return new Response(null, { status: 204 });
        }
        return Response.json({ document: docs.get(path.split('/')[2]!) });
      },
    ],
  ];
  const routes = new Proxy<Record<string, unknown>>(
    {},
    {
      has: (_t, key: string) =>
        servers.some((s) => key in s.routes) || handlers.some(([re]) => re.test(key)),
      get: (_t, key: string) => {
        const server = servers.find((s) => key in s.routes);
        if (server) return server.routes[key];
        const handler = handlers.find(([re]) => re.test(key));
        return handler && ((r: Request) => handler[1](r, key));
      },
    },
  );
  return { client: fakeApi(routes), writes, servers };
}

const made = (writes: Write[]) =>
  writes
    .filter((w) => w.path === '/documents' && w.body?.['workbook'])
    .map((w) => w.body as Record<string, unknown> & { id: string });
const links = (writes: Write[]) => writes.filter((w) => w.path.includes('/workbook/link'));
const formWrites = (writes: Write[]) =>
  writes.filter((w) => w.path.endsWith('/tabs/form/form') || w.path.endsWith('/changesets'));

describe('a new responses spreadsheet', () => {
  it('is made beside the form, connected before the form is written, its header row bold and frozen', async () => {
    const { client, writes, servers } = world();
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet' }],
      'mcp',
    );
    expect(r.ok).toBe(true);
    const [spreadsheet] = made(writes);
    expect(spreadsheet).toMatchObject({ name: 'Bug Report Responses', folderId: 'f1' });
    const sheet = (spreadsheet!['sheets'] as { id: string; title: string }[])[0]!;
    expect(sheet.title).toBe('Form Responses 1');
    // Made, connected, then the form written naming it.
    const order = writes.map((w) => `${w.method} ${w.path.replace(new RegExp(UUID), 'ID')}`);
    expect(order.slice(0, 3)).toEqual([
      'POST /documents',
      'POST /documents/ID/workbook/link',
      'POST /documents/doc/tabs/form/form',
    ]);
    expect(links(writes)[0]!.body).toEqual({ document: 'doc', tab: 'form', sheet: sheet.id });
    const form = formWrites(writes)[0]!.body!['form'] as FormDefinition;
    expect(form.sheet).toEqual({ documentId: spreadsheet!.id, sheetId: sheet.id });
    const headed = servers.at(-1)!;
    const head = headed.writes.flatMap((w) => ('cells' in w.write ? w.write.cells : []));
    expect(head.flatMap((c) => (c?.i && 's' in c.i ? [c.i.s] : []))).toEqual([
      '#',
      'Submitted',
      'Summary',
      'Severity',
      'Can we contact you?',
    ]);
    expect(headed.sheets[0]!.layout.frozenRows).toBe(1);
    expect(r.ok && r.made[0]).toBe(`spreadsheet "Bug Report Responses" (${spreadsheet!.id})`);
    expect(r.ok && r.reading.respondsTo).toMatchObject({
      to: 'sheet',
      spreadsheet: spreadsheet!.id,
    });
  });

  it('makes a sheet starter’s spreadsheet for a document of its own, then connects it once the form is there', async () => {
    const { client, writes } = world();
    const r = await addForm(client, { starter: 'rsvp', name: 'Summer Party' }, 'cli');
    expect(r.ok).toBe(true);
    const creates = writes.filter((w) => w.path === '/documents');
    expect(creates.map((w) => w.body!['name'])).toEqual(['Summer Party Responses', 'Summer Party']);
    // Filed where create_spreadsheet files one: the new form document has no folder of its own yet.
    expect(creates[0]!.body).not.toHaveProperty('folderId');
    expect((creates[1]!.body!['tabs'] as { kind: string }[]).map((t) => t.kind)).toEqual(['form']);
    const form = (creates[1]!.body!['tabs'] as { form: FormDefinition }[])[0]!.form;
    expect(links(writes)[0]!.body).toMatchObject({
      document: creates[1]!.body!['id'],
      sheet: form.sheet!.sheetId,
    });
  });

  it('is filed where create_spreadsheet files one for a team’s document, or a folder the api will not file into', async () => {
    const team = world({ placement: { folderId: 'tf', teamId: 'team-1' } });
    await changeForm(team.client, 'doc', undefined, [{ op: 'responds_to', to: 'sheet' }], 'mcp');
    expect(made(team.writes)[0]).not.toHaveProperty('folderId');
    const refused = world({ folderRefused: true });
    const r = await changeForm(
      refused.client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet' }],
      'mcp',
    );
    expect(r.ok).toBe(true);
    expect(made(refused.writes).map((b) => b['folderId'] ?? null)).toEqual(['f1', null]);
  });

  it('writes nothing when it cannot be made', async () => {
    const { client, writes } = world({ createRefused: 'write_invalid' });
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet' }],
      'mcp',
    );
    expect(r).toMatchObject({ ok: false, code: 'spreadsheet_not_made' });
    expect(!r.ok && r.message).toMatch(/^The spreadsheet couldn’t be made\. Try again\./);
    expect(formWrites(writes)).toEqual([]);
  });

  it('is binned when it cannot be connected, and so is a document made for the form', async () => {
    const existing = world({ connectStatus: 403 });
    const r = await changeForm(
      existing.client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet' }],
      'mcp',
    );
    expect(r).toMatchObject({ ok: false, code: 'spreadsheet_not_made' });
    const id = made(existing.writes)[0]!.id;
    expect(existing.writes.filter((w) => w.method === 'DELETE').map((w) => w.path)).toEqual([
      `/documents/${id}`,
    ]);
    expect(formWrites(existing.writes)).toEqual([]);

    const own = world({ connectStatus: 403 });
    expect(await addForm(own.client, { starter: 'rsvp' }, 'mcp')).toMatchObject({ ok: false });
    expect(own.writes.filter((w) => w.method === 'DELETE')).toHaveLength(2);
  });

  it('is binned when the form cannot be written after it', async () => {
    const { client, writes } = world({ formWriteStatus: 409 });
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet' }],
      'mcp',
    );
    expect(r).toMatchObject({ ok: false, code: 'form_changed' });
    expect(writes.at(-1)).toMatchObject({
      method: 'DELETE',
      path: `/documents/${made(writes)[0]!.id}`,
    });
  });
});

describe('a new responses spreadsheet, as it fails', () => {
  it('leaves its header row to the first response when its sheet cannot be written', async () => {
    const { client } = world({ headerRefused: true });
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet' }],
      'mcp',
    );
    expect(r.ok && r.made.at(-1)).toBe('its header row is written by the first response');
  });

  it('makes no document of its own when the spreadsheet cannot be made, and bins it when the document cannot be', async () => {
    const unmade = world({ createRefused: 'write_invalid' });
    expect(await addForm(unmade.client, { starter: 'rsvp' }, 'mcp')).toMatchObject({
      code: 'spreadsheet_not_made',
    });
    expect(unmade.writes.map((w) => w.path)).toEqual(['/documents']);
    const undocumented = world({ formDocRefused: true });
    expect(await addForm(undocumented.client, { starter: 'rsvp' }, 'mcp')).toMatchObject({
      code: 'document_invalid',
    });
    expect(undocumented.writes.at(-1)).toMatchObject({
      method: 'DELETE',
      path: `/documents/${made(undocumented.writes)[0]!.id}`,
    });
  });

  it('writes no Form tab when made for a new form that cannot follow it', async () => {
    const unmade = world({ createRefused: 'write_invalid' });
    const input = { documentId: 'doc', starter: 'rsvp' as const };
    expect(await addForm(unmade.client, input, 'mcp')).toMatchObject({
      code: 'spreadsheet_not_made',
    });
    expect(formWrites(unmade.writes)).toEqual([]);
    const unwritten = world({ formWriteStatus: 409 });
    expect(await addForm(unwritten.client, input, 'mcp')).toMatchObject({ code: 'form_changed' });
    expect(unwritten.writes.at(-1)).toMatchObject({
      method: 'DELETE',
      path: `/documents/${made(unwritten.writes)[0]!.id}`,
    });
  });

  it('bins nothing when a board form’s write fails, as it made no spreadsheet', async () => {
    const undocumented = world({ formDocRefused: true });
    const questions = [{ type: 'short' as const, prompt: 'Name' }];
    expect(await addForm(undocumented.client, { questions }, 'mcp')).toMatchObject({ ok: false });
    const unwritten = world({ formWriteStatus: 409 });
    expect(
      await addForm(unwritten.client, { documentId: 'doc', theme: 'ocean', questions }, 'mcp'),
    ).toMatchObject({ ok: false });
    for (const { writes } of [undocumented, unwritten])
      expect(writes.filter((w) => w.method === 'DELETE' || w.path.includes('/link'))).toEqual([]);
  });

  it('lets a connection the api cannot answer throw', async () => {
    const { client } = world({ connectStatus: 500 });
    await expect(
      changeForm(client, 'doc', undefined, [{ op: 'responds_to', to: 'sheet' }], 'mcp'),
    ).rejects.toThrow();
  });
});

describe('an existing spreadsheet', () => {
  it('connects its sheet named, or its first, and writes no header into it', async () => {
    const { client, writes, servers } = world();
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet', spreadsheetId: 'ss', sheet: 'Food' }],
      'mcp',
    );
    expect(r.ok && r.lines).toEqual(['responses go to the sheet "Food · Party", a row each']);
    expect(links(writes)[0]).toMatchObject({
      path: '/documents/ss/workbook/link',
      body: { document: 'doc', tab: 'form', sheet: 'sheet_food' },
    });
    expect(made(writes)).toEqual([]);
    expect(servers[0]!.writes).toEqual([]);
    const first = world();
    await addForm(
      first.client,
      { documentId: 'doc', name: 'RSVP', respondsTo: { to: 'sheet', spreadsheetId: 'ss' } },
      'mcp',
    );
    // Guests is first in the spreadsheet's tab order.
    expect(links(first.writes)[0]!.body).toMatchObject({ sheet: 'sheet_guests' });
  });

  it('is refused in the builder’s words when the person may not edit it, writing nothing', async () => {
    const { client, writes } = world({ connectStatus: 403 });
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet', spreadsheetId: 'ss' }],
      'mcp',
    );
    expect(r).toMatchObject({
      ok: false,
      code: 'spreadsheet_not_editable',
      message:
        'Responses can only go to a spreadsheet you can edit. Choose another, or make a new one.',
    });
    expect(formWrites(writes)).toEqual([]);
  });

  it('passes on any other refusal of its connection', async () => {
    const { client } = world({ connectStatus: 404 });
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet', spreadsheetId: 'ss', sheet: 'Notes' }],
      'mcp',
    );
    expect(r).toMatchObject({ ok: false, code: 'sheet_not_found' });
  });

  it('refuses a document that is no spreadsheet before anything is written', async () => {
    const changed = world();
    expect(
      await changeForm(
        changed.client,
        'doc',
        undefined,
        [{ op: 'responds_to', to: 'sheet', spreadsheetId: 'doc' }],
        'mcp',
      ),
    ).toMatchObject({ ok: false, code: 'not_spreadsheet' });
    expect(changed.writes).toEqual([]);
    const { client, writes } = world();
    const r = await addForm(
      client,
      { documentId: 'doc', starter: 'rsvp', respondsTo: { to: 'sheet', spreadsheetId: 'doc' } },
      'mcp',
    );
    expect(r).toMatchObject({ ok: false, code: 'not_spreadsheet' });
    expect(writes).toEqual([]);
  });

  it('takes its connection back when the form cannot be written, unless it was the form’s already', async () => {
    const fresh = world({ formWriteStatus: 409 });
    await changeForm(
      fresh.client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet', spreadsheetId: 'ss' }],
      'mcp',
    );
    expect(links(fresh.writes).map((w) => `${w.method} ${w.path}`)).toEqual([
      'POST /documents/ss/workbook/link',
      'DELETE /documents/ss/workbook/link?document=doc&tab=form',
    ]);
    const had = world({
      formWriteStatus: 409,
      form: { ...bugForm(), sheet: { documentId: 'ss', sheetId: 'sheet_guests' } },
    });
    await changeForm(
      had.client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'sheet', spreadsheetId: 'ss', sheet: 'Food' }],
      'mcp',
    );
    expect(links(had.writes).map((w) => w.method)).toEqual(['POST']);
  });
});

describe('a form moving off a spreadsheet', () => {
  const onParty = { ...bugForm(), sheet: { documentId: 'ss', sheetId: 'sheet_guests' } };

  it('takes its old connection back, and says when it could not', async () => {
    const { client, writes } = world({ form: onParty });
    const r = await changeForm(
      client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'board', board: 'Bugs' }],
      'mcp',
    );
    expect(r.ok && r.made).toEqual([]);
    expect(links(writes).map((w) => `${w.method} ${w.path}`)).toEqual([
      'DELETE /documents/ss/workbook/link?document=doc&tab=form',
    ]);
    const missed = world({ form: onParty, unlinkStatus: 403 });
    const said = await changeForm(
      missed.client,
      'doc',
      undefined,
      [{ op: 'responds_to', to: 'board', board: 'Bugs' }],
      'mcp',
    );
    expect(said.ok && said.made).toEqual([
      'its old spreadsheet still lists the form until it is unlinked there (Unlink Form)',
    ]);
  });

  it('leaves a spreadsheet only for another document or a board', () => {
    const to = (documentId: string) => ({ ...bugForm(), sheet: { documentId, sheetId: 's' } });
    expect(spreadsheetLeft(onParty, to('ss'))).toBeNull();
    expect(spreadsheetLeft(onParty, to('other'))).toBe('ss');
    expect(spreadsheetLeft(onParty, bugForm())).toBe('ss');
    expect(spreadsheetLeft(bugForm(), to('ss'))).toBeNull();
    expect(spreadsheetLeft(null, to('ss'))).toBeNull();
  });
});
