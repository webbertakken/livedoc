// building-fields.md "Detecting fields": proposals named by their label or by their type, a name taken given the next
// number; at most PDF_DETECT_PROPOSALS_MAX; a name typed meets what a built field's name meets; a comb keeps its boxes.
import { describe, expect, it } from 'vitest';
import { PageName, PDF_DETECT_PROPOSALS_MAX, type DetectedBlank } from '@livedoc/pdf-documents';
import { NAME_MALFORMED_COPY, takenCopy } from './pdf-field-naming';
import { fieldOf, proposalProblem, proposalsOf } from './pdf-field-detection';

const blank = (over: Partial<DetectedBlank> = {}): DetectedBlank => ({
  type: 'text',
  rect: [72, 600, 272, 618],
  label: '',
  comb: null,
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
