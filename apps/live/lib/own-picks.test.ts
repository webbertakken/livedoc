// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { ShapeElement } from '@livedoc/document';
import { ownPickOf, rememberOwnPick } from './own-picks';

// docs/specs/012-collaboration/estimate-card.md "Who holds a pick"
const card = (value?: string, collabRound?: string): ShapeElement => ({
  id: 'est',
  type: 'shape',
  shape: 'estimate',
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  ...(collabRound ? { collabRound } : {}),
  responses: value === undefined ? [] : [{ participantId: 'me', value, at: 1 }],
});

describe('ownPickOf', () => {
  beforeEach(() => sessionStorage.clear());

  it('is what this page remembers while the document says only that we picked', () => {
    rememberOwnPick(card(), '8');
    expect(ownPickOf(card(''), 'me')).toBe('8');
  });

  it('is what the document says wherever it says it', () => {
    rememberOwnPick(card(), '8');
    expect(ownPickOf(card('5'), 'me')).toBe('5');
    expect(ownPickOf(card(), 'me')).toBeUndefined();
  });

  it('is of one round alone', () => {
    rememberOwnPick(card(undefined, 'r1'), '8');
    expect(ownPickOf(card('', 'r2'), 'me')).toBeUndefined();
  });
});
