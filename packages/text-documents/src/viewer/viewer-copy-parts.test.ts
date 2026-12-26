// docs/specs/034-text-documents/review.md "What a Viewer receives", "Undrawn content"; live-editing-and-storage.md "A
// Viewer's copy": what a file brought that LiveDoc does not draw is in a Viewer's copy whole, but for the comments and
// the names in it, and his copy weighs what the document weighs.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { writeTestZip } from '@livedoc/office-packages/testing';
import { readTextDocumentFile, writeTextDocumentFile } from '../files';
import { MEDIA_MAP, PICTURE, SOURCE_MAP } from '../live/live-names';
import { readLiveDocument } from '../live/live-read';
import { readSource, syncSource, writeSource, type Source } from '../live/live-source';
import { writeLiveDocument } from '../live/live-write';
import type { KeptEntry, OoxmlSource } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
import { ViewerCopy } from './viewer-copy';

const corpus = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../corpus/${name}`, import.meta.url)));

/** A file opened: its document, and its live state as the room stores it. */
async function opened(file: Uint8Array) {
  const read = await readTextDocumentFile(file);
  if (!read.ok) throw new Error(`not read: ${read.rejection}`);
  const doc = TextDocumentState.load();
  writeLiveDocument(doc, read.document);
  return { document: read.document, state: Y.encodeStateAsUpdate(doc) };
}

const reading = (state: Uint8Array, format: 'odf' | 'ooxml') =>
  readLiveDocument(TextDocumentState.loadStanding([state]), format);

const partsOf = (source: Source | undefined): readonly KeptEntry[] =>
  source?.format === 'odf' ? source.entries : (source?.parts ?? []);

/** A document that holds this source and nothing else, and a Viewer's copy of it read back. */
const sourceState = (source: Source) => {
  const doc = TextDocumentState.load();
  writeSource(doc.getMap(SOURCE_MAP), source);
  return Y.encodeStateAsUpdate(doc);
};
const sourceOf = (state: Uint8Array) =>
  readSource(TextDocumentState.loadStanding([state]).getMap(SOURCE_MAP));
const theirs = (source: Source) => sourceOf(ViewerCopy.redacted([sourceState(source)]));

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W15 = 'http://schemas.microsoft.com/office/word/2012/wordml';
const TYPE = 'application/vnd.openxmlformats-officedocument';
const NAME = 'Ada Secretname';
const WORDS = 'Confidential remark';
const utf8 = (text: string) => new TextEncoder().encode(text);
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

const ooxml = (
  parts: KeptEntry[],
  relationships: [string, string][] = [],
  mainPart = 'word/document.xml',
): OoxmlSource => ({
  format: 'ooxml',
  mainPart,
  mainContentType: `${TYPE}.wordprocessingml.document.main+xml`,
  documentNamespaces: {},
  ignorable: [],
  stylesNamespaces: {},
  styles: [],
  numberingNamespaces: {},
  numbering: [],
  parts,
  relationships: new Map([
    [
      mainPart,
      relationships.map(([type, target], i) => ({ id: `rId${i}`, type: `${REL}/${type}`, target })),
    ],
  ]),
  defaults: new Map(),
});
const odf = (entries: KeptEntry[]): Source => ({
  format: 'odf',
  namespaces: {},
  fontFaces: [],
  styles: [],
  automaticStyles: [],
  pageStyles: [],
  masterStyles: [],
  entries,
  own: { parts: entries.map(({ name }) => name) },
});
const part = (name: string, mediaType: string, data: Uint8Array | string): KeptEntry => ({
  name,
  mediaType,
  data: typeof data === 'string' ? utf8(data) : data,
});
const onePart = (source: Source) => partsOf(theirs(source))[0];

describe("a Viewer's copy of an opened file", () => {
  it.each([
    'word/SampleDoc.docx',
    'word/VariousPictures.docx',
    'google/features-gdocs.docx',
    'libreoffice/rich.docx',
    'libreoffice/rich.odt',
    // Fourteen fonts, 4.4 MB of them.
    'google/features-gdocs.odt',
  ])('holds every part of %s byte for byte, and weighs what the document weighs', async (name) => {
    const { document, state } = await opened(corpus(name));
    const copy = ViewerCopy.redacted([state]);
    const parts = partsOf(reading(copy, document.format).source);
    expect(parts.map((p) => p.name)).toEqual(partsOf(document.source).map((p) => p.name));
    for (const [i, kept] of partsOf(document.source).entries())
      expect({ name: kept.name, same: Buffer.compare(parts[i]!.data, kept.data) }).toEqual({
        name: kept.name,
        same: 0,
      });
    expect(copy.byteLength).toBeLessThan(state.byteLength * 1.1);
  });

  it('writes the file an Editor gets, where nobody commented or suggested', async () => {
    const { state } = await opened(corpus('word/SampleDoc.docx'));
    const file = (of: Uint8Array) => writeTextDocumentFile(reading(of, 'ooxml'), 'docx').bytes;
    expect(Buffer.compare(file(ViewerCopy.redacted([state])), file(state))).toBe(0);
  });

  it('holds a picture that has not gone to the gallery yet', () => {
    const doc = TextDocumentState.load();
    const picture = { mediaType: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]), part: 'p' };
    doc.getMap(MEDIA_MAP).set('p1', picture);
    const paragraph = new Y.XmlElement('paragraph');
    const placed = new Y.XmlElement(PICTURE);
    placed.setAttribute('media', 'p1');
    paragraph.insert(0, [placed]);
    TextDocumentState.body(doc).insert(0, [paragraph]);
    const copy = ViewerCopy.redacted([Y.encodeStateAsUpdate(doc)]);
    expect(TextDocumentState.loadStanding([copy]).getMap(MEDIA_MAP).get('p1')).toEqual(picture);
  });

  it('takes a kept copy up again without writing its parts anew, and mends one that lost them', () => {
    const state = sourceState(ooxml([part('word/a.bin', 'x/y', new Uint8Array([1, 2, 3]))]));
    const made = ViewerCopy.build([state]);
    const kept = made.state();
    expect(ViewerCopy.restore([state], [kept], made.client).caughtUp).toBeNull();
    // As copies were kept before: each byte a key and a value.
    made.doc.getMap(SOURCE_MAP).set('bytes:0', { 0: 1, 1: 2, 2: 3 });
    const { copy, caughtUp } = ViewerCopy.restore([state], [made.state()], made.client);
    expect(caughtUp).not.toBeNull();
    expect(partsOf(sourceOf(copy.state()))[0]!.data).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('follows a source that is put in place of another, or taken away', () => {
    const doc = TextDocumentState.load();
    const updates: Uint8Array[] = [Y.encodeStateAsUpdate(doc)];
    const copy = ViewerCopy.build(updates);
    doc.on('update', (update: Uint8Array) => copy.apply(update));
    const map = doc.getMap<unknown>(SOURCE_MAP);
    doc.transact(() => writeSource(map, ooxml([part('word/a.bin', 'x/y', 'first')])));
    expect(text(partsOf(sourceOf(copy.state()))[0]!.data)).toBe('first');
    doc.transact(() => syncSource(map, ooxml([part('word/b.bin', 'x/y', 'next')])));
    expect(partsOf(sourceOf(copy.state())).map((p) => p.name)).toEqual(['word/b.bin']);
    doc.transact(() => writeSource(map, undefined));
    expect(sourceOf(copy.state())).toBeUndefined();
  });
});

describe("the parts of a Viewer's copy", () => {
  const person = `<w15:people xmlns:w15="${W15}"><w15:person w15:author="${NAME}"/></w15:people>`;

  it('leave out the list of those who commented and every part of comments, with what names them', () => {
    const source = theirs(
      ooxml(
        [
          part('word/people.xml', `${TYPE}.wordprocessingml.people+xml`, person),
          part('word/commentsIds.xml', `${TYPE}.wordprocessingml.commentsIds+xml`, '<x/>'),
          part('word/own.xml', 'application/xml', person),
          part('word/theme/theme1.xml', `${TYPE}.theme+xml`, '<a/>'),
        ],
        [
          ['people', 'people.xml'],
          ['commentsIds', 'commentsIds.xml'],
          ['comments', '/word/own.xml'],
          ['theme', 'theme/theme1.xml'],
        ],
      ),
    ) as OoxmlSource;
    expect(source.parts.map((p) => p.name)).toEqual(['word/theme/theme1.xml']);
    expect(source.relationships.get('word/document.xml')!.map((r) => r.target)).toEqual([
      'theme/theme1.xml',
    ]);
  });

  it('keep an endnote and its tracked change, without its comment, writer and date', () => {
    const endnotes = (inner: string) =>
      `<?xml version="1.0"?>\r\n<w:endnotes xmlns:w="${W}"><w:endnote w:id="2"><w:p>${inner}</w:p></w:endnote></w:endnotes>`;
    const said = onePart(
      ooxml([
        part(
          'word/endnotes.xml',
          `${TYPE}.wordprocessingml.endnotes+xml`,
          endnotes(
            `<w:commentRangeStart w:id="1"/><w:ins w:id="9" w:author="${NAME}" w:date="2025-01-01T10:00:00Z"><w:r><w:t>note</w:t></w:r></w:ins><w:r><w:commentReference w:id="1"/></w:r>`,
          ),
        ),
      ]),
    );
    expect(text(said?.data)).toBe(
      endnotes('<w:ins w:id="9" w:author="Someone"><w:r><w:t>note</w:t></w:r></w:ins><w:r></w:r>'),
    );
  });

  it('keep an object of an OpenDocument file without its comments, writers and what they said', () => {
    const ns =
      'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:t="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/"';
    const said = onePart(
      odf([
        part(
          'Object 1/content.xml',
          'text/xml',
          `<t:p ${ns}><office:annotation><dc:creator>${NAME}</dc:creator><t:p>${WORDS}</t:p></office:annotation>Words<office:annotation-end/><t:insertion><office:change-info><dc:creator>${NAME}</dc:creator><dc:date>2025-01-01T10:00:00</dc:date><t:p>${WORDS}</t:p></office:change-info></t:insertion></t:p>`,
        ),
      ]),
    );
    expect(text(said?.data)).toBe(
      `<t:p ${ns}>Words<t:insertion><office:change-info><dc:creator>Someone</dc:creator><dc:date>1970-01-01T00:00:00</dc:date></office:change-info></t:insertion></t:p>`,
    );
  });

  it('leave out the versions LibreOffice saved in the file', () => {
    const source = theirs(
      odf([
        part('VersionList.xml', '', `<v by="${NAME}"/>`),
        part('Versions/Version1', '', 'PK'),
        part('Pictures/1.png', 'image/png', 'png'),
      ]),
    );
    expect(partsOf(source).map((p) => p.name)).toEqual(['Pictures/1.png']);
  });

  it('read a part in UTF-16, and leave out one that may hold a review and cannot be read', () => {
    const xml = `<?xml version="1.0" encoding="UTF-16"?><w:p xmlns:w="${W}"><w:ins w:author="${NAME}"/></w:p>`;
    const utf16 = new Uint8Array(
      new Uint16Array([...`\uFEFF${xml}`].map((c) => c.charCodeAt(0))).buffer,
    );
    expect(text(onePart(ooxml([part('word/x.xml', 'application/xml', utf16)]))?.data)).toBe(
      `<?xml version="1.0" encoding="UTF-8"?><w:p xmlns:w="${W}"><w:ins w:author="Someone"/></w:p>`,
    );
    const torn = part('word/x.xml', 'application/xml', `<w:p><w:ins w:author="${NAME}">`);
    expect(partsOf(theirs(ooxml([torn])))).toEqual([]);
    const latin = part(
      'word/x.xml',
      'application/xml',
      new Uint8Array([...utf8(`<p author="${NAME}`), 0xe9, ...utf8('"/>')]),
    );
    expect(partsOf(theirs(ooxml([latin])))).toEqual([]);
    const noise = part('word/x.xml', 'application/xml', new Uint8Array([0xff, 1, 0xe9, 7]));
    expect(partsOf(theirs(ooxml([noise])))).toEqual([noise]);
  });

  it('hand on a workbook whole, and empty one with comments or a Word file nobody here reads', () => {
    const file = (...names: string[]) => writeTestZip(names.map((name) => ({ name, data: 'x' })));
    const embedded = (data: Uint8Array) =>
      onePart(ooxml([part('word/embeddings/a.xlsx', `${TYPE}.spreadsheetml.sheet`, data)]))?.data;
    const workbook = file('xl/workbook.xml', 'xl/worksheets/sheet1.xml');
    expect(embedded(workbook)).toEqual(new Uint8Array(workbook));
    for (const data of [
      file('xl/workbook.xml', 'xl/comments1.xml'),
      file('xl/workbook.xml', 'xl/persons/person.xml'),
      file('word/document.xml'),
      file('content.xml'),
      utf8('PK\u0003\u0004torn'),
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]),
    ])
      expect(embedded(data)).toEqual(new Uint8Array());
  });
});
