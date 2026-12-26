import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readTextDocumentFile } from '../files';
import { TextDocumentState } from '../text-document-state';
import { LiveShape } from './live-shape';
import { liveWritings } from './live-stories';

const CORPUS = join(import.meta.dirname, '..', '..', 'corpus');
const files = ['libreoffice', 'word', 'google'].flatMap((maker) =>
  readdirSync(join(CORPUS, maker))
    .filter((name) => /\.(odt|fodt|docx)$/.test(name) && !name.startsWith('encrypted'))
    .map((name) => join(maker, name)),
);

const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
const mark = { id: 'ada-1', at: 1, author: ADA };

/** What is off the list in a body holding the paragraph `change` writes. */
function faultsOf(change: (paragraph: Y.XmlElement, text: Y.XmlText, body: Y.XmlFragment) => void) {
  const body = new Y.Doc().getXmlFragment('body');
  const paragraph = new Y.XmlElement('paragraph');
  const text = new Y.XmlText();
  paragraph.insert(0, [text]);
  body.insert(0, [paragraph]);
  text.insert(0, 'Some words');
  change(paragraph, text, body);
  return LiveShape.faults(body);
}
const attribute = (name: string, value: unknown) => (paragraph: Y.XmlElement) =>
  paragraph.setAttribute(name, value as string);

describe('LiveShape.faults', () => {
  it.each(files)('has every element, attribute and mark that %s comes in as', async (name) => {
    const read = await readTextDocumentFile(new Uint8Array(readFileSync(join(CORPUS, name))));
    if (!read.ok) throw new Error(read.rejection);
    const doc = TextDocumentState.load([TextDocumentState.fromDocument(read.document)]);
    expect(liveWritings(doc).flatMap(({ fragment }) => LiveShape.faults(fragment))).toEqual([]);
  });

  it('knows the marks a suggestion leaves', () => {
    expect(
      faultsOf((paragraph, text) => {
        text.format(0, 4, { insertion: mark, bold: { value: true } });
        text.format(5, 2, {
          format_change: { ...mark, before: { bold: null, link: { href: 'a' } } },
        });
        const before = { style: 'Normal', props: { align: 'end' }, list: null };
        paragraph.setAttribute('formatChange', { ...mark, before } as unknown as string);
      }),
    ).toEqual([]);
  });

  it.each([
    ['an attribute the element has not', attribute('colour', 'red')],
    ['a value of another shape', attribute('props', { align: 'sideways' })],
    ['a field the model has not', attribute('props', { colour: 'red' })],
    ['a mark that is no mark', attribute('insertion', { id: 'a' })],
    ['a value that is a shared type', attribute('props', new Y.Map())],
    [
      'a paragraph’s mark that leaves out what stood before it',
      attribute('formatChange', { ...mark, before: {} }),
    ],
    [
      'a paragraph’s mark that names what Reject does not put back',
      attribute('formatChange', {
        ...mark,
        before: { style: null, props: null, list: null, text: null },
      }),
    ],
  ])('names %s', (_name, change) => {
    expect(faultsOf(change)).toHaveLength(1);
  });

  it.each([
    ['a mark the writing has not', { sparkle: { value: true } }],
    ['a text property of another shape', { bold: true }],
    ['a format mark without what stood before it', { format_change: mark }],
    [
      'a suggestion named as what stood before',
      { format_change: { ...mark, before: { insertion: mark } } },
    ],
  ])('names %s on a run', (_name, attributes) => {
    expect(faultsOf((_paragraph, text) => text.format(0, 4, attributes))).toHaveLength(1);
  });

  it.each([
    ['a section break in a paragraph', 'section_break', { start: 'next-page', setup: undefined }],
    ['an element it has not', 'marquee', {}],
  ])('names %s', (_name, element, attributes) => {
    const faults = faultsOf((paragraph) => {
      const child = new Y.XmlElement(element);
      for (const [name, value] of Object.entries(attributes))
        if (value !== undefined) child.setAttribute(name, value);
      paragraph.insert(1, [child]);
    });
    expect(faults[0]).toBe(`${element} in paragraph`);
  });

  it('names an object in the text, a hook in the body and a text outside a paragraph', () => {
    expect(faultsOf((_paragraph, text) => text.insertEmbed(0, { image: 'x' }))).toHaveLength(1);
    expect(faultsOf((_p, _t, body) => body.insert(1, [new Y.XmlHook('x')] as never))).toEqual([
      '#unreadable in #root',
    ]);
    expect(faultsOf((_p, _t, body) => body.insert(1, [new Y.XmlText('x')]))).toEqual([
      '#text in #root',
    ]);
  });

  it('names a table with no row, a cell with nothing in it and a break without its setup', () => {
    expect(faultsOf((_p, _t, body) => body.insert(1, [new Y.XmlElement('table')]))).toEqual([
      'table: empty',
    ]);
    expect(
      faultsOf((_p, _t, body) => {
        const [table, row] = [new Y.XmlElement('table'), new Y.XmlElement('table_row')];
        row.insert(0, [new Y.XmlElement('table_cell')]);
        table.insert(0, [row]);
        body.insert(1, [table]);
      }),
    ).toEqual(['table_cell: empty']);
    expect(faultsOf((_p, _t, body) => body.insert(1, [new Y.XmlElement('section_break')]))).toEqual(
      ['section_break.start: missing', 'section_break.setup: missing'],
    );
  });
});
