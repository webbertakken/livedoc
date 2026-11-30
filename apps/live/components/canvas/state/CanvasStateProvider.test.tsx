// @vitest-environment jsdom
// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the canvas reads the document core and its
// own state through one reader, and only inside the canvas's provider.
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorContext, type DocumentCore } from '@/app/document/[id]/EditorContext';
import { debugLog } from '@/lib/debug-log';
import { CanvasStateProvider } from './CanvasStateProvider';
import { useCanvasEditor } from './canvas-state-context';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
// The canvas's own hooks need a whole editor; the seam is what is under test here.
vi.mock('./useCanvasState', () => ({ useCanvasState: () => ({ keepPollResults: 'kept' }) }));

afterEach(() => {
  cleanup();
  vi.mocked(debugLog).mockClear();
});

const core = { documentId: 'doc-1', documentName: 'Plans' } as unknown as DocumentCore;

function Editor({ children }: { children: ReactNode }) {
  return (
    <EditorContext.Provider value={core}>
      <CanvasStateProvider>{children}</CanvasStateProvider>
    </EditorContext.Provider>
  );
}

describe('useCanvasEditor', () => {
  it('reads the document core inside the canvas’s provider', () => {
    const { result } = renderHook(() => useCanvasEditor(), { wrapper: Editor });
    expect(result.current.documentId).toBe('doc-1');
    expect(result.current.documentName).toBe('Plans');
  });

  it('reads the canvas’s own state beside the core', () => {
    const { result } = renderHook(() => useCanvasEditor(), { wrapper: Editor });
    expect(result.current.keepPollResults).toBe('kept');
  });

  it('throws outside the canvas’s provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const outside = ({ children }: { children: ReactNode }) => (
      <EditorContext.Provider value={core}>{children}</EditorContext.Provider>
    );
    expect(() => renderHook(() => useCanvasEditor(), { wrapper: outside })).toThrow(
      '[canvas-state] read outside the canvas',
    );
  });
});

describe('CanvasStateProvider', () => {
  it('logs its mount and unmount', () => {
    const { unmount } = render(
      <Editor>
        <span data-testid="inside" />
      </Editor>,
    );
    expect(screen.getByTestId('inside')).toBeTruthy();
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[canvas-state\] mounted ms=\d+$/),
    );
    unmount();
    expect(debugLog).toHaveBeenCalledWith('[canvas-state] unmounted');
  });
});
