// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "View": Marks hides every mark for this person, ⌘⇧8 or the menu's
// check; taking a mark tool or choosing a thread shows them again. "Telemetry": Pdf · Toggled · MarksShown|MarksHidden.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { SHOW_MARKS } from './pdf-menus';
import { usePdfMarksShown, usePdfMarksWake } from './usePdfMarksShown';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

function shownWith(wake: string | null = null) {
  return renderHook(
    ({ on }) => {
      const marks = usePdfMarksShown(true);
      usePdfMarksWake(on, marks.show);
      return marks;
    },
    { initialProps: { on: wake } },
  );
}

describe('View > Marks', () => {
  it('binds nothing before the PDF is open', () => {
    expect(renderHook(() => usePdfMarksShown(false)).result.current.actions).toEqual({});
  });

  it('hides and shows every mark from its check, counted and logged each way', () => {
    const hook = shownWith();
    expect(hook.result.current.shown).toBe(true);
    expect(hook.result.current.actions[SHOW_MARKS]!.checked).toBe(true);
    act(() => hook.result.current.actions[SHOW_MARKS]!.run());
    expect(hook.result.current.shown).toBe(false);
    expect(hook.result.current.actions[SHOW_MARKS]!.checked).toBe(false);
    expect(track).toHaveBeenLastCalledWith('Pdf', 'Toggled', 'MarksHidden');
    expect(debugLog).toHaveBeenLastCalledWith('[pdf] marks-shown on=no by=choice');
    act(() => hook.result.current.actions[SHOW_MARKS]!.run());
    expect(hook.result.current.shown).toBe(true);
    expect(track).toHaveBeenLastCalledWith('Pdf', 'Toggled', 'MarksShown');
  });

  it('shows them again for each new tool or thread, never for the one already there', () => {
    const hook = shownWith('highlight');
    act(() => hook.result.current.actions[SHOW_MARKS]!.run());
    hook.rerender({ on: 'highlight' });
    expect(hook.result.current.shown).toBe(false);
    hook.rerender({ on: null });
    expect(hook.result.current.shown).toBe(false);
    hook.rerender({ on: 'thread-1' });
    expect(hook.result.current.shown).toBe(true);
    expect(debugLog).toHaveBeenLastCalledWith('[pdf] marks-shown on=yes by=wake');
  });
});
