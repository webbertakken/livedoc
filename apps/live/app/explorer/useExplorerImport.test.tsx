// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { renderHook, render, screen, fireEvent } from '@testing-library/react';
import { publishSignInAvailability, resetAuthConfigForTests } from '@/lib/auth-config';
import { importStaysHere, useExplorerImport } from './useExplorerImport';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

// docs/specs/013-workspace/folders.md "Import from".
describe('useExplorerImport', () => {
  it('offers no imports before the owner is known', () => {
    const { result } = renderHook(() =>
      useExplorerImport({ ownerId: null, folderId: null, onDocumentsCreated: vi.fn() }),
    );
    expect(result.current.toolbar).toBeNull();
    expect(result.current.dialogs).toBeNull();
  });

  it('offers Microsoft Whiteboard, whose button opens its dialog', () => {
    const { result, rerender } = renderHook(() =>
      useExplorerImport({ ownerId: 'owner', folderId: 'f1', onDocumentsCreated: vi.fn() }),
    );
    render(<>{result.current.toolbar}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Import from Microsoft Whiteboard' }));
    rerender();
    expect(result.current.dialogs).not.toBeNull();
  });
});

// docs/specs/006-document/offline-mode.md "What is made from a document".
describe('importStaysHere', () => {
  it('keeps a guest’s import in this browser, unless a folder or a signed-in person takes it', () => {
    publishSignInAvailability(true);
    expect(importStaysHere('0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a', null)).toBe(true);
    expect(importStaysHere('0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a', 'f1')).toBe(false);
    expect(importStaysHere('acct_abcdefghijklmnopqrstuvwx', null)).toBe(false);
    resetAuthConfigForTests();
  });
});

describe('the Excalidraw source', () => {
  it('opens its own dialog from its button', () => {
    const { result, rerender } = renderHook(() =>
      useExplorerImport({ ownerId: 'owner', folderId: null, onDocumentsCreated: vi.fn() }),
    );
    expect(result.current.dialogs).toBeNull();
    render(<>{result.current.toolbar}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Import from Excalidraw' }));
    rerender();
    expect(result.current.dialogs).not.toBeNull();
  });
});

describe('the draw.io source', () => {
  it('opens its own dialog from its button', () => {
    const { result, rerender } = renderHook(() =>
      useExplorerImport({ ownerId: 'owner', folderId: null, onDocumentsCreated: vi.fn() }),
    );
    render(<>{result.current.toolbar}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Import from draw.io' }));
    rerender();
    expect(result.current.dialogs).not.toBeNull();
  });
});

describe('the reMarkable source', () => {
  it('opens its own dialog from its button', () => {
    const { result, rerender } = renderHook(() =>
      useExplorerImport({ ownerId: 'owner', folderId: null, onDocumentsCreated: vi.fn() }),
    );
    render(<>{result.current.toolbar}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Import from reMarkable' }));
    rerender();
    expect(result.current.dialogs).not.toBeNull();
  });
});
