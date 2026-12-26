// Pages that draw with what the reader cannot write anew (docs/specs/035-pdf-documents/saving.md "A page written
// anew"), each written by hand: one 300 by 300 page, a blue square of its own at 20, 20 to be changed (object 0), and
// beside it, between 100 and 200 each way, what the change must not touch.
import { rawPdf, stream } from './fixtures';

const FADE = `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [100 0 180 0] /Extend [true true]
  /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> >>`;
const FADE_PATTERN = `<< /Type /Pattern /PatternType 2 /Shading ${FADE} >>`;
/** A spot colour: orange at its full tint. */
export const SPOT = `[/Separation /Brand /DeviceRGB
  << /FunctionType 2 /Domain [0 1] /C0 [1 1 1] /C1 [1 0.5 0] /N 1 >>]`;
const TIMES = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>';
const WHITE_POINT = '/WhitePoint [0.95 1 1.09]';

const form = (content: string, more = '', side = 300) =>
  stream(`/Type /XObject /Subtype /Form /BBox [0 0 ${side} ${side}] ${more}`, content);
const maskGroup = (content: string, resources = '/Resources << >>') =>
  form(content, `/Group << /S /Transparency /CS /DeviceRGB >> ${resources}`);
/** One form's resources and another's, by their object: the page's own objects start at 6. */
const type3 = (more: string) => `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 750 750]
  /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /a 7 0 R >>
  /Encoding << /Type /Encoding /Differences [97 /a] >> /FirstChar 97 /LastChar 97 /Widths [800] ${more} >>`;

const SQUARE = '100 100 80 80 re';

/** The page and its objects from 6 on, after the catalogue, the pages, the page, its content and an empty second page. */
export const keptPdf = (
  resources: string,
  content: string,
  objects: readonly string[] = [],
  second = '',
): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [3 0 R${second ? ' 5 0 R' : ''}] /Count ${second ? 2 : 1} >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources ${resources} >>`,
    stream('', `0 0 1 rg 20 20 60 60 re f\n${content}`),
    second || 'null',
    ...objects,
  ]);

type Case = readonly [resources: string, content: string, objects?: readonly string[]];

/** What the reader loses of a page it writes anew, by what it is. */
export const LOST_ANEW: Readonly<Record<string, Case>> = {
  'a pattern written in place': [
    `<< /Pattern << /P ${FADE_PATTERN} >> >>`,
    `/Pattern cs /P scn ${SQUARE} f`,
  ],
  'a shading written in place': [`<< /Shading << /S ${FADE} >> >>`, `q ${SQUARE} W n /S sh Q`],
  'a pattern a form borrows': [
    '<< /XObject << /F 6 0 R >> /Pattern << /P 7 0 R >> >>',
    '/F Do',
    [form(`/Pattern cs /P scn ${SQUARE} f`), FADE_PATTERN],
  ],
  'a font a form borrows': [
    '<< /XObject << /F 6 0 R >> /Font << /T 7 0 R >> >>',
    '/F Do',
    [form('BT /T 40 Tf 100 110 Td (Wave) Tj ET'), TIMES],
  ],
  'a state a form borrows': [
    '<< /XObject << /F 6 0 R >> /ExtGState << /G << /ca 0.3 >> >> >>',
    '/F Do',
    [form(`/G gs 1 0 0 rg ${SQUARE} f`)],
  ],
  'a colour a form borrows': [
    `<< /XObject << /F 6 0 R >> /ColorSpace << /C ${SPOT} >> >>`,
    '/F Do',
    [form(`/C cs 1 scn ${SQUARE} f`)],
  ],
  'a pattern a form borrows through a form it borrows': [
    '<< /XObject << /F 6 0 R /G 7 0 R >> /Pattern << /P 8 0 R >> >>',
    '/F Do',
    [form('/G Do'), form(`/Pattern cs /P scn ${SQUARE} f`), FADE_PATTERN],
  ],
  'a pattern a soft mask borrows': [
    `<< /ExtGState << /G << /SMask << /Type /Mask /S /Luminosity /G 6 0 R >> >> >>
      /Pattern << /P 7 0 R >> >>`,
    `q /G gs 1 0 0 rg ${SQUARE} f Q`,
    [maskGroup('/Pattern cs /P scn 100 100 60 80 re f', ''), FADE_PATTERN],
  ],
  'a drawing a Type 3 font borrows': [
    '<< /Font << /T 6 0 R >> /XObject << /X 8 0 R >> >>',
    'BT /T 40 Tf 100 100 Td (aa) Tj ET',
    [
      type3(''),
      stream('', '800 0 d0 /X Do'),
      form('1 0 0 rg 0 0 750 750 re f', '/Resources << >>', 750),
    ],
  ],
  'a list of states a form shares': [
    '<< /XObject << /F 6 0 R >> /ExtGState 7 0 R >>',
    '/F Do',
    [
      form(`/G gs 1 0 0 rg ${SQUARE} f`, '/Resources << /ExtGState 7 0 R >>'),
      '<< /G << /ca 0.3 >> >>',
    ],
  ],
  'a spot colour': [`<< /ColorSpace << /C ${SPOT} >> >>`, `/C cs 0.7 scn ${SQUARE} f`],
  'an outline in a spot colour': [
    `<< /ColorSpace << /C ${SPOT} >> >>`,
    `/C CS 1 SCN 6 w ${SQUARE} S`,
  ],
  'words in a spot colour': [
    `<< /ColorSpace << /C ${SPOT} >> /Font << /T 6 0 R >> >>`,
    'BT /C cs 1 scn /T 40 Tf 100 110 Td (Wave) Tj ET',
    [TIMES],
  ],
  'a colour of five inks': [
    `<< /ColorSpace << /C [/DeviceN [/A /B /D /E /F] /DeviceRGB 6 0 R] >> >>`,
    `/C cs 1 0 0 0 0 scn ${SQUARE} f`,
    [
      stream(
        '/FunctionType 4 /Domain [0 1 0 1 0 1 0 1 0 1] /Range [0 1 0 1 0 1]',
        '{ pop pop pop pop 0 0 }',
      ),
    ],
  ],
  'a Lab colour': [
    `<< /ColorSpace << /C [/Lab << ${WHITE_POINT} /Range [-100 100 -100 100] >>] >> >>`,
    `/C cs 50 60 20 scn ${SQUARE} f`,
  ],
  'a calibrated colour': [
    `<< /ColorSpace << /C [/CalRGB << ${WHITE_POINT} >>] >> >>`,
    `/C cs 0.8 0.4 0.1 scn ${SQUARE} f`,
  ],
  'a pattern painted in a colour': [
    '<< /ColorSpace << /C [/Pattern /DeviceRGB] >> /Pattern << /P 6 0 R >> >>',
    `/C cs 1 0 0 /P scn ${SQUARE} f`,
    [
      stream(
        `/Type /Pattern /PatternType 1 /PaintType 2 /TilingType 1 /BBox [0 0 20 20] /XStep 20 /YStep 20
        /Resources << >>`,
        '2 2 10 10 re f',
      ),
    ],
  ],
  'a state set in two parts': [
    '<< /ExtGState << /G << /ca 0.3 >> /H << /CA 1 >> >> >>',
    '/G gs 1 0 0 rg 100 100 40 40 re f /H gs 140 140 40 40 re f',
  ],
  'a line’s width a state no longer sets': [
    '<< /ExtGState << /G << /LW 20 /LC 1 /LJ 1 /D [[12 4] 0] >> /H << /ca 0.5 >> >> >>',
    `/G gs 2 w /H gs 1 0 0 RG ${SQUARE} S`,
  ],
  'a miter limit': ['<< >>', '2 M 10 w 1 0 0 RG 100 100 m 150 180 l 180 100 l S'],
  // As a slide's export draws: in units of 1/12700 of a point.
  'a soft mask set in tiny units': [
    '<< /ExtGState << /G << /SMask << /Type /Mask /S /Luminosity /G 6 0 R >> >> >> >>',
    'q 0.0000787402 0 0 0.0000787402 100 100 cm /G gs 1 0 0 rg 0 0 1016000 1016000 re f Q',
    [
      form(
        '1 g 254000 0 508000 508000 re f',
        '/Group << /S /Transparency /CS /DeviceRGB >> /Resources << >>',
        1270000,
      ),
    ],
  ],
  'a soft mask set where the page was moved': [
    '<< /ExtGState << /G << /SMask << /Type /Mask /S /Luminosity /G 6 0 R >> >> /H << /ca 0.5 >> >> >>',
    'q 1.5 0 0 1.5 100 100 cm /G gs 1 0 0 rg 0 0 30 60 re f /H gs 30 0 30 60 re f Q',
    [maskGroup('1 g 0 0 45 30 re f')],
  ],
  'a colour set in no space': ['<< >>', `0.3 0.8 0.1 SCN 6 w ${SQUARE} S`],
  'a drawing clipped to words': [
    '<< /Font << /T 6 0 R >> >>',
    `q BT /T 48 Tf 7 Tr 100 110 Td (Wave) Tj ET 1 0 0 rg ${SQUARE} f Q`,
    [TIMES],
  ],
  'a drawing clipped to the words it stands on': [
    '<< /Font << /T 6 0 R >> >>',
    `q 0 1 0 rg BT /T 48 Tf 4 Tr 100 110 Td (Wave) Tj ET 1 0 0 rg 100 100 80 24 re f Q`,
    [TIMES],
  ],
  'a drawing clipped to words on a scaled part of the page': [
    '<< /Font << /T 6 0 R >> /ExtGState << /G << /ca 0.5 >> >> >>',
    `q 2 0 0 2 40 40 cm BT /T 24 Tf 7 Tr 30 35 Td (Wa) Tj 24 0 Td (ve) Tj ET
      /G gs 1 0 0 rg 30 30 40 40 re f Q`,
    [TIMES],
  ],
  'outlined words on a scaled part of the page': [
    '<< /Font << /T 6 0 R >> >>',
    'q 0.1 0 0 0.1 0 0 cm BT /T 400 Tf 1 Tr 20 w 1000 1100 Td (Wave) Tj ET Q',
    [TIMES],
  ],
};
