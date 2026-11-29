// docs/specs/029-sheets/plan-links.md "Starts and tours": what a spreadsheet Plan makes is named.
import { describe, expect, it } from 'vitest';
import type { Tab } from '@livedoc/document';
import { startSpreadsheetName } from './spreadsheet-starts';

const empty: Tab = { id: 't1', name: 'Tab 2', elements: [] };
const dashboard: Tab = {
  id: 'd1',
  name: 'Overview',
  elements: [],
  kind: 'dashboard',
  opensIn: 'plan',
};

describe('startSpreadsheetName', () => {
  it('takes the tab’s own name, else the template’s, else an untitled one’s', () => {
    expect(startSpreadsheetName({ ...empty, name: 'Costs' }, 'budget')).toBe('Costs');
    expect(startSpreadsheetName(empty, 'budget')).toBe('Budget');
    expect(startSpreadsheetName(empty)).toBe('Untitled spreadsheet');
    expect(startSpreadsheetName(dashboard)).toBe('Untitled spreadsheet');
  });
});
