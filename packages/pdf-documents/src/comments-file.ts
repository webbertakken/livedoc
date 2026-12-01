// A comments file: the annotations alone, each naming its page, as readers hand comments to one another
// (docs/specs/035-pdf-documents/comments.md "Importing and exporting"). XFDF is XML; FDF is PDF syntax.

/** The two formats a comments file is written in; each is also its file's extension. */
export const COMMENTS_FILE_FORMATS = ['xfdf', 'fdf'] as const;

export type CommentsFileFormat = (typeof COMMENTS_FILE_FORMATS)[number];

/** What a comments file is declared as when it is downloaded. */
export const COMMENTS_FILE_TYPES: Readonly<Record<CommentsFileFormat, string>> = {
  xfdf: 'application/vnd.adobe.xfdf',
  fdf: 'application/vnd.fdf',
};

/** A comments file and how many annotations it holds. */
export type CommentsExported = { readonly bytes: Uint8Array<ArrayBuffer>; readonly count: number };
