// What a browser bundle gets for Node's `fs`: nothing. Tesseract's Emscripten glue (tesseract.js-core, text
// recognition's engine in its worker) requires it only when it runs under Node, which a browser never is.
export {};
