// building-fields.md "Detecting fields": proposals named by their label or by their type, a name taken given the next
// number; at most PDF_DETECT_PROPOSALS_MAX; a name typed meets what a built field's name meets; a comb keeps its boxes.
import { describe, expect, it } from 'vitest';
import { PageName, PDF_DETECT_PROPOSALS_MAX, type DetectedBlank } from '@livedoc/pdf-documents';
import { NAME_MALFORMED_COPY, takenCopy } from './pdf-field-naming';
import { fieldOf, fieldsOf, proposalProblem, proposalsOf } from './pdf-field-detection';

const blank = (over: Partial<DetectedBlank> = {}): DetectedBlank => ({
  type: 'text',
  rect: [72, 600, 272, 618],
  label: '',
  comb: null,
  group: null,
  option: '',
  ...over,
});

describe('proposalsOf', () => {
  it('names each by its label, or by its type, a name taken numbered on', () => {
    const { proposals, cut } = proposalsOf(
      [
        [blank({ label: 'Name' }), blank({ label: 'Name' })],
        [blank(), blank({ type: 'tick-box' })],
      ],
      [
        { name: 'Name', type: 'text' },
        { name: 'Text 1', type: 'text' },
      ],
    );
    expect(proposals.map(({ name, page }) => [name, page])).toEqual([
      ['Name 2', 0],
      ['Name 3', 0],
      ['Text 2', 1],
      ['Tick box 1', 1],
    ]);
    expect(proposals.every(({ ticked }) => ticked)).toBe(true);
    expect(cut).toBe(false);
  });

  it('lists at most PDF_DETECT_PROPOSALS_MAX, saying more were found', () => {
    const many = Array.from({ length: PDF_DETECT_PROPOSALS_MAX + 1 }, () => blank());
    const { proposals, cut } = proposalsOf([many], []);
    expect(proposals).toHaveLength(PDF_DETECT_PROPOSALS_MAX);
    expect(cut).toBe(true);
  });
});

describe('proposalProblem', () => {
  const [text, tick] = proposalsOf([[blank(), blank({ type: 'tick-box' })]], []).proposals;

  it('refuses a malformed name and another type’s, there or ticked', () => {
    expect(proposalProblem({ ...text!, name: 'a..b' }, [text!, tick!], [])).toBe(
      NAME_MALFORMED_COPY,
    );
    expect(proposalProblem({ ...text!, name: 'Tick box 1' }, [text!, tick!], [])).toBe(
      takenCopy('Tick box 1', 'tick-box'),
    );
    expect(
      proposalProblem({ ...text!, name: 'Tick box 1' }, [text!, { ...tick!, ticked: false }], []),
    ).toBeNull();
    expect(
      proposalProblem({ ...text!, name: 'Agree' }, [text!], [{ name: 'Agree', type: 'tick-box' }]),
    ).toBe(takenCopy('Agree', 'tick-box'));
    expect(proposalProblem(text!, [text!, tick!], [])).toBeNull();
  });
});

describe('fieldOf', () => {
  it('makes a field as the tools do, a comb keeping its boxes as its limit', () => {
    const page = PageName.ofObject(4);
    const [comb] = proposalsOf([[blank({ comb: 6, label: 'Postcode' })]], []).proposals;
    expect(fieldOf(comb!, page, 1)).toMatchObject({
      type: 'text',
      name: 'Postcode',
      page,
      comb: true,
      limit: 6,
    });
    const [tick] = proposalsOf([[blank({ type: 'tick-box' })]], []).proposals;
    expect(fieldOf(tick!, page, 1)).toMatchObject({ type: 'tick-box', option: 'Yes' });
  });
});

describe('radio groups proposed', () => {
  const radio = (group: number, option: string, label = 'Size') =>
    blank({ type: 'radio', label, group, option, rect: [72, 600, 82, 610] });

  it('names a group’s buttons once, as one, past the names taken', () => {
    // building-fields.md "Detecting fields": "A radio group is named by the words to the left of its first button".
    const { proposals } = proposalsOf(
      [[radio(0, 'S'), radio(0, 'M'), radio(1, 'Card', ''), radio(1, 'Cash', '')], [radio(0, 'S')]],
      [{ name: 'Size', type: 'radio' }],
    );
    expect(proposals.map(({ name, option, page }) => [name, option, page])).toEqual([
      ['Size 2', 'S', 0],
      ['Size 2', 'M', 0],
      ['Radio 1', 'Card', 0],
      ['Radio 1', 'Cash', 0],
      ['Size 3', 'S', 1],
    ]);
  });

  it('makes each button stand for its option, one taken the next number, none read the next free choice', () => {
    // "Radio buttons of one group made standing for the same option take the next number ... one made a radio button
    // from another type stands for the next free Choice <n> of its group".
    const page = PageName.ofObject(4);
    const { proposals } = proposalsOf(
      [[radio(0, 'Yes'), radio(0, 'Yes'), radio(0, ''), blank({ label: 'Size' })]],
      [],
    );
    const retyped = proposals.map((each, at) =>
      at === 3 ? { ...each, type: 'radio' as const, name: 'Size' } : each,
    );
    const made = fieldsOf(retyped, (index) => (index === 0 ? page : undefined), 1);
    expect(
      made.map((field) => [field.type, field.name, 'option' in field ? field.option : null]),
    ).toEqual([
      ['radio', 'Size', 'Yes'],
      ['radio', 'Size', 'Yes 2'],
      ['radio', 'Size', 'Choice 1'],
      ['radio', 'Size', 'Choice 2'],
    ]);
    expect(fieldsOf(proposals, () => undefined, 1)).toEqual([]);
    // A text field stays as fieldOf makes it.
    expect(fieldsOf([proposals[3]!], () => page, 1)).toEqual([fieldOf(proposals[3]!, page, 1)]);
  });
});
