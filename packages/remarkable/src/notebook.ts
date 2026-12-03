// A notebook file, `.rmdoc` (docs/specs/020-import-export/remarkable-import.md "The notebook file"): a zip read by the
// shared zip reader of Office packages, under its budgets and its entry-name rules. One `<id>.metadata` and its
// `<id>.content` make it a notebook; its pages are `<id>/<pageId>.rm` in the content's page order.
import { readPackageEntries } from '@livedoc/office-packages';
import { isRecord } from '@livedoc/document';
import { notebookDocumentName } from './name';
import { readPage, type RmPageRead } from './page';
import { RM_REJECTION_COPY, type RmFileRejection } from './rejections';

export type RmNotebookPage = {
  readonly id: string;
  readonly number: number;
  readonly read: RmPageRead;
};

/** The PDF or EPUB an annotated notebook writes on, kept when the caller asks for it. */
export type RmAnnotated = { readonly kind: 'pdf' | 'epub'; readonly bytes?: Uint8Array };

export type RmNotebook = {
  readonly id: string;
  /** The document's name: the visible name collapsed and capped, or "reMarkable notebook, <date>". */
  readonly name: string;
  /** Milliseconds since 1970, when the notebook says and it is a number. */
  readonly createdAt?: number;
  readonly modifiedAt?: number;
  readonly pages: readonly RmNotebookPage[];
  readonly annotated?: RmAnnotated;
};

export type RmNotebookRead =
  | { readonly ok: true; readonly notebook: RmNotebook }
  | { readonly ok: false; readonly rejection: RmFileRejection; readonly message: string };

export type ReadNotebookOptions = {
  /** Read an annotated notebook (its PDF's bytes kept) rather than refuse it: the CLI's annotated board path. */
  readonly annotated?: 'refuse' | 'read';
};

const refused = (rejection: RmFileRejection): RmNotebookRead => ({
  ok: false,
  rejection,
  message: RM_REJECTION_COPY[rejection],
});

const METADATA = /^([^/]+)\.metadata$/;
// Never read: page thumbnails, and what an annotated notebook writes on unless asked for.
const NEVER_READ = [/\.thumbnails\//, /\.(png|jpe?g)$/i];
const WRITTEN_ON = [/\.pdf$/i, /\.epub$/i];

const parseJson = (bytes: Uint8Array): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
};

/** A date the tablet writes as milliseconds, a string or a number; anything else is no date. */
function msOf(value: unknown): number | undefined {
  const ms = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : undefined;
}

type ContentPage = { id: string; order: string; deleted: boolean };

function cPagesOf(content: Record<string, unknown>): string[] | null {
  const cPages = content['cPages'];
  if (!isRecord(cPages) || !Array.isArray(cPages['pages'])) return null;
  const pages: ContentPage[] = [];
  for (const p of cPages['pages']) {
    if (!isRecord(p) || typeof p['id'] !== 'string') continue;
    const idx = p['idx'];
    const order = isRecord(idx) && typeof idx['value'] === 'string' ? idx['value'] : '';
    const deleted = isRecord(p['deleted']) && Boolean(p['deleted']['value']);
    pages.push({ id: p['id'], order, deleted });
  }
  return pages
    .filter((p) => !p.deleted)
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))
    .map((p) => p.id);
}

/** The page order: the content's `cPages` (by index, deleted ones out), else its older `pages` list, else the page
 *  entries by name. */
function pageOrder(
  content: Record<string, unknown>,
  id: string,
  entries: Iterable<string>,
): string[] {
  const fromCPages = cPagesOf(content);
  if (fromCPages) return fromCPages;
  const pages = content['pages'];
  if (Array.isArray(pages)) return pages.filter((p): p is string => typeof p === 'string');
  const prefix = `${id}/`;
  return [...entries]
    .filter((name) => name.startsWith(prefix) && name.endsWith('.rm'))
    .map((name) => name.slice(prefix.length, -'.rm'.length))
    .filter((pageId) => !pageId.includes('/'))
    .sort();
}

const EMPTY_PAGE: RmPageRead = {
  ok: true,
  page: {
    lines: [],
    layers: { withLines: 0, hidden: 0 },
    unknownBlocks: 0,
    unreadableBlocks: 0,
    glyphs: 0,
  },
};

/** A notebook's bytes read: its name, dates and pages, or the rejection that refuses the file. */
export async function readNotebook(
  bytes: Uint8Array<ArrayBuffer>,
  options: ReadNotebookOptions = {},
): Promise<RmNotebookRead> {
  const keepWrittenOn = options.annotated === 'read';
  const read = await readPackageEntries(bytes, undefined, [
    ...NEVER_READ,
    ...(keepWrittenOn ? [] : WRITTEN_ON),
  ]);
  if (!read.ok)
    return refused(read.rejection === 'package_too_large' ? 'notebook-too-big' : 'zip-damaged');
  const { entries, dropped } = read;
  const ids = [...entries.keys()]
    .map((name) => METADATA.exec(name)?.[1])
    .filter((id): id is string => id !== undefined);
  const id = ids.length === 1 ? ids[0]! : null;
  if (!id || !entries.has(`${id}.content`)) return refused('no-notebooks');
  const metadata = parseJson(entries.get(`${id}.metadata`)!);
  const content = parseJson(entries.get(`${id}.content`)!);
  if (!metadata || !content) return refused('zip-damaged');
  if (metadata['type'] !== undefined && metadata['type'] !== 'DocumentType')
    return refused('no-notebooks');

  const kind =
    content['fileType'] === 'pdf' || content['fileType'] === 'epub' ? content['fileType'] : null;
  const writtenOn = (['pdf', 'epub'] as const).find(
    (k) => entries.has(`${id}.${k}`) || dropped.includes(`${id}.${k}`),
  );
  const annotatedKind = kind ?? writtenOn;
  if (annotatedKind && !keepWrittenOn) return refused('annotated-pdf');

  const createdAt = msOf(metadata['createdTime']);
  const modifiedAt = msOf(metadata['lastModified']);
  const visibleName = typeof metadata['visibleName'] === 'string' ? metadata['visibleName'] : '';
  const pages = pageOrder(content, id, entries.keys()).map((pageId, i) => {
    const page = entries.get(`${id}/${pageId}.rm`);
    return { id: pageId, number: i + 1, read: page ? readPage(page) : EMPTY_PAGE };
  });
  const annotatedBytes = annotatedKind ? entries.get(`${id}.${annotatedKind}`) : undefined;
  return {
    ok: true,
    notebook: {
      id,
      name: notebookDocumentName(visibleName, createdAt),
      ...(createdAt !== undefined ? { createdAt } : {}),
      ...(modifiedAt !== undefined ? { modifiedAt } : {}),
      pages,
      ...(annotatedKind
        ? {
            annotated: {
              kind: annotatedKind,
              ...(annotatedBytes ? { bytes: annotatedBytes } : {}),
            },
          }
        : {}),
    },
  };
}
