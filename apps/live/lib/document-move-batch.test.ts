import { describe, expect, it, vi } from 'vitest';
import type { ToastActionSpec } from '@/hooks/ui/useToast';
import { startMoveBatch, type MoveBatch } from './document-move-batch';

// docs/specs/013-workspace/explorer-selection.md "Acting on the selection": a selection's move reports once for the
// batch, "3 documents moved to <place>", with one Undo that moves them all back.
const toast = () => ({
  action: vi.fn<(spec: ToastActionSpec) => void>(),
  dismissAction: vi.fn(),
  success: vi.fn<(message: string) => void>(),
  error: vi.fn<(message: string) => void>(),
});

describe('startMoveBatch', () => {
  it('says nothing until every document has reported', () => {
    const t = toast();
    const batch = startMoveBatch(t, ['a', 'b']);
    batch.landed('a', { folder: 'Plans' }, vi.fn());
    expect(t.action).not.toHaveBeenCalled();
    expect(t.success).not.toHaveBeenCalled();
  });

  it('reports the batch once, with one Undo that moves each back in one batch', () => {
    const t = toast();
    const backs: MoveBatch[] = [];
    const moveBack = vi.fn((b: MoveBatch) => backs.push(b));
    const batch = startMoveBatch(t, ['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) batch.landed(id, { folder: 'Plans' }, moveBack);
    expect(t.action).toHaveBeenCalledOnce();
    const offer = t.action.mock.calls[0]![0];
    expect(offer.message).toBe('3 documents moved to “Plans”');
    expect(offer.actions[0]!.label).toBe('Undo');
    expect(offer.actions[0]!.ariaLabel).toBe('Undo: move 3 documents back');

    offer.actions[0]!.onSelect();
    expect(t.dismissAction).toHaveBeenCalledWith(offer.key);
    expect(moveBack).toHaveBeenCalledTimes(3);
    expect(new Set(backs).size).toBe(1);
    for (const id of ['a', 'b', 'c']) backs[0]!.landed(id, 'my-documents');
    expect(t.success).toHaveBeenCalledExactlyOnceWith('3 documents moved back');
    expect(t.action).toHaveBeenCalledOnce();
  });

  it('counts refusals, says them once, and offers Undo for those that moved', () => {
    const t = toast();
    const batch = startMoveBatch(t, ['a', 'b', 'c']);
    batch.refused('a');
    batch.landed('b', 'my-documents', vi.fn());
    batch.refused('c');
    expect(t.error).toHaveBeenCalledExactlyOnceWith("2 documents couldn't be moved. Try again.");
    expect(t.action.mock.calls[0]![0].message).toBe('1 document moved to My Documents');
  });

  it('says only the refusal when none moved', () => {
    const t = toast();
    const batch = startMoveBatch(t, ['a']);
    batch.refused('a');
    expect(t.error).toHaveBeenCalledExactlyOnceWith("1 document couldn't be moved. Try again.");
    expect(t.action).not.toHaveBeenCalled();
    expect(t.success).not.toHaveBeenCalled();
  });

  it('offers no Undo when a move that landed has no way back, as one such move has none', () => {
    const t = toast();
    const batch = startMoveBatch(t, ['a', 'b']);
    batch.landed('a', { team: 'Design' }, vi.fn());
    batch.landed('b', { team: 'Design' });
    expect(t.action).not.toHaveBeenCalled();
    expect(t.success).toHaveBeenCalledExactlyOnceWith('2 documents moved to “Design”');
  });

  it('ignores a second report for the same document and one not in the batch', () => {
    const t = toast();
    const batch = startMoveBatch(t, ['a', 'b']);
    batch.landed('a', 'my-documents', vi.fn());
    batch.landed('a', 'my-documents', vi.fn());
    batch.refused('z');
    expect(t.action).not.toHaveBeenCalled();
    batch.landed('b', 'my-documents', vi.fn());
    expect(t.action.mock.calls[0]![0].message).toBe('2 documents moved to My Documents');
  });

  it('says how many came back and how many did not on an Undo that is partly refused', () => {
    const t = toast();
    let back: MoveBatch | undefined;
    const batch = startMoveBatch(t, ['a', 'b']);
    batch.landed('a', 'my-documents', (b) => (back = b));
    batch.landed('b', 'my-documents', (b) => (back = b));
    t.action.mock.calls[0]![0].actions[0]!.onSelect();
    back!.landed('a', { folder: 'Plans' });
    back!.refused('b');
    expect(t.success).toHaveBeenCalledExactlyOnceWith('1 document moved back');
    expect(t.error).toHaveBeenCalledExactlyOnceWith(
      "1 document couldn't be moved back. Try again.",
    );
  });

  it('keys each batch by its documents, so two batches never share a toast', () => {
    const t = toast();
    const one = startMoveBatch(t, ['a']);
    one.landed('a', 'my-documents', vi.fn());
    const two = startMoveBatch(t, ['b']);
    two.landed('b', 'my-documents', vi.fn());
    expect(t.action.mock.calls[0]![0].key).not.toBe(t.action.mock.calls[1]![0].key);
  });
});
