// @vitest-environment jsdom
// docs/specs/006-document/kinds-outside-the-canvas.md "The canvas's code": the element tours mount the first time a
// canvas tab shows, never for a document whose tabs all have a surface.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  current: {
    editorMode: { mode: 'diagram', workshop: false },
    activeTab: { kind: 'text-document' },
    canvasTool: 'select',
    documentWorkbook: null,
  },
}));
vi.mock('@/app/document/[id]/EditorContext', () => ({ useEditorContext: () => editor.current }));
vi.mock('next/dynamic', () => ({
  default: (load: () => Promise<unknown>) => {
    const name = /(\w+TourHost)/.exec(String(load))?.[1] ?? 'part';
    return () => <div data-testid={name} />;
  },
}));
vi.mock('./TourHost', () => ({ TourHost: () => null }));
vi.mock('@/components/forms/PendingFormStart', () => ({ PendingFormStart: () => null }));
vi.mock('@/components/plan/PendingCompanionSpreadsheet', () => ({
  PendingCompanionSpreadsheet: () => null,
}));

import { EditorTours } from './EditorTours';

afterEach(cleanup);

describe('EditorTours', () => {
  it('mounts no element tours while only a surface tab has shown', () => {
    editor.current = { ...editor.current, activeTab: { kind: 'text-document' } };
    render(<EditorTours />);
    expect(screen.queryByTestId('ElementTourHost')).toBeNull();
  });

  it('mounts the element tours once a canvas tab shows, and keeps them after', () => {
    editor.current = { ...editor.current, activeTab: { kind: 'text-document' } };
    const { rerender } = render(<EditorTours />);
    editor.current = { ...editor.current, activeTab: { kind: 'diagram' } };
    rerender(<EditorTours />);
    expect(screen.getByTestId('ElementTourHost')).toBeTruthy();
    editor.current = { ...editor.current, activeTab: { kind: 'text-document' } };
    rerender(<EditorTours />);
    expect(screen.getByTestId('ElementTourHost')).toBeTruthy();
  });
});
