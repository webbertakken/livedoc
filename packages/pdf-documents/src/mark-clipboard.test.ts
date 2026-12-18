import { describe, expect, it } from 'vitest';
import { Mark } from './mark';
import { MarkClipboard } from './mark-clipboard';

// marks.md "Changing a mark": What a copy takes, A pasted mark, Paste.

const base = {
  page: 'p:1',
  colour: '#d93025',
  opacity: 1,
  author: 'Ada',
  authorKey: 'ada-key',
  createdAt: 1,
  modifiedAt: 1,
};
const rect = (id: string, extra: Record<string, unknown> = {}) =>
  Mark.parse({ ...base, id, kind: 'rectangle', rect: [100, 100, 200, 150], width: 2, ...extra })!;

describe('what a copy of marks takes', () => {
  it('takes a mark drawn on the page, never the page’s words, a Note or a signature', () => {
    expect(MarkClipboard.takes(rect('a'))).toBe(true);
    const highlight = Mark.parse({
      ...base,
      id: 'h',
      kind: 'highlight',
      quads: [[0, 0, 1, 0, 0, 1, 1, 1]],
      text: 'x',
    })!;
    expect(MarkClipboard.takes(highlight)).toBe(false);
    const note = Mark.parse({ ...base, id: 'n', kind: 'note', rect: [0, 0, 20, 20] })!;
    expect(MarkClipboard.takes(note)).toBe(false);
  });
});

describe('a pasted mark', () => {
  const paster = (() => {
    let n = 0;
    return { author: 'Grace', authorKey: 'grace-key', now: 99, fresh: () => `new-${(n += 1)}` };
  })();

  it('is the paster’s, made now, moved, its lock and order left behind', () => {
    const [pasted] = MarkClipboard.pasted(
      [rect('a', { locked: true, order: 4, subject: 'Look' })],
      'p:2',
      { x: 10, y: -10 },
      [0, 0, 612, 792],
      paster,
    );
    expect(pasted).toMatchObject({
      id: 'new-1',
      page: 'p:2',
      author: 'Grace',
      authorKey: 'grace-key',
      createdAt: 99,
      modifiedAt: 99,
      subject: 'Look',
      rect: [110, 90, 210, 140],
    });
    expect(pasted).not.toHaveProperty('locked');
    expect(pasted).not.toHaveProperty('order');
  });

  it('makes a group anew, a group of one none, and is held on the page', () => {
    const marks = [rect('a', { group: 'g' }), rect('b', { group: 'g' }), rect('c', { group: 'h' })];
    const pasted = MarkClipboard.pasted(marks, 'p:1', { x: 1000, y: 0 }, [0, 0, 612, 792], paster);
    expect(pasted[0]!.group).toBeDefined();
    expect(pasted[0]!.group).toBe(pasted[1]!.group);
    expect(pasted[0]!.group).not.toBe('g');
    expect(pasted[2]).not.toHaveProperty('group');
    expect(MarkClipboard.box(pasted)[2]).toBe(612);
  });

  it('travels without who made it', () => {
    const travelling = MarkClipboard.travelling(rect('a', { locked: true }));
    expect(travelling).toMatchObject({ author: '' });
    expect(travelling).not.toHaveProperty('authorKey');
  });
});
