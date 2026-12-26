// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { lucideEye, lucidePencil } from '@livedoc/icons/lucide';
import { modesFor, type OfficeModeInfo } from '@/lib/office/office-mode';
import type { OfficeLock } from '@/lib/office/office-lock';
import { useOfficeMode } from '@/lib/office/useOfficeMode';
import { TEXT_DOCUMENT_MODES } from '@/lib/text-document/text-document-modes';
import { track } from '@/lib/telemetry';
import { OfficeModeSwitch } from './OfficeModeSwitch';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

// A kind with a mode not yet built: listed dimmed, never chosen, never started in.
const WITH_COMING = TEXT_DOCUMENT_MODES.map((m) =>
  m.mode === 'suggesting' ? { ...m, status: 'comingSoon' as const } : m,
);

// docs/specs/004-interface-design/office-shell.md "Modes"; 034-text-documents/review.md "Editing modes".
describe('OfficeModeSwitch', () => {
  it('names the mode, and lists the modes the level allows with what each does', () => {
    render(
      <OfficeModeSwitch mode="editing" modes={modesFor(WITH_COMING, 'edit')} onChange={vi.fn()} />,
    );
    const pill = screen.getByRole('button', { name: 'Mode: Editing' });
    fireEvent.click(pill);
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual([
      'EditingEdit document directly',
      'SuggestingComing soon',
      'ViewingRead or print final document',
    ]);
    expect(items[0]!.getAttribute('aria-checked')).toBe('true');
    expect(items[1]!.getAttribute('aria-disabled')).toBe('true');
  });

  it('changes the mode on a choice, and never to one not yet built', () => {
    const onChange = vi.fn();
    render(
      <OfficeModeSwitch mode="editing" modes={modesFor(WITH_COMING, 'edit')} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mode: Editing' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Suggesting/ }));
    expect(onChange).not.toHaveBeenCalled();
    // The menu stays open on a dimmed row.
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Viewing/ }));
    expect(onChange).toHaveBeenCalledWith('viewing');
  });

  it('offers a Viewer Viewing alone', () => {
    render(
      <OfficeModeSwitch
        mode="viewing"
        modes={modesFor(TEXT_DOCUMENT_MODES, 'view')}
        onChange={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mode: Viewing' }));
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(1);
  });
});

// docs/specs/006-document/locked-tabs.md "In the editor".
describe('a locked tab', () => {
  const locked = (level: 'edit' | 'participate', unlock: (() => void) | null) => {
    const initialProps: { lock: OfficeLock | null } = { lock: { unlock } };
    return renderHook(
      ({ lock }: { lock: OfficeLock | null }) =>
        useOfficeMode(level, TEXT_DOCUMENT_MODES, 'TextDocumentMode', undefined, lock),
      { initialProps },
    );
  };

  it('holds the person in Locked, with Viewing beside it, and gives their mode back after', () => {
    const { result, rerender } = locked('edit', vi.fn());
    expect(result.current.mode).toBe('locked');
    expect(result.current.choice.modes.map((m) => m.mode)).toEqual(['locked', 'viewing']);
    expect(Object.keys(result.current.actions)).toEqual(['mode-viewing']);
    rerender({ lock: null });
    expect(result.current.mode).toBe('editing');
  });

  it('offers Unlock Tab at the end of the menu, to whoever may', () => {
    const unlock = vi.fn();
    const { result } = locked('edit', unlock);
    const { unmount } = render(<OfficeModeSwitch {...result.current.choice} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mode: Locked' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unlock Tab' }));
    expect(unlock).toHaveBeenCalledTimes(1);
    unmount();
    render(<OfficeModeSwitch {...locked('participate', null).result.current.choice} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mode: Locked' }));
    expect(screen.queryByRole('menuitem', { name: 'Unlock Tab' })).toBeNull();
  });
});

describe('useOfficeMode', () => {
  it('starts an Editor in Editing and binds the built modes, checked as they are', () => {
    const { result } = renderHook(() =>
      useOfficeMode('edit', TEXT_DOCUMENT_MODES, 'TextDocumentMode'),
    );
    expect(result.current.mode).toBe('editing');
    expect(Object.keys(result.current.actions)).toEqual([
      'mode-editing',
      'mode-suggesting',
      'mode-viewing',
    ]);
    expect(result.current.actions['mode-editing']!.checked).toBe(true);
    act(() => result.current.actions['mode-viewing']!.run());
    expect(result.current.mode).toBe('viewing');
    expect(result.current.actions['mode-viewing']!.checked).toBe(true);
    expect(track).toHaveBeenCalledWith('UI', 'Changed', 'TextDocumentMode');
  });

  it('starts a Participant in Suggesting and a Viewer in Viewing, binding what each reaches', () => {
    const participant = renderHook(() =>
      useOfficeMode('participate', TEXT_DOCUMENT_MODES, 'TextDocumentMode'),
    ).result;
    expect(participant.current.mode).toBe('suggesting');
    expect(Object.keys(participant.current.actions)).toEqual(['mode-suggesting', 'mode-viewing']);
    const viewer = renderHook(() =>
      useOfficeMode('view', TEXT_DOCUMENT_MODES, 'TextDocumentMode'),
    ).result;
    expect(viewer.current.mode).toBe('viewing');
    expect(Object.keys(viewer.current.actions)).toEqual(['mode-viewing']);
  });

  it('never starts in a mode not yet built', () => {
    const { result } = renderHook(() =>
      useOfficeMode('participate', WITH_COMING, 'TextDocumentMode'),
    );
    expect(result.current.mode).toBe('viewing');
    expect(Object.keys(result.current.actions)).toEqual(['mode-viewing']);
  });

  it("falls back to the level's mode when the level no longer allows the one chosen", () => {
    const { result, rerender } = renderHook(
      ({ level }) => useOfficeMode(level, TEXT_DOCUMENT_MODES, 'TextDocumentMode'),
      {
        initialProps: { level: 'edit' as 'edit' | 'view' },
      },
    );
    expect(result.current.mode).toBe('editing');
    rerender({ level: 'view' });
    expect(result.current.mode).toBe('viewing');
  });
});

// office-shell.md "Modes": the set is the kind's own, its labels, lines, glyphs and least levels.
describe("a kind's own modes", () => {
  const REVIEWING = [
    {
      mode: 'reviewing',
      label: 'Reviewing',
      description: 'Mark, comment, fill in and sign',
      icon: lucidePencil,
      level: 'participate',
      drawnAt: 'participate',
      status: 'built',
      item: 'mode-reviewing',
    },
    {
      mode: 'viewing',
      label: 'Viewing',
      description: 'Read the pages',
      icon: lucideEye,
      level: 'view',
      drawnAt: 'view',
      status: 'built',
      item: 'mode-viewing',
    },
  ] as const satisfies readonly OfficeModeInfo[];

  it('starts at its first built mode and binds its own items', () => {
    const { result } = renderHook(() => useOfficeMode('participate', REVIEWING, 'PdfMode'));
    expect(result.current.mode).toBe('reviewing');
    expect(Object.keys(result.current.actions)).toEqual(['mode-reviewing', 'mode-viewing']);
    act(() => result.current.actions['mode-viewing']!.run());
    expect(track).toHaveBeenCalledWith('UI', 'Changed', 'PdfMode');
    render(<OfficeModeSwitch {...result.current.choice} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mode: Viewing' }));
    expect(screen.getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual([
      'ReviewingMark, comment, fill in and sign',
      'ViewingRead the pages',
    ]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Reviewing/ }));
    expect(result.current.mode).toBe('reviewing');
  });
});
