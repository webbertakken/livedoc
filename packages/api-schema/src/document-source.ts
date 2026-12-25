// Which tool made a document, when a tool did (docs/specs/013-workspace/folders.md "Provenance";
// docs/specs/015-api/api.md): the editor's AI assistant, the MCP server, or the CLI. Absent is a person's document, a
// file a linked folder only mirrors among them. What a tool made is Generated, whichever door it came through.

export const DOCUMENT_SOURCES = ['ai', 'mcp', 'cli'] as const;
export type DocumentSource = (typeof DOCUMENT_SOURCES)[number];

export function isDocumentSource(value: unknown): value is DocumentSource {
  return DOCUMENT_SOURCES.some((source) => source === value);
}

/** Whether a document is Generated: a tool made it, not the person's own hand. */
export function isGeneratedSource(source: string | null | undefined): boolean {
  return isDocumentSource(source);
}
