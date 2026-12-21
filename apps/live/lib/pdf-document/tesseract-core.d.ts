// Tesseract's engine as tesseract.js-core builds it (docs/specs/035-pdf-documents/scans.md "Recognising"): one
// Emscripten script a build, whose default export starts the engine, fetching its WebAssembly where `locateFile` says.
declare module 'tesseract.js-core/*.js' {
  const start: (options?: { locateFile?: (path: string) => string }) => Promise<unknown>;
  export default start;
}
