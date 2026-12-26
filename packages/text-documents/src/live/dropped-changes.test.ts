// docs/specs/034-text-documents/live-editing-and-storage.md "Refused edits".
import { CarriedUpdates } from '@livedoc/live-updates';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DroppedTextChanges } from './dropped-changes';
import { LiveThreads } from './live-threads';

const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };

const page = () => {
  const room = new Y.Doc({ gc: false });
  const paragraph = new Y.XmlElement('paragraph');
  const run = new Y.XmlText();
  run.insert(0, 'Costs fell');
  paragraph.insert(0, [run]);
  room.getXmlFragment('body').insert(0, [paragraph]);
  const live = new Y.Doc({ gc: false });
  Y.applyUpdate(live, Y.encodeStateAsUpdate(room));
  const steps: Uint8Array[] = [];
  live.on('update', (update: Uint8Array) => steps.push(update));
  return { room, live, steps };
};
const runOf = (doc: Y.Doc) =>
  (doc.getXmlFragment('body').get(0) as Y.XmlElement).get(0) as Y.XmlText;
const comment = (live: Y.Doc, from: number, to: number, text: string) =>
  LiveThreads.begin(
    live,
    {
      id: 'th1',
      tab: 't.0',
      ...LiveThreads.anchorFor(runOf(live), from, to),
      quote: runOf(live).toJSON().slice(from, to),
      comment: { id: 'c1', text, at: 1, author: ADA },
    },
    null,
  );

describe('a text document’s dropped changes', () => {
  it('keeps a comment on the words it was made on, though they were carried', () => {
    const { room, live, steps } = page();
    runOf(live).insert(0, 'Refused. ');
    runOf(live).insert(19, ' sharply');
    comment(live, 20, 27, 'How sharply?');
    const carried = new CarriedUpdates(DroppedTextChanges.carriedValue);
    carried.drop(steps.slice(0, 1));
    Y.applyUpdate(room, carried.carry(steps.slice(1), room, 7).update!);
    const [thread] = LiveThreads.read(room);
    const at = LiveThreads.anchor(room, thread!)!;
    expect(runOf(room).toJSON().slice(at.start.index, at.end.index)).toBe('sharply');
    expect(thread!.comments[0]!.text).toBe('How sharply?');
  });

  it('gives back the words of the writing and of a comment', () => {
    const { live, steps } = page();
    runOf(live).insert(10, ' again');
    comment(live, 0, 5, 'Which costs?');
    const carried = new CarriedUpdates();
    carried.drop(steps);
    expect(DroppedTextChanges.words(live, carried.lost)).toEqual([' again', 'Which costs?']);
  });
});
