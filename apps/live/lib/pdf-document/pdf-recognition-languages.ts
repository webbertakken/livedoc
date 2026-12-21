// The languages text recognition reads (docs/specs/035-pdf-documents/scans.md "Recognising"): Tesseract's data for
// each, in its compact integer form, emitted by the bundler as a hashed static file of LiveDoc's own origin and fetched
// by a recognition worker only when a run asks for it (about 3 MB each). Named by path through the editor's own
// node_modules, as each data package is a dependency of apps/live and exports nothing.

/** A language as Tesseract names its data. */
export type RecognitionLanguage = 'eng' | 'nld' | 'fra' | 'deu' | 'spa';

export const RECOGNITION_LANGUAGES: readonly {
  readonly code: RecognitionLanguage;
  readonly name: string;
  /** The BCP 47 language a browser names it by, to put the person's own first. */
  readonly tag: string;
}[] = [
  { code: 'eng', name: 'English', tag: 'en' },
  { code: 'nld', name: 'Dutch', tag: 'nl' },
  { code: 'fra', name: 'French', tag: 'fr' },
  { code: 'deu', name: 'German', tag: 'de' },
  { code: 'spa', name: 'Spanish', tag: 'es' },
];

/** Where each language's data is served from. */
export const RECOGNITION_DATA: Record<RecognitionLanguage, URL> = {
  eng: new URL(
    '../../node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    import.meta.url,
  ),
  nld: new URL(
    '../../node_modules/@tesseract.js-data/nld/4.0.0_best_int/nld.traineddata.gz',
    import.meta.url,
  ),
  fra: new URL(
    '../../node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz',
    import.meta.url,
  ),
  deu: new URL(
    '../../node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz',
    import.meta.url,
  ),
  spa: new URL(
    '../../node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz',
    import.meta.url,
  ),
};

/** The languages offered, the person's own first: the first of `preferred` LiveDoc reads, then the rest in order. */
export function languagesFor(preferred: readonly string[]): RecognitionLanguage[] {
  const own = preferred
    .map((tag) => tag.toLowerCase().split('-')[0])
    .flatMap((tag) => RECOGNITION_LANGUAGES.find((language) => language.tag === tag) ?? []);
  const first = own[0]?.code;
  return [
    ...(first ? [first] : []),
    ...RECOGNITION_LANGUAGES.map(({ code }) => code).filter((code) => code !== first),
  ];
}
