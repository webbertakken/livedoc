// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Inserting and editing": Insert > Drawing > From a LiveDoc document lists the
// person's documents, this one included, then a document's canvas tabs with Back; a tab pressed hands its elements
// over. No canvas, and a document or a tab that cannot be read, each say so; a failed read has Try again.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentSummary, LiveDoc, TabSummary } from '@livedoc/api-schema';
import type { Element, Tab } from '@livedoc/document';
import { apiListDocuments, apiLoadDocument } from '@/lib/api/documents';
import { apiLoadTab } from '@/lib/api/tabs';
import { TextDocumentDrawingFromDialog } from './TextDocumentDrawingFromDialog';

vi.mock('@/lib/api/documents', async (original) => ({
  ...(await original<typeof import('@/lib/api/documents')>()),
  apiListDocuments: vi.fn(),
  apiLoadDocument: vi.fn(),
}));
vi.mock('@/lib/api/tabs', async (original) => ({
  ...(await original<typeof import('@/lib/api/tabs')>()),
  apiLoadTab: vi.fn(),
}));

const summary = (id: string, name: string, savedAt: number) =>
  ({ id, name, savedAt }) as unknown as DocumentSummary;
const tab = (id: string, more: Partial<TabSummary> = {}) =>
  ({ id, name: `Tab ${id}`, ...more }) as TabSummary;
const documentWith = (tabs: TabSummary[]) => ({ id: 'plans', tabs }) as unknown as LiveDoc;
const ELEMENTS = [{ id: 'e1', type: 'shape' }] as unknown as Element[];

function draw() {
  vi.mocked(apiListDocuments).mockResolvedValue([
    summary('here', 'This one', 1),
    summary('plans', 'Plans', 2),
  ]);
  const onTake = vi.fn();
  const onClose = vi.fn();
  render(<TextDocumentDrawingFromDialog ownerId="me" onTake={onTake} onClose={onClose} />);
  return { onTake, onClose };
}

async function choosePlans() {
  fireEvent.click(await screen.findByRole('button', { name: /Plans/ }));
}

afterEach(() => {
  cleanup();
  vi.mocked(apiListDocuments).mockReset();
  vi.mocked(apiLoadDocument).mockReset();
  vi.mocked(apiLoadTab).mockReset();
});

describe('TextDocumentDrawingFromDialog', () => {
  it('lists every document of the person’s, this one included', async () => {
    draw();

    const list = await screen.findByRole('list', { name: 'Your documents' });

    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([expect.stringContaining('Plans'), expect.stringContaining('This one')]);
  });

  it('lists a document’s canvas tabs, and hands over the elements of the one pressed', async () => {
    const { onTake } = draw();
    vi.mocked(apiLoadDocument).mockResolvedValueOnce(
      documentWith([
        tab('a'),
        tab('t', { kind: 'text-document' }),
        tab('b', { kind: 'event-storming' }),
      ]),
    );
    vi.mocked(apiLoadTab).mockResolvedValueOnce({ elements: ELEMENTS } as Tab);
    await choosePlans();

    const tabs = await screen.findByRole('list', { name: 'Drawings in Plans' });
    expect(
      within(tabs)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Tab a', 'Tab b']);
    await act(async () => fireEvent.click(within(tabs).getByRole('button', { name: 'Tab b' })));

    expect(apiLoadTab).toHaveBeenCalledWith('me', 'plans', 'b', null);
    expect(onTake).toHaveBeenCalledWith(ELEMENTS);
  });

  it('says so while a tab is being read, every tab held still', async () => {
    draw();
    vi.mocked(apiLoadDocument).mockResolvedValueOnce(documentWith([tab('a')]));
    vi.mocked(apiLoadTab).mockReturnValueOnce(new Promise(() => {}));
    await choosePlans();

    fireEvent.click(await screen.findByRole('button', { name: 'Tab a' }));

    expect(screen.getByText('Taking the drawing…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tab a' }).hasAttribute('disabled')).toBe(true);
  });

  it('says when a document has no canvas, and goes Back to the documents', async () => {
    draw();
    vi.mocked(apiLoadDocument).mockResolvedValueOnce(
      documentWith([tab('t', { kind: 'text-document' })]),
    );
    await choosePlans();

    expect(await screen.findByText('No drawing to take from this document')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByRole('list', { name: 'Your documents' })).toBeTruthy();
  });

  it('offers Try again for a document that cannot be read, or is gone', async () => {
    draw();
    vi.mocked(apiLoadDocument).mockRejectedValueOnce(new Error('offline'));
    await choosePlans();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('This document could not be read.');
    vi.mocked(apiLoadDocument).mockResolvedValueOnce(null);

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Loading its tabs…')).toBeTruthy();
    expect((await screen.findByRole('alert')).textContent).toContain('could not be read');
    vi.mocked(apiLoadDocument).mockResolvedValueOnce(documentWith([tab('a')]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Tab a' })).toBeTruthy();
  });

  it('offers Try again for a tab that cannot be read, and takes it on a retry', async () => {
    const { onTake } = draw();
    vi.mocked(apiLoadDocument).mockResolvedValueOnce(documentWith([tab('a')]));
    vi.mocked(apiLoadTab).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(null);
    await choosePlans();
    const tabA = await screen.findByRole('button', { name: 'Tab a' });
    await act(async () => fireEvent.click(tabA));
    expect(screen.getByRole('alert').textContent).toContain('Tab a could not be read.');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(screen.getByRole('alert').textContent).toContain('Tab a could not be read.');
    vi.mocked(apiLoadTab).mockResolvedValueOnce({ elements: ELEMENTS } as Tab);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));

    expect(onTake).toHaveBeenCalledWith(ELEMENTS);
  });

  it('drops a failure that comes after Back', async () => {
    draw();
    let fail: (error: Error) => void = () => {};
    vi.mocked(apiLoadDocument).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await choosePlans();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    await act(async () => fail(new Error('offline')));

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('drops an answer that comes after Back', async () => {
    draw();
    let answer: (document: LiveDoc) => void = () => {};
    vi.mocked(apiLoadDocument).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await choosePlans();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    await act(async () => answer(documentWith([tab('a')])));

    expect(screen.queryByRole('button', { name: 'Tab a' })).toBeNull();
  });
});
