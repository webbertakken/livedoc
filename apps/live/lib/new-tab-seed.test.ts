import { describe, expect, it } from 'vitest';
import type { Tab } from '@livedoc/document';
import { newTabOpening } from './new-tab-seed';

// docs/specs/007-editor/editor-modes.md "+ adds a tab or a Plan tab": the add menu's Tab opens in the mode it was made
// from; Board, Sheet and Dashboard open a Plan start.
describe('newTabOpening', () => {
  const tab = (over: Partial<Tab> = {}): Tab => ({ id: 's', name: 'S', elements: [], ...over });

  it('opens a Tab added from Sketch in Sketch', () => {
    expect(newTabOpening(tab({ opensIn: 'draw' }), 'tab')).toEqual({ opensIn: 'draw' });
  });

  it('opens a Tab added from a tab stored in Pages in Structured: the mode is gone', () => {
    expect(newTabOpening(tab({ opensIn: 'pages' as never }), 'tab')).toEqual({});
  });

  it('opens a Tab added from Structured, an event-storming board or a Plan tab in Structured, writing no mode', () => {
    expect(newTabOpening(tab(), 'tab')).toEqual({});
    expect(newTabOpening(tab({ kind: 'event-storming' }), 'tab')).toEqual({});
    expect(newTabOpening(tab({ kind: 'board' }), 'tab')).toEqual({});
    expect(newTabOpening(tab({ opensIn: 'plan' }), 'tab')).toEqual({});
    expect(newTabOpening(undefined, 'tab')).toEqual({});
  });

  it('opens a Board, Sheet or Dashboard as a Plan start, whatever it was made from', () => {
    for (const choice of ['board', 'sheet', 'dashboard'] as const) {
      expect(newTabOpening(tab({ opensIn: 'draw' }), choice)).toEqual({ opensIn: 'plan' });
      expect(newTabOpening(tab({ kind: 'sheet' }), choice)).toEqual({ opensIn: 'plan' });
    }
  });
});
