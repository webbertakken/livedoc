import { describe, expect, it } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { FieldPicks } from './pdf-field-picks';

// building-fields.md "Arranging fields": Several selected.
const ONE = PageName.ofObject(4);
const TWO = PageName.ofObject(9);
const PAGES: Record<string, PageName> = { 'n:a': ONE, 'n:b': ONE, 'n:c': ONE, 'n:z': TWO };
const pageOf = (id: string) => PAGES[id];

describe('FieldPicks', () => {
  it('selects one by a press, and with ⇧ adds it or takes it out', () => {
    expect(FieldPicks.pressed(['n:a'], 'n:b', false, pageOf)).toEqual(['n:b']);
    expect(FieldPicks.pressed(['n:a'], 'n:b', true, pageOf)).toEqual(['n:a', 'n:b']);
    expect(FieldPicks.pressed(['n:a', 'n:b'], 'n:a', true, pageOf)).toEqual(['n:b']);
    expect(FieldPicks.pressed([], 'n:a', true, pageOf)).toEqual(['n:a']);
  });

  it('selects on another page alone, ⇧ or not', () => {
    expect(FieldPicks.pressed(['n:a', 'n:b'], 'n:z', true, pageOf)).toEqual(['n:z']);
    expect(FieldPicks.touched(['n:z'], ['n:a', 'n:b'], true, pageOf)).toEqual(['n:a', 'n:b']);
  });

  it('selects what a rectangle touches, with ⇧ added, the key field kept first', () => {
    expect(FieldPicks.touched(['n:c'], ['n:a', 'n:b'], false, pageOf)).toEqual(['n:a', 'n:b']);
    expect(FieldPicks.touched(['n:c'], ['n:a', 'n:c'], true, pageOf)).toEqual(['n:c', 'n:a']);
    expect(FieldPicks.touched(['n:c'], [], true, pageOf)).toEqual(['n:c']);
    expect(FieldPicks.touched(['n:c'], [], false, pageOf)).toEqual([]);
  });

  it('forgets a field deleted, keeping the same picks where none is', () => {
    const picks = ['n:a', 'n:b'];
    expect(FieldPicks.standing(picks, pageOf)).toBe(picks);
    expect(FieldPicks.standing(['n:a', 'n:gone'], pageOf)).toEqual(['n:a']);
  });
});
