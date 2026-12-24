import { describe, expect, it } from 'vitest';
import { fuzzMarkup } from './markup-fuzz';
import { markup } from './markup-tag';
import { xmlEscape } from './xml';

type Line = { width?: number; label: string; ends: { x: number }[] };
const LINE: Line = { label: 'Hi', ends: [{ x: 1 }] };

describe('fuzzMarkup', () => {
  it('names a field written raw into an attribute, one the input lacks included', () => {
    const draw = (line: Line) => `<line x="${line.ends[0]!.x}" stroke-width="${line.width ?? 1}"/>`;

    expect(fuzzMarkup(LINE, draw).raw).toEqual(['ends.0.x', 'width']);
  });

  it('tells the quote that ends an attribute from the other', () => {
    const quoted = (escape: string) => (line: Line) =>
      `<text title='${line.label.replace(/[<>]/g, '').replaceAll(escape, '')}'/>`;

    expect(fuzzMarkup(LINE, quoted('"')).raw).toEqual(['label']);
    expect(fuzzMarkup(LINE, quoted("'")).raw).toEqual([]);
  });

  it('names a field written raw between tags', () => {
    expect(fuzzMarkup(LINE, (line) => `<text>${line.label}</text>`).raw).toEqual(['label']);
  });

  it('passes a field written escaped, and a quote between tags', () => {
    const draw = (line: Line) =>
      markup`<line stroke-width="${line.width ?? 1}"/><text>${xmlEscape(line.label)}</text>` +
      `<text>${line.label.replaceAll('<', '&lt;')}</text>`;
    const { raw, renders } = fuzzMarkup(LINE, draw);

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(0);
  });

  it('leaves out the fields it is told to skip', () => {
    expect(fuzzMarkup(LINE, (line) => `<text>${line.label}</text>`, ['label']).raw).toEqual([]);
  });
});
