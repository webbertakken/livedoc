import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAnnotation,
  createArrow,
  createFreehand,
  createImage,
  createLinkCard,
  createPath,
  createShape,
  createSticky,
  createTable,
  createText,
  createVideo,
  renderElementsToSvg,
  type Element,
  type Tab,
} from './index';
import { SHAPE_KINDS } from './validate';
import type { ShapeKind } from './shape-kind';

// Every field the headless renderer reads is written as a finite number or as escaped text, whatever type it holds
// (docs/specs/006-document/document-structure.md "Markup is written escaped").

const tabOf = (elements: Element[]): Tab => ({ id: 't', name: 'Tab', elements });
const labelled = (el: Element): Element => ({ ...el, label: 'Hello world' });

const ARROW = createArrow(0, 0, 90, 90);
const TEXT = createText(0, 0);

// One of each type, and the variants that take another way through the renderer.
const TYPES: Record<string, Element> = {
  text: TEXT,
  'arched text': { ...TEXT, textArc: 60, letterSpacing: 0.1, fontWeight: 500 },
  sticky: createSticky(0, 0),
  table: createTable(0, 0),
  annotation: createAnnotation(0, 0),
  'link card': createLinkCard(0, 0),
  video: createVideo(0, 0),
  image: createImage(0, 0),
  freehand: createFreehand(
    [
      { x: 0, y: 0 },
      { x: 40, y: 30 },
      { x: 80, y: 0 },
    ],
    false,
  ),
  path: createPath(
    [
      { x: 0, y: 0, mode: 'corner' },
      { x: 90, y: 0, mode: 'corner' },
      { x: 90, y: 90, mode: 'corner' },
    ],
    true,
  ),
  arrow: ARROW,
  'curved arrow': { ...ARROW, arrowStyle: 'curved', curveOffset: { dx: 10, dy: 10 } },
  'elbow arrow': { ...ARROW, arrowStyle: 'angled' },
};

const TYPE_FIELDS = ['type', 'shape'];
const FINISHES = [undefined, 'sketch', 'marker'] as const;

function rawFieldsOf(element: Element): { raw: string[]; renders: number } {
  const runs = FINISHES.map((finish) =>
    fuzzMarkup(element, (el) => renderElementsToSvg({ ...tabOf([el]), finish }), TYPE_FIELDS),
  );
  return {
    raw: [...new Set(runs.flatMap((run) => run.raw))],
    renders: runs.reduce((sum, run) => sum + run.renders, 0),
  };
}

describe('fields as the headless renderer writes them', () => {
  // The arrow label pass reports every label that found no room.
  beforeEach(() => void vi.spyOn(console, 'info').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it.each(Object.entries(TYPES))('writes no field of a %s as it is', (_name, element) => {
    const { raw, renders } = rawFieldsOf(labelled(element));

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(50);
  });

  it.each([...SHAPE_KINDS] as ShapeKind[])('writes no field of a %s shape as it is', (kind) => {
    const { raw, renders } = rawFieldsOf(labelled(createShape(kind, 0, 0)));

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(50);
  });

  it('writes no field of the tab as it is', () => {
    const tab = tabOf([labelled(createShape('square', 0, 0)), labelled(ARROW)]);
    const { raw } = fuzzMarkup({ ...tab, elements: [] as Element[] }, (fields) =>
      renderElementsToSvg({ ...fields, elements: tab.elements }),
    );

    expect(raw).toEqual([]);
  });
});
