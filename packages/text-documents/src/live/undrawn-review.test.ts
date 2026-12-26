// docs/specs/034-text-documents/review.md "What a Viewer receives", "Undrawn content"; files-and-print.md "Make a copy":
// whoever has a document without its review finds no comment and no writer's name in it, in no content LiveDoc keeps and
// does not draw, in the copy's bytes as in the file written from it; the content itself is there still.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { parseXml, readOdfPackage, readOoxmlPackage } from '@livedoc/office-packages';
import { writeTestZip } from '@livedoc/office-packages/testing';
import { readTextDocumentFile, writeTextDocumentFile } from '../files';
import { TextDocumentState } from '../text-document-state';
import { ViewerCopy } from '../viewer/viewer-copy';
import { CopiedReview } from './copied-review';
import { BODY_FRAGMENT } from './live-root';
import { readLiveDocument } from './live-read';
import { writeLiveDocument } from './live-write';
import { UndrawnReview } from './undrawn-review';

const NAME = 'Ada Secretname';
const WORDS = 'Confidential remark';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const WPS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const BY = `w:id="9" w:author="${NAME}" w:date="2025-01-01T10:00:00Z"`;

const p = (inner: string) => `<w:p>${inner}</w:p>`;
const t = (text: string) => `<w:r><w:t>${text}</w:t></w:r>`;

type Part = { name: string; type: string; relationship: string; data: string };
const docx = (body: string, parts: Part[] = []) =>
  writeTestZip([
    {
      name: '[Content_Types].xml',
      data: `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/>${parts.map((x) => `<Override PartName="/word/${x.name}" ContentType="${x.type}"/>`).join('')}</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      name: 'word/document.xml',
      data: `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${p(t('Before.'))}${body}${p(t('After.'))}<w:sectPr/></w:body></w:document>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: `<Relationships xmlns="${PKG}/relationships">${parts.map((x, i) => `<Relationship Id="r${i}" Type="${x.relationship}" Target="${x.name}"/>`).join('')}</Relationships>`,
    },
    ...parts.map((x) => ({ name: `word/${x.name}`, data: x.data })),
  ]);
const box = (inner: string) =>
  p(
    `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="9" cy="9"/><wp:docPr id="7" name="Box"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="${WPS}"><wps:wsp xmlns:wps="${WPS}"><wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
  );
const table = (of: { table?: string; row?: string; cell?: string }) =>
  `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/>${of.table ?? ''}</w:tblPr><w:tblGrid><w:gridCol w:w="5000"/></w:tblGrid><w:tr>${of.row ?? ''}<w:tc><w:tcPr><w:tcW w:w="5000" w:type="dxa"/>${of.cell ?? ''}</w:tcPr>${p(t('Kept words'))}</w:tc></w:tr></w:tbl>`;

const ODF = 'urn:oasis:names:tc:opendocument:xmlns';
const odt = (body: string) =>
  writeTestZip([
    { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text' },
    {
      name: 'content.xml',
      data: `<office:document-content xmlns:office="${ODF}:office:1.0" xmlns:text="${ODF}:text:1.0" xmlns:draw="${ODF}:drawing:1.0" xmlns:svg="${ODF}:svg-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3"><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
    },
    {
      name: 'META-INF/manifest.xml',
      data: `<manifest:manifest xmlns:manifest="${ODF}:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
    },
  ]);
const annotation = `<office:annotation office:name="n1"><dc:creator>${NAME}</dc:creator><text:p>${WORDS}</text:p></office:annotation>`;

/** Each case: a file, and words of its undrawn content that stay. */
const CASES: [string, 'docx' | 'odt', Uint8Array, string][] = [
  [
    'the list of those who commented',
    'docx',
    docx(p(t('Kept words')), [
      {
        name: 'people.xml',
        type: `${TYPE}.people+xml`,
        relationship: 'http://schemas.microsoft.com/office/2011/relationships/people',
        data: `<w15:people xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w15:person w15:author="${NAME}"/></w15:people>`,
      },
    ]),
    'Kept words',
  ],
  [
    'a tracked change in a text box',
    'docx',
    docx(box(p(`<w:ins ${BY}>${t('Kept words')}</w:ins>`))),
    'Kept words',
  ],
  [
    'a comment in a text box',
    'docx',
    docx(
      box(
        p(
          `<w:commentRangeStart w:id="0"/><w:ins ${BY}>${t('Kept words')}</w:ins><w:r><w:commentReference w:id="0"/></w:r>`,
        ),
      ),
      [
        {
          name: 'comments.xml',
          type: `${TYPE}.comments+xml`,
          relationship: `${R}/comments`,
          data: `<w:comments xmlns:w="${W}"><w:comment w:id="0" w:author="${NAME}">${p(t(WORDS))}</w:comment></w:comments>`,
        },
      ],
    ),
    'Kept words',
  ],
  [
    'a tracked change in an endnote',
    'docx',
    docx(p('<w:r><w:endnoteReference w:id="2"/></w:r>'), [
      {
        name: 'endnotes.xml',
        type: `${TYPE}.endnotes+xml`,
        relationship: `${R}/endnotes`,
        data: `<w:endnotes xmlns:w="${W}"><w:endnote w:id="2">${p(`<w:ins ${BY}>${t('Kept words')}</w:ins>`)}</w:endnote></w:endnotes>`,
      },
    ]),
    'Kept words',
  ],
  [
    'a tracked change of a table',
    'docx',
    docx(table({ table: `<w:tblPrChange ${BY}><w:tblPr/></w:tblPrChange>` })),
    'tblPrChange',
  ],
  [
    'a tracked change of a row',
    'docx',
    docx(
      table({
        row: `<w:trPr><w:trHeight w:val="400"/><w:trPrChange ${BY}><w:trPr/></w:trPrChange></w:trPr>`,
      }),
    ),
    'trPrChange',
  ],
  [
    'a tracked change of a cell',
    'docx',
    docx(table({ cell: `<w:tcPrChange ${BY}><w:tcPr/></w:tcPrChange>` })),
    'tcPrChange',
  ],
  [
    'a tracked move',
    'docx',
    docx(
      p(
        `<w:moveFromRangeStart w:id="3" w:name="m" w:author="${NAME}"/><w:moveFrom ${BY}><w:r><w:delText>Kept words</w:delText></w:r></w:moveFrom><w:moveFromRangeEnd w:id="3"/>`,
      ),
    ),
    'Kept words',
  ],
  [
    "a tracked change of a page's settings",
    'docx',
    docx(
      p(
        `<w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:sectPrChange ${BY}><w:sectPr/></w:sectPrChange></w:sectPr></w:pPr>`,
      ),
    ),
    'sectPrChange',
  ],
  [
    'another file put in whole',
    'docx',
    docx(`<w:altChunk r:id="r0"/>${p(t('Kept words'))}`, [
      {
        name: 'chunk.htm',
        type: 'text/html',
        relationship: `${R}/aFChunk`,
        data: `<p title="${NAME}">${WORDS}</p>`,
      },
    ]),
    'Kept words',
  ],
  [
    'a comment in a text box (.odt)',
    'odt',
    odt(
      `<text:p>x<draw:frame draw:name="F" svg:width="8cm"><draw:text-box><text:p>Kept words${annotation}</text:p></draw:text-box></draw:frame></text:p>`,
    ),
    'Kept words',
  ],
  [
    'a comment in an endnote (.odt)',
    'odt',
    odt(
      `<text:p>x<text:note text:note-class="endnote" text:id="e1"><text:note-citation>i</text:note-citation><text:note-body><text:p>Kept words${annotation}</text:p></text:note-body></text:note></text:p>`,
    ),
    'Kept words',
  ],
];

/** Every part of a written file, as text. */
async function partsOf(file: Uint8Array, type: 'docx' | 'odt'): Promise<Map<string, string>> {
  const bytes = new Uint8Array(file);
  const read = type === 'docx' ? await readOoxmlPackage(bytes) : await readOdfPackage(bytes);
  if (!read.ok) throw new Error(read.rejection);
  const parts = 'parts' in read.package ? read.package.parts : read.package.entries;
  return new Map([...parts].map(([name, data]) => [name, new TextDecoder().decode(data)]));
}

const WITHOUT: [string, (state: Uint8Array) => Uint8Array][] = [
  ["a Viewer's copy", (state) => ViewerCopy.redacted([state])],
  [
    'a copy made without comments and suggestions',
    (state) => CopiedReview.applied(state, { comments: false, resolved: false }),
  ],
];

describe.each(WITHOUT)('%s', (_name, without) => {
  it.each(CASES)('holds no name and no comment of %s', async (_case, type, file, stays) => {
    const read = await readTextDocumentFile(file);
    if (!read.ok) throw new Error(read.rejection);
    const doc = TextDocumentState.load();
    writeLiveDocument(doc, read.document);
    const state = Y.encodeStateAsUpdate(doc);
    expect(Buffer.from(state).includes('Secretname')).toBe(true);

    const copy = without(state);

    for (const secret of [NAME, 'Secretname', WORDS])
      expect(Buffer.from(copy).includes(secret)).toBe(false);
    const theirs = readLiveDocument(TextDocumentState.loadStanding([copy]), read.document.format);
    const parts = await partsOf(writeTextDocumentFile(theirs, type).bytes, type);
    const written = [...parts.values()].join('\n');
    for (const secret of [NAME, WORDS, 'altChunk']) expect(written).not.toContain(secret);
    expect(written).toContain(stays);
    for (const [name, xml] of parts)
      if (/\.(?:xml|rels)$/.test(name))
        expect({ name, ok: parseXml(xml).ok }).toEqual({ name, ok: true });
  });

  it('holds none of a story no section and no mark names any more', () => {
    const doc = TextDocumentState.load();
    const kept = new Y.XmlElement('kept_block');
    kept.setAttribute('xml', {
      xml: `<w:ins w:author="${NAME}"/>`,
      ns: { w: W },
    } as never);
    doc.getXmlFragment('story:gone').insert(0, [kept]);
    const copy = without(Y.encodeStateAsUpdate(doc));
    expect(Buffer.from(copy).includes('Secretname')).toBe(false);
  });

  it("holds none in a text's kept formatting, a paragraph's, a style's or a suggestion's before", () => {
    const kept = {
      xml: { xml: `<w:rPr><w:rPrChange ${BY}/></w:rPr>`, ns: { w: W } },
      read: '{}',
      residue: [{ xml: `<w:rPrChange ${BY}/>`, ns: { w: W } }],
    };
    const doc = TextDocumentState.load();
    const paragraph = new Y.XmlElement('paragraph');
    const text = new Y.XmlText();
    paragraph.setAttribute('kept', kept as never);
    paragraph.insert(0, [text]);
    doc.getXmlFragment(BODY_FRAGMENT).insert(0, [paragraph]);
    text.insert(0, 'Plain and ');
    text.insert(10, 'kept', { kept });
    text.insert(14, ' and plain again');
    doc.getMap('styles').set('s', { order: 0, style: { id: 's', kept } });
    const change = { id: 'c', at: 1, author: { key: 'k', name: 'B' }, before: { props: { kept } } };
    paragraph.setAttribute('formatChange', change as never);
    const copy = without(Y.encodeStateAsUpdate(doc));
    expect(Buffer.from(copy).includes('Secretname')).toBe(false);
    expect(Buffer.from(copy).includes('rPrChange')).toBe(true);
  });
});

describe('UndrawnReview.without', () => {
  const kept = (xml: string) => ({ xml, ns: { w: W, text: `${ODF}:text:1.0` } });

  it('hands back the very value when it holds no review', () => {
    const value = {
      a: [kept('<w:b/>'), new Uint8Array([1])],
      b: { c: kept('<w:p w:rsidR="1"><!-- an author --></w:p>') },
      d: null,
    };
    expect(UndrawnReview.without(value)).toBe(value);
  });

  it('takes a comment out of a list whole, and empties one that stands alone', () => {
    const comment = kept('<w:commentReference w:id="1"/>');
    const rest = kept('<w:b/>');
    expect(UndrawnReview.without({ residue: [comment, rest] })).toEqual({ residue: [rest] });
    expect(UndrawnReview.without({ xml: comment })).toEqual({ xml: { xml: '', ns: {} } });
  });

  it('reads a start tag kept alone, and leaves out what it cannot read', () => {
    const region = kept('<text:section text:name="Comments by a person">');
    expect(UndrawnReview.without({ region })).toEqual({ region });
    expect(UndrawnReview.without(kept(`<w:ins w:author="${NAME}">`)).xml).toBe(
      '<w:ins w:author="Someone">',
    );
    expect(
      UndrawnReview.without([kept(`<w:ins w:author="${NAME}"`), kept(`<w:p><w:b>author ${NAME}`)]),
    ).toEqual([]);
  });
});
