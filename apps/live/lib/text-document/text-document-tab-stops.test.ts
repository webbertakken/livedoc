// docs/specs/034-text-documents/text-and-paragraphs.md "Tab stops": the Tab stops dialog reads the stops of the
// paragraph at the selection's start, says when the paragraphs touched differ, stages a list (set replaces a stop at
// its position, at most TAB_STOPS_MAX, remove, clear all), names each stop in words, and sets the list on every
// paragraph the selection touches.
import { describe, expect, it } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import {
  TAB_STOPS_MAX,
  TextDocument,
  type ParagraphProps,
  type Style,
  type TabStop,
} from '@livedoc/text-documents';
import { textDocumentSchema as schema } from './text-document-schema';
import { setTabStops, TabStopList, tabStopsOf, tabStopWords } from './text-document-tab-stops';

const blank = TextDocument.blank({ format: 'odf' });
const styleStops: TabStop[] = [{ position: 100, align: 'start' }];
const styles: Style[] = blank.styles.map((s) =>
  s.role === 'title' ? { ...s, paragraph: { ...s.paragraph, tabStops: styleStops } } : s,
);
const formatting = { styles: styles as readonly Style[], defaults: blank.defaults };
const p = (text: string, props: ParagraphProps | null = null, style: string | null = null) =>
  schema.nodes.paragraph!.create({ style, props }, schema.text(text));

const stateOf = (paragraphs: ReturnType<typeof p>[], from = 1, to = from) => {
  const doc = schema.node('doc', null, paragraphs);
  return EditorState.create({ doc, selection: TextSelection.create(doc, from, to) });
};

const right: TabStop = { position: 72, align: 'end', leader: 'dot' };
const left: TabStop = { position: 36, align: 'start' };

describe('tabStopsOf', () => {
  it('reads the stops at the selection’s start, its style’s where it has none, and the interval', () => {
    const state = stateOf([p('a', { tabStops: [right] }), p('b', null, 'Title')]);
    expect(tabStopsOf(state, formatting, 36)).toEqual({
      stops: [right],
      differ: false,
      interval: 36,
    });
    const titled = stateOf([p('a', { tabStops: [right] }), p('b', null, 'Title')], 4);
    expect(tabStopsOf(titled, formatting, 54).stops).toEqual(styleStops);
  });

  it('says when the paragraphs the selection touches hold different stops', () => {
    const across = stateOf([p('a', { tabStops: [right] }), p('b', { tabStops: [left] })], 1, 5);
    expect(tabStopsOf(across, formatting, 36)).toMatchObject({ stops: [right], differ: true });
    const alike = stateOf([p('a', { tabStops: [right] }), p('b', { tabStops: [right] })], 1, 5);
    expect(tabStopsOf(alike, formatting, 36).differ).toBe(false);
  });
});

describe('TabStopList', () => {
  it('sets a stop in position order, replacing the one at its place', () => {
    expect(TabStopList.set([right], left)).toEqual({ ok: true, stops: [left, right] });
    expect(TabStopList.set([left, right], { position: 72.01, align: 'center' })).toEqual({
      ok: true,
      stops: [left, { position: 72.01, align: 'center' }],
    });
  });

  it('refuses a stop past the most a paragraph holds, but changes one already there', () => {
    const full = Array.from({ length: TAB_STOPS_MAX }, (_, i) => ({
      position: i + 1,
      align: 'start' as const,
    }));
    expect(TabStopList.set(full, { position: 500, align: 'start' })).toEqual({
      ok: false,
      message: `A paragraph holds at most ${TAB_STOPS_MAX} tab stops.`,
    });
    expect(TabStopList.set(full, { position: 1, align: 'end' })).toMatchObject({ ok: true });
  });

  it('removes a stop by its position, and clears them all', () => {
    expect(TabStopList.remove([left, right], 36)).toEqual([right]);
    expect(TabStopList.remove([left, right], 50)).toEqual([left, right]);
    expect(TabStopList.clear()).toEqual([]);
  });
});

describe('tabStopWords', () => {
  it('names a stop by its position in the unit, its alignment and its leader', () => {
    expect(tabStopWords(right, 'in')).toBe('1 in, Right, dots leader');
    expect(tabStopWords({ position: 72, align: 'center' }, 'cm')).toBe('2.54 cm, Centre');
    expect(tabStopWords({ position: 36, align: 'decimal', leader: 'middle-dot' }, 'in')).toBe(
      '0.5 in, Decimal, middle dots leader',
    );
    expect(tabStopWords({ position: 36, align: 'start', leader: 'underscore' }, 'in')).toBe(
      '0.5 in, Left, underline leader',
    );
    expect(tabStopWords({ position: 36, align: 'start', leader: 'hyphen' }, 'in')).toBe(
      '0.5 in, Left, hyphens leader',
    );
  });
});

describe('setTabStops', () => {
  it('sets the list on every paragraph the selection touches, one equal to the style’s as none of its own', () => {
    let state = stateOf([p('a'), p('b', null, 'Title')], 1, 5);
    setTabStops(formatting, [right])(state, (tr) => {
      state = state.apply(tr);
    });
    const props = (i: number) =>
      (state.doc.child(i).attrs as { props: ParagraphProps | null }).props;
    expect(props(0)).toEqual({ tabStops: [right] });
    expect(props(1)).toEqual({ tabStops: [right] });
    setTabStops(formatting, styleStops)(state, (tr) => {
      state = state.apply(tr);
    });
    expect(props(1)).toBeNull();
  });
});
