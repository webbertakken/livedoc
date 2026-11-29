// The text document adapter (docs/specs/027-repositories/native-files.md "A text document's form";
// docs/specs/034-text-documents/agents-and-sync.md "Repository sync"): an ODF text document is written as its flat
// `.fodt` (or `.odt` under `[text-documents] form = "package"`), an OOXML one as its `.docx`; the bytes are the file
// the document downloads as, and the revision the one its `ETag` names (live-editing-and-storage.md "Revision and
// hash").

import { posix } from 'node:path';
import {
  openTextDocument,
  TEXT_DOCUMENT_FILE_BYTES_MAX,
  textDocumentRefusalWords,
} from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import { revOfEtag, type TextFileMergeResponse } from '@livedoc/api-schema';
import { textDocumentFormatOf } from '@livedoc/document';
import type { LinkFile } from '../link-file';
import type { NativeAdapter, NativeTabRef } from './native-adapter';

const ODF_EXTENSION = { flat: '.fodt', package: '.odt' } as const;
const OOXML_EXTENSION = '.docx';

// What a file must start with, or hold, to be read as one: a zip package, or ODF's flat XML.
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const FLAT_ODF_ROOT = '<office:document';

const isZip = (bytes: Uint8Array) => ZIP_SIGNATURE.every((b, i) => bytes[i] === b);
const isFlatOdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes).includes(FLAT_ODF_ROOT);

const odfExtension = (link: LinkFile) => ODF_EXTENSION[link.textDocuments.form];

const base = ({ documentId }: NativeTabRef) => `/documents/${encodeURIComponent(documentId)}`;

export const TEXT_DOCUMENT_ADAPTER: NativeAdapter = {
  kind: 'text-document',
  tabKind: 'text-document',
  extensions: [ODF_EXTENSION.flat, ODF_EXTENSION.package, OOXML_EXTENSION],

  extensionFromPath: (path, link) => {
    const extension = posix.extname(path).toLowerCase();
    if (extension === OOXML_EXTENSION) return OOXML_EXTENSION;
    if (extension === ODF_EXTENSION.flat || extension === ODF_EXTENSION.package)
      return odfExtension(link);
    return null;
  },

  extensionOf: async (ctx, ref, link) => {
    const { tab } = await ctx.api.json<{ tab: { format?: unknown } }>(
      `${base(ref)}/tabs/${encodeURIComponent(ref.tabId)}`,
    );
    return textDocumentFormatOf(tab) === 'ooxml' ? OOXML_EXTENSION : odfExtension(link);
  },

  read: async (ctx, ref, extension) => {
    const type = extension.slice(1);
    const res = await ctx.api.fetch(
      `${base(ref)}/text-documents/${encodeURIComponent(ref.tabId)}/file?type=${type}`,
    );
    if (!res.ok) throw new ApiError(res.status, await res.text());
    const rev = revOfEtag(res.headers.get('ETag'));
    // A file that names no revision cannot be recorded: a failure of this read, never a guess.
    if (rev === null) {
      ctx.log(`native-no-revision ${ref.documentId}`);
      throw new ApiError(502, JSON.stringify({ error: 'native_no_revision' }));
    }
    return { bytes: new Uint8Array(await res.arrayBuffer()), rev };
  },

  adopts: ({ path, bytes }) => {
    if (bytes === null || bytes.length > TEXT_DOCUMENT_FILE_BYTES_MAX) return false;
    const extension = posix.extname(path).toLowerCase();
    if (extension === ODF_EXTENSION.flat) return isFlatOdf(bytes);
    return (extension === ODF_EXTENSION.package || extension === OOXML_EXTENSION) && isZip(bytes);
  },

  sendWhole: async (ctx, ref, { bytes, baseRev, summary }) => {
    try {
      await ctx.api.json(`${base(ref)}/tabs/${encodeURIComponent(ref.tabId)}/changesets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: Buffer.from(bytes).toString('base64'),
          ...(baseRev === null ? {} : { baseRev }),
          summary,
        }),
      });
      return { ok: true };
    } catch (err) {
      if (!(err instanceof ApiError) || err.status === 401 || err.status >= 500) throw err;
      if (err.status === 412) return { ok: false, stale: true };
      const code = err.code ?? `http_${err.status}`;
      return {
        ok: false,
        stale: false,
        status: err.status,
        message: textDocumentRefusalWords(code),
      };
    }
  },

  merge: async (ctx, ref, { bytes, base: baseBytes, path, summary }) => {
    try {
      const answer = await ctx.api.json<TextFileMergeResponse>(
        `${base(ref)}/tabs/${encodeURIComponent(ref.tabId)}/changesets`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file: Buffer.from(bytes).toString('base64'),
            merge: true,
            ...(baseBytes === null ? {} : { base: Buffer.from(baseBytes).toString('base64') }),
            path,
            summary,
          }),
        },
      );
      const { conflicts, unapplied, baseless } = answer.merge;
      return { ok: true, conflicts: conflicts.map((c) => c.paragraph), unapplied, baseless };
    } catch (err) {
      if (!(err instanceof ApiError) || err.status === 401 || err.status >= 500) throw err;
      return {
        ok: false,
        status: err.status,
        message: textDocumentRefusalWords(err.code ?? `http_${err.status}`),
      };
    }
  },

  adopt: async (ctx, { fileName, name, bytes, placement }) => {
    const opened = await openTextDocument(
      ctx.api,
      { fileName, name, bytes, placement, newId: ctx.newId },
      'cli',
    );
    return opened.ok
      ? { ok: true, documentId: opened.documentId, tabId: opened.tabId }
      : { ok: false, message: opened.message };
  },
};
