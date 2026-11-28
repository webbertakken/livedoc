// @vitest-environment jsdom
// docs/specs/029-sheets/plan-links.md "Starts and tours": a CSV file dropped on a Plan tab makes a spreadsheet of it;
// any other file, or a file outside Plan, goes on to the canvas's own drop.
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { isSheetCsvFile, useSheetCsvDrop } from './useSheetCsvDrop';

function setup(opts: { planMode?: boolean; blocked?: boolean } = {}) {
  const makeSpreadsheet = vi.fn();
  const dropOther = vi.fn();
  const { result } = renderHook(() =>
    useSheetCsvDrop({
      planMode: opts.planMode ?? true,
      blocked: opts.blocked ?? false,
      makeSpreadsheet,
      dropOther,
    }),
  );
  return { drop: result.current, makeSpreadsheet, dropOther };
}

describe('dropping a CSV file on the canvas', () => {
  it('knows a CSV or TSV file', () => {
    expect(isSheetCsvFile({ name: 'Budget.CSV', type: '' })).toBe(true);
    expect(isSheetCsvFile({ name: 'q.tsv', type: '' })).toBe(true);
    expect(isSheetCsvFile({ name: 'export', type: 'text/csv' })).toBe(true);
    expect(isSheetCsvFile({ name: 'scene.excalidraw', type: 'application/json' })).toBe(false);
  });

  it('makes a spreadsheet of it on a Plan tab, placing no Sheet', () => {
    const { drop, makeSpreadsheet, dropOther } = setup();
    const file = new File(['a,b\n1,2'], 'Budget.csv', { type: 'text/csv' });
    drop(file, { x: 10, y: 20 });
    expect(makeSpreadsheet).toHaveBeenCalledWith(file);
    expect(dropOther).not.toHaveBeenCalled();
  });

  it('hands other files, and any file outside Plan, to the canvas', () => {
    const other = setup();
    other.drop(new File(['{}'], 'scene.excalidraw'), { x: 0, y: 0 });
    expect(other.dropOther).toHaveBeenCalled();
    const diagram = setup({ planMode: false });
    diagram.drop(new File(['a'], 'a.csv'), { x: 0, y: 0 });
    expect(diagram.dropOther).toHaveBeenCalled();
    expect(diagram.makeSpreadsheet).not.toHaveBeenCalled();
  });

  it('does nothing for someone who may not add', () => {
    const s = setup({ blocked: true });
    s.drop(new File(['a'], 'a.csv'), { x: 0, y: 0 });
    expect(s.makeSpreadsheet).not.toHaveBeenCalled();
    expect(s.dropOther).not.toHaveBeenCalled();
  });
});
