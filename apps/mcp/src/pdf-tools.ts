// The PDF document tools (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): read_pdf, over the
// calls the CLI's pdf verbs make (@livedoc/agent-verbs). A refusal is a tool error that names why, or the PDF tabs
// there are.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiClient } from '@livedoc/api-client';
import { pdfTabIn, readPdfPreview, readPdfView, type PdfTabRef } from '@livedoc/agent-verbs';
import { mcpPreviewPdfPage, mcpReadPdf } from '@livedoc/agent-verbs/mcp';
import { clientFor } from './api';
import type { Env } from './env';
import { registerTool } from './tool-annotations';
import { deepLink, errorResult, requireToken, textResult, type ToolResult } from './tool-helpers';

/** The document's PDF tab `tabId` names, or a tool error naming the PDF tabs there are. */
async function pdfTab(
  api: ApiClient,
  documentId: string,
  tabId: string | undefined,
): Promise<{ ok: true; tabId: string } | { ok: false; result: ToolResult }> {
  const { document } = await api.json<{ document: { name: string; tabs: PdfTabRef[] } }>(
    `/documents/${encodeURIComponent(documentId)}`,
  );
  const found = pdfTabIn(document, tabId);
  if (found.ok) return { ok: true, tabId: found.tab.id };
  const there = found.tabs.map((t) => `"${t.name}" (${t.id})`).join(', ');
  return {
    ok: false,
    result: errorResult(
      `${found.message}.${there ? ` PDF tabs: ${there}.` : ' read_document reads its tabs.'}`,
    ),
  };
}

export function registerPdfTools(server: McpServer, env: Env): void {
  registerTool(server, env, mcpReadPdf, async (args, extra) => {
    const api = clientFor(env, requireToken(extra));
    const found = await pdfTab(api, args.documentId, args.tabId);
    if (!found.ok) return found.result;
    const view = args.view ?? 'overview';
    const read = await readPdfView(api, args.documentId, found.tabId, {
      view,
      door: 'mcp',
      ...(args.pages !== undefined ? { pages: args.pages } : {}),
      ...(args.q !== undefined ? { q: args.q } : {}),
      ...(args.budget !== undefined ? { budget: args.budget } : {}),
    });
    if (!read.ok) return errorResult(`${read.message} (${read.code})`);
    return textResult({
      documentId: args.documentId,
      tabId: found.tabId,
      view,
      text: read.text,
      url: deepLink(env, args.documentId),
    });
  });

  registerTool(server, env, mcpPreviewPdfPage, async (args, extra) => {
    const api = clientFor(env, requireToken(extra));
    const found = await pdfTab(api, args.documentId, args.tabId);
    if (!found.ok) return found.result;
    const page = args.page ?? 1;
    const drawn = await readPdfPreview(api, args.documentId, found.tabId, {
      page,
      ...(args.width !== undefined ? { width: args.width } : {}),
    });
    if (!drawn.ok) return errorResult(`${drawn.message} (${drawn.code})`);
    const answered = textResult({
      documentId: args.documentId,
      tabId: found.tabId,
      page,
      pages: drawn.pages,
      url: deepLink(env, args.documentId),
    });
    return {
      ...answered,
      content: [
        ...answered.content,
        { type: 'image' as const, data: drawn.base64, mimeType: 'image/png' },
      ],
    };
  });
}
