// A PDF tab's views for agents (docs/specs/035-pdf-documents/agents.md "What a view reads", "How each view reads"):
//   GET /api/documents/<id>/pdf-documents/<tabId>/view?view=<name>[&pages=3-7][&q=…][&budget=n][&door=cli|mcp][&json=1]
//   GET /api/documents/<id>/pdf-documents/<tabId>/preview?page=<n>[&width=<px>]   one page as a PNG
// Gated as the tab's read is (a tab-scoped link on its own tab only): views are a Viewer's as anyone's. The file is
// read in this Worker (pdf-agent-views.ts); the answer names the live revision it was read at as its ETag.
import {
  FIND_QUERY_MAX_LENGTH,
  tabEtag,
  VIEW_BUDGET_MAX,
  VIEW_DOORS,
  type ViewDoor,
} from '@livedoc/api-schema';
import { isPdfViewName, pdfView, PDF_VIEW_NAMES, type PdfViewName } from '@livedoc/document-views';
import { PDF_PREVIEW_MAX_PX, PDF_PREVIEW_WIDTH_PX } from '@livedoc/pdf-documents';
import { getDocumentMeta } from '../db';
import {
  previewPdfTabPage,
  readPdfTabForAgent,
  type PdfAgentReadRefusal,
} from '../pdf-documents/pdf-agent-views';
import { pdfAskerOf } from '../pdf-reader/reader-time';
import { CORS_HEADERS, json, rateLimited, textPlain } from '../responses';
import { reportServerEvent } from '../server-telemetry';
import {
  deniedOnTab,
  gateGrant,
  missingDocument,
  requireOwner,
  type DocumentRouteContext,
} from './context';

/** The status each refusal of a read answers with. */
const REFUSAL_STATUS: Readonly<Record<PdfAgentReadRefusal | 'page_not_found', number>> = {
  pdf_not_found: 404,
  page_not_found: 404,
  pdf_too_large_for_server: 413,
  pdf_protected: 422,
  pdf_unreadable: 422,
  files_unavailable: 503,
  pdf_asks_too_much: 422,
  pdf_stops_reader: 422,
  pdf_reader_failed: 503,
  rate_limited: 429,
};

/** A read refused, by name; one that comes too soon says when to come back. */
const notRead = (refusal: keyof typeof REFUSAL_STATUS, more: { readonly pages?: number } = {}) =>
  refusal === 'rate_limited'
    ? rateLimited()
    : json({ error: refusal, ...more }, { status: REFUSAL_STATUS[refusal] });

/** Each view's telemetry type (agents.md "Telemetry and observability"): `Agent · Viewed · Pdf<View>`. */
const VIEWED: Readonly<Record<PdfViewName, string>> = {
  overview: 'PdfOverview',
  outline: 'PdfOutline',
  text: 'PdfText',
  fields: 'PdfFields',
  marks: 'PdfMarks',
  comments: 'PdfComments',
  signatures: 'PdfSignatures',
  find: 'PdfFind',
};

const invalid = (message: string) => {
  console.info(`[pdf] view-refused name=invalid_value found=query`);
  return json({ error: 'invalid_value', message }, { status: 400 });
};

type Asked = {
  view: PdfViewName;
  pages?: string;
  q?: string;
  budget?: number;
  door: ViewDoor;
  json: boolean;
};

function askedOf(params: URLSearchParams): Asked | string {
  const view = params.get('view') ?? '';
  if (!isPdfViewName(view)) return `view is one of ${PDF_VIEW_NAMES.join(', ')}`;
  const budgetText = params.get('budget');
  const budget = budgetText === null ? undefined : Number(budgetText);
  if (
    budget !== undefined &&
    !(Number.isInteger(budget) && budget >= 1 && budget <= VIEW_BUDGET_MAX)
  )
    return `budget is a whole number of tokens from 1 to ${VIEW_BUDGET_MAX}`;
  const door = params.get('door') ?? 'cli';
  if (!(VIEW_DOORS as readonly string[]).includes(door))
    return `door is one of ${VIEW_DOORS.join(', ')}`;
  const q = params.get('q') ?? undefined;
  if (q !== undefined && q.length > FIND_QUERY_MAX_LENGTH)
    return `q is at most ${FIND_QUERY_MAX_LENGTH} characters`;
  const pages = params.get('pages') ?? undefined;
  return {
    view,
    door: door as ViewDoor,
    json: params.get('json') === '1',
    ...(budget === undefined ? {} : { budget }),
    ...(q === undefined ? {} : { q }),
    ...(pages === undefined ? {} : { pages }),
  };
}

export async function answerPdfView(ctx: DocumentRouteContext): Promise<Response> {
  const { segments, env } = ctx;
  const documentId = segments[2]!;
  const tabId = segments[4]!;
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  const meta = await getDocumentMeta(env, documentId);
  if (!meta) return missingDocument(ctx, documentId);
  const grant = await gateGrant(ctx, documentId, meta.ownerId, meta.teamId);
  if (!grant || (grant.tabScope !== null && grant.tabScope !== tabId))
    return deniedOnTab(ctx, meta);
  const asked = askedOf(ctx.url.searchParams);
  if (typeof asked === 'string') return invalid(asked);
  const started = Date.now();
  const read = await readPdfTabForAgent(env, documentId, tabId, pdfAskerOf(ctx));
  if (!read.ok) return notRead(read.refusal);
  const answer = pdfView(
    asked.view,
    { name: meta.name, rev: read.rev, reading: read.reading, notBaked: read.notBaked },
    {
      door: asked.door,
      ...(asked.budget === undefined ? {} : { budget: asked.budget }),
      ...(asked.pages === undefined ? {} : { pages: asked.pages }),
      ...(asked.q === undefined ? {} : { q: asked.q }),
    },
  );
  if (!answer.ok) return invalid(answer.message);
  console.info(
    `[pdf] view name=${asked.view} pages=${read.reading.pages.length} chars=${answer.text.length} ms=${
      Date.now() - started
    }`,
  );
  ctx.waitUntil?.(reportServerEvent(env, 'Agent', 'Viewed', VIEWED[asked.view]));
  const headers = { ETag: tabEtag(read.rev) };
  return asked.json ? json(answer.json, { headers }) : textPlain(answer.text, { headers });
}

/** The widths a preview is asked at: a whole number of pixels, up to the longer side's most. */
const PREVIEW_WIDTH_MOST = PDF_PREVIEW_MAX_PX;

/** One page of a PDF tab as an agent sees it, a PNG drawn from the file as Download writes it. */
export async function answerPdfPreview(ctx: DocumentRouteContext): Promise<Response> {
  const { segments, env } = ctx;
  const documentId = segments[2]!;
  const tabId = segments[4]!;
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  const meta = await getDocumentMeta(env, documentId);
  if (!meta) return missingDocument(ctx, documentId);
  const grant = await gateGrant(ctx, documentId, meta.ownerId, meta.teamId);
  if (!grant || (grant.tabScope !== null && grant.tabScope !== tabId))
    return deniedOnTab(ctx, meta);
  const params = ctx.url.searchParams;
  const page = Number(params.get('page') ?? '1');
  if (!Number.isInteger(page) || page < 1) return invalid('page is a page number, from 1');
  const width = Number(params.get('width') ?? String(PDF_PREVIEW_WIDTH_PX));
  if (!Number.isInteger(width) || width < 1 || width > PREVIEW_WIDTH_MOST)
    return invalid(`width is a whole number of pixels from 1 to ${PREVIEW_WIDTH_MOST}`);
  const started = Date.now();
  const drawn = await previewPdfTabPage(env, documentId, tabId, pdfAskerOf(ctx), { page, width });
  if (!drawn.ok)
    return notRead(drawn.refusal, drawn.pages === undefined ? {} : { pages: drawn.pages });
  console.info(
    `[pdf] preview page=${page} width=${width} bytes=${drawn.png.byteLength} ms=${Date.now() - started}`,
  );
  return new Response(drawn.png, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'image/png',
      'Cache-Control': 'no-cache',
      ETag: tabEtag(drawn.rev),
      'X-Page-Count': String(drawn.pages),
    },
  });
}
