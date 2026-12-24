import {
  createAnnotation,
  createArrow,
  createImage,
  createShape,
  createSticky,
  createTable,
  createText,
  type Element,
  type Tab,
} from '@livedoc/document';
import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import { describe, expect, it } from 'vitest';
import { renderTabToSvg } from './export-tab';

// Every field an exported tab reads is written escaped (docs/specs/006-document/document-structure.md "Markup is
// written escaped"). The elements' own drawers are fuzzed in @livedoc/document; this is the export around them.
const ELEMENTS: Record<string, Element> = {
  shape: { ...createShape('square', 0, 0), label: 'Hi', layerId: 'l1' },
  icon: { ...createShape('icon', 0, 0), iconId: 'star' },
  text: createText(0, 0),
  sticky: createSticky(0, 0),
  table: createTable(0, 0),
  annotation: createAnnotation(0, 0),
  image: createImage(0, 0),
  arrow: { ...createArrow(0, 0, 90, 90), strokeWidth: 2 },
};
const TAB: Tab = {
  id: 't',
  name: 'Tab',
  backgroundColor: '#ffffff',
  backgroundPattern: 'grid',
  patternColor: '#cbd5e1',
  backgroundOpacity: 0.5,
  backgroundPatternScale: 1,
  layers: [{ id: 'l1', name: 'Layer', opacity: 0.5 }],
  elements: [],
};

describe('an exported tab', () => {
  it.each(Object.entries(ELEMENTS))('writes no field of a %s as it is', (_type, element) => {
    const { raw, renders } = fuzzMarkup(
      element,
      (el) => renderTabToSvg({ ...TAB, elements: [el] }),
      ['type', 'shape'],
    );

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(20);
  });

  it('writes no field of the tab as it is', () => {
    const elements = [ELEMENTS.shape!];
    const { raw, renders } = fuzzMarkup(TAB, (tab) => renderTabToSvg({ ...tab, elements }));

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(20);
  });
});
