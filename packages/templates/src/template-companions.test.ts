import { describe, expect, it } from 'vitest';
import { companionSheetOf } from './template-companions';

// docs/specs/029-sheets/templates.md "Agents elsewhere": a companion template's sheet is a spreadsheet of its own.
describe('companionSheetOf', () => {
  it('names each companion’s sheet and the sheet template it starts from', () => {
    expect(companionSheetOf('threat-model')).toEqual({
      name: 'Threat Register',
      template: 'threats',
    });
    expect(companionSheetOf('metric-tree')).toEqual({ name: 'Driver Model', template: 'drivers' });
    expect(companionSheetOf('value-stream-map')).toEqual({
      name: 'Flow Data',
      template: 'value-stream',
    });
  });

  it('is null for any other template', () => {
    expect(companionSheetOf('kanban')).toBeNull();
    expect(companionSheetOf('budget-planner')).toBeNull();
    expect(companionSheetOf(undefined)).toBeNull();
  });
});
