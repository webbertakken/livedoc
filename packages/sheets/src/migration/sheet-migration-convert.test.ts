import { describe, expect, it } from 'vitest';
import type { SheetLayout } from '../sheet';
import type { SheetChart } from '../objects/sheet-objects';
import { SHEET_OBJECTS_MAX } from '../objects/sheet-objects';
import {
  convertSheetMigration,
  MIGRATION_SETTINGS_DEFAULT,
  type MigrationChart,
  type MigrationSheetBody,
} from './sheet-migration-convert';
import {
  planSheetMigration,
  type MigrationElement,
  type MigrationTab,
  type MovingSheetMigrationPlan,
} from './sheet-migration-plan';

// docs/specs/029-sheets/migration.md "The run", "In place": the room writes a document's plan makes, worked out pure.

const rows = ['raaa', 'rbbb', 'rccc', 'rddd'];
const cols = ['caaa', 'cbbb', 'cccc', 'cddd'];
const layout = (extra: Partial<SheetLayout> = {}): SheetLayout => ({
  rows: [...rows],
  cols: [...cols],
  ...extra,
});
const body = (extra: Partial<SheetLayout> = {}, held: string[] = []): MigrationSheetBody => ({
  layout: layout(extra),
  colsHeld: new Set(held),
});
const sheetEl = (id: string, sheetId: string): MigrationElement => ({
  id,
  type: 'shape',
  shape: 'plan-sheet',
  planSheet: { sheetId },
});
const chartEl = (id: string, sheetId: string): MigrationElement => ({
  id,
  type: 'shape',
  chartSource: { sheetId },
  sheetAnchor: { x: 0, y: 0 },
});
const sheetTab = (id: string, name: string, elements: MigrationElement[]): MigrationTab => ({
  id,
  name,
  kind: 'sheet',
  elements,
});
const head = (id: string, tabId: string, title: string, extra = {}) => ({
  id,
  tabId,
  title,
  cellCount: 3,
  cardTables: [],
  setupPending: false,
  ...extra,
});
const chart = (
  x: number,
  y: number,
  extra: Partial<MigrationChart['chart']> = {},
): MigrationChart => ({
  x,
  y,
  chart: {
    type: 'column',
    width: 420,
    height: 280,
    range: { r1: 'raaa', c1: 'caaa', r2: 'rccc', c2: 'cbbb' },
    ...extra,
  },
});

const seq = () => {
  let n = 0;
  return () => `tabNew${++n}`;
};
// A fixed source of randomness: the chart ids it makes are stable.
const rand = () => 0.5;
const deps = (charts: Record<string, MigrationChart> = {}) => ({
  documentId: 'doc1',
  settings: null,
  charts: new Map(Object.entries(charts)),
  newTabId: seq(),
  rand,
});

function planned(
  kind: 'in-place' | 'split',
  tabs: MigrationTab[],
  sheets: ReturnType<typeof head>[],
): MovingSheetMigrationPlan {
  const plan = planSheetMigration({ documentName: 'Budget', tabs, sheets });
  if (plan.kind !== kind) throw new Error(`planned ${plan.kind}`);
  return plan;
}
const inPlace = (tabs: MigrationTab[], sheets: ReturnType<typeof head>[]) =>
  planned('in-place', tabs, sheets);

describe('convertSheetMigration', () => {
  it('split, gives every moved sheet a new tab of the spreadsheet, the Sheet tabs going', () => {
    const plan = planned(
      'split',
      [
        sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')]),
        { id: 't2', name: 'Board', elements: [sheetEl('e2', 'sheetBBB2')] },
      ],
      [head('sheetAAA1', 't1', 'Costs'), head('sheetBBB2', 't2', 'Old')],
    );
    const out = convertSheetMigration(
      plan,
      new Map([
        ['sheetAAA1', body()],
        ['sheetBBB2', body()],
      ]),
      deps(),
    );
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.tabs).toEqual([
      { id: 'tabNew1', name: 'Costs', made: true },
      { id: 'tabNew2', name: 'Old', made: true },
    ]);
    expect(out.tabsRemoved).toEqual(['t1']);
    expect(out.record.settings.cardsDocument).toBe('doc1');
  });

  it('keeps each Sheet tab, its id, order and the planned name, its elements gone', () => {
    const plan = inPlace(
      [
        sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')]),
        sheetTab('t2', 'Sales', [sheetEl('e2', 'sheetBBB2')]),
      ],
      [head('sheetAAA1', 't1', 'Sheet 1'), head('sheetBBB2', 't2', 'Sheet 2')],
    );
    const out = convertSheetMigration(
      plan,
      new Map([
        ['sheetAAA1', body()],
        ['sheetBBB2', body()],
      ]),
      deps(),
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.tabs).toEqual([
      { id: 't1', name: 'Costs', made: false },
      { id: 't2', name: 'Sales', made: false },
    ]);
    expect(out.sheets.map((s) => [s.sheetId, s.tabId, s.title])).toEqual([
      ['sheetAAA1', 't1', 'Costs'],
      ['sheetBBB2', 't2', 'Sales'],
    ]);
    expect(out.tabsRemoved).toEqual([]);
  });

  it('gives each further sheet of a tab a new tab right after its own', () => {
    const plan = inPlace(
      [
        sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1'), sheetEl('e2', 'sheetBBB2')]),
        sheetTab('t2', 'Sales', [sheetEl('e3', 'sheetCCC3')]),
      ],
      [
        head('sheetAAA1', 't1', 'Costs'),
        head('sheetBBB2', 't1', 'Copy'),
        head('sheetCCC3', 't2', 'Sales'),
      ],
    );
    const out = convertSheetMigration(
      plan,
      new Map([
        ['sheetAAA1', body()],
        ['sheetBBB2', body()],
        ['sheetCCC3', body()],
      ]),
      deps(),
    );
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.tabs).toEqual([
      { id: 't1', name: 'Costs', made: false },
      { id: 'tabNew1', name: 'Copy', made: true },
      { id: 't2', name: 'Sales', made: false },
    ]);
    expect(out.sheets.find((s) => s.sheetId === 'sheetBBB2')?.tabId).toBe('tabNew1');
  });

  it('names the tabs that go: a Sheet tab with no Sheet of its own', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')]), sheetTab('t2', 'Empty', [])],
      [head('sheetAAA1', 't1', 'Costs')],
    );
    const out = convertSheetMigration(plan, new Map([['sheetAAA1', body()]]), deps());
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.tabsRemoved).toEqual(['t2']);
    expect(out.tabs.map((t) => t.id)).toEqual(['t1']);
  });

  it('gives the document its workbook: the default settings, Cards From naming itself (D527)', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [head('sheetAAA1', 't1', 'Costs')],
    );
    const out = convertSheetMigration(plan, new Map([['sheetAAA1', body()]]), deps());
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.record.format).toBe('ods');
    expect(out.record.settings).toMatchObject({
      ...MIGRATION_SETTINGS_DEFAULT,
      cardsDocument: 'doc1',
    });
    expect(MIGRATION_SETTINGS_DEFAULT).toEqual({ locale: 'en-GB', timeZone: 'UTC' });
  });

  it("takes the owner's locale and time zone when known", () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [head('sheetAAA1', 't1', 'Costs')],
    );
    const out = convertSheetMigration(plan, new Map([['sheetAAA1', body()]]), {
      ...deps(),
      settings: { locale: 'nl-NL', timeZone: 'Europe/Amsterdam' },
    });
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.record.settings).toMatchObject({ locale: 'nl-NL', timeZone: 'Europe/Amsterdam' });
  });

  it('drops card tables and a waiting setup, keeping the rest of the layout', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [head('sheetAAA1', 't1', 'Costs', { setupPending: true, cardTables: [{ id: 'ct1' }] })],
    );
    const cardTables = [{ id: 'ct1', head: 'raaa', cols: [], rows: {}, type: 'task' }];
    const out = convertSheetMigration(
      plan,
      new Map([['sheetAAA1', body({ setupPending: true, cardTables, frozenRows: 1 })]]),
      deps(),
    );
    if (!out.ok) throw new Error(out.refusal.k);
    const l = out.sheets[0]!.layout;
    expect(l.cardTables).toBeUndefined();
    expect(l.setupPending).toBeUndefined();
    expect(l.frozenRows).toBe(1);
  });

  it('drops an empty Controls column as Delete Column does (D534)', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [head('sheetAAA1', 't1', 'Costs', { cardTables: [{ id: 'ct1', controls: 'cddd' }] })],
    );
    const merges = [{ r1: 'raaa', c1: 'cccc', r2: 'raaa', c2: 'cddd' }];
    const out = convertSheetMigration(
      plan,
      new Map([['sheetAAA1', body({ colSize: { cddd: 40 }, merges })]]),
      deps(),
    );
    if (!out.ok) throw new Error(out.refusal.k);
    const s = out.sheets[0]!;
    expect(s.colsDropped).toEqual(['cddd']);
    expect(s.layout.cols).toEqual(['caaa', 'cbbb', 'cccc']);
    expect(s.layout.colSize).toBeUndefined();
    // A merge of one cell left is no merge.
    expect(s.layout.merges).toBeUndefined();
  });

  it('keeps a Controls column a cell lies in or a formula reads, and one no longer on the sheet (D534, D513)', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [
        head('sheetAAA1', 't1', 'Costs', {
          cardTables: [
            { id: 'ct1', controls: 'cddd' },
            { id: 'ct2', controls: 'cgone' },
          ],
        }),
      ],
    );
    const out = convertSheetMigration(plan, new Map([['sheetAAA1', body({}, ['cddd'])]]), deps());
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.sheets[0]!.colsDropped).toEqual([]);
    expect(out.sheets[0]!.layout.cols).toEqual(cols);
  });

  it('never drops the last column of a sheet', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [head('sheetAAA1', 't1', 'Costs', { cardTables: [{ id: 'ct1', controls: 'caaa' }] })],
    );
    const lone: MigrationSheetBody = { layout: { rows, cols: ['caaa'] }, colsHeld: new Set() };
    const out = convertSheetMigration(plan, new Map([['sheetAAA1', lone]]), deps());
    if (!out.ok) throw new Error(out.refusal.k);
    expect(out.sheets[0]!.colsDropped).toEqual([]);
  });

  describe('charts', () => {
    const planWithChart = () =>
      inPlace(
        [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1'), chartEl('ch1', 'sheetAAA1')])],
        [head('sheetAAA1', 't1', 'Costs')],
      );
    const only = (out: ReturnType<typeof convertSheetMigration>): SheetChart => {
      if (!out.ok) throw new Error(out.refusal.k);
      const objects = out.sheets[0]!.layout.objects ?? [];
      expect(objects).toHaveLength(1);
      return objects[0] as SheetChart;
    };

    it('becomes a chart of its sheet, its model kept', () => {
      const c = only(
        convertSheetMigration(
          planWithChart(),
          new Map([['sheetAAA1', body()]]),
          deps({ ch1: chart(0, 0, { title: 'Spend' }) }),
        ),
      );
      expect(c).toMatchObject({
        kind: 'chart',
        type: 'column',
        title: 'Spend',
        width: 420,
        height: 280,
        range: { r1: 'raaa', c1: 'caaa', r2: 'rccc', c2: 'cbbb' },
        at: { r: 'raaa', c: 'caaa', dx: 0, dy: 0 },
      });
      expect(c.id).toMatch(/^[a-z0-9]{4,12}$/);
    });

    it('sits in the cell its px fall in by the stored sizes, the px into it kept (D533)', () => {
      // Columns 120 wide, but the first 50; rows 28 tall, but the second 40.
      const sized = body({ colSize: { caaa: 50 }, rowSize: { rbbb: 40 } });
      const c = only(
        convertSheetMigration(
          planWithChart(),
          new Map([['sheetAAA1', sized]]),
          deps({ ch1: chart(60, 70) }),
        ),
      );
      expect(c.at).toEqual({ r: 'rccc', c: 'cbbb', dx: 10, dy: 2 });
    });

    it('steps over hidden lines, which take no room', () => {
      const hidden = body({ hiddenCols: ['caaa'], hiddenRows: ['raaa'] });
      const c = only(
        convertSheetMigration(
          planWithChart(),
          new Map([['sheetAAA1', hidden]]),
          deps({ ch1: chart(5, 5) }),
        ),
      );
      expect(c.at).toEqual({ r: 'rbbb', c: 'cbbb', dx: 5, dy: 5 });
    });

    it("holds px past the grid to the last cell and the farthest offset, its size to a sheet chart's", () => {
      const c = only(
        convertSheetMigration(
          planWithChart(),
          new Map([['sheetAAA1', body()]]),
          deps({ ch1: chart(99_999, 99_999, { width: 40, height: 9_000 }) }),
        ),
      );
      expect(c.at).toEqual({ r: 'rddd', c: 'cddd', dx: 2000, dy: 2000 });
      expect([c.width, c.height]).toEqual([160, 2000]);
    });

    it('re-anchors a chart in a dropped Controls column on the column before it', () => {
      const plan = inPlace(
        [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1'), chartEl('ch1', 'sheetAAA1')])],
        [head('sheetAAA1', 't1', 'Costs', { cardTables: [{ id: 'ct1', controls: 'cddd' }] })],
      );
      const c = only(
        convertSheetMigration(plan, new Map([['sheetAAA1', body()]]), deps({ ch1: chart(370, 0) })),
      );
      expect(c.at).toMatchObject({ r: 'raaa', c: 'cccc' });
    });

    it('steps back from a hidden last line to the one drawn before it', () => {
      const hidden = body({ hiddenRows: ['rddd'] });
      const c = only(
        convertSheetMigration(
          planWithChart(),
          new Map([['sheetAAA1', hidden]]),
          deps({ ch1: chart(0, 90) }),
        ),
      );
      expect(c.at).toEqual({ r: 'rccc', c: 'caaa', dx: 0, dy: 34 });
    });

    it('goes on top of the objects the sheet holds, under an id of its own', () => {
      const held = {
        ...chart(0, 0).chart,
        id: 'held',
        kind: 'chart' as const,
        at: { r: 'raaa', c: 'caaa', dx: 0, dy: 0 },
      };
      const out = convertSheetMigration(
        planWithChart(),
        new Map([['sheetAAA1', body({ objects: [held] })]]),
        deps({ ch1: chart(0, 0) }),
      );
      if (!out.ok) throw new Error(out.refusal.k);
      const objects = out.sheets[0]!.layout.objects ?? [];
      expect(objects.map((x) => x.id)[0]).toBe('held');
      expect(objects).toHaveLength(2);
      expect(objects[1]!.id).not.toBe('held');
    });

    it('fails the document when a chart is not one a sheet holds (D535)', () => {
      const out = convertSheetMigration(
        planWithChart(),
        new Map([['sheetAAA1', body()]]),
        deps({ ch1: chart(0, 0, { type: 'sankey' as never }) }),
      );
      expect(out).toEqual({
        ok: false,
        refusal: { k: 'chart_invalid', sheetId: 'sheetAAA1', elementId: 'ch1' },
      });
    });

    it('fails the document when its chart was not read', () => {
      const out = convertSheetMigration(planWithChart(), new Map([['sheetAAA1', body()]]), deps());
      expect(out).toEqual({
        ok: false,
        refusal: { k: 'chart_missing', sheetId: 'sheetAAA1', elementId: 'ch1' },
      });
    });

    it('fails the document when its sheet would hold more objects than a sheet takes (D535)', () => {
      const full = Array.from({ length: SHEET_OBJECTS_MAX }, (_, i) => ({
        ...chart(0, 0).chart,
        id: `obj${String(i).padStart(3, '0')}`,
        kind: 'chart' as const,
        at: { r: 'raaa', c: 'caaa', dx: 0, dy: 0 },
      }));
      const out = convertSheetMigration(
        planWithChart(),
        new Map([['sheetAAA1', body({ objects: full })]]),
        deps({ ch1: chart(0, 0) }),
      );
      expect(out).toEqual({ ok: false, refusal: { k: 'objects_over_cap', sheetId: 'sheetAAA1' } });
    });
  });

  it('fails the document when a planned sheet was not read', () => {
    const plan = inPlace(
      [sheetTab('t1', 'Costs', [sheetEl('e1', 'sheetAAA1')])],
      [head('sheetAAA1', 't1', 'Costs')],
    );
    expect(convertSheetMigration(plan, new Map(), deps())).toEqual({
      ok: false,
      refusal: { k: 'sheet_missing', sheetId: 'sheetAAA1' },
    });
  });
});
