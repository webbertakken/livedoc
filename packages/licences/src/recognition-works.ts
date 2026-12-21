// Text recognition's engine and data (docs/specs/035-pdf-documents/scans.md "Recognising"): Tesseract and the
// libraries tesseract.js-core 7.0.0 compiles with it into its WebAssembly, which the editor emits as
// `tesseract-core-*.<hash>.wasm`; and the languages' trained data, emitted as `<code>.traineddata.<hash>.gz`. Each text
// is pinned to the commit tesseract.js-core's v7.0.0 tag holds for it (its `third_party` submodules), or to
// tessdata_best's 4.0.0 tag for the data.
import type { EmbeddedWork } from './embedded-works.ts';
import type { TextSource } from './texts.ts';

export const TESSERACT_WASM = /^tesseract-core(-simd)?-lstm\.[\w-]+\.wasm$/;
const TRAINED_DATA = /^(eng|nld|fra|deu|spa)\.traineddata\.[\w-]+\.gz$/;
const CORE = 'tesseract.js-core 7.0.0 (WebAssembly)';
const DATA = '@tesseract.js-data (trained data)';
const CORE_TAG = 'https://raw.githubusercontent.com/naptha/tesseract.js-core/v7.0.0';

type Row = Omit<EmbeddedWork, 'trigger' | 'texts' | 'carrier'> & {
  file: string;
  source: string;
  sha256: string;
};

const CORE_ROWS: readonly Row[] = [
  {
    id: 'tesseract',
    name: 'Tesseract',
    version: '2a9c1c4',
    licence: 'Apache-2.0',
    homepage: 'https://github.com/tesseract-ocr/tesseract',
    file: 'tesseract-2a9c1c4-LICENSE.txt',
    source:
      'https://raw.githubusercontent.com/Balearica/tesseract/2a9c1c49c360462733c386d2a44fcd22c4e21411/LICENSE',
    sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  },
  {
    id: 'tesseract-leptonica',
    name: 'Leptonica',
    version: '4af068b',
    licence: 'BSD-2-Clause',
    homepage: 'https://github.com/DanBloomberg/leptonica',
    file: 'leptonica-4af068b-leptonica-license.txt',
    source:
      'https://raw.githubusercontent.com/DanBloomberg/leptonica/4af068b56a9674da915debea4ed7e1b9885b17e8/leptonica-license.txt',
    sha256: '4d3065116f182e29760af0c901d5dbb2e1e16c42765dfc24e69b26805e2acb1e',
  },
  {
    id: 'tesseract-libjpeg',
    name: 'libjpeg',
    version: '6c0fcb8',
    licence: 'IJG',
    homepage: 'https://ijg.org',
    file: 'libjpeg-6c0fcb8-README.txt',
    source:
      'https://raw.githubusercontent.com/LuaDist/libjpeg/6c0fcb8ddee365e7abc4d332662b06900612e923/README',
    sha256: 'c791da525733040e622ed257c7b096b8f5191b332604ead0c6bc2b54cbd8e0d1',
  },
  {
    id: 'tesseract-giflib',
    name: 'GIFLIB',
    version: 'fa37672',
    licence: 'MIT',
    homepage: 'https://giflib.sourceforge.net',
    file: 'giflib-fa37672-COPYING.txt',
    source:
      'https://raw.githubusercontent.com/mirrorer/giflib/fa37672085ce4b3d62c51627ab3c8cf2dda8009a/COPYING',
    sha256: '0c9b7990ecdca88b676db232c226548ac408b279f550d424d996f0d83591dd8e',
  },
  {
    id: 'tesseract-libpng',
    name: 'libpng',
    version: 'a37d483',
    licence: 'libpng-2.0',
    homepage: 'https://github.com/pnggroup/libpng',
    file: 'libpng-a37d483-LICENSE.txt',
    source:
      'https://raw.githubusercontent.com/glennrp/libpng/a37d4836519517bdce6cb9d956092321eca3e73b/LICENSE',
    sha256: '33ba4e187d8b0c8d7ab2bc2e522bb095219e03089e9aa0122b4fb9eb2b7de82b',
  },
  {
    id: 'tesseract-libtiff',
    name: 'LibTIFF',
    version: 'b51bb15',
    licence: 'libtiff',
    homepage: 'https://libtiff.gitlab.io/libtiff/',
    file: 'libtiff-b51bb15-COPYRIGHT.txt',
    source:
      'https://gitlab.com/libtiff/libtiff/-/raw/b51bb157123264e26d34c09cc673d213aea61fc7/COPYRIGHT',
    sha256: 'fbd6fed7938541d2c809c0826225fc85e551fdbfa8732b10f0c87e0847acafd7',
  },
  {
    id: 'tesseract-libwebp',
    name: 'libwebp',
    version: '20ef03e',
    licence: 'BSD-3-Clause',
    homepage: 'https://github.com/webmproject/libwebp',
    file: 'libwebp-20ef03e-COPYING.txt',
    source:
      'https://raw.githubusercontent.com/webmproject/libwebp/20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c/COPYING',
    sha256: 'e293d1dddc9785200b1f58a4f5293543cf8566d9e0b8a3c02fad955035b19f42',
  },
  {
    id: 'tesseract-zlib',
    name: 'zlib',
    version: '21767c6',
    licence: 'Zlib',
    homepage: 'https://github.com/madler/zlib',
    file: 'zlib-21767c6-README.txt',
    source:
      'https://raw.githubusercontent.com/madler/zlib/21767c654d31d2dccdde4330529775c6c5fd5389/README',
    sha256: 'fc2c3368901700f0acdeb1d8afeaca5923296768ec6824ecdf627aac396001fd',
  },
  {
    id: 'tesseract-openlibm',
    name: 'OpenLibm',
    version: 'ae2d916',
    licence: '(MIT AND ISC AND BSD-2-Clause AND SunPro)',
    homepage: 'https://github.com/JuliaMath/openlibm',
    file: 'openlibm-ae2d916-LICENSE.md.txt',
    source:
      'https://raw.githubusercontent.com/JuliaMath/openlibm/ae2d91698508701c83cab83714d42a1146dccf85/LICENSE.md',
    sha256: 'b1843fbf5b03f519a5f0a44fce751bdd1022ae7148614923f9d6293e17a18b17',
  },
];

const DATA_ROW: Row = {
  id: 'tessdata-best',
  name: 'Tesseract trained data (tessdata_best, integer)',
  version: '4.0.0',
  licence: 'Apache-2.0',
  homepage: 'https://github.com/tesseract-ocr/tessdata_best',
  file: 'tessdata-best-4.0.0-LICENSE.txt',
  source: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/4.0.0/LICENSE',
  sha256: 'a6cba85bc92e0cff7a450b1d873c0eaa2e9fc96bf472df0247a26bec77bf3ff9',
};

const work = (
  { file, source: _source, sha256: _sha, ...row }: Row,
  carrier: string,
  assets: RegExp,
): EmbeddedWork => ({
  ...row,
  carrier,
  trigger: { assets },
  texts: [{ label: 'LICENSE', file }],
});

export const RECOGNITION_WORKS: readonly EmbeddedWork[] = [
  ...CORE_ROWS.map((row) => work(row, CORE, TESSERACT_WASM)),
  work(DATA_ROW, DATA, TRAINED_DATA),
];

export const RECOGNITION_TEXT_SOURCES: readonly TextSource[] = [
  // Each library's commit is the submodule v7.0.0's tag holds, as its .gitmodules names the library.
  ...CORE_ROWS.map(({ file, source, sha256 }) => ({
    file,
    sources: [source, `${CORE_TAG}/.gitmodules`],
    sha256,
  })),
  { file: DATA_ROW.file, sources: [DATA_ROW.source], sha256: DATA_ROW.sha256 },
];
