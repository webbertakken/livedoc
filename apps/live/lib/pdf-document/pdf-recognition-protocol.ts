// What a recognition worker is asked and answers (docs/specs/035-pdf-documents/scans.md "Recognising"): its languages'
// data once, then one page's pixels at a time, each answered with Tesseract's words as TSV, or a failure by name.

export type RecognitionRequest =
  | {
      readonly kind: 'load';
      readonly id: number;
      /** Each language's code and the address of its data. */
      readonly languages: readonly { readonly code: string; readonly url: string }[];
    }
  | {
      readonly kind: 'recognise';
      readonly id: number;
      /** RGBA, four bytes a pixel, row by row; handed over, not copied. */
      readonly rgba: Uint8ClampedArray<ArrayBuffer>;
      readonly width: number;
      readonly height: number;
      readonly dpi: number;
    };

/** Why a worker failed: its engine or a language's data did not load, memory ran out, or the page could not be read. */
export type RecognitionFailure = 'load' | 'memory' | 'page';

export type RecognitionResponse =
  | {
      readonly id: number;
      readonly kind: 'loaded';
      readonly bytes: number;
      /** Whether every language's data came from the browser's cache. */
      readonly cached: boolean;
    }
  | { readonly id: number; readonly kind: 'recognised'; readonly tsv: string }
  | { readonly id: number; readonly kind: 'failed'; readonly failure: RecognitionFailure };
