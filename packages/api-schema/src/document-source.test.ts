import { describe, expect, it } from 'vitest';
import { DOCUMENT_SOURCES, isDocumentSource, isGeneratedSource } from './document-source';

describe('document sources', () => {
  it('are the AI assistant, the MCP and the CLI', () => {
    expect(DOCUMENT_SOURCES).toEqual(['ai', 'mcp', 'cli']);
    expect(['ai', 'mcp', 'cli', 'web', null].map(isDocumentSource)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('count as Generated whichever tool made it, and no other', () => {
    expect(['ai', 'mcp', 'cli', null, undefined].map(isGeneratedSource)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});
