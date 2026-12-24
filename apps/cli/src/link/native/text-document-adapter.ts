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
import {
  revOfEtag,
  type TextFileMergeResponse,
  type TextFileSendResponse,
} from '@livedoc/api-schema';

/** A merge's answer, from an api older than kept threads too (no `threadsResolved`). */
type MergeAnswer = Omit<TextFileMergeResponse, 'merge'> & {
  merge: Omit<TextFileMergeResponse['merge'], 'threadsResolved' | 'repliesRemoved'> &
    Partial<Pick<TextFileMergeResponse['merge'], 'threadsResolved' | 'repliesRemoved'>>;
};
import { textDocumentFormatOf } from '@livedoc/document';
import {
  isElementNamed,
  ODF_NS,
  parseXml,
  readPackageEntries,
  textContent,
  type XmlElement,
  type XmlNode,
} from '@livedoc/office-packages';
import type { LinkFile } from '../link-file';
import type { MergeConflict, NativeAdapter, NativeTabRef } from './native-adapter';

const ODF_EXTENSION = { flat: '.fodt', package: '.odt' } as const;
const OOXML_EXTENSION = '.docx';

// What a file must start with, or hold, to be read as one: a zip package, or ODF's flat XML.
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const FLAT_ODF_ROOT = '<office:document';

// Where a package keeps its body, and the elements that are its paragraphs.
const BODY_ENTRY: Record<string, string> = { '.odt': 'content.xml', '.docx': 'word/document.xml' };
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const isParagraph = (node: XmlNode): node is XmlElement =>
  isElementNamed(node, ODF_NS.text, 'p') ||
  isElementNamed(node, ODF_NS.text, 'h') ||
  isElementNamed(node, WORD_NS, 'p');

// Every paragraph's text below the element, in document order; a paragraph's own text includes what it holds.
const paragraphsIn = (element: XmlElement): string[] =>
  element.children.flatMap((child) =>
    typeof child === 'string'
      ? []
      : isParagraph(child)
        ? [textContent(child)]
        : paragraphsIn(child),
  );

// The XML a file keeps its body in: a flat file itself, a package's body entry.
async function bodyXmlOf(bytes: Uint8Array, extension: string): Promise<Uint8Array | null> {
  if (extension === ODF_EXTENSION.flat) return bytes;
  const read = await readPackageEntries(new Uint8Array(bytes));
  return read.ok ? (read.entries.get(BODY_ENTRY[extension]!) ?? null) : null;
}

const isZip = (bytes: Uint8Array) => ZIP_SIGNATURE.every((b, i) => bytes[i] === b);
const isFlatOdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes).includes(FLAT_ODF_ROOT);

const odfExtension = (link: LinkFile) => ODF_EXTENSION[link.textDocuments.form];

// A clash the api names by LiveDoc's paragraph, as the report places it.
const paragraphConflict = ({
  paragraph,
  kind,
}: {
  paragraph: number;
  kind: MergeConflict['kind'];
}): MergeConflict => ({
  at: `¶${paragraph}`,
  kind,
});

const base = ({ documentId }: NativeTabRef) => `/documents/${encodeURIComponent(documentId)}`;

export const TEXT_DOCUMENT_ADAPTER: NativeAdapter = {
  kind: 'text-document',
  noun: 'a text document',
  merges: 'its text',
  // A text document's file holds its native tab only: other tabs are its mirror file's.
  holdsTab: () => false,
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

  textOf: async (bytes, extension) => {
    const xml = await bodyXmlOf(bytes, extension);
    if (xml === null) return null;
    const parsed = parseXml(new TextDecoder().decode(xml));
    return parsed.ok ? paragraphsIn(parsed.root) : null;
  },

  adopts: ({ path, bytes }) => {
    if (bytes === null || bytes.length > TEXT_DOCUMENT_FILE_BYTES_MAX) return false;
    const extension = posix.extname(path).toLowerCase();
    if (extension === ODF_EXTENSION.flat) return isFlatOdf(bytes);
    return (extension === ODF_EXTENSION.package || extension === OOXML_EXTENSION) && isZip(bytes);
  },

  sendWhole: async (ctx, ref, { bytes, baseRev, path, take, summary }) => {
    try {
      // An api older than kept threads answers no `file`: none kept, none removed.
      const answer = await ctx.api.json<Partial<TextFileSendResponse>>(
        `${base(ref)}/tabs/${encodeURIComponent(ref.tabId)}/changesets`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file: Buffer.from(bytes).toString('base64'),
            ...(baseRev === null ? {} : { baseRev }),
            path,
            ...(take ? { take: true } : {}),
            summary,
          }),
        },
      );
      return {
        ok: true,
        threadsResolved: answer.file?.threadsResolved ?? 0,
        threadsRemoved: answer.file?.threadsRemoved ?? 0,
        repliesRemoved: answer.file?.repliesRemoved ?? [],
        conflicts: (answer.file?.conflicts ?? []).map(paragraphConflict),
      };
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
      const answer = await ctx.api.json<MergeAnswer>(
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
      const { conflicts, unapplied, baseless, threadsResolved, repliesRemoved } = answer.merge;
      return {
        ok: true,
        conflicts: conflicts.map(paragraphConflict),
        unapplied: unapplied.map(({ kind, paragraph }) =>
          paragraph === undefined ? { kind } : { kind, at: `¶${paragraph}` },
        ),
        baseless,
        // An api older than kept threads answers none.
        threadsResolved: threadsResolved ?? 0,
        repliesRemoved: repliesRemoved ?? [],
      };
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
      { fileName, name, bytes, placement, mirrored: true, newId: ctx.newId },
      'cli',
    );
    return opened.ok
      ? { ok: true, documentId: opened.documentId, tabId: opened.tabId }
      : { ok: false, message: opened.message };
  },
};
