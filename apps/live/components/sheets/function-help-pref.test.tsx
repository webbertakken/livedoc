// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  functionHelpCompact,
  functionHelpHidden,
  resetFunctionHelp,
  toggleFunctionHelp,
  toggleFunctionHelpSize,
  useFunctionHelpCompact,
  useFunctionHelpHidden,
} from './function-help-pref';

afterEach(() => {
  localStorage.clear();
  resetFunctionHelp();
});

// docs/specs/029-sheets/surface.md "Formula bar", D131.
describe('the function help card’s Shift+F1', () => {
  it('shows the card until Shift+F1, then keeps it hidden in the browser until Shift+F1 again', () => {
    const { result } = renderHook(() => useFunctionHelpHidden());
    expect(result.current).toBe(false);
    act(() => toggleFunctionHelp());
    expect(result.current).toBe(true);
    resetFunctionHelp();
    expect(functionHelpHidden()).toBe(true);
    act(() => toggleFunctionHelp());
    resetFunctionHelp();
    expect(functionHelpHidden()).toBe(false);
  });
});

// D813.
describe('the function help card’s F1', () => {
  it('shows the card full until F1, then keeps it compact in the browser until F1 again', () => {
    const { result } = renderHook(() => useFunctionHelpCompact());
    expect(result.current).toBe(false);
    act(() => toggleFunctionHelpSize());
    expect(result.current).toBe(true);
    resetFunctionHelp();
    expect(functionHelpCompact()).toBe(true);
    expect(functionHelpHidden()).toBe(false);
    act(() => toggleFunctionHelpSize());
    resetFunctionHelp();
    expect(functionHelpCompact()).toBe(false);
  });
});

describe('the help card on the server', () => {
  it('shows, full', async () => {
    const { renderToString } = await import('react-dom/server');
    const Probe = () => <>{`${useFunctionHelpHidden()} ${useFunctionHelpCompact()}`}</>;
    expect(renderToString(<Probe />)).toBe('false false');
  });
});
