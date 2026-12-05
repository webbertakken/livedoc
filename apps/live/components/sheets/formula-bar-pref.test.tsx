// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  formulaBarShown,
  resetFormulaBar,
  toggleFormulaBar,
  useFormulaBarShown,
} from './formula-bar-pref';

afterEach(() => {
  localStorage.clear();
  resetFormulaBar();
});

// docs/specs/029-sheets/surface.md "Formula bar", D801.
describe('View › Show › Formula Bar', () => {
  it('shows the bar until hidden, then keeps it hidden in the browser until shown again', () => {
    const { result } = renderHook(() => useFormulaBarShown());
    expect(result.current).toBe(true);
    act(() => toggleFormulaBar());
    expect(result.current).toBe(false);
    resetFormulaBar();
    expect(formulaBarShown()).toBe(false);
    act(() => toggleFormulaBar());
    resetFormulaBar();
    expect(formulaBarShown()).toBe(true);
  });

  it('shows on the server', async () => {
    const { renderToString } = await import('react-dom/server');
    const Probe = () => <>{String(useFormulaBarShown())}</>;
    expect(renderToString(<Probe />)).toBe('true');
  });
});
