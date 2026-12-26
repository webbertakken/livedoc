import { describe, expect, it } from 'vitest';
import {
  applyElementDelta,
  isValidTab,
  SEALED_PICK,
  withoutWhatIsClosed,
  withPicksGivenBack,
  withPicksSealed,
  type ShapeElement,
} from './index';

// docs/specs/012-collaboration/estimate-card.md "Who holds a pick"
const card = (values: Record<string, string>, over: Partial<ShapeElement> = {}): ShapeElement => ({
  id: 'est',
  type: 'shape',
  shape: 'estimate',
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  responses: Object.entries(values).map(([participantId, value]) => ({
    participantId,
    value,
    at: 1,
  })),
  ...over,
});
const valuesOf = (el: unknown) => (el as ShapeElement).responses?.map((r) => r.value);

describe('withPicksSealed', () => {
  it('says who picked on a card not revealed, never what', () => {
    const sealed = withPicksSealed(card({ ann: '13', ben: '5' }));
    expect(sealed).toEqual(card({ ann: SEALED_PICK, ben: SEALED_PICK }));
    expect(isValidTab({ id: 't', name: 'T', elements: [sealed] })).toBe(true);
  });

  it('leaves a revealed card and a temperature check, which shows its answers, as they are', () => {
    for (const el of [
      card({ ann: '13' }, { responsesRevealed: true }),
      card({ ann: '4' }, { shape: 'temperature' }),
    ])
      expect(withPicksSealed(el)).toBe(el);
  });
});

describe('withPicksGivenBack', () => {
  const saved = card({ ann: '8', ben: SEALED_PICK, cas: SEALED_PICK });

  it('gives a save the picks its page was not told, the room over the store', () => {
    const held = { est: { responses: { cas: { value: '3', at: 2 } } } };
    const [el] = withPicksGivenBack([saved], [card({ ann: '1', ben: '5', cas: '2' })], held);
    expect(valuesOf(el)).toEqual(['8', '5', '3']);
  });

  it('gives back nothing of another round', () => {
    const next = { ...saved, collabRound: 'r2' };
    const [el] = withPicksGivenBack([next], [card({ ben: '5' }, { collabRound: 'r1' })], {
      est: { round: 'r1', responses: { cas: { value: '3', at: 2 } } },
    });
    expect(valuesOf(el)).toEqual(['8', SEALED_PICK, SEALED_PICK]);
  });
});

describe('a sealed pick that arrives', () => {
  const sealed = { kind: 'response', participantId: 'ann', value: SEALED_PICK } as const;

  it('takes nothing back when it is the one already known', () => {
    const known = card({ ann: '13' });
    expect(applyElementDelta(known, { ...sealed, at: 1 })).toBe(known);
  });

  it('replaces an earlier pick, which is no longer theirs', () => {
    expect(valuesOf(applyElementDelta(card({ ann: '13' }), { ...sealed, at: 2 }))).toEqual(['']);
  });
});

// docs/specs/012-collaboration/idea-box.md "In a copy"
describe('withoutWhatIsClosed', () => {
  const box = (over: Partial<ShapeElement> = {}) =>
    card({}, { shape: 'idea-box', ideaCards: ['a'], ideaCardIds: ['i'], ...over });

  it('empties a closed box and a card not revealed', () => {
    const [emptied, turned] = withoutWhatIsClosed([box(), card({ ann: '13' })]);
    expect(emptied).not.toHaveProperty('ideaCards');
    expect(emptied).not.toHaveProperty('ideaCardIds');
    expect(turned).not.toHaveProperty('responses');
  });

  it('keeps what the room has already opened', () => {
    const opened = [
      box({ ideasRevealed: true }),
      card({ ann: '1' }, { responsesRevealed: true }),
      card({ ann: '4' }, { shape: 'temperature' }),
    ];
    expect(withoutWhatIsClosed(opened)).toEqual(opened);
  });
});
