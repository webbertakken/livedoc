// @vitest-environment jsdom
// docs/specs/034-text-documents/live-editing-and-storage.md "The layout": the editor's schema has a node or mark for
// every element and attribute of the live state, so binding the editor never drops what it cannot show.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOMParser } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { ySyncPlugin } from 'y-prosemirror';
import * as Y from 'yjs';
import {
  BODY_BLOCKS,
  EQUATION,
  EQUATION_ATTRIBUTES,
  FIELD,
  FIELD_ATTRIBUTES,
  FOOTNOTE,
  FOOTNOTE_ATTRIBUTES,
  KEPT_BLOCK,
  KEPT_BLOCK_ATTRIBUTES,
  KEPT_INLINE,
  KEPT_INLINE_ATTRIBUTES,
  PARAGRAPH_ATTRIBUTES,
  SUGGESTION_MARKS,
  PICTURE,
  PICTURE_ATTRIBUTES,
  readTextDocumentFile,
  RUN_MARKS,
  SECTION_BREAK,
  SECTION_BREAK_ATTRIBUTES,
  TABLE,
  TABLE_ATTRIBUTES,
  TABLE_CELL,
  TABLE_CELL_ATTRIBUTES,
  TABLE_HEADER,
  TABLE_PARTS,
  TABLE_ROW,
  TABLE_ROW_ATTRIBUTES,
  TextDocumentState,
  CONTENTS,
  CONTENTS_ATTRIBUTES,
} from '@livedoc/text-documents';
import { textDocumentSchema } from './text-document-schema';

const CORPUS = join(import.meta.dirname, '../../../../packages/text-documents/corpus');

describe('textDocumentSchema', () => {
  // text-and-paragraphs.md "Paragraph styles": a run draws in its text style, its own formatting over it.
  it('names a run’s text style on its span, outside the run’s own formatting', () => {
    const style = textDocumentSchema.marks.text_style!.create({ id: 'Emphasis' });
    expect(style.type.spec.toDOM!(style, true)).toEqual([
      'span',
      { 'data-text-style': 'Emphasis' },
      0,
    ]);
    const odd = textDocumentSchema.marks.text_style!.create({ id: 7 });
    expect(odd.type.spec.toDOM!(odd, true)).toEqual(['span', {}, 0]);
    // ProseMirror nests marks in the schema's order: the first is the outermost span.
    const order = Object.keys(textDocumentSchema.marks);
    expect(order.indexOf('text_style')).toBe(0);
  });

  it('has a node for every element of the layout, with every attribute', () => {
    const attributes: Record<string, readonly string[]> = {
      paragraph: PARAGRAPH_ATTRIBUTES,
      [SECTION_BREAK]: SECTION_BREAK_ATTRIBUTES,
      [KEPT_BLOCK]: KEPT_BLOCK_ATTRIBUTES,
      [KEPT_INLINE]: KEPT_INLINE_ATTRIBUTES,
      [FIELD]: FIELD_ATTRIBUTES,
      [FOOTNOTE]: FOOTNOTE_ATTRIBUTES,
      [PICTURE]: PICTURE_ATTRIBUTES,
      [EQUATION]: EQUATION_ATTRIBUTES,
      [TABLE]: TABLE_ATTRIBUTES,
      [TABLE_ROW]: TABLE_ROW_ATTRIBUTES,
      [TABLE_CELL]: TABLE_CELL_ATTRIBUTES,
      [TABLE_HEADER]: TABLE_CELL_ATTRIBUTES,
      [CONTENTS]: CONTENTS_ATTRIBUTES,
    };
    for (const name of [
      ...BODY_BLOCKS,
      ...TABLE_PARTS,
      KEPT_INLINE,
      FIELD,
      FOOTNOTE,
      PICTURE,
      EQUATION,
    ]) {
      const node = textDocumentSchema.nodes[name];
      expect(node, name).toBeDefined();
      expect(Object.keys(node!.spec.attrs ?? {}).sort()).toEqual([...attributes[name]!].sort());
    }
  });

  it('has a mark for every run attribute', () => {
    for (const mark of RUN_MARKS) expect(textDocumentSchema.marks[mark], mark).toBeDefined();
  });

  // review.md "How a suggestion is kept": the suggestion marks bind, never stretch, and draw in the author's colour.
  it('has a mark for every suggestion, never inclusive, drawn in its author’s colour', () => {
    for (const name of SUGGESTION_MARKS) {
      const type = textDocumentSchema.marks[name];
      expect(type, name).toBeDefined();
      expect(type!.spec.inclusive).toBe(false);
    }
    const mark = textDocumentSchema.marks.insertion!.create({
      id: 's1',
      at: 1,
      author: { key: 'k', name: 'Ada', colour: '#0284c7' },
    });
    const [tag, attrs] = mark.type.spec.toDOM!(mark, true) as [string, Record<string, string>];
    expect(tag).toBe('span');
    expect(attrs['data-suggestion']).toBe('s1');
    expect(attrs.style).toContain('text-decoration-line: underline');
    const odd = textDocumentSchema.marks.deletion!.create({
      id: 's2',
      at: 1,
      author: { colour: 'red;x' },
    });
    const [, plain] = odd.type.spec.toDOM!(odd, true) as [string, Record<string, string>];
    expect(plain.style).toBe('text-decoration-line: line-through');
  });

  // standard-mapping.md "Shown as it reads".
  it('shows kept content as it reads: hidden, a line break or a named placeholder', () => {
    const render = (name: string) => {
      const node = textDocumentSchema.nodes.kept_inline!.create({ name, xml: { xml: '', ns: {} } });
      const spec = node.type.spec.toDOM!(node) as unknown as [
        string,
        Record<string, string>,
        string?,
      ];
      return { tag: spec[0], text: spec[2] ?? '' };
    };
    expect(render('bookmarkStart')).toEqual({ tag: 'span', text: '' });
    expect(render('br')).toEqual({ tag: 'br', text: '' });
    expect(render('footnoteReference')).toEqual({
      tag: 'span',
      text: 'footnoteReference, kept from the file',
    });
  });

  // standard-mapping.md "Shown as it reads": a content control in a paragraph (a chip, a date picker) shows its text.
  it('shows a kept content control in a paragraph as its text, read only, and a kept block one as the placeholder', () => {
    const xml =
      '<w:sdt><w:sdtPr><w:date/></w:sdtPr><w:sdtContent><w:r><w:t>Nov 24</w:t></w:r></w:sdtContent></w:sdt>';
    const inline = textDocumentSchema.nodes.kept_inline!.create({
      name: 'sdt',
      xml: { xml, ns: { w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main' } },
    });
    expect(inline.type.spec.toDOM!(inline)).toEqual([
      'span',
      { contenteditable: 'false', 'data-kept': 'sdt', class: 'text-document-kept-text' },
      'Nov 24',
    ]);
    const block = textDocumentSchema.nodes.kept_block!.create({
      name: 'sdt',
      xml: { xml, ns: {} },
    });
    expect((block.type.spec.toDOM!(block) as unknown as string[])[2]).toBe(
      'sdt, kept from the file',
    );
  });

  // page-layout.md "Page numbers": a field is one character, drawn in its formatting with the text it last showed.
  it('draws a field as its text in its own formatting, read as that text', () => {
    const field = textDocumentSchema.nodes.field!.create({
      field: 'page-number',
      text: '12',
      props: { bold: true },
    });
    const spec = field.type.spec.toDOM!(field) as unknown as [
      string,
      Record<string, string>,
      string,
    ];
    expect(spec[0]).toBe('span');
    expect(spec[1]).toMatchObject({ contenteditable: 'false', 'data-field': 'page-number' });
    expect(spec[1].style).toContain('font-weight: 700');
    expect(spec[2]).toBe('12');
    const p = textDocumentSchema.nodes.paragraph!.create(null, [
      textDocumentSchema.text('Page '),
      field,
    ]);
    expect(p.textContent).toBe('Page 12');
    expect(field.isAtom && field.nodeSize).toBe(1);
  });

  // page-layout.md "Footnotes": a mark is one character, drawn in superscript in its own formatting, read as nothing.
  it('draws a footnote’s mark as one character in its own formatting', () => {
    const mark = textDocumentSchema.nodes.footnote!.create({
      story: 's1',
      props: { italic: true },
    });
    const spec = mark.type.spec.toDOM!(mark) as unknown as [string, Record<string, string>];
    expect(spec[0]).toBe('sup');
    expect(spec[1]).toMatchObject({
      class: 'text-document-footnote',
      contenteditable: 'false',
      'data-footnote': 's1',
    });
    expect(spec[1].style).toContain('font-style: italic');
    const p = textDocumentSchema.nodes.paragraph!.create(null, [
      textDocumentSchema.text('Claim'),
      mark,
    ]);
    expect(p.textContent).toBe('Claim');
    expect(mark.isAtom && mark.nodeSize).toBe(1);
  });

  // page-layout.md "Breaks": a Word page or column break marked for the layout.
  it('marks a kept Word page or column break for the layout', () => {
    const attrs = (xml: string) => {
      const node = textDocumentSchema.nodes.kept_inline!.create({
        name: 'br',
        xml: { xml, ns: {} },
      });
      return (node.type.spec.toDOM!(node) as unknown as [string, Record<string, string>])[1];
    };
    expect(attrs('<w:r><w:br w:type="page"/></w:r>')).toHaveProperty('data-page-break');
    expect(attrs('<w:r><w:br w:type="column"/></w:r>')).toHaveProperty('data-column-break');
    expect(attrs('<w:r><w:br/></w:r>')).not.toHaveProperty('data-column-break');
  });

  it.each([
    'libreoffice/features.odt',
    'libreoffice/rich.docx',
    'word/VariousPictures.docx',
    'word/bookmarks.docx',
    'libreoffice/features.docx',
  ])('binds the editor to %s without changing the state', async (file) => {
    const read = await readTextDocumentFile(new Uint8Array(readFileSync(join(CORPUS, file))));
    if (!read.ok) throw new Error(file);
    const doc = TextDocumentState.load([TextDocumentState.fromDocument(read.document)]);
    const before = Y.encodeStateVector(doc);
    const view = new EditorView(document.createElement('div'), {
      state: EditorState.create({
        schema: textDocumentSchema,
        plugins: [ySyncPlugin(TextDocumentState.body(doc))],
      }),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The binding renders the state; it must write nothing back.
    expect(Y.encodeStateVector(doc)).toEqual(before);
    // Typing makes the binding write the editor's document back: a character typed and taken away changes nothing.
    let at = -1;
    view.state.doc.descendants((node, pos) => {
      if (at < 0 && node.type.name === 'paragraph') at = pos + 1;
      return at < 0;
    });
    view.dispatch(view.state.tr.insertText('!', at));
    view.dispatch(view.state.tr.delete(at, at + 1));
    expect(TextDocumentState.document(doc, read.document.format).body).toEqual(read.document.body);
    view.destroy();
  });
});

// text-and-paragraphs.md "Paragraph styles": a paragraph names its style for the document's style sheet.
// text-and-paragraphs.md "Writing": typing the browser does is read back from the page, its tabs and line breaks kept.
describe('a paragraph read from the page', () => {
  it('keeps its spaces, tabs and line breaks as text', () => {
    const element = document.createElement('div');
    element.innerHTML = '<p>a  b\tc\nd</p>';
    expect(DOMParser.fromSchema(textDocumentSchema).parse(element).textContent).toBe('a  b\tc\nd');
  });
});

describe('a paragraph drawn in its style', () => {
  it('names its style, and none for Normal text', () => {
    const toDom = (style: string | null): unknown =>
      textDocumentSchema.nodes.paragraph!.spec.toDOM!(
        textDocumentSchema.nodes.paragraph!.create({ style }),
      );
    expect(toDom('Heading_20_1')).toEqual(['p', { 'data-style': 'Heading_20_1' }, 0]);
    expect(toDom(null)).toEqual(['p', 0]);
  });

  // text-and-paragraphs.md "Alignment and indents": its own paragraph formatting over its style's.
  it('draws its own paragraph formatting over its style, and nothing unsafe', () => {
    const toDom = (props: unknown): unknown =>
      textDocumentSchema.nodes.paragraph!.spec.toDOM!(
        textDocumentSchema.nodes.paragraph!.create({ style: 'Title', props }),
      );
    expect(toDom({ align: 'center', indentStart: 36, indentFirst: -18, spaceAfter: 6 })).toEqual([
      'p',
      {
        'data-style': 'Title',
        style:
          'text-align: center; --text-document-indent-start: 36pt; text-indent: -18pt; margin-bottom: 6pt;',
      },
      0,
    ]);
    expect(toDom({ align: 'centre;color:red', indentStart: 'x' })).toEqual([
      'p',
      { 'data-style': 'Title' },
      0,
    ]);
    expect(toDom({})).toEqual(['p', { 'data-style': 'Title' }, 0]);
  });

  // standard-mapping.md "The model": ODF's text formatting a paragraph gives all its characters, drawn on it; a note
  // made in LiveDoc is 10 pt so (page-layout.md "Footnotes").
  it('draws the text formatting it gives all its characters', () => {
    const p = textDocumentSchema.nodes.paragraph!.create({
      props: { align: 'end' },
      text: { size: 10 },
    });
    expect(textDocumentSchema.nodes.paragraph!.spec.toDOM!(p)).toEqual([
      'p',
      { style: 'text-align: end; font-size: 10pt;' },
      0,
    ]);
  });
});
