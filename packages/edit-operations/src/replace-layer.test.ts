import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYER_ID, type Tab } from '@livedoc/document';
import { fixedIds } from './fixtures/checkout-flow';
import { applied, lines, refused } from './fixtures/outcomes';
import { applyReplace } from './replace';
import type { EditLog, ReplaceOptions } from './types';

// docs/specs/024-agents/agent-changesets.md "What a changeset is": a replace scoped to one layer replaces only that
// layer's elements, making the layer on top when the tab has none; elements on other layers are untouched.

const box = (id: string, x: number, layerId?: string) => ({
  id,
  type: 'shape',
  shape: 'square',
  label: id,
  x,
  y: 0,
  width: 100,
  height: 60,
  ...(layerId ? { layerId } : {}),
});
const options = (): ReplaceOptions => ({ tabId: 't', name: 'T', makeId: fixedIds() });
const layered = (): Tab =>
  ({
    id: 't',
    name: 'Board',
    layers: [
      { id: 'base', name: 'Board' },
      { id: 'notes-old', name: 'reMarkable notes' },
      { id: 'notes', name: 'reMarkable notes' },
    ],
    elements: [
      box('b1', 0, 'base'),
      box('n1', 200, 'notes'),
      box('b2', 400, 'base'),
      box('o1', 600, 'notes-old'),
      box('n2', 800, 'notes'),
    ],
  }) as unknown as Tab;
const notes = [box('m1', 10), box('m2', 20)];

describe('applyReplace scoped to a layer', () => {
  it("replaces the topmost layer of that name's elements, and nothing else", () => {
    const tab = layered();
    const {
      tab: next,
      targets,
      createdIds,
    } = applied(
      applyReplace(
        tab,
        { elements: notes, layout: 'preserve', layer: 'reMarkable notes' },
        options(),
      ),
    );
    expect(next.elements.map((e) => [e.id, e.layerId])).toEqual([
      ['b1', 'base'],
      ['b2', 'base'],
      ['o1', 'notes-old'],
      ['m1', 'notes'],
      ['m2', 'notes'],
    ]);
    // Others keep every field as they were.
    expect(next.elements[0]).toEqual(tab.elements[0]);
    expect(next.layers).toEqual(tab.layers);
    expect(targets).toEqual(['n1', 'n2']);
    expect(createdIds).toEqual(['m1', 'm2']);
  });

  it('prints the added and removed lines as a whole replace does', () => {
    const outcome = applyReplace(
      layered(),
      { elements: notes, layout: 'preserve', layer: 'reMarkable notes' },
      options(),
    );
    const printed = lines(outcome).join('\n');
    expect(printed).toMatch(/m1/);
    expect(printed).toMatch(/n2/);
    expect(printed).not.toMatch(/b1/);
  });

  it('makes the layer on top when the tab has none of that name', () => {
    const tab = layered();
    const { tab: next, targets } = applied(
      applyReplace(
        tab,
        { elements: notes, layout: 'preserve', layer: 'reMarkable notes 2' },
        options(),
      ),
    );
    expect(next.layers?.at(-1)).toEqual({ id: 'id-1', name: 'reMarkable notes 2' });
    expect(next.layers).toHaveLength(4);
    expect(next.elements.filter((e) => e.layerId === 'id-1').map((e) => e.id)).toEqual([
      'm1',
      'm2',
    ]);
    expect(next.elements).toHaveLength(7);
    expect(targets).toEqual([]);
  });

  it('materialises the implicit first layer under a new one on a tab with no layers', () => {
    const tab = { id: 't', name: 'Board', elements: [box('a', 0)] } as unknown as Tab;
    const { tab: next } = applied(
      applyReplace(
        tab,
        { elements: notes, layout: 'preserve', layer: 'reMarkable notes' },
        options(),
      ),
    );
    expect(next.layers).toEqual([
      { id: DEFAULT_LAYER_ID, name: 'Layer 1' },
      { id: 'id-1', name: 'reMarkable notes' },
    ]);
    expect(next.elements.map((e) => [e.id, e.layerId])).toEqual([
      ['a', undefined],
      ['m1', 'id-1'],
      ['m2', 'id-1'],
    ]);
  });

  it('counts an element of no layer as the default layer', () => {
    const tab = {
      id: 't',
      name: 'Board',
      layers: [{ id: DEFAULT_LAYER_ID, name: 'Layer 1' }],
      elements: [box('a', 0)],
    } as unknown as Tab;
    const { tab: next, targets } = applied(
      applyReplace(tab, { elements: notes, layout: 'preserve', layer: 'Layer 1' }, options()),
    );
    expect(targets).toEqual(['a']);
    expect(next.elements.map((e) => e.id)).toEqual(['m1', 'm2']);
  });

  it('names a new layer with a fresh id by default', () => {
    const { tab: next } = applied(
      applyReplace(layered(), { elements: notes, layer: 'New' }, { tabId: 't', name: 'T' }),
    );
    expect(next.layers?.at(-1)?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('builds a new tab with the layer', () => {
    const { tab: next } = applied(
      applyReplace(
        null,
        { elements: notes, layout: 'preserve', layer: 'reMarkable notes' },
        options(),
      ),
    );
    expect(next.layers).toEqual([{ id: 'id-1', name: 'reMarkable notes' }]);
    expect(next.elements.every((e) => e.layerId === 'id-1')).toBe(true);
  });

  it('refuses a locked layer', () => {
    const tab = layered();
    tab.layers![2] = { ...tab.layers![2]!, locked: true };
    const rejection = refused(
      applyReplace(tab, { elements: notes, layer: 'reMarkable notes' }, options()),
    );
    expect(rejection).toMatchObject({
      code: 'element_locked',
      details: ['the layer "reMarkable notes" is locked'],
    });
  });

  it('replaces a hidden layer', () => {
    const tab = layered();
    tab.layers![2] = { ...tab.layers![2]!, visible: false };
    const { tab: next } = applied(
      applyReplace(tab, { elements: notes, layer: 'reMarkable notes' }, options()),
    );
    expect(next.elements.filter((e) => e.layerId === 'notes').map((e) => e.id)).toEqual([
      'm1',
      'm2',
    ]);
  });

  it('says whether it found or made the layer', () => {
    const calls: [string, Record<string, unknown>][] = [];
    const log: EditLog = (fingerprint, fields) => calls.push([fingerprint, { ...fields }]);
    applyReplace(layered(), { elements: notes, layer: 'reMarkable notes' }, { ...options(), log });
    applyReplace(layered(), { elements: notes, layer: 'New' }, { ...options(), log });
    expect(calls.filter(([f]) => f === '[edit-ops] replace').map(([, f]) => f.layer)).toEqual([
      'found',
      'made',
    ]);
  });
});
