// The PDF document tools (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): read_pdf, over the
// calls the CLI's pdf verbs make (@livedoc/agent-verbs). A refusal is a tool error that names why, or the PDF tabs
// there are.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { pdfTabIn, readPdfView, type PdfTabRef } from '@livedoc/agent-verbs';
import { mcpReadPdf } from '@livedoc/agent-verbs/mcp';
import { clientFor } from './api';
import type { Env } from './env';
import { registerTool } from './tool-annotations';
import { deepLink, errorResult, requireToken, textResult } from './tool-helpers';

export function registerPdfTools(server: McpServer, env: Env): void {
  registerTool(server, env, mcpReadPdf, async (args, extra) => {
    const api = clientFor(env, requireToken(extra));
    const { document } = await api.json<{ document: { name: string; tabs: PdfTabRef[] } }>(
      `/documents/${encodeURIComponent(args.documentId)}`,
    );
    const found = pdfTabIn(document, args.tabId);
    if (!found.ok) {
      const there = found.tabs.map((t) => `"${t.name}" (${t.id})`).join(', ');
      return errorResult(
        `${found.message}.${there ? ` PDF tabs: ${there}.` : ' read_document reads its tabs.'}`,
      );
    }
    const view = args.view ?? 'overview';
    const read = await readPdfView(api, args.documentId, found.tab.id, {
      view,
      door: 'mcp',
      ...(args.pages !== undefined ? { pages: args.pages } : {}),
      ...(args.q !== undefined ? { q: args.q } : {}),
      ...(args.budget !== undefined ? { budget: args.budget } : {}),
    });
    if (!read.ok) return errorResult(`${read.message} (${read.code})`);
    return textResult({
      documentId: args.documentId,
      tabId: found.tab.id,
      view,
      text: read.text,
      url: deepLink(env, args.documentId),
    });
  });
}
