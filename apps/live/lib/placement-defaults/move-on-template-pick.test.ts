import { describe, expect, it } from 'vitest';
import { templatePickIntent } from './move-on-template-pick';

// docs/specs/013-workspace/default-folders.md "A template picked after creation"
describe('templatePickIntent', () => {
  it('reads a template’s intent from its tab and family', () => {
    expect(templatePickIntent('kanban')).toMatchObject({ mode: 'plan', templateFamily: 'kanban' });
  });

  // docs/specs/029-sheets/templates.md "Where they show": the spreadsheet is a document of its own.
  it('files a document a spreadsheet template was picked on as a Plan document, never a spreadsheet', () => {
    for (const kind of ['budget-planner', 'blank-spreadsheet'] as const)
      expect(templatePickIntent(kind)).toEqual({ mode: 'plan', tabKind: 'diagram' });
  });
});
