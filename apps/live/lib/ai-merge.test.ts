import type { ArrowElement, Element, ShapeElement } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import { mergeAiElements } from './ai-merge';

describe('mergeAiElements (docs/specs/007-editor/ai-assistance.md AI apply)', () => {
  // Grid-aligned coords so autoAlignElements is a no-op and assertions
  // on geometry / structure stay stable.
  const sq = (id: string, o: Partial<ShapeElement> = {}): ShapeElement => ({
    id,
    type: 'shape',
    shape: 'square',
    x: 0,
    y: 0,
    width: 100,
    height: 80,
    ...o,
  });
  const pinned = (id: string, fromId: string, toId: string): ArrowElement => ({
    id,
    type: 'arrow',
    from: { kind: 'pinned', elementId: fromId, anchor: 'e' },
    to: { kind: 'pinned', elementId: toId, anchor: 'w' },
  });
  const byId = (els: Element[], id: string) => els.find((e) => e.id === id);

  it('generate: modifies a matching id in place and appends new elements', () => {
    const existing = [sq('a', { label: 'Old' })];
    const out = mergeAiElements(
      existing,
      [sq('a', { label: 'New' }), sq('b', { x: 200 })],
      'generate',
    );
    expect(out.map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect(byId(out, 'a')?.label).toBe('New');
  });

  it('clean: never changes what an element IS, only how it looks', () => {
    // The destructive path. Clean asks the model to return ALL elements with
    // the same ids, and the client coerces any shape outside AI_SHAPE_KINDS to
    // 'square' so a NEW off-vocabulary node still renders. Spread over the
    // original that rewrote the stored kind, so one Clean flattened every
    // composite in the tab — checklists, code blocks, charts, lanes, entities,
    // progress rings, 30 of the 51 ShapeKinds — then autosaved, change-logged
    // and broadcast the result.
    const existing = [sq('a', { shape: 'checklist', label: 'Retro' })];
    const squashed = sq('a', { shape: 'square', label: 'Retro' });
    const out = mergeAiElements(existing, [squashed], 'clean');
    const a = byId(out, 'a') as ShapeElement;
    expect(a.shape).toBe('checklist');
  });

  it('clean: keeps the element type when the model returns a different one', () => {
    // Same rule, other half of identity: `type` is not on Clean's list either.
    const existing = [sq('a', { label: 'Box' })];
    const retyped = { id: 'a', type: 'text', label: 'Box' } as unknown as Element;
    const out = mergeAiElements(existing, [retyped], 'clean');
    expect(byId(out, 'a')?.type).toBe('shape');
  });

  it('generate: still replaces in place, identity included', () => {
    // The rule is Clean-specific. Generate owns the elements it produced, so
    // pinning identity there would stop it correcting its own output.
    const existing = [sq('a', { shape: 'square' })];
    const out = mergeAiElements(existing, [sq('a', { shape: 'diamond' })], 'generate');
    expect((byId(out, 'a') as ShapeElement).shape).toBe('diamond');
  });

  it('clean: preserves AI-invisible props (e.g. fillColor) by spreading the patch', () => {
    const existing = [sq('a', { label: 'Box', fillColor: '#abcdef' })];
    // The AI returns the element WITHOUT fillColor (it never sees colours).
    const out = mergeAiElements(existing, [sq('a', { label: 'Renamed' })], 'clean');
    const a = byId(out, 'a') as ShapeElement;
    expect(a.label).toBe('Renamed'); // patch applied
    expect(a.fillColor).toBe('#abcdef'); // colour preserved
  });

  it('appends non-clashing additions with ids intact and preserves an arrow between them', () => {
    const existing = [sq('keep')];
    const n1 = sq('new1', { x: 200, label: 'A' });
    const n2 = sq('new2', { x: 400, label: 'B' });
    const out = mergeAiElements(existing, [n1, n2, pinned('arr', 'new1', 'new2')], 'generate');
    expect(out.map((e) => e.id).sort()).toEqual(['arr', 'keep', 'new1', 'new2']);
    const arrow = out.find((e) => e.type === 'arrow') as ArrowElement;
    // No id clash → endpoints keep pointing at the additions verbatim.
    expect(arrow.from.kind === 'pinned' && arrow.from.elementId).toBe('new1');
    expect(arrow.to.kind === 'pinned' && arrow.to.elementId).toBe('new2');
  });

  // A clashing addition id is renamed, and EVERY kind of reference follows it
  // the same way: pinned ends, on-arrow ends, mind-map parents and portal
  // partners. Only pinned ends used to.
  it('re-points every reference kind at a renamed addition', () => {
    const onArrow: ArrowElement = {
      id: 'arr2',
      type: 'arrow',
      from: { kind: 'on-arrow', arrowId: 'dup', t: 0.5 },
      to: { kind: 'free', x: 0, y: 0 },
    };
    const out = mergeAiElements(
      [sq('a')],
      [
        sq('dup'),
        pinned('dup', 'a', 'a'),
        sq('child', { mindParentId: 'dup', portalTarget: 'dup' }),
        pinned('arr', 'a', 'dup'),
        onArrow,
      ],
      'generate',
    );
    const renamed = out.find(
      (e) => e.type === 'arrow' && e.id !== 'dup' && e.id !== 'arr' && e.id !== 'arr2',
    )!;
    const child = byId(out, 'child') as ShapeElement;
    expect(child.mindParentId).toBe(renamed.id);
    expect(child.portalTarget).toBe(renamed.id);
    expect((byId(out, 'arr') as ArrowElement).to).toMatchObject({ elementId: renamed.id });
    expect((byId(out, 'arr2') as ArrowElement).from).toMatchObject({ arrowId: renamed.id });
  });

  it('does not drop or duplicate elements (modifications replace, additions append)', () => {
    const existing = [sq('a'), sq('b', { x: 200 })];
    // One modification (id 'a') + one genuine addition (id 'c').
    const out = mergeAiElements(
      existing,
      [sq('a', { label: 'mod' }), sq('c', { x: 400 })],
      'generate',
    );
    expect(out.map((e) => e.id).sort()).toEqual(['a', 'b', 'c']);
    expect((byId(out, 'a') as ShapeElement).label).toBe('mod');
  });
});

// docs/specs/007-editor/load-recovery.md "Offline": a failed load once saved the editor's empty default
// tab into the real document when the connection came back.

describe('mergeAiElements: a generated diagram is laid out in free space', () => {
  const sq = (id: string, x = 0): ShapeElement => ({
    id,
    type: 'shape',
    shape: 'square',
    x,
    y: 0,
    width: 100,
    height: 80,
  });
  const link = (id: string, from: string, to: string): ArrowElement => ({
    id,
    type: 'arrow',
    from: { kind: 'pinned', elementId: from, anchor: 'e' },
    to: { kind: 'pinned', elementId: to, anchor: 'w' },
  });
  const diagram = [sq('n1'), sq('n2'), sq('n3'), link('l1', 'n1', 'n2'), link('l2', 'n2', 'n3')];

  it('places it below what is already drawn', () => {
    const out = mergeAiElements([sq('old', 0)], diagram, 'generate');
    const placed = out.filter((e) => e.id.startsWith('n')) as ShapeElement[];
    expect(placed).toHaveLength(3);
    for (const el of placed) expect(el.y).toBeGreaterThanOrEqual(80 + 120);
  });

  it('places it from a corner on an empty canvas', () => {
    const out = mergeAiElements([], diagram, 'generate');
    expect(out.filter((e) => e.type === 'shape')).toHaveLength(3);
  });
});

describe('mergeAiElements: clean keeps what a non-shape element is', () => {
  it('keeps a text element a text element, taking only how it looks', () => {
    const text = {
      id: 't',
      type: 'text',
      x: 0,
      y: 0,
      width: 100,
      height: 20,
      label: 'Teh',
    } as Element;
    const patch = { ...text, type: 'shape', label: 'The' } as unknown as Element;
    const [out] = mergeAiElements([text], [patch], 'clean');
    expect(out).toMatchObject({ id: 't', type: 'text', label: 'The' });
  });
});
