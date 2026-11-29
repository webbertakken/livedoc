// @vitest-environment jsdom

// docs/specs/034-text-documents/tools.md "Language": File > Language opens the dialog; a language chosen is kept in the
// document's metadata, read live, counted when it changed; none for anyone who may not edit.
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { TextDocumentState } from '@livedoc/text-documents';

const track = vi.fn();
vi.mock('@/lib/telemetry', () => ({
  track: (...args: unknown[]) => {
    track(...args);
  },
}));

const { useTextDocumentLanguage, LANGUAGE_ITEM } = await import('./useTextDocumentLanguage');

const setup = ({
  canEdit = true,
  doc = TextDocumentState.load(),
}: { canEdit?: boolean; doc?: Y.Doc } = {}) => {
  const onClosed = vi.fn();
  const hook = renderHook(() => {
    const liveDoc = useRef<Y.Doc | null>(doc);
    return useTextDocumentLanguage({ liveDoc, ready: true, canEdit, onClosed });
  });
  return { doc, hook, onClosed };
};

beforeEach(() => {
  track.mockReset();
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
});

describe('useTextDocumentLanguage', () => {
  it('reads none, then anyone’s language as it is set', () => {
    const { doc, hook } = setup();
    expect(hook.result.current.language).toBeNull();
    act(() => {
      TextDocumentState.setLanguage(doc, 'fr');
    });
    expect(hook.result.current.language).toBe('fr');
  });

  it('opens the dialog, and a language chosen is kept, counted, the writing given the keys back', async () => {
    const { doc, hook, onClosed } = setup();
    act(() => hook.result.current.actions[LANGUAGE_ITEM]!.run());
    const view = render(<>{hook.result.current.dialog}</>);
    const dutch = await screen.findByRole('option', { name: /Dutch/ });
    expect(screen.getByRole('dialog', { name: 'Language' })).toBeTruthy();
    fireEvent.click(dutch);
    expect(TextDocumentState.language(doc)).toBe('nl');
    expect(track).toHaveBeenCalledWith('Tab', 'Changed', 'TextDocumentLanguage');
    expect(onClosed).toHaveBeenCalledOnce();
    view.rerender(<>{hook.result.current.dialog}</>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('selects the language in force, finds by name, and chooses by Enter', async () => {
    const doc = TextDocumentState.load();
    TextDocumentState.setLanguage(doc, 'nl-NL');
    const { hook } = setup({ doc });
    act(() => hook.result.current.actions[LANGUAGE_ITEM]!.run());
    render(<>{hook.result.current.dialog}</>);
    const dutch = await screen.findByRole('option', { name: /Dutch/ });
    expect(dutch.getAttribute('aria-selected')).toBe('true');
    expect(dutch.tabIndex).toBe(0);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search languages' }), {
      target: { value: 'germ' },
    });
    const german = screen.getByRole('option', { name: /German/ });
    german.focus();
    fireEvent.keyDown(german, { key: 'Enter' });
    expect(TextDocumentState.language(doc)).toBe('de');
  });

  it('says so when nothing matches, and counts nothing when the language is the same', async () => {
    const doc = TextDocumentState.load();
    TextDocumentState.setLanguage(doc, 'fr');
    const { hook } = setup({ doc });
    act(() => hook.result.current.actions[LANGUAGE_ITEM]!.run());
    render(<>{hook.result.current.dialog}</>);
    fireEvent.click(await screen.findByRole('option', { name: /French/ }));
    expect(track).not.toHaveBeenCalled();
    act(() => hook.result.current.actions[LANGUAGE_ITEM]!.run());
    render(<>{hook.result.current.dialog}</>);
    await screen.findAllByRole('option');
    fireEvent.change(screen.getAllByRole('searchbox', { name: 'Search languages' }).at(-1)!, {
      target: { value: 'zzzz' },
    });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('No language matches'));
  });

  it('binds nothing for anyone who may not edit', () => {
    const { hook } = setup({ canEdit: false });
    expect(hook.result.current.actions).toEqual({});
  });
});
