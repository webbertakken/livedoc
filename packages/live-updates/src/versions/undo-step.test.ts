import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { UndoSteps } from './undo-step';

// A document of one paragraph, and comment threads kept outside every step.
function paragraph(text: string): Y.Doc {
  const doc = new Y.Doc({ gc: false });
  const element = new Y.XmlElement('paragraph');
  element.insert(0, [new Y.XmlText(text)]);
  doc.getXmlFragment('body').insert(0, [element]);
  return doc;
}
const runOf = (doc: Y.Doc): Y.XmlText =>
  (doc.getXmlFragment('body').get(0) as Y.XmlElement).get(0) as Y.XmlText;
const textOf = (doc: Y.Doc): string => runOf(doc).toJSON();
const OUTSIDE = ['threads'];

const written = (doc: Y.Doc, write: () => void) => {
  const before = Y.snapshot(doc);
  write();
  return UndoSteps.between(before, Y.snapshot(doc));
};

describe('UndoSteps', () => {
  it('reads what a change wrote and deleted, and encodes it whole', () => {
    const doc = paragraph('Hello world');
    const step = written(doc, () => {
      const run = runOf(doc);
      run.delete(0, 6);
      run.insert(0, 'Brave ');
    });
    expect(UndoSteps.isEmpty(step)).toBe(false);
    const read = UndoSteps.decode(UndoSteps.encode(step))!;
    expect(read.insertions.clients).toEqual(step.insertions.clients);
    expect(read.deletions.clients).toEqual(step.deletions.clients);
    const update = UndoSteps.undoUpdate(doc, read, OUTSIDE)!;
    expect(update).toBeInstanceOf(Uint8Array);
    expect(textOf(doc)).toBe('Hello world');
  });

  it('reads the step of an update written by one client', () => {
    const doc = paragraph('Hello world');
    const updates: Uint8Array[] = [];
    doc.on('update', (u: Uint8Array) => updates.push(u));
    const run = runOf(doc);
    doc.transact(() => {
      run.delete(0, 6);
      run.insert(0, 'Brave ');
    });
    const step = UndoSteps.ofUpdate(Y.mergeUpdates(updates));
    expect([...step.insertions.clients.keys()]).toEqual([doc.clientID]);
    expect(step.deletions.clients.size).toBe(1);
    UndoSteps.undoUpdate(doc, step, OUTSIDE);
    expect(textOf(doc)).toBe('Hello world');
  });

  it('leaves the roots outside the step as they are', () => {
    const doc = paragraph('Hello');
    const step = written(doc, () => {
      runOf(doc).insert(5, ' world');
      doc.getMap('threads').set('t1', 'kept');
    });
    UndoSteps.undoUpdate(doc, step, OUTSIDE);
    expect(textOf(doc)).toBe('Hello');
    expect(doc.getMap('threads').get('t1')).toBe('kept');
  });

  it('undoes nothing for an empty step', () => {
    const doc = new Y.Doc({ gc: false });
    const step = written(doc, () => {});
    expect(UndoSteps.isEmpty(step)).toBe(true);
    expect(UndoSteps.undoUpdate(doc, step, OUTSIDE)).toBeNull();
  });

  it('reads no step from bytes that are not one', () => {
    expect(UndoSteps.decode(new Uint8Array([1]))).toBeNull();
    expect(UndoSteps.decode(new Uint8Array([0, 0, 0, 9, 1]))).toBeNull();
    expect(UndoSteps.decode(new Uint8Array([0, 0, 0, 1, 255, 255]))).toBeNull();
  });
});
