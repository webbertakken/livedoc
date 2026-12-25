// The spreadsheet adapter (docs/specs/027-repositories/native-files.md "A spreadsheet's form", "A spreadsheet"): an ODF
// spreadsheet is written as its flat `.fods` (or `.ods` under `[spreadsheets] form = "package"`), an OOXML one as its
// `.xlsx`; the bytes are the file the spreadsheet downloads as, and the revision its workbook rev (sheet-store.md "The
// workbook rev"). One file holds every sheet tab. A changed file replaces the sheets as File › Import's Replace
// Spreadsheet does, or is merged by its rows and cells, both in the command line.

import { posix } from 'node:path';
import {
  importSpreadsheet,
  mergeSpreadsheet,
  replaceSpreadsheet,
  SPREADSHEET_FILE_BYTES_MAX,
  spreadsheetRowsOf,
} from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import { revOfEtag, type WorkbookResponse } from '@livedoc/api-schema';
import type { LinkFile } from '../link-file';
import type { NativeAdapter, NativeTabRef } from './native-adapter';

const ODF_EXTENSION = { flat: '.fods', package: '.ods' } as const;
const OOXML_EXTENSION = '.xlsx';

// What a file must start with, or hold, to be read as one: a zip package, or ODF's flat XML.
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const FLAT_ODF_ROOT = '<office:document';

const isZip = (bytes: Uint8Array) => ZIP_SIGNATURE.every((b, i) => bytes[i] === b);
const isFlatOdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes).includes(FLAT_ODF_ROOT);

const odfExtension = (link: LinkFile) => ODF_EXTENSION[link.spreadsheets.form];

const base = ({ documentId }: NativeTabRef) => `/documents/${encodeURIComponent(documentId)}`;

// The workbook's own row and rev, no cells (one request).
const workbookOf = (ctx: Parameters<NativeAdapter['read']>[0], ref: NativeTabRef) =>
  ctx.api.json<WorkbookResponse>(`${base(ref)}/workbook?rows=0-0`);

// A file that names no revision cannot be recorded: a failure of this read, never a guess.
function noRevision(ctx: Parameters<NativeAdapter['read']>[0], ref: NativeTabRef): never {
  ctx.log(`native-no-revision ${ref.documentId}`);
  throw new ApiError(502, JSON.stringify({ error: 'native_no_revision' }));
}

// The file's name as the readers take it: its path's last name.
const fileNameOf = (path: string) => posix.basename(path);

export const SPREADSHEET_ADAPTER: NativeAdapter = {
  kind: 'spreadsheet',
  noun: 'a spreadsheet',
  merges: 'its cells',
  tabKind: 'sheet',
  extensions: [ODF_EXTENSION.flat, ODF_EXTENSION.package, OOXML_EXTENSION],
  // A spreadsheet's file holds every one of its sheets.
  holdsTab: (tab) => tab.kind === 'sheet',

  extensionFromPath: (path, link) => {
    const extension = posix.extname(path).toLowerCase();
    if (extension === OOXML_EXTENSION) return OOXML_EXTENSION;
    if (extension === ODF_EXTENSION.flat || extension === ODF_EXTENSION.package)
      return odfExtension(link);
    return null;
  },

  extensionOf: async (ctx, ref, link) => {
    const { workbook } = await workbookOf(ctx, ref);
    return workbook.format === 'xlsx' ? OOXML_EXTENSION : odfExtension(link);
  },

  revisionOf: async (ctx, ref) => {
    const { rev } = await workbookOf(ctx, ref);
    return rev ?? noRevision(ctx, ref);
  },

  read: async (ctx, ref, extension) => {
    const res = await ctx.api.fetch(`${base(ref)}/workbook/file?format=${extension.slice(1)}`);
    if (!res.ok) throw new ApiError(res.status, await res.text());
    const rev = revOfEtag(res.headers.get('ETag'));
    if (rev === null) return noRevision(ctx, ref);
    return { bytes: new Uint8Array(await res.arrayBuffer()), rev };
  },

  textOf: (bytes, extension) =>
    spreadsheetRowsOf(`file${extension}`, new Uint8Array(bytes), (line) => void line),

  adopts: ({ path, bytes }) => {
    if (bytes === null || bytes.length > SPREADSHEET_FILE_BYTES_MAX) return false;
    const extension = posix.extname(path).toLowerCase();
    if (extension === ODF_EXTENSION.flat) return isFlatOdf(bytes);
    return (extension === ODF_EXTENSION.package || extension === OOXML_EXTENSION) && isZip(bytes);
  },

  sendWhole: async (ctx, ref, { bytes, baseRev, path }) => {
    const replaced = await replaceSpreadsheet(
      ctx.api,
      {
        documentId: ref.documentId,
        fileName: fileNameOf(path),
        bytes: new Uint8Array(bytes),
        baseRev,
      },
      'cli',
      ctx.log,
    );
    if (!replaced.ok) return replaced;
    for (const line of replaced.report) ctx.log(`native-replaced ${ref.documentId} ${line}`);
    return { ok: true, threadsResolved: 0, threadsRemoved: 0, repliesRemoved: [], conflicts: [] };
  },

  merge: async (ctx, ref, { bytes, base: baseBytes, path, summary }) => {
    const merged = await mergeSpreadsheet(
      ctx.api,
      {
        documentId: ref.documentId,
        fileName: fileNameOf(path),
        bytes: new Uint8Array(bytes),
        base: baseBytes && new Uint8Array(baseBytes),
        path,
        summary,
      },
      'cli',
      ctx.log,
    );
    if (!merged.ok) return { ok: false, status: merged.status, message: merged.message };
    return {
      ok: true,
      conflicts: merged.conflicts.map((at) => ({ at, kind: 'cell' })),
      unapplied: merged.unapplied,
      baseless: merged.baseless,
      threadsResolved: 0,
      repliesRemoved: [],
    };
  },

  adopt: async (ctx, { fileName, name, bytes, placement }) => {
    const made = await importSpreadsheet(
      ctx.api,
      { fileName, name, bytes: new Uint8Array(bytes), placement, mirrored: true },
      'cli',
      ctx.log,
    );
    return made.ok
      ? { ok: true, documentId: made.documentId, tabId: made.sheets[0]!.tabId }
      : { ok: false, message: made.message };
  },
};
