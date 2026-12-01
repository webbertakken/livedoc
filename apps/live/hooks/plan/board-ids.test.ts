import { describe, expect, it } from 'vitest';
import type { Tab } from '@livedoc/document';
import { boardIdsAmong } from './board-ids';

const tab = (id: string, elements: unknown[]) => ({ id, name: id, elements }) as unknown as Tab;
const board = (id: string) => ({ id, type: 'shape', shape: 'plan-board' });
const box = (id: string) => ({ id, type: 'shape', shape: 'rectangle' });

describe('boardIdsAmong', () => {
  const tabs = [tab('t1', [board('b1'), box('r1')]), tab('t2', [board('b2')])];

  it('names the boards a delete takes on its tab', () => {
    expect(boardIdsAmong(tabs, 't1', new Set(['b1', 'r1']))).toEqual(['b1']);
  });

  it('names none when the delete takes no board, or the board is on another tab', () => {
    expect(boardIdsAmong(tabs, 't1', new Set(['r1']))).toEqual([]);
    expect(boardIdsAmong(tabs, 't1', new Set(['b2']))).toEqual([]);
    expect(boardIdsAmong(tabs, 'gone', new Set(['b1']))).toEqual([]);
  });
});
