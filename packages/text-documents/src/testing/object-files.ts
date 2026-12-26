// Files that hold objects LiveDoc keeps and does not draw, each with the parts it names: test-only, made-up words
// (docs/specs/034-text-documents/standard-mapping.md "Kept content").
import { docx, odt, type Entry } from './packages';

export const MARK = 'MADE-UP-MARKER';
export const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const MS = 'http://schemas.microsoft.com/office';
export const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

export const rel = (id: string, type: string, target: string, external = false) =>
  `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${R}/${type}`}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`;
export const rels = (...list: string[]) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join('')}</Relationships>`;
export const run = (inner: string) => `<w:r>${inner}</w:r>`;
export const p = (inner: string) => `<w:p>${inner}</w:p>`;
export const text = (t: string) => p(run(`<w:t>${t}</w:t>`));
const drawing = (inner: string) =>
  run(
    `<w:drawing><wp:inline xmlns:wp="urn:wp"><a:graphic xmlns:a="urn:a"><a:graphicData uri="u">${inner}</a:graphicData></a:graphic></wp:inline></w:drawing>`,
  );
export const CHART = drawing('<c:chart xmlns:c="urn:c" r:id="rId5"/>');
export const around = (block: string) => text('First.') + block + text('Last.');
export const part = (name: string, data = `<x>${MARK}</x>`): Entry => ({ name, data });

export const CHART_PARTS: Entry[] = [
  part('word/charts/chart1.xml'),
  part(
    'word/charts/_rels/chart1.xml.rels',
    rels(
      rel('rId1', 'package', '../embeddings/Sheet1.xlsx'),
      rel('rId2', `${MS}/2011/relationships/chartStyle`, 'style1.xml'),
    ),
  ),
  part('word/charts/style1.xml'),
  part('word/embeddings/Sheet1.xlsx', MARK),
];
export const chartFile = () =>
  docx(around(p(CHART)), { rels: rel('rId5', 'chart', 'charts/chart1.xml'), entries: CHART_PARTS });

const SMART_ART_RELS =
  rel('rId5', 'diagramData', 'diagrams/data1.xml') +
  rel('rId6', 'diagramLayout', 'diagrams/layout1.xml') +
  rel('rId9', `${MS}/2007/relationships/diagramDrawing`, 'diagrams/drawing1.xml');
const smartArt = (data: string) =>
  docx(around(p(drawing('<dgm:relIds xmlns:dgm="urn:d" r:dm="rId5" r:lo="rId6"/>'))), {
    rels: SMART_ART_RELS,
    entries: [
      part('word/diagrams/data1.xml', data),
      part('word/diagrams/layout1.xml'),
      part('word/diagrams/drawing1.xml'),
    ],
  });

const endnote = (id: number, words: string) => `<w:endnote w:id="${id}">${text(words)}</w:endnote>`;
export const ENDNOTES = `<?xml version="1.0"?><w:endnotes ${W}><w:endnote w:type="separator" w:id="-1"><w:p/></w:endnote>${endnote(2, MARK)}${endnote(3, 'Stays.')}</w:endnotes>`;
export const control = (store: string, words = MARK) =>
  p(
    `<w:sdt><w:sdtPr><w:dataBinding w:xpath="/d" w:storeItemID="${store}"/></w:sdtPr><w:sdtContent>${run(`<w:t>${words}</w:t>`)}</w:sdtContent></w:sdt>`,
  );
export const customItem = (n: number, store: string, words = MARK): Entry[] => [
  part(`customXml/item${n}.xml`, `<d>${words}</d>`),
  part(
    `customXml/_rels/item${n}.xml.rels`,
    rels(rel('rId1', 'customXmlProps', `itemProps${n}.xml`)),
  ),
  part(`customXml/itemProps${n}.xml`, `<ds:datastoreItem ds:itemID="${store}" xmlns:ds="urn:ds"/>`),
];
export const building = (name: string, words: string) =>
  `<w:docPart><w:docPartPr><w:name w:val="${name}"/></w:docPartPr><w:docPartBody>${text(words)}</w:docPartBody></w:docPart>`;

export const op = (inner: string) => `<text:p>${inner}</text:p>`;
const frame = (inner: string) => op(`<draw:frame draw:name="F">${inner}</draw:frame>`);
const href = (tag: string, at: string) => `<draw:${tag} xlink:href="${at}"/>`;
export const odtAround = (block: string, entries: Entry[]) =>
  odt(op('First.') + block + op('Last.'), { entries });
export const OBJECT = frame(
  href('object', './Object 1') + href('image', './ObjectReplacements/Object 1'),
);
export const OBJECT_PARTS: Entry[] = [
  part(
    'Object 1/content.xml',
    `<x><i xlink:href="Pictures/in.png"/><o xlink:href="../Object 2"/>${MARK}</x>`,
  ),
  part('Object 1/Pictures/in.png', MARK),
  part('Object 2/content.xml'),
  part('ObjectReplacements/Object 1', MARK),
];

/** Each file with an object for its second block, the marker in every part the object names and nowhere else. */
export const OBJECT_FILES: Record<string, () => Uint8Array> = {
  'a chart with its workbook and its style': chartFile,
  'a SmartArt with the drawing its data names': () =>
    smartArt(`<x><e><dsp:dataModelExt xmlns:dsp="urn:dsp" relId="rId9"/></e>${MARK}</x>`),
  'a SmartArt whose data does not name its drawing': () => smartArt(`<x>${MARK}</x>`),
  'an endnote': () =>
    docx(
      around(p(run('<w:endnoteReference w:id="2"/>'))) + p(run('<w:endnoteReference w:id="3"/>')),
      {
        rels: rel('rId5', 'endnotes', 'endnotes.xml'),
        entries: [part('word/endnotes.xml', ENDNOTES)],
      },
    ),
  'a footnote whose mark is in a control': () =>
    docx(
      around(
        p(`<w:sdt><w:sdtContent>${run('<w:footnoteReference w:id="2"/>')}</w:sdtContent></w:sdt>`),
      ),
      {
        rels: rel('rId5', 'footnotes', 'footnotes.xml'),
        entries: [part('word/footnotes.xml', ENDNOTES.replaceAll('endnote', 'footnote'))],
      },
    ),
  'a text from another file': () =>
    docx(around('<w:altChunk r:id="rId5"/>'), {
      rels: rel('rId5', 'aFChunk', 'afchunk1.html'),
      entries: [part('word/afchunk1.html')],
    }),
  'a field bound to custom XML': () =>
    docx(around(control('{ab}')), {
      rels: rel('rId5', 'customXml', '../customXml/item1.xml'),
      entries: customItem(1, '{AB}'),
    }),
  'a field bound to custom XML that has no id': () =>
    docx(around(control('{ab}')), {
      rels: rel('rId5', 'customXml', '../customXml/item1.xml'),
      entries: [part('customXml/item1.xml')],
    }),
  'a control with its placeholder': () =>
    docx(
      around(
        p(
          `<w:sdt><w:sdtPr><w:placeholder><w:docPart w:val="Asked"/></w:placeholder></w:sdtPr><w:sdtContent>${run('<w:t>x</w:t>')}</w:sdtContent></w:sdt>`,
        ),
      ),
      {
        rels: rel('rId5', 'glossaryDocument', 'glossary/document.xml'),
        entries: [
          part(
            'word/glossary/document.xml',
            `<?xml version="1.0"?><w:glossaryDocument ${W} xmlns:r="${R}"><w:docParts>${building('Asked', MARK)}${building('Own', 'Stays.')}</w:docParts></w:glossaryDocument>`,
          ),
        ],
      },
    ),
  'a picture in a text box': () =>
    docx(
      around(
        p(
          run(
            `<w:pict><v:shape xmlns:v="urn:v"><v:textbox><w:txbxContent>${p(run('<w:pict><v:shape><v:imagedata r:id="rId5"/></v:shape></w:pict>'))}</w:txbxContent></v:textbox></v:shape></w:pict>`,
          ),
        ),
      ),
      {
        rels: rel('rId5', 'image', 'media/image1.png'),
        entries: [part('word/media/image1.png', MARK)],
      },
    ),
  'a link’s address': () =>
    docx(around(p(`<w:hyperlink r:id="rId5">${run('<w:t>here</w:t>')}</w:hyperlink>`)), {
      rels: rel('rId5', 'hyperlink', `https://example.com/${MARK}`, true),
    }),
  'an ink drawing': () =>
    docx(around(p(run('<w14:contentPart xmlns:w14="urn:w14" r:id="rId5"/>'))), {
      rels: rel('rId5', 'customXml', 'ink/ink1.xml'),
      entries: [part('word/ink/ink1.xml')],
    }),
  'an object of an OpenDocument file': () => odtAround(OBJECT, OBJECT_PARTS),
  'a picture in a text box of an OpenDocument file': () =>
    odtAround(
      frame(`<draw:text-box>${frame(href('image', 'Pictures/a%20b.png'))}</draw:text-box>`),
      [part('Pictures/a b.png', MARK)],
    ),
};
