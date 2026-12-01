// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The panel itself is lazy (next/dynamic); a stub captures the props the editor wires.
const panelProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock('next/dynamic', () => ({
  default: () => (props: Record<string, unknown>) => {
    panelProps.current = props;
    return null;
  },
}));
const ctx = vi.hoisted(() => ({ setActiveId: vi.fn(), setSelectedId: vi.fn() }));
vi.mock('@/app/document/[id]/EditorContext', () => ({
  useEditorContext: () => ({
    ...ctx,
    searchOpen: true,
    documentList: [],
    folders: [{ id: 'f 1', name: 'Plans' }],
    sharedDocuments: [],
    teams: [],
    teamFolders: [],
    teamDocuments: [],
    tabs: [],
    activeId: 't1',
    openDocument: vi.fn(),
    isReadOnly: true,
    setSearchOpen: vi.fn(),
    openSettingsAt: vi.fn(),
  }),
}));
const runDocumentCommand = vi.hoisted(() => vi.fn((id: string) => id === 'undo'));
vi.mock('@/hooks/editor/useDocumentCommands', () => ({
  useDocumentCommands: () => ({
    items: [
      { id: 'undo', name: 'Undo', keywords: 'undo', rank: 5 },
      { id: 'settings', name: 'Open Settings', keywords: 'settings', rank: 20 },
    ],
    run: runDocumentCommand,
  }),
}));

import { takeDrawingReveal } from '@/lib/text-document/text-document-drawing-reveal';
import { act } from '@testing-library/react';
import {
  registerCanvasSearch,
  type CanvasSearchEntry,
} from '@/hooks/editor/canvas-search-registry';
import { EditorSearchPanel } from './EditorSearchPanel';

afterEach(() => vi.unstubAllGlobals());

// The editor's search panel (docs/specs/008-canvas/canvas-and-palette.md "Search panel").
describe('EditorSearchPanel', () => {
  it('opens a picked personal folder on the Explorer page', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { origin: 'https://example.test', assign });
    render(<EditorSearchPanel />);
    const onSelectFolder = panelProps.current?.onSelectFolder as ((id: string) => void) | undefined;
    expect(onSelectFolder).toBeTypeOf('function');
    onSelectFolder!('f 1');
    expect(assign).toHaveBeenCalledWith('https://example.test/explorer/folder?id=f%201');
  });

  type SelectElement = (tabId: string, elementId: string, drawingTabId?: string) => void;
  const selectElement = () => panelProps.current?.onSelectElement as SelectElement;

  it('opens an element on its tab, selected', () => {
    render(<EditorSearchPanel />);
    selectElement()('t2', 'e1');
    expect(ctx.setActiveId).toHaveBeenLastCalledWith('t2');
    expect(ctx.setSelectedId).toHaveBeenLastCalledWith('e1');
  });

  // docs/specs/034-text-documents/objects.md "The document around it": a drawing's element opens its text document
  // at the drawing's picture.
  it("opens a drawing's element at its picture in the text document", () => {
    render(<EditorSearchPanel />);
    selectElement()('w', 'e1', 'd1');
    expect(ctx.setActiveId).toHaveBeenLastCalledWith('w');
    expect(ctx.setSelectedId).toHaveBeenLastCalledWith(null);
    expect(takeDrawingReveal('w')).toBe('d1');
  });
});

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the canvas's commands and adds are what the
// canvas state registered, listed and run only while they apply, in one list with the document's.
describe('EditorSearchPanel and the canvas’s entries', () => {
  const entry = (applies: boolean, run = vi.fn()): CanvasSearchEntry => ({
    applies,
    commands: [{ id: 'tool:pan', name: 'Hand Tool', keywords: 'hand', rank: 10 }],
    paletteItems: [
      {
        id: 'shape:square',
        name: 'Square',
        keywords: 'square',
        add: { type: 'shape', shapeKind: 'square' },
      },
    ],
    run,
  });
  const ids = () =>
    ((panelProps.current?.commandItems as { id: string }[] | undefined) ?? []).map((c) => c.id);

  it('lists the canvas’s commands in the catalogue’s order, and its adds, while they apply', () => {
    const release = registerCanvasSearch(entry(true));
    render(<EditorSearchPanel />);
    expect(ids()).toEqual(['undo', 'tool:pan', 'settings']);
    expect(panelProps.current?.paletteItems).toHaveLength(1);
    act(() => release());
    expect(ids()).toEqual(['undo', 'settings']);
    expect(panelProps.current?.paletteItems).toBeUndefined();
  });

  it('lists none of them on a surface tab', () => {
    const release = registerCanvasSearch(entry(false));
    render(<EditorSearchPanel />);
    expect(ids()).toEqual(['undo', 'settings']);
    expect(panelProps.current?.paletteItems).toBeUndefined();
    expect(panelProps.current?.onAddPaletteItem).toBeUndefined();
    release();
  });

  it('runs a document command itself and a canvas one through the entry', () => {
    const run = vi.fn();
    const release = registerCanvasSearch(entry(true, run));
    render(<EditorSearchPanel />);
    const onRun = panelProps.current?.onRunCommand as (id: string) => void;
    onRun('undo');
    expect(run).not.toHaveBeenCalled();
    onRun('tool:pan');
    expect(run).toHaveBeenCalledWith({ kind: 'command', id: 'tool:pan' });
    (panelProps.current!.onAddPaletteItem as (add: unknown) => void)({
      type: 'shape',
      shapeKind: 'square',
    });
    expect(run).toHaveBeenCalledWith({ kind: 'add', add: { type: 'shape', shapeKind: 'square' } });
    release();
  });
});
