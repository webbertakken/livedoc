// @vitest-environment jsdom

// The selection in a team page's documents card (docs/specs/013-workspace/explorer-selection.md "The model").

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaneDocument } from '@/app/explorer/views';
import { useTeamLibrarySelection } from './useTeamLibrarySelection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const explorer = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock('@/app/explorer/ExplorerContext', () => ({
  useOptionalExplorer: () => explorer.current,
}));

const doc = (id: string, folderId: string | null = null) =>
  ({ id, name: id, folderId, savedAt: 0 }) as PaneDocument;
const swept = (rows: Record<string, string | null>, teamId = 't1') =>
  Object.entries(rows).map(([id, folderId]) => ({ id, folderId, team: { id: teamId } }));

const refresh = vi.fn();
const openMovePickerForDocuments = vi.fn();
const deleteDocuments = vi.fn();
const inExplorer = (teamDocuments: unknown[]) => {
  explorer.current = { teamDocuments, openMovePickerForDocuments, deleteDocuments };
};

function Card({ documents }: { documents: PaneDocument[] }) {
  const { bar, isSelected, selectionFor } = useTeamLibrarySelection({
    teamId: 't1',
    folderId: null,
    visible: documents,
    library: { documents, refresh },
  });
  return (
    <>
      {bar}
      {documents.map((d) => (
        <input
          key={d.id}
          type="checkbox"
          aria-label={d.id}
          checked={isSelected(d.id)}
          onChange={() => selectionFor(d.id).toggle('Pointer')}
        />
      ))}
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  inExplorer(swept({ a: null, b: null, c: null }));
});
afterEach(cleanup);

const tick = (...ids: string[]) =>
  ids.forEach((id) => fireEvent.click(screen.getByRole('checkbox', { name: id })));

describe('useTeamLibrarySelection', () => {
  it('shows the bar from two on, and moves or bins what is ticked', () => {
    render(<Card documents={[doc('a'), doc('b'), doc('c')]} />);
    tick('a');
    expect(screen.queryByRole('toolbar')).toBeNull();
    tick('b');
    expect(screen.getByRole('toolbar').textContent).toContain('2 selected');
    fireEvent.click(screen.getByRole('button', { name: /^Move to…/ }));
    expect(openMovePickerForDocuments).toHaveBeenCalledWith(['a', 'b'], expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }));
    expect(deleteDocuments).toHaveBeenCalledWith(['a', 'b']);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('reads the library again once the Explorer has moved one of its documents', () => {
    const documents = [doc('a'), doc('b')];
    inExplorer(swept({ a: null, b: null }));
    const { rerender } = render(<Card documents={documents} />);
    inExplorer(swept({ a: 'f1', b: null }));
    act(() => rerender(<Card documents={documents} />));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves the library be when the Explorer only catches up with it, or another team changed', () => {
    const { rerender } = render(<Card documents={[doc('a'), doc('b')]} />);
    inExplorer(swept({ a: 'f1', b: null }));
    act(() => rerender(<Card documents={[doc('a', 'f1'), doc('b')]} />));
    inExplorer([...swept({ a: 'f1', b: null }), ...swept({ z: null }, 't2')]);
    act(() => rerender(<Card documents={[doc('a', 'f1'), doc('b')]} />));
    expect(refresh).not.toHaveBeenCalled();
  });
});
