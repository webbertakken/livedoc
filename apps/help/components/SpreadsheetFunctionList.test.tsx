// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FUNCTION_DOCS, FUNCTION_NAMES } from '@livedoc/sheets';
import { SpreadsheetFunctionList } from './SpreadsheetFunctionList';

// docs/specs/018-help/help-app.md "The spreadsheet's guides": Spreadsheet Functions lists every built function under
// its catalogue category, each with what it takes and does, from the engine's own catalogues.
function render(): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<SpreadsheetFunctionList />);
  return host;
}

describe('SpreadsheetFunctionList', () => {
  it('heads each category as Insert › Function names it, in its order', () => {
    const headings = [...render().querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toEqual([
      'Array',
      'Database',
      'Date',
      'Engineering',
      'Filter',
      'Financial',
      'Google',
      'Info',
      'Logical',
      'Lookup',
      'Math',
      'Operator',
      'Parser',
      'Statistical',
      'Text',
      'Web',
      'OpenFormula',
      'Plan Cards',
    ]);
  });

  it('lists every built function once, with what it does', () => {
    const rows = [...render().querySelectorAll('tbody tr')];
    const names = rows.map((row) => row.querySelector('code')!.textContent!.split('(')[0]);
    expect(names.sort()).toEqual([...FUNCTION_NAMES].sort());
    const sum = rows.find((row) => row.textContent!.startsWith('SUM('))!;
    expect(sum.textContent).toContain(FUNCTION_DOCS.SUM!.summary);
  });
});
