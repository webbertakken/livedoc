// What an agent does to a PDF document, for the CLI's verbs and the MCP's tools alike
// (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): find its PDF tab, and read a view at the tab's
// own door. A refusal of the read is answered as data, by its name.
import { ApiError, type ApiClient } from '@livedoc/api-client';
import type { PdfChangesetRefusal, PdfChangesetResponse } from '@livedoc/api-schema';
import { downloadFileName } from '@livedoc/office-packages';
import { UNTITLED_PDF } from '@livedoc/pdf-documents';
import { base64OfBytes } from '@livedoc/text-documents';

/** The name File › Download gives a PDF document's file. */
export const pdfFileName = (documentName: string) =>
  downloadFileName(documentName, 'pdf', UNTITLED_PDF);

/** A PDF tab's own doors. */
export const pdfTabPath = (documentId: string, tabId: string) =>
  `/documents/${encodeURIComponent(documentId)}/pdf-documents/${encodeURIComponent(tabId)}`;

export type PdfTabRef = { id: string; name: string; orderIndex: number; kind?: string };

export type PdfTabFound =
  { ok: true; tab: PdfTabRef } | { ok: false; message: string; tabs: PdfTabRef[] };

/** A document's PDF tab: the one `tab` names (id, name, id prefix), else its first; or why not. */
export function pdfTabIn(
  document: { name: string; tabs: readonly PdfTabRef[] },
  tab: string | undefined,
): PdfTabFound {
  const tabs = document.tabs
    .filter((t) => t.kind === 'pdf')
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const found =
    tab === undefined
      ? tabs[0]
      : (tabs.find((t) => t.id === tab) ??
        tabs.find((t) => t.name.toLowerCase() === tab.toLowerCase()) ??
        tabs.find((t) => t.id.startsWith(tab)));
  if (found) return { ok: true, tab: found };
  return {
    ok: false,
    message:
      tabs.length === 0
        ? `${document.name} holds no PDF`
        : `${document.name} holds no PDF tab ${JSON.stringify(tab)}`,
    tabs,
  };
}

export const PDF_VIEWS = [
  'overview',
  'outline',
  'text',
  'fields',
  'marks',
  'comments',
  'signatures',
  'find',
] as const;
export type PdfView = (typeof PDF_VIEWS)[number];

export type PdfViewQuery = {
  view: PdfView;
  pages?: string;
  q?: string;
  budget?: number;
  door: 'cli' | 'mcp';
};

/** What each refusal of a read says, in words an agent acts on (agents.md "What a view reads"). */
export const PDF_VIEW_REFUSAL_WORDS: Readonly<Record<string, string>> = {
  pdf_not_found: 'That tab holds no PDF.',
  pdf_too_large_for_server: 'The PDF is too large for the server to read.',
  pdf_protected: 'The PDF is protected with a password; it cannot be read without it.',
  pdf_unreadable: 'The PDF does not open.',
  files_unavailable: 'The PDF’s file is out of reach.',
  pdf_asks_too_much:
    'The PDF draws or unpacks more than the server reads of one file. It opens in the browser.',
  pdf_stops_reader:
    'The PDF stopped the server’s reader more than once, so it is not read there again.',
  pdf_reader_failed: 'The PDF stopped the server’s reader.',
  rate_limited:
    'The server read PDFs for you as long as it does in a minute. Try again in a minute.',
};

export type PdfViewRead =
  { ok: true; text: string } | { ok: false; status: number; code: string; message: string };

/** A view of a PDF tab, or its refusal by name. */
export async function readPdfView(
  api: ApiClient,
  documentId: string,
  tabId: string,
  query: PdfViewQuery,
): Promise<PdfViewRead> {
  const params = new URLSearchParams({ view: query.view, door: query.door });
  if (query.pages !== undefined) params.set('pages', query.pages);
  if (query.q !== undefined) params.set('q', query.q);
  if (query.budget !== undefined) params.set('budget', String(query.budget));
  const path = `${pdfTabPath(documentId, tabId)}/view?${params.toString()}`;
  try {
    const { body } = await api.text(path);
    return { ok: true, text: body };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    let said: { error?: string; message?: string } = {};
    try {
      said = JSON.parse(error.body) as typeof said;
    } catch {
      // Not the api's JSON: the status and the error's own words speak for it.
    }
    const code = said.error ?? error.code ?? 'refused';
    return {
      ok: false,
      status: error.status,
      code,
      message: said.message ?? PDF_VIEW_REFUSAL_WORDS[code] ?? error.message,
    };
  }
}

export type PdfPreviewRead =
  | { ok: true; png: Uint8Array; base64: string; pages: number }
  | { ok: false; status: number; code: string; message: string; pages?: number };

/** One page of a PDF tab as a PNG, or its refusal by name (with the page count where a page was past the file). */
export async function readPdfPreview(
  api: ApiClient,
  documentId: string,
  tabId: string,
  query: { page: number; width?: number },
): Promise<PdfPreviewRead> {
  const params = new URLSearchParams({ page: String(query.page) });
  if (query.width !== undefined) params.set('width', String(query.width));
  const res = await api.fetch(`${pdfTabPath(documentId, tabId)}/preview?${params.toString()}`);
  if (res.ok) {
    const png = new Uint8Array(await res.arrayBuffer());
    return {
      ok: true,
      png,
      base64: base64OfBytes(png),
      pages: Number(res.headers.get('X-Page-Count')),
    };
  }
  const body = await res.text();
  let said: { error?: string; message?: string; pages?: number } = {};
  try {
    said = JSON.parse(body) as typeof said;
  } catch {
    // Not the api's JSON: the status speaks for it.
  }
  const code = said.error ?? `http_${res.status}`;
  const pages = typeof said.pages === 'number' ? said.pages : undefined;
  return {
    ok: false,
    status: res.status,
    code,
    message:
      code === 'page_not_found' && pages !== undefined
        ? `The PDF has ${pages} ${pages === 1 ? 'page' : 'pages'}; page ${query.page} is none of them.`
        : (said.message ??
          PDF_VIEW_REFUSAL_WORDS[code] ??
          `The api refused the preview (${code}).`),
    ...(pages === undefined ? {} : { pages }),
  };
}

export type PdfEditInput = { ops: string; summary?: string; dryRun?: boolean };

export type PdfEdited =
  | {
      ok: true;
      dryRun: boolean;
      changeset: {
        id: string;
        counts: { added: number; changed: number; removed: number };
      } | null;
      results: string[];
    }
  | {
      ok: false;
      status: number;
      code: string;
      /** The operation's line in the text; null for the changeset as a whole. */
      line: number | null;
      message: string;
      /** Each occurrence of an ambiguous text: its page and its line. */
      occurrences: { page: number; line: string }[];
    };

/**
 * Operations sent to a PDF tab as one changeset, all or nothing (agents.md "How a changeset is written"); a refusal
 * answered with its line, and each occurrence where the text was found more than once.
 */
export async function editPdf(
  api: ApiClient,
  documentId: string,
  tabId: string,
  input: PdfEditInput,
): Promise<PdfEdited> {
  const path = `/documents/${encodeURIComponent(documentId)}/tabs/${encodeURIComponent(tabId)}/changesets`;
  try {
    const answer = await api.json<PdfChangesetResponse>(
      `${path}${input.dryRun ? '?dryRun=1' : ''}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ops: input.ops,
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
        }),
      },
    );
    return {
      ok: true,
      dryRun: answer.dryRun,
      changeset: answer.changeset && { id: answer.changeset.id, counts: answer.changeset.counts },
      results: answer.results,
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    let refusal: Partial<PdfChangesetRefusal> = {};
    try {
      refusal = JSON.parse(error.body) as Partial<PdfChangesetRefusal>;
    } catch {
      // Not a refusal's JSON: the status and the error's own words speak for it.
    }
    const code = refusal.error ?? error.code ?? 'refused';
    return {
      ok: false,
      status: error.status,
      code,
      line: refusal.line || null,
      message: refusal.message ?? PDF_VIEW_REFUSAL_WORDS[code] ?? error.message,
      occurrences: refusal.occurrences ?? [],
    };
  }
}
