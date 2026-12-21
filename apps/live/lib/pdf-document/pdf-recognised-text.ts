// A page's text with its recognised words (docs/specs/035-pdf-documents/scans.md "What recognition gives"): the engine
// as selecting, finding and copying read it, a scanned page's text being the words recognised on it, so those words
// are selected, found, copied and marked as any page's. Pages with text of their own read as the file has them.
import { RecognisedPage, type PageName, type PdfEngine } from '@livedoc/pdf-documents';

export function withRecognisedText<E extends Pick<PdfEngine, 'pageText'>>(
  engine: E,
  pages: readonly { readonly name: PageName }[],
  recognised: ReadonlyMap<PageName, RecognisedPage>,
): E {
  if (recognised.size === 0) return engine;
  return {
    ...engine,
    pageText: async (index: number) => {
      const own = await engine.pageText(index);
      const name = pages[index]?.name;
      return RecognisedPage.textOf(own, (name && recognised.get(name)) || null);
    },
  };
}
