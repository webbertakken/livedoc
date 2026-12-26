// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('../explorer-surface', () => ({ useExplorerSurface: () => surface }));

import { track } from '@/lib/telemetry';
import {
  DESIGN_STORAGE_KEY,
  forgetExplorerDesign,
  pickExplorerDesign,
  useExplorerDesign,
} from './explorer-design';

// docs/specs/013-workspace/explorer-designs.md "Choosing one".
let surface = 'app';
beforeEach(() => {
  surface = 'app';
  localStorage.clear();
  forgetExplorerDesign();
  window.history.replaceState(null, '', '/explorer/home');
});
afterEach(cleanup);

const design = () => renderHook(() => useExplorerDesign()).result;

describe('useExplorerDesign', () => {
  it('is Split until one is picked', () => {
    expect(design().current).toBe('split');
  });

  it('stays what was picked before Split was everyone’s', () => {
    localStorage.setItem(DESIGN_STORAGE_KEY, 'classic');
    expect(design().current).toBe('classic');
  });

  it('takes the one the address names, keeps it, and leaves the address', () => {
    window.history.replaceState(null, '', '/explorer/folder?id=f1&design=daybook');
    expect(design().current).toBe('daybook');
    expect(localStorage.getItem(DESIGN_STORAGE_KEY)).toBe('daybook');
    expect(window.location.search).toBe('?id=f1');
  });

  it('ignores a name it does not know', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.history.replaceState(null, '', '/explorer/home?design=brutal');
    expect(design().current).toBe('split');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('redraws in place when another is picked, and counts the pick', () => {
    const result = design();
    act(() => pickExplorerDesign('lightbox'));
    expect(result.current).toBe('lightbox');
    expect(track).toHaveBeenCalledWith('Explorer', 'Selected', 'Design.Lightbox');
  });

  it('always draws Classic in a workspace frame', () => {
    localStorage.setItem(DESIGN_STORAGE_KEY, 'split');
    surface = 'workbench';
    expect(design().current).toBe('classic');
  });
});
