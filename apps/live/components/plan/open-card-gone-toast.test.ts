import { describe, expect, it, vi } from 'vitest';
import type { ToastActionSpec } from '@/components/toast/toast-queue';
import { COPY_FAILED, showOpenCardGone } from './open-card-gone-toast';

// docs/specs/026-plan/plan-board.md "Open an item": the notice offers Copy for unsaved text, and never an Undo.

function toastSpy() {
  const actions: ToastActionSpec[] = [];
  return {
    actions,
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    action: (spec: ToastActionSpec) => void actions.push(spec),
  };
}

describe('showOpenCardGone', () => {
  it('says it plainly when nothing was unsaved', () => {
    const toast = toastSpy();
    showOpenCardGone(toast, { message: 'Ada moved #12 to the Trash.', unsentText: null });
    expect(toast.info).toHaveBeenCalledWith('Ada moved #12 to the Trash.');
    expect(toast.actions).toEqual([]);
  });

  it('offers Copy alone for unsaved text, and says when it copied', async () => {
    const toast = toastSpy();
    const writeText = vi.fn(async () => {});
    showOpenCardGone(toast, { message: 'm', unsentText: 'Half a thought' }, writeText);
    const [spec] = toast.actions;
    expect(spec?.actions.map((a) => a.label)).toEqual(['Copy']);
    spec!.actions[0]!.onSelect();
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('Copied'));
    expect(writeText).toHaveBeenCalledWith('Half a thought');
  });

  it('says so when the clipboard refuses', async () => {
    const toast = toastSpy();
    showOpenCardGone(toast, { message: 'm', unsentText: 'x' }, async () => {
      throw new Error('denied');
    });
    toast.actions[0]!.actions[0]!.onSelect();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(COPY_FAILED));
  });

  it('copies through the browser clipboard by default', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const toast = toastSpy();
    showOpenCardGone(toast, { message: 'm', unsentText: 'kept' });
    toast.actions[0]!.actions[0]!.onSelect();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('kept'));
    vi.unstubAllGlobals();
  });
});
