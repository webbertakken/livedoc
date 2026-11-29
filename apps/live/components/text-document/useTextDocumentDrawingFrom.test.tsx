// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Inserting and editing": From a LiveDoc document is an Editor's; its dialog
// hands back a canvas's elements and the drawing starts from them, counted once; closed, the writing has the keys back.
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Element } from '@livedoc/document';
import { track } from '@/lib/telemetry';
import { useTextDocumentDrawingFrom } from './useTextDocumentDrawingFrom';
import { DRAWING_FROM_ITEM } from './useTextDocumentDrawings';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
let handed: { onTake: (from: readonly Element[]) => void; onClose: () => void } | null = null;
vi.mock('./TextDocumentDrawingFromDialog', () => ({
  TextDocumentDrawingFromDialog: (props: NonNullable<typeof handed>) => {
    handed = props;
    return <div role="dialog" aria-label="Insert a drawing" />;
  },
}));

const FROM = [{ id: 'e1' }] as unknown as Element[];

function setup(start: ((from: readonly Element[]) => void) | null = vi.fn()) {
  const onClosed = vi.fn();
  const hook = renderHook(() => useTextDocumentDrawingFrom({ ownerId: 'me', start, onClosed }));
  return { hook, start, onClosed };
}

async function opened(hook: ReturnType<typeof setup>['hook']) {
  act(() => hook.result.current.actions[DRAWING_FROM_ITEM]!.run());
  render(<>{hook.result.current.dialog}</>);
  await screen.findByRole('dialog', { name: 'Insert a drawing' });
}

afterEach(() => {
  cleanup();
  handed = null;
  vi.mocked(track).mockReset();
});

describe('useTextDocumentDrawingFrom', () => {
  it('binds nothing where no drawing may be started', () => {
    const { hook } = setup(null);
    expect(hook.result.current.actions).toEqual({});
    expect(hook.result.current.dialog).toBeNull();
  });

  it('starts the drawing from the canvas taken, counted, the dialog gone', async () => {
    const { hook, start } = setup();
    await opened(hook);

    act(() => handed!.onTake(FROM));

    expect(start).toHaveBeenCalledWith(FROM);
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'TextDocumentDrawingFromLiveDoc');
    expect(hook.result.current.dialog).toBeNull();
  });

  it('gives the writing the keys back when closed', async () => {
    const { hook, start, onClosed } = setup();
    await opened(hook);

    act(() => handed!.onClose());

    expect(onClosed).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    expect(hook.result.current.dialog).toBeNull();
  });
});
