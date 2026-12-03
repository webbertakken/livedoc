// What a landing asks of the import image pipeline (docs/specs/020-import-export/import-image-pipeline.md "What goes
// in"): the bytes an importer found and the element they fill. The pipeline itself is the editor's; these are the
// words the landing and the pipeline share.

// Bytes an importer found in a file: a `data:` URL (Excalidraw's `files`) or a
// Blob with its MIME type (archive formats).
export type ImportImageSource =
  | { kind: 'data-url'; dataUrl: string; name?: string }
  | { kind: 'blob'; blob: Blob; name?: string };

// Size of the element the image fills, in canvas units. Only SVG sizing reads it.
export type DisplayHint = { width: number; height: number };

// One image element an importer wants filled. Requests sharing a `key` (an
// Excalidraw fileId) are processed once. A null source is `missing-bytes`.
export type ImportImageRequest = {
  elementId: string;
  key: string;
  source: ImportImageSource | null;
  hint?: DisplayHint;
};
