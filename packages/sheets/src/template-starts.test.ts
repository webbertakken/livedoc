// docs/specs/029-sheets/sheet-store.md "Template starts", docs/specs/026-plan/plan-templates.md "Spreadsheet
// templates": every Plan template's start builds a whole, valid sheet from its sheet template, Banded, header frozen.
import { describe, expect, it } from 'vitest';
import { sheetFromJson } from './sheet-json';
import { validateSheetCreate } from './validate';
import {
  SHEET_CHART_OF_TEMPLATE,
  sheetFromTemplate,
  spreadsheetSheetFromTemplate,
  templateSheetWithCharts,
} from './template-starts';
import { SheetLimits } from './sheet-limits';
import {
  BLANK_SHEET_START,
  isTemplateStart,
  TEMPLATE_START_SHEETS,
  TEMPLATE_STARTS,
} from './template-start-ids';
import { sheetTemplateInfo } from './sheet-templates/catalogue';
import { sheetTemplate } from './sheet-templates/template-design';

const NOW = Date.UTC(2026, 9, 8, 15);
let seed = 1;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('template starts', () => {
  it('names the eighteen designed starts and the blank one, and nothing else', () => {
    expect(TEMPLATE_STARTS).toEqual([
      'budget-planner',
      'timesheet',
      'contact-list',
      'task-tracker',
      'invoice',
      'expense-report',
      'loan-calculator',
      'sales-pipeline',
      'inventory',
      'threat-register',
      'driver-model',
      'value-stream',
      'guest-list',
      'grade-book',
      'habit-tracker',
      'threat-model',
      'metric-tree',
      'value-stream-map',
      'blank-spreadsheet',
    ]);
    expect(isTemplateStart('timesheet')).toBe(true);
    expect(isTemplateStart('budget')).toBe(false);
    expect(isTemplateStart(undefined)).toBe(false);
  });

  it.each(TEMPLATE_STARTS.filter((s) => s !== BLANK_SHEET_START))(
    '%s builds its sheet template, valid and frozen through its header',
    (start) => {
      const json = templateSheetWithCharts({
        id: `sheet-${start}`,
        tabId: 'tab1',
        start,
        now: NOW,
        dark: false,
        rand,
      })?.sheet;
      expect(json).not.toBeNull();
      const design = sheetTemplate(TEMPLATE_START_SHEETS[start], NOW);
      expect(json!.title).toBe(sheetTemplateInfo(TEMPLATE_START_SHEETS[start]).name);
      const sheet = sheetFromJson({
        ...json!,
        rev: 1,
        createdAt: NOW,
        updatedAt: NOW,
        updatedBy: null as never,
      });
      expect(validateSheetCreate(sheet)).toEqual({ ok: true });
      expect(sheet.layout.frozenRows ?? 0).toBe(design.freeze ?? 0);
      expect(sheet.layout.setupPending).toBeUndefined();
    },
  );

  it('makes the blank start an empty, valid sheet with no charts and no setup to await', () => {
    const made = templateSheetWithCharts({
      id: 'sheet-blank',
      tabId: 't',
      start: BLANK_SHEET_START,
      now: NOW,
      dark: false,
      rand,
    });
    expect(made!.charts).toEqual([]);
    const sheet = sheetFromJson({
      ...made!.sheet,
      rev: 1,
      createdAt: NOW,
      updatedAt: NOW,
      updatedBy: null as never,
    });
    expect(validateSheetCreate(sheet)).toEqual({ ok: true });
    expect(sheet.title).toBe('Sheet 1');
    expect(sheet.cells.size).toBe(0);
    expect(sheet.layout.setupPending).toBeUndefined();
  });

  it('hands back the charts that sit over the Budget', () => {
    const made = templateSheetWithCharts({
      id: 'sheet-b',
      tabId: 't',
      start: 'budget-planner',
      now: NOW,
      dark: false,
      rand,
    });
    expect(made!.charts).toHaveLength(1);
    expect(made!.charts[0]!.kind).toBe('pie-chart');
    expect(made!.charts[0]!.table).toEqual({
      at: {
        header: expect.any(Number),
        labels: expect.any(Number),
        rows: expect.any(Array),
        cols: [expect.any(Number)],
      },
      categories: ['Home', 'Food', 'Travel', 'Leisure', 'Savings'],
      numbered: false,
      named: true,
      series: [{ name: 'Spent', col: expect.any(String), values: [1364, 478, 120, 92, 300] }],
    });
  });

  it('reads the Loan Calculator’s chart by year, interest and principal', () => {
    const made = sheetFromTemplate({
      id: 'sheet-l',
      tabId: 't',
      template: 'loan',
      now: NOW,
      dark: false,
      rand,
    });
    const t = made!.charts[0]!.table;
    expect(t.categories).toHaveLength(30);
    expect([t.categories[0], t.categories[29]]).toEqual(['1', '30']);
    expect(t.series.map((x) => x.name)).toEqual(['Interest', 'Principal']);
    expect(t.series[0]!.values[0]).toBeGreaterThan(t.series[0]!.values[29]!);
  });

  it('tints for a dark canvas', () => {
    const head = (dark: boolean) => {
      const s = templateSheetWithCharts({
        id: 'sheet-c',
        tabId: 't',
        start: 'contact-list',
        now: NOW,
        dark,
        rand,
      })!.sheet;
      return s.cells.find((c) => c.r === s.layout.rows[3] && c.c === s.layout.cols[0])?.f?.bg;
    };
    expect(head(false)).not.toBe(head(true));
  });
});

// docs/specs/029-sheets/plan-links.md "Starts and tours": Plan's template starts make a spreadsheet's sheet, its chart
// a chart of the workbook at the cell the template places it, light (D515).
describe('a spreadsheet sheet from a template', () => {
  it('keeps the cells and look, and carries each chart as a chart of the sheet', () => {
    const made = spreadsheetSheetFromTemplate({
      id: 'sheet-b',
      tabId: 'tab-b',
      template: 'budget',
      now: NOW,
      rand,
    })!;
    const plain = sheetFromTemplate({
      id: 'sheet-b',
      tabId: 'tab-b',
      template: 'budget',
      now: NOW,
      dark: false,
      rand,
    })!;
    expect(made.title).toBe('Budget');
    expect(made.cells.length).toBe(plain.sheet.cells.length);
    expect(made.layout.frozenRows).toBeGreaterThan(0);
    const [chart] = made.layout.objects ?? [];
    expect(chart).toMatchObject({
      kind: 'chart',
      type: 'pie',
      width: plain.charts[0]!.width,
      height: plain.charts[0]!.height,
      palette: plain.charts[0]!.palette,
    });
    expect(made.layout.rows).toContain(chart!.at.r);
    expect(made.layout.cols).toContain(chart!.at.c);
    const range = (chart as { range: { r1: string; c2: string } }).range;
    expect(made.layout.rows).toContain(range.r1);
    expect(made.layout.cols).toContain(range.c2);
    const sheet = sheetFromJson({
      id: 'sheet-b',
      tabId: 'tab-b',
      ...made,
      rev: 1,
      createdAt: NOW,
      updatedAt: NOW,
      updatedBy: null as never,
    });
    expect(validateSheetCreate(sheet, SheetLimits.spreadsheet)).toEqual({ ok: true });
  });

  it('names a bar chart a column chart and a line chart a line chart', () => {
    expect(SHEET_CHART_OF_TEMPLATE).toEqual({
      'pie-chart': 'pie',
      'bar-chart': 'column',
      'line-chart': 'line',
    });
  });
});
