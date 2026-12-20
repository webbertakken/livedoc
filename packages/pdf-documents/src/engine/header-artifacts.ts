// How a header or footer is marked in a page's content (docs/specs/035-pdf-documents/document-tools.md "In the file"):
// marked content `/Artifact` of `/Type /Pagination`, `/Subtype /Header` or `/Footer`, naming its set by `/LiveDocSet`.

/** The marked content a header or footer is drawn in. */
export const HEADER_ARTIFACT = 'Artifact';
/** The property of that marked content naming the set it was drawn for. */
export const HEADER_SET_KEY = 'LiveDocSet';
