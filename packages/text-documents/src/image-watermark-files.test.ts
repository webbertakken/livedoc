// docs/specs/034-text-documents/page-layout.md "Watermark": an image watermark holds its picture's media by key, its
// size at 100% (its own size fitted to the text area), its scale and whether it is faded; written into every header a
// section's pages show as Word's VML picture (`WordPictureWatermark`, washout) and LibreOffice's frame
// (`draw:color-mode="watermark"`), read back as the document's watermark with its media held as a picture's.
import { describe, expect, it } from 'vitest';
import { RELATIONSHIP_TYPES } from '@livedoc/office-packages';
import { convertTextDocument } from './convert';
import { readTextDocumentFile, writeTextDocumentFile } from './files';
import type { TextDocumentFileType } from './file-types';
import { Pictures } from './model/pictures';
import type { TextDocument } from './model/text-document';
import { watermarkBox, Watermarks, type ImageWatermark } from './model/watermark';
import { CONSTRUCTS } from './testing/constructs';
import { docx, odt, W_P, W_R } from './testing/packages';
import { GREEN_PNG, GREEN_PNG_SHA } from './testing/pictures';
import { unzipped } from './testing/unzipped';

const read = async (bytes: Uint8Array) => {
  const r = await readTextDocumentFile(bytes);
  if (!r.ok) throw new Error(r.rejection);
  return r.document;
};
const write = (document: TextDocument, type: TextDocumentFileType) =>
  writeTextDocumentFile(document, type).bytes;
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const VML =
  'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"';
const RELS = (rels: string) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`;

// Word's picture watermark, as Word writes it: washed out, centred on the margins, at the picture's own size.
const WORD_PICTURE = (
  imagedata = 'gain="19661f" blacklevel="22938f"',
  size = 'width:97.5pt;height:69pt',
) =>
  `<w:r><w:rPr><w:noProof/></w:rPr><w:pict><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/></v:shapetype><v:shape id="WordPictureWatermark775467" o:spid="_x0000_s2050" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;${size};z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f"><v:imagedata r:id="rId1" o:title="logo" ${imagedata}/></v:shape></w:pict></w:r>`;

const wordWithPicture = (shape: string, picture: Uint8Array | null = GREEN_PNG) =>
  docx(
    `${W_P(W_R('Body text.'))}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>`,
    {
      rels: `<Relationship Id="rIdH" Type="${RELATIONSHIP_TYPES.header}" Target="header1.xml"/>`,
      entries: [
        {
          name: 'word/header1.xml',
          data: `<?xml version="1.0"?><w:hdr xmlns:w="${W}" xmlns:r="${R}" ${VML}><w:p>${shape}</w:p></w:hdr>`,
        },
        {
          name: 'word/_rels/header1.xml.rels',
          data: RELS(
            `<Relationship Id="rId1" Type="${RELATIONSHIP_TYPES.image}" Target="media/image1.png"/>`,
          ),
        },
        ...(picture ? [{ name: 'word/media/image1.png', data: picture }] : []),
      ],
    },
  );

const FADED_LOGO: ImageWatermark = {
  kind: 'image',
  media: GREEN_PNG_SHA,
  width: 97.5,
  height: 69,
  scale: 1,
  faded: true,
};

describe('an image watermark, the model', () => {
  it('is made at 100%, faded, its own size fitted to the text area', () => {
    expect(Watermarks.image('k', { width: 100, height: 50 }, { width: 468, height: 648 })).toEqual({
      kind: 'image',
      media: 'k',
      width: 100,
      height: 50,
      scale: 1,
      faded: true,
    });
    expect(Watermarks.image('k', { width: 936, height: 100 }, { width: 468, height: 648 })).toEqual(
      { kind: 'image', media: 'k', width: 468, height: 50, scale: 1, faded: true },
    );
  });

  it('is drawn at its size at 100% times its scale', () => {
    expect(watermarkBox({ ...FADED_LOGO, scale: 1.5 }, 468)).toEqual({
      width: 146.25,
      height: 103.5,
    });
  });

  it("reads a shape within 1% of a scale step's size as that step, any other at 100% at its size", () => {
    const own = { width: 100, height: 50 };
    const area = { width: 468, height: 648 };
    expect(Watermarks.sized({ width: 200.5, height: 100 }, own, area)).toEqual({
      width: 100,
      height: 50,
      scale: 2,
    });
    expect(Watermarks.sized({ width: 130, height: 65 }, own, area)).toEqual({
      width: 130,
      height: 65,
      scale: 1,
    });
  });

  it('draws with a picture, and holds its media beside the pictures', () => {
    expect(Watermarks.draws(FADED_LOGO)).toBe(true);
    expect(Watermarks.draws({ ...FADED_LOGO, media: '' })).toBe(false);
    const document = CONSTRUCTS.imageWatermark!('odf');
    expect(Pictures.heldMedia(document).map(([key]) => key)).toEqual([GREEN_PNG_SHA]);
  });
});

describe('an image watermark in the files', () => {
  it.each([
    ['ooxml', 'docx'],
    ['odf', 'odt'],
    ['odf', 'fodt'],
  ] as const)(
    'writes it into the headers and reads it back with its media (%s, %s)',
    async (format, type) => {
      const made = CONSTRUCTS.imageWatermark!(format);
      const back = await read(write(made, type));
      expect(back.watermark).toEqual(made.watermark);
      expect(Pictures.heldBytes(back, GREEN_PNG_SHA)?.bytes).toEqual(GREEN_PNG);
      expect(back.section.headers).toBeUndefined();
    },
  );

  it("writes Word's picture shape, washed out, its picture a relationship of each header holding it", async () => {
    const files = await unzipped(write(CONSTRUCTS.imageWatermark!('ooxml'), 'docx'));
    const header = text(files.get('word/header1.xml'));
    expect(header).toContain('v:shape id="WordPictureWatermark1"');
    expect(header).toContain('width:195pt;height:138pt');
    expect(header).toContain('gain="19661f" blacklevel="22938f"');
    const rels = text(files.get('word/_rels/header1.xml.rels'));
    expect(rels).toMatch(/Id="rIdLiveDocWatermark"[^>]*Target="media\/[0-9a-f]{64}\.png"/);
    expect(files.has(`word/media/${GREEN_PNG_SHA}.png`)).toBe(true);
  });

  it("writes LibreOffice's frame behind the writing, faded by its colour mode", async () => {
    const files = await unzipped(write(CONSTRUCTS.imageWatermark!('odf'), 'odt'));
    const styles = text(files.get('styles.xml'));
    expect(styles).toContain('draw:name="WordPictureWatermark1"');
    expect(styles).toContain('style:run-through="background"');
    expect(styles).toContain('draw:color-mode="watermark"');
    expect(files.has(`Pictures/${GREEN_PNG_SHA}.png`)).toBe(true);
  });

  it('writes none when its bytes are not in hand', async () => {
    const made = CONSTRUCTS.imageWatermark!('ooxml');
    const gallery = {
      ...made,
      media: { [GREEN_PNG_SHA]: { mediaType: 'image/png' as const, image: 'img-1' } },
    };
    const back = await read(write(gallery, 'docx'));
    expect(back.watermark).toBeUndefined();
    expect(back.section.headers).toBeUndefined();
  });

  it('carries it and its media across a conversion', () => {
    const { document } = convertTextDocument(CONSTRUCTS.imageWatermark!('odf'), 'ooxml');
    expect(document.watermark).toEqual(CONSTRUCTS.imageWatermark!('odf').watermark);
    expect(Pictures.heldBytes(document, GREEN_PNG_SHA)?.bytes).toEqual(GREEN_PNG);
  });
});

describe("Word's picture watermark", () => {
  it('reads it faded, its picture held as media and no longer kept', async () => {
    const back = await read(wordWithPicture(WORD_PICTURE()));
    expect(back.watermark).toEqual(FADED_LOGO);
    expect(back.section.headers).toBeUndefined();
    const source = back.source?.format === 'ooxml' ? back.source : undefined;
    expect(source?.parts.some((p) => p.name === 'word/media/image1.png')).toBe(false);
    expect(Pictures.heldBytes(back, GREEN_PNG_SHA)?.part).toBe('word/media/image1.png');
  });

  it('reads one without washout as not faded, and a scale step from its size', async () => {
    const back = await read(wordWithPicture(WORD_PICTURE('', 'width:48.75pt;height:34.5pt')));
    expect(back.watermark).toEqual({ ...FADED_LOGO, faded: undefined, scale: 0.5 });
  });

  it('keeps the shape in its header when its picture is missing', async () => {
    const back = await read(wordWithPicture(WORD_PICTURE(), null));
    expect(back.watermark).toBeUndefined();
    expect(back.section.headers?.header?.default?.blocks).toHaveLength(1);
  });
});

describe("LibreOffice's picture watermark", () => {
  const ODF_NS =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
  const styles = (mode: string) =>
    `<?xml version="1.0"?><office:document-styles ${ODF_NS} office:version="1.4"><office:automatic-styles><style:style style:name="fr1" style:family="graphic"><style:graphic-properties style:run-through="background" style:wrap="run-through" draw:color-mode="${mode}"/></style:style><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="8.5in" fo:page-height="11in" fo:margin-top="1in" fo:margin-bottom="1in" fo:margin-left="1in" fo:margin-right="1in"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"><style:header><text:p><draw:frame draw:style-name="fr1" draw:name="WordPictureWatermark775467" text:anchor-type="char" svg:width="1.3542in" svg:height="0.9583in" draw:z-index="0"><draw:image xlink:href="Pictures/logo.png" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad" draw:mime-type="image/png"/></draw:frame></text:p></style:header></style:master-page></office:master-styles></office:document-styles>`;
  const file = (mode: string) =>
    odt(`<text:p>Body</text:p>`, {
      entries: [
        { name: 'styles.xml', data: styles(mode) },
        { name: 'Pictures/logo.png', data: GREEN_PNG },
      ],
    });

  it('reads it faded by its colour mode, its picture held as media and no longer kept', async () => {
    const back = await read(file('watermark'));
    expect(back.watermark).toEqual(FADED_LOGO);
    const source = back.source?.format === 'odf' ? back.source : undefined;
    expect(source?.entries.some((e) => e.name === 'Pictures/logo.png')).toBe(false);
  });

  it('reads one in the standard colour mode as not faded', async () => {
    const back = await read(file('standard'));
    expect(back.watermark).toEqual({ ...FADED_LOGO, faded: undefined });
  });
});
