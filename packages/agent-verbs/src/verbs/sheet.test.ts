import { describe, expect, it } from 'vitest';
import { VerbRefusal } from '../define';
import { contextOf, DOC_A, fakeApi, library, tabsOfA } from '../testing/fake-api';
import { emptySheet, sheetToJson, WorkbookRecord, type SheetJson } from '@livedoc/sheets';
import { sheetJson, sheetServer } from '../testing/sheets';
import {
  sheetAdd,
  sheetGet,
  sheetInsertCols,
  sheetInsertRows,
  sheetLs,
  sheetRmCols,
  sheetRmRows,
  sheetSet,
} from './sheet';

// The sheet verbs (docs/specs/029-sheets/sheet-store.md "Agents"; docs/specs/015-api/cli.md "Commands").
const ONE = 'tab-one-0000';

const costs = () =>
  sheetJson({ id: 'sheet_costs1', tabId: ONE, title: 'Costs' }, [
    ['Item', 'Cost'],
    ['Rent', 1200],
    ['Total', '=SUM(B2:B2)'],
  ]);

function ctxWith(input = '', sheets = [costs()]) {
  const server = sheetServer(DOC_A, sheets);
  const api = fakeApi(
    Object.assign(server.routes, {
      ...library,
      ...tabsOfA,
      [`/documents/${DOC_A}/tabs/${ONE}`]: {
        tab: { id: ONE, opensIn: 'plan', elements: [], rev: 2 },
      },
      [`/documents/${DOC_A}/tabs/${ONE}/changesets`]: { changeset: { id: 'cs', rev: 3 } },
    }),
  );
  const notices: string[] = [];
  const ctx = contextOf(api, [], [], { readInput: async () => input });
  return { ctx: { ...ctx, notice: (l: string) => void notices.push(l) }, server, notices };
}

describe('sheet ls and get', () => {
  it('lists the sheets, one a line', async () => {
    const { ctx } = ctxWith();
    const out = await sheetLs.run!(ctx, sheetLs.input.parse({ doc: DOC_A }));
    expect(sheetLs.text!(out)).toEqual(['Costs  Overview  A1:B3  sheet_costs1']);
    expect(sheetLs.quiet!(out)).toEqual(['sheet_costs1']);
    expect(sheetLs.text!({ sheets: [] })).toEqual(['no sheets']);
  });

  it('says a blank sheet is empty', async () => {
    const { ctx } = ctxWith('', [sheetJson({ id: 'sheet_blank1', tabId: ONE, title: 'Blank' })]);
    const out = await sheetLs.run!(ctx, sheetLs.input.parse({ doc: DOC_A, tab: ONE }));
    expect(sheetLs.text!(out)).toEqual(['Blank  Overview  empty  sheet_blank1']);
  });

  it('prints where a long read stopped', async () => {
    const rows = Array.from({ length: 40 }, () => ['x'.repeat(5_000)]);
    const { ctx } = ctxWith('', [
      sheetJson({ id: 'sheet_long01', tabId: ONE, title: 'Long' }, rows),
    ]);
    const out = await sheetGet.run!(ctx, sheetGet.input.parse({ doc: DOC_A, sheet: 'Long' }));
    expect(out.note).toMatch(/^Stopped at A\d+/);
    expect(sheetGet.text!(out).at(-1)).toBe(out.note);
  });

  it('prints each cell, a formula with what it works out to', async () => {
    const { ctx } = ctxWith();
    const out = await sheetGet.run!(
      ctx,
      sheetGet.input.parse({ doc: DOC_A, sheet: 'Costs', range: 'A2:B3' }),
    );
    expect(sheetGet.text!(out)).toEqual([
      'A2  Rent',
      'B2  1200',
      'A3  Total',
      'B3  =SUM(B2:B2)  → 1200',
    ]);
    expect(sheetGet.quiet!(out)).toEqual(['Rent', '1200', 'Total', '1200']);
    expect(sheetGet.text!({ ...out, cells: [], note: 'Stopped' })).toEqual(['Stopped']);
  });

  it('refuses a sheet it cannot find, with the next command', async () => {
    const { ctx } = ctxWith();
    const refused = sheetGet.run!(ctx, sheetGet.input.parse({ doc: DOC_A, sheet: 'Budget' }));
    await expect(refused).rejects.toBeInstanceOf(VerbRefusal);
    await expect(refused).rejects.toMatchObject({
      status: 404,
      hint: expect.stringContaining('sheet ls'),
    });
  });
});

describe('sheet set', () => {
  it('writes values across a row from a cell, read as typed', async () => {
    const { ctx, server } = ctxWith();
    const out = await sheetSet.run!(
      ctx,
      sheetSet.input.parse({ doc: DOC_A, sheet: 'Costs', at: 'C1', values: ['Yearly', '=B2*12'] }),
    );
    expect(sheetSet.text!(out)).toEqual(['~ sheet "Costs": set C1:D1', 'changeset sc_0000000001']);
    expect(sheetSet.quiet!(out)).toEqual(['sheet_costs1']);
    // A call that changed nothing names no changeset.
    expect(sheetSet.text!({ ...out, changesetId: null })).toEqual(['~ sheet "Costs": set C1:D1']);
    expect(server.writes).toHaveLength(1);
  });

  it('writes the rows of a CSV from stdin', async () => {
    const { ctx } = ctxWith('a,b\n1,2');
    const out = await sheetSet.run!(
      ctx,
      sheetSet.input.parse({ doc: DOC_A, sheet: 'Costs', at: 'A5', values: [], csv: '-' }),
    );
    expect(out.applied).toEqual(['set A5:B6']);
  });

  it('refuses nothing to write, and a formula it cannot read', async () => {
    const { ctx } = ctxWith();
    await expect(
      sheetSet.run!(
        ctx,
        sheetSet.input.parse({ doc: DOC_A, sheet: 'Costs', at: 'A1', values: [] }),
      ),
    ).rejects.toMatchObject({ code: 'usage' });
    await expect(
      sheetSet.run!(
        ctx,
        sheetSet.input.parse({ doc: DOC_A, sheet: 'Costs', at: 'A1', values: ['=('] }),
      ),
    ).rejects.toMatchObject({ code: 'formula_invalid', status: 400 });
  });
});

describe('sheet add', () => {
  it('refuses a document that is no spreadsheet, saying how', async () => {
    const { ctx } = ctxWith();
    await expect(
      sheetAdd.run!(ctx, sheetAdd.input.parse({ doc: DOC_A, title: 'Costs' })),
    ).rejects.toMatchObject({ code: 'not_spreadsheet' });
  });

  it('adds a sheet to a spreadsheet, named as given or the next free SheetN, filled from a CSV', async () => {
    const server = sheetServer(DOC_A, [costs()], {
      workbook: WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' }),
    });
    const api = fakeApi(
      Object.assign(server.routes, {
        ...library,
        ...tabsOfA,
        [`/documents/${DOC_A}/workbook/sheets`]: async (r: Request) => {
          const body = (await r.json()) as {
            name: string;
            sheetId: string;
            seed: { layout: SheetJson['layout'] };
          };
          const made = sheetToJson(
            emptySheet({
              id: body.sheetId,
              tabId: 'tab-new',
              title: body.name,
              layout: body.seed.layout,
            }),
          );
          server.sheets.push(made);
          return Response.json({
            tab: { id: 'tab-new', name: body.name, orderIndex: 1 },
            sheet: made,
          });
        },
      }),
    );
    const ctx = contextOf(api, [], [], { readInput: async () => 'a,b' });
    const named = await sheetAdd.run!(
      ctx,
      sheetAdd.input.parse({ doc: DOC_A, title: 'Rates', csv: '-', after: 'Costs' }),
    );
    expect(sheetAdd.text!(named)).toEqual(['+ sheet "Rates": A1:B1']);
    const bare = await sheetAdd.run!(ctx, sheetAdd.input.parse({ doc: DOC_A }));
    expect(sheetAdd.quiet!(bare)).toEqual([bare.sheetId]);
    expect(sheetAdd.text!(bare)).toEqual(['+ sheet "Sheet3"']);
  });
});

describe('sheet rows and columns', () => {
  it('inserts and deletes rows and columns by number and letter', async () => {
    const { ctx } = ctxWith();
    const run = async (verb: typeof sheetInsertRows, input: Record<string, unknown>) =>
      verb.text!(
        await verb.run!(ctx, verb.input.parse({ doc: DOC_A, sheet: 'Costs', ...input })),
      ).filter((line) => !line.startsWith('changeset '));
    expect(await run(sheetInsertRows, { where: '2', count: '2', after: true })).toEqual([
      '~ sheet "Costs": inserted 2 rows after row 2',
    ]);
    expect(await run(sheetInsertCols, { where: 'b' })).toEqual([
      '~ sheet "Costs": inserted 1 column before column B',
    ]);
    expect(await run(sheetRmRows, { where: '3:4' })).toEqual(['~ sheet "Costs": deleted rows 3:4']);
    expect(await run(sheetRmCols, { where: 'B' })).toEqual(['~ sheet "Costs": deleted column B']);
    const out = await sheetRmRows.run!(
      ctx,
      sheetRmRows.input.parse({ doc: DOC_A, sheet: 'Costs', where: '9' }),
    );
    expect(sheetRmRows.quiet!(out as never)).toEqual(['sheet_costs1']);
  });

  it('refuses a count that is not 1 to 1000, and a row that is not a number', async () => {
    const { ctx } = ctxWith();
    await expect(
      sheetInsertRows.run!(
        ctx,
        sheetInsertRows.input.parse({ doc: DOC_A, sheet: 'Costs', where: '2', count: '0' }),
      ),
    ).rejects.toMatchObject({ code: 'usage' });
    await expect(
      sheetInsertRows.run!(
        ctx,
        sheetInsertRows.input.parse({ doc: DOC_A, sheet: 'Costs', where: 'two' }),
      ),
    ).rejects.toMatchObject({ code: 'range_invalid' });
  });
});
