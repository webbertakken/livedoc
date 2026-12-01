// A thread's states (docs/specs/035-pdf-documents/comments.md "How a thread is kept": a thread's states; "Share
// roles"): each state given, in order, its giver and time; the oldest let go past the cap; Completed and Accepted
// resolve; a Participant gives states under their own key only.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { PDF_THREAD_MAX_STATES, PdfThreadStates, type PdfThreadState } from './thread-states';

const given = (id: string, state: PdfThreadState['state'], key = 'k-ada'): PdfThreadState => ({
  id,
  state,
  at: Number(id.replace(/\D/g, '')) || 1,
  by: { name: 'Ada', key },
});

/** A thread in a document, so its changes are transactions. */
const threadIn = (): { doc: Y.Doc; thread: Y.Map<unknown> } => {
  const doc = new Y.Doc();
  const thread = new Y.Map<unknown>();
  doc.getMap<Y.Map<unknown>>('threads').set('m1', thread);
  return { doc, thread };
};

describe('PdfThreadStates', () => {
  it('names the five states and resolves on Completed and Accepted', () => {
    expect(PdfThreadStates.isState('Rejected')).toBe(true);
    expect(PdfThreadStates.isState('Marked')).toBe(false);
    expect(PdfThreadStates.resolves('Completed')).toBe(true);
    expect(PdfThreadStates.resolves('Accepted')).toBe(true);
    expect(PdfThreadStates.resolves('Cancelled')).toBe(false);
    expect(PdfThreadStates.resolves('None')).toBe(false);
  });

  it('gives states in order and sets whether the thread is resolved with each', () => {
    const { doc, thread } = threadIn();
    doc.transact(() => PdfThreadStates.give(thread, given('s1', 'Accepted')));
    expect(thread.get('resolved')).toBe(true);
    doc.transact(() => PdfThreadStates.give(thread, given('s2', 'Rejected')));
    expect(thread.get('resolved')).toBe(false);
    expect(PdfThreadStates.read(thread).map((s) => s.state)).toEqual(['Accepted', 'Rejected']);
    expect(PdfThreadStates.latest(PdfThreadStates.read(thread))?.id).toBe('s2');
  });

  it('lets the oldest go past PDF_THREAD_MAX_STATES', () => {
    const { doc, thread } = threadIn();
    doc.transact(() => {
      for (let n = 1; n <= PDF_THREAD_MAX_STATES + 2; n += 1)
        PdfThreadStates.give(thread, given(`s${n}`, 'None'));
    });
    const states = PdfThreadStates.read(thread);
    expect(states).toHaveLength(PDF_THREAD_MAX_STATES);
    expect(states[0]?.id).toBe('s3');
  });

  it('reads a thread with none as none, and leaves out what is no state', () => {
    const { thread } = threadIn();
    expect(PdfThreadStates.read(thread)).toEqual([]);
    const list = new Y.Array<unknown>();
    thread.set('states', list);
    list.push([
      given('s1', 'Cancelled'),
      { ...given('s2', 'None'), state: 'Marked' },
      { ...given('s3', 'None'), by: { name: 7 } },
      'nothing',
    ]);
    expect(PdfThreadStates.read(thread).map((s) => s.id)).toEqual(['s1']);
  });

  it('keeps a file’s giver as the file’s', () => {
    const { doc, thread } = threadIn();
    const file: PdfThreadState = {
      id: 'f1',
      state: 'Completed',
      at: 4,
      by: { name: 'Kim', fromFile: true },
    };
    doc.transact(() => PdfThreadStates.give(thread, file));
    expect(PdfThreadStates.read(thread)).toEqual([file]);
  });
});

describe('PdfThreadStates.ownChange', () => {
  const before = [given('s1', 'Accepted', 'k-bob'), given('s2', 'None', 'k-bob')];

  it('takes states added under the sender’s key', () => {
    expect(PdfThreadStates.ownChange(before, [...before, given('s3', 'Rejected')], 'k-ada')).toBe(
      true,
    );
    expect(PdfThreadStates.ownChange(before, before, 'k-ada')).toBe(true);
  });

  it('refuses a state under another’s key, or a file’s', () => {
    expect(
      PdfThreadStates.ownChange(before, [...before, given('s3', 'Rejected', 'k-bob')], 'k-ada'),
    ).toBe(false);
    const file: PdfThreadState = {
      id: 's3',
      state: 'None',
      at: 3,
      by: { name: 'Kim', fromFile: true },
    };
    expect(PdfThreadStates.ownChange(before, [...before, file], 'k-ada')).toBe(false);
  });

  it('refuses another’s state changed or taken away under the cap', () => {
    expect(PdfThreadStates.ownChange(before, [before[1]!], 'k-ada')).toBe(false);
    expect(
      PdfThreadStates.ownChange(
        before,
        [{ ...before[0]!, state: 'Rejected' }, before[1]!],
        'k-ada',
      ),
    ).toBe(false);
  });

  it('takes the oldest let go only as one more passes the cap', () => {
    const full = Array.from({ length: PDF_THREAD_MAX_STATES }, (_, n) =>
      given(`s${n + 1}`, 'None', 'k-bob'),
    );
    const next = [...full.slice(1), given('s999', 'Completed')];
    expect(PdfThreadStates.ownChange(full, next, 'k-ada')).toBe(true);
    expect(
      PdfThreadStates.ownChange(full, [...full.slice(2), given('s999', 'Completed')], 'k-ada'),
    ).toBe(false);
  });
});
