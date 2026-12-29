// The document fonts LiveDoc serves (docs/specs/004-interface-design/fonts.md "Served from LiveDoc"), and the maths font
// equations draw in (docs/specs/034-text-documents/objects.md "Equations in the editor"): each family's
// WOFF2 faces, bundled by the editor from its Fontsource package, with the licence text the package carries (pinned to
// the published package). Generated from apps/live/node_modules/@fontsource; one row per package.
import type { TextSource } from './texts.ts';

export type DocumentFontWork = {
  id: string;
  name: string;
  version: string;
  licence: string;
  file: string;
  sha256: string;
};

export const DOCUMENT_FONT_WORKS: readonly DocumentFontWork[] = [
  {
    id: 'amatic-sc',
    name: 'Amatic SC',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-amatic-sc-6.0.0-LICENSE.txt',
    sha256: '301f77908df2b00141b4dcea50cc1a586c3afcee78843bd811088e8263623f9d',
  },
  {
    id: 'caveat',
    name: 'Caveat',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-caveat-6.0.0-LICENSE.txt',
    sha256: '1f9d81d094273d82f3898a1ee8b598a717d050ecbf5ff7bede105b704880157b',
  },
  {
    id: 'comfortaa',
    name: 'Comfortaa',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-comfortaa-6.0.0-LICENSE.txt',
    sha256: 'c1276722229ed1866c84a0ec9eb9db174f091c77ea3a605724ada55c476c0296',
  },
  {
    id: 'eb-garamond',
    name: 'EB Garamond',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-eb-garamond-6.0.0-LICENSE.txt',
    sha256: '0985066662eb755ed3683ae5482a81a9195b49ce3f7e165cc2388b3dbece7dd7',
  },
  {
    id: 'lexend',
    name: 'Lexend',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-lexend-6.0.0-LICENSE.txt',
    sha256: '5da8505887d0fa7fe963445fd58852707fda34adfeb65af25c99d152bab285bd',
  },
  {
    id: 'lobster',
    name: 'Lobster',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-lobster-6.0.0-LICENSE.txt',
    sha256: '88aece7d90f2bb7049719f11619a560af22af3451af141f12aa4f46bb157a99b',
  },
  {
    id: 'lora',
    name: 'Lora',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-lora-6.0.0-LICENSE.txt',
    sha256: '1d9a970809ac804b582a6ce7f0ebc4e7fefcbfd7ff6299cad35ee656a21be716',
  },
  {
    id: 'merriweather',
    name: 'Merriweather',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-merriweather-6.0.0-LICENSE.txt',
    sha256: '715bd349bfa6116f99e351e1548321dcfa25b91df65502d22ca8d624557697d2',
  },
  {
    id: 'montserrat',
    name: 'Montserrat',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-montserrat-6.0.0-LICENSE.txt',
    sha256: 'e8ea3e532e2fcccd6fc50989bbb31869e424cd5f00dc4f63f866b08a4c2ebd9c',
  },
  {
    id: 'nunito',
    name: 'Nunito',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-nunito-6.0.0-LICENSE.txt',
    sha256: '580df76c95a1ec5ab878ceb25bb3d85c6a076804e9c970c8c6972aea775fdf65',
  },
  {
    id: 'oswald',
    name: 'Oswald',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-oswald-6.0.0-LICENSE.txt',
    sha256: '0687c51a3126ae6963389181135a2eaea02f2e88f31230d27409952f28e84da5',
  },
  {
    id: 'pacifico',
    name: 'Pacifico',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-pacifico-6.0.0-LICENSE.txt',
    sha256: 'a47e5daeda73568969395c656823102678f2eefb0d7d7ecb47aac4cc17e42204',
  },
  {
    id: 'playfair-display',
    name: 'Playfair Display',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-playfair-display-6.0.0-LICENSE.txt',
    sha256: '566be814f8e96e93dfa16101331557eb6b5467e9e03f627c0910fe93ca12300e',
  },
  {
    id: 'roboto',
    name: 'Roboto',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-roboto-6.0.0-LICENSE.txt',
    sha256: '061402327a96aadb0bfb694a960ed289ecd38d383e396243831ab81feb109c41',
  },
  {
    id: 'roboto-mono',
    name: 'Roboto Mono',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-roboto-mono-6.0.0-LICENSE.txt',
    sha256: '50ab8dd54680d3473f649c9db86fece88434d097c7834475c1c72d2f8c429215',
  },
  {
    id: 'roboto-serif',
    name: 'Roboto Serif',
    version: '5.3.0',
    licence: 'OFL-1.1',
    file: 'fontsource-roboto-serif-5.3.0-LICENSE.txt',
    sha256: '5b1c53325498e573f825dbd6e9a8a4f12d259609268c99dde7ff37089830c56e',
  },
  {
    id: 'spectral',
    name: 'Spectral',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-spectral-6.0.0-LICENSE.txt',
    sha256: '0f781c7527185c45e6572d4fafdd3614a09b67eb0465735e8c8b9a22de220506',
  },
  {
    id: 'arimo',
    name: 'Arimo',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-arimo-6.0.0-LICENSE.txt',
    sha256: '11cce536cd2f3864d767003af5dcd739e2e15818cf2279b6175edeadd3960992',
  },
  {
    id: 'tinos',
    name: 'Tinos',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-tinos-6.0.0-LICENSE.txt',
    sha256: 'b05110290d3d063280c260d5f28eabc8480cb57a30aca2f77730ecb1df10026e',
  },
  {
    id: 'cousine',
    name: 'Cousine',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-cousine-6.0.0-LICENSE.txt',
    sha256: 'f2a660dba4e3a13819e7b24b8fb4ff7320e3069261d0a3a89bb3e7c667f7928a',
  },
  {
    id: 'carlito',
    name: 'Carlito',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-carlito-6.0.0-LICENSE.txt',
    sha256: '58402f82a7c332a700294988fe7554fbb0a63a8d27ccc1ee3bbc640311990a00',
  },
  {
    id: 'caladea',
    name: 'Caladea',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-caladea-6.0.0-LICENSE.txt',
    sha256: 'ccdab61d371d8c8683a128a92cd7d498dbdb1d37689f7cb21f1bf6b16658d213',
  },
  {
    id: 'gelasio',
    name: 'Gelasio',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-gelasio-6.0.0-LICENSE.txt',
    sha256: 'b393cb01867c919b44381512120dc3e4c954c7b47e2035c405f3a324799a4d29',
  },
  {
    id: 'comic-neue',
    name: 'Comic Neue',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-comic-neue-6.0.0-LICENSE.txt',
    sha256: '7c38a22e5878e60fe423360553e63dd7be23d29f1f60336034935dbfc96e8320',
  },
  {
    id: 'anton',
    name: 'Anton',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-anton-6.0.0-LICENSE.txt',
    sha256: 'eee1d24ff8f553eb732237c7dd9b945a78313ed49ad6de02872a47277741b44a',
  },
  {
    id: 'stix-two-math',
    name: 'STIX Two Math',
    version: '6.0.0',
    licence: 'OFL-1.1',
    file: 'fontsource-stix-two-math-6.0.0-LICENSE.txt',
    sha256: '0c8825913b60d858aacdb33c4ca6660a7d64b0d6464702efbb19313f5765861a',
  },
];

/** Where each text came from: the published package, pinned to its version. */
export const DOCUMENT_FONT_TEXT_SOURCES: readonly TextSource[] = DOCUMENT_FONT_WORKS.map(
  (work) => ({
    file: work.file,
    sources: [`https://cdn.jsdelivr.net/npm/@fontsource/${work.id}@${work.version}/LICENSE`],
    sha256: work.sha256,
  }),
);
