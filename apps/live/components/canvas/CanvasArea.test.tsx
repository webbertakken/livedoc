// @vitest-environment jsdom
// docs/specs/006-document/kinds-outside-the-canvas.md "The canvas's code": the canvas's place holds the tab's paper
// while its code loads, draws the canvas once it is in, and offers Try Again when a load fails. "The editor's state":
// the canvas's state mounts with its code, for a document with a canvas tab, around everything that draws the canvas.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadCanvasCode,
  resetCanvasCodeForTests,
  setCanvasCodeLoaderForTests,
} from '@/lib/canvas-code/canvas-code';
import { CanvasArea, CanvasChromeSlot } from './CanvasArea';
import { CanvasStateGate } from './CanvasStateGate';

const fakeModule = {
  EditorCanvasHost: () => <div data-testid="canvas" />,
  EditorCanvasChrome: ({ part, splitShowing }: { part: string; splitShowing: boolean }) => (
    <div data-testid="chrome" data-part={part} data-split={String(splitShowing)} />
  ),
  CanvasStateProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="canvas-state">{children}</div>
  ),
};

afterEach(() => {
  cleanup();
  resetCanvasCodeForTests();
});

const flush = () => act(async () => {});

describe('CanvasArea', () => {
  it('holds the tab’s paper while the code loads, then draws the canvas', async () => {
    let land: (m: typeof fakeModule) => void = () => {};
    setCanvasCodeLoaderForTests(() => new Promise((resolve) => (land = resolve)));
    render(
      <CanvasStateGate needsCanvas>
        <CanvasArea paper="#123456" />
      </CanvasStateGate>,
    );
    const place = screen.getByTestId('canvas-placeholder');
    expect(place.style.backgroundColor).toBe('rgb(18, 52, 86)');
    expect(place.getAttribute('aria-busy')).toBe('true');
    await act(async () => land(fakeModule));
    expect(screen.getByTestId('canvas')).toBeTruthy();
    expect(screen.queryByTestId('canvas-placeholder')).toBeNull();
  });

  it('says so with Try Again when the load fails, and draws the canvas once a retry lands', async () => {
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new Error('chunk'))
      .mockResolvedValueOnce(fakeModule);
    setCanvasCodeLoaderForTests(loader);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <CanvasStateGate needsCanvas>
        <CanvasArea paper="#ffffff" />
      </CanvasStateGate>,
    );
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('This tab couldn’t load.');
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await flush();
    expect(screen.getByTestId('canvas')).toBeTruthy();
  });

  it('holds the paper while the canvas’s state is not mounted, though the code is in', async () => {
    setCanvasCodeLoaderForTests(async () => fakeModule);
    render(
      <CanvasStateGate needsCanvas={false}>
        <CanvasArea paper="#000000" />
      </CanvasStateGate>,
    );
    await flush();
    expect(screen.queryByTestId('canvas')).toBeNull();
    expect(screen.getByTestId('canvas-placeholder')).toBeTruthy();
  });
});

describe('CanvasChromeSlot', () => {
  it('draws nothing until the code is in, then the canvas’s chrome', async () => {
    let land: (m: typeof fakeModule) => void = () => {};
    setCanvasCodeLoaderForTests(() => new Promise((resolve) => (land = resolve)));
    render(
      <CanvasStateGate needsCanvas>
        <CanvasArea paper="#000000" />
        <CanvasChromeSlot part="panel" splitShowing />
      </CanvasStateGate>,
    );
    expect(screen.queryByTestId('chrome')).toBeNull();
    await act(async () => land(fakeModule));
    expect(screen.getByTestId('chrome').dataset.split).toBe('true');
    expect(screen.getByTestId('chrome').dataset.part).toBe('panel');
  });

  it('draws nothing while the canvas’s state is not mounted', async () => {
    setCanvasCodeLoaderForTests(async () => fakeModule);
    render(
      <CanvasStateGate needsCanvas={false}>
        <CanvasArea paper="#000000" />
        <CanvasChromeSlot part="panel" splitShowing={false} />
      </CanvasStateGate>,
    );
    await flush();
    expect(screen.queryByTestId('chrome')).toBeNull();
  });
});

describe('CanvasStateGate', () => {
  const inside = () => (
    <CanvasStateGate needsCanvas>
      <span data-testid="pane" />
    </CanvasStateGate>
  );

  it('mounts the canvas’s state once its code is in, around the pane', async () => {
    let land: (m: typeof fakeModule) => void = () => {};
    setCanvasCodeLoaderForTests(() => new Promise((resolve) => (land = resolve)));
    render(inside());
    expect(screen.getByTestId('pane')).toBeTruthy();
    expect(screen.queryByTestId('canvas-state')).toBeNull();
    await act(async () => {
      const loading = loadCanvasCode('open');
      land(fakeModule);
      await loading;
    });
    expect(screen.getByTestId('canvas-state').contains(screen.getByTestId('pane'))).toBe(true);
  });

  it('never mounts it for a document without a canvas tab, and unmounts it when the last one goes', async () => {
    setCanvasCodeLoaderForTests(async () => fakeModule);
    await act(async () => void (await loadCanvasCode('open')));
    const { rerender } = render(
      <CanvasStateGate needsCanvas={false}>
        <span data-testid="pane" />
      </CanvasStateGate>,
    );
    expect(screen.queryByTestId('canvas-state')).toBeNull();
    rerender(inside());
    expect(screen.getByTestId('canvas-state')).toBeTruthy();
    rerender(
      <CanvasStateGate needsCanvas={false}>
        <span data-testid="pane" />
      </CanvasStateGate>,
    );
    expect(screen.queryByTestId('canvas-state')).toBeNull();
    expect(screen.getByTestId('pane')).toBeTruthy();
  });
});
