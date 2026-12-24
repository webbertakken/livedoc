import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import { renderElementsToSvg, type Tab } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import { landBoardScene } from './land';
import type { SceneItem } from './scene';
import { boardScene, countingIds, inkStroke, sceneText } from './test-scenes';

// What an import lands is drawn with every field of the board escaped
// (docs/specs/006-document/document-structure.md "Markup is written escaped").
const box = { x: 0, y: 0, width: 200, height: 100 };
const points = [
  { x: 0, y: 0, p: 0.5 },
  { x: 100, y: 25, p: 0.5 },
  { x: 200, y: 0, p: 0.5 },
];
const stroke = inkStroke({ colour: { hex: '#1971c2' } });
const fill = { hex: '#ffec99', alpha: 0.5 };
const ITEMS: Record<string, SceneItem> = {
  ink: { key: 'a', kind: 'ink', points, stroke, streamline: 0.5 },
  polyline: { key: 'a', kind: 'polyline', points, stroke, curved: true, heads: { end: 'arrow' } },
  shape: {
    key: 'a',
    kind: 'shape',
    shape: 'rectangle',
    ...box,
    stroke,
    fill,
    label: sceneText('Hi'),
  },
  connector: {
    key: 'a',
    kind: 'connector',
    points,
    stroke,
    heads: { start: 'arrow', end: 'arrow' },
    label: sceneText('Hi'),
  },
  text: { key: 'a', kind: 'text', ...box, sizing: 'wrap', text: sceneText('Hi') },
  sticky: { key: 'a', kind: 'sticky', ...box, fill, text: sceneText('Hi') },
  frame: { key: 'a', kind: 'frame', ...box, name: 'Frame' },
};

describe('a landed board item', () => {
  it.each(Object.entries(ITEMS))('draws no field of a %s as it is', (_kind, item) => {
    const { raw, renders } = fuzzMarkup(
      item,
      (changed) => {
        const landed = landBoardScene(boardScene([changed]), {
          profile: 'whiteboard',
          placement: { kind: 'origin' },
          mintId: countingIds(),
          log: () => {},
        });
        const tab: Tab = { id: 't', name: 'T', elements: landed.ok ? landed.elements : [] };
        return renderElementsToSvg(tab);
      },
      ['kind'],
    );

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(10);
  });
});
