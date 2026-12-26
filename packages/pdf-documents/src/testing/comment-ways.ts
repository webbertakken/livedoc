// Files made by hand, each keeping one made-up comment in one way (files-print-and-sync.md "PDF without comments"), for
// every way out that leaves comments behind to be held against: PDF without comments, PDF, flattened, applying
// redactions and Remove hidden information.
import { HIDDEN_WORD, hidingPage, SHOWN_WORDS } from './hidden-ways';

const SHOWN = `BT /F1 12 Tf 20 250 Td (${SHOWN_WORDS}) Tj ET\n`;
const PLACE = '/Rect [20 240 60 260] /P 3 0 R';
const SAID = `/Contents (${HIDDEN_WORD})`;
const QUADS = '/QuadPoints [20 260 60 260 20 240 60 240]';
const TREE = '/StructTreeRoot 7 0 R /MarkInfo << /Marked true >>';

const note = (entries = SAID): string => `<< /Type /Annot /Subtype /Text ${PLACE} ${entries} >>`;
const highlight = (entries = SAID): string =>
  `<< /Type /Annot /Subtype /Highlight ${QUADS} ${PLACE} ${entries} >>`;
const root = (entries = ''): string => `<< /Type /StructTreeRoot /K 8 0 R ${entries} >>`;
/** The tag of the annotation that is object 6. */
const tag = (entries = '', parent = 7): string =>
  `<< /Type /StructElem /S /Annot /P ${parent} 0 R ${entries} /K << /Type /OBJR /Obj 6 0 R /Pg 3 0 R >> >>`;
const PARENTS = '/ParentTree << /Nums [0 8 0 R] >>';

const page = (more: readonly string[], options: Parameters<typeof hidingPage>[1] = {}) =>
  hidingPage(SHOWN, { annots: '6 0 R', more, ...options });

const tagged = (annotation: string, more: readonly string[], annots = '6 0 R') =>
  page([annotation, ...more], { annots, catalogue: TREE });

/** Elements one in the other, deeper than a walk by calls goes, the last naming the note. */
const deepTree = (depth: number): readonly string[] => [
  root(),
  ...Array.from(
    { length: depth },
    (_, at) => `<< /Type /StructElem /S /Div /P ${at + 7} 0 R /K ${at + 9} 0 R >>`,
  ),
  tag(`/Alt (${HIDDEN_WORD})`, depth + 7),
];

/** Each way a file keeps the word of a comment, a mark that stays drawn among them. */
export const COMMENT_WAYS: Readonly<Record<string, Uint8Array>> = {
  'a note': page([note()]),
  'a note with its pop-up': page(
    [
      note(`${SAID} /Popup 7 0 R`),
      `<< /Type /Annot /Subtype /Popup ${PLACE} /Parent 6 0 R ${SAID} >>`,
    ],
    { annots: '6 0 R 7 0 R' },
  ),
  'a pop-up no page lists': page([
    highlight(`${SAID} /Popup 7 0 R`),
    `<< /Type /Annot /Subtype /Popup ${PLACE} /Parent 6 0 R ${SAID} >>`,
  ]),
  'a comment on a highlight, and a reply': page([highlight(), note(`${SAID} /IRT 6 0 R`)], {
    annots: '6 0 R 7 0 R',
  }),
  'a note written in the list itself': page([], { annots: note() }),
  'a highlight written in the list itself': page([], { annots: highlight() }),
  'a note its tag names': tagged(note(`${SAID} /StructParent 0`), [root(PARENTS), tag()]),
  'a note its tag says aloud': tagged(note('/Contents (x)'), [
    root(),
    tag(`/Alt (${HIDDEN_WORD})`),
  ]),
  'a highlight its tag says aloud': tagged(highlight('/Contents (x)'), [
    root(),
    tag(`/ActualText (${HIDDEN_WORD}) /T (${HIDDEN_WORD}) /E (${HIDDEN_WORD})`),
  ]),
  'a tag round it saying the same': tagged(highlight(), [
    root(),
    `<< /Type /StructElem /S /Sect /P 7 0 R /Alt (Beside it: ${HIDDEN_WORD}) /K [9 0 R] >>`,
    tag('', 8),
  ]),
  'a tag that holds nothing else, round it': tagged(note('/Contents (x)'), [
    root(),
    `<< /Type /StructElem /S /TD /P 7 0 R /Alt (${HIDDEN_WORD}) /K [9 0 R] >>`,
    tag('', 8),
  ]),
  'a tag others name by its identifier': tagged(note(), [
    root('/IDTree << /Names [(a) 9 0 R (b) 8 0 R] >>'),
    tag(`/ID (b) /Alt (${HIDDEN_WORD})`),
    '<< /Type /StructElem /S /P /P 7 0 R /ID (a) /Ref [8 0 R] >>',
  ]),
  'a tag deep in the tree': tagged(note(), deepTree(300)),
  'a comment deleted before, its tag left': tagged(note(), [root(), tag()], ''),
  'an action that shows it again': page([note(`${SAID} /NM (n1)`)], {
    catalogue: '/OpenAction << /S /Hide /T 6 0 R /H false >>',
  }),
  'an article that names it': page(
    [note(), '[<< /Type /Thread /I << /Title (x) /Note 6 0 R >> >>]'],
    { catalogue: '/Threads 7 0 R' },
  ),
  'a recorded comment': page([
    `<< /Type /Annot /Subtype /Sound /Sound 7 0 R ${PLACE} >>`,
    `<< /Type /Sound /R 8000 /Length ${HIDDEN_WORD.length} >>\nstream\n${HIDDEN_WORD}\nendstream`,
  ]),
  'who made a mark, its subject and what else it says': page([
    highlight(
      `/T (${HIDDEN_WORD}) /Subj (${HIDDEN_WORD}) /RC (${HIDDEN_WORD}) /BSIColumnData [(${HIDDEN_WORD})]`,
    ),
  ]),
  'who typed a text box': page([
    `<< /Type /Annot /Subtype /FreeText ${PLACE} /DA (/Helv 12 Tf 0 g) /Contents (Typed) /T (${HIDDEN_WORD}) /Subj (${HIDDEN_WORD}) >>`,
  ]),
  'a pinned file described by its comment': page([
    `<< /Type /Annot /Subtype /FileAttachment ${PLACE} ${SAID} /FS << /Type /Filespec /F (a.txt) /Desc (${HIDDEN_WORD}) >> >>`,
  ]),
  'a comment the file no longer leads to': page([note()], { annots: '' }),
};
