// The text document adapter (docs/specs/027-repositories/native-files.md "A text document's form";
// docs/specs/034-text-documents/agents-and-sync.md "Repository sync"): an ODF text document is written as its flat
// `.fodt` (or `.odt` under `[text-documents] form = "package"`), an OOXML one as its `.docx`; the bytes are the file
// the document downloads as, and the revision the one its `ETag` names (live-editing-and-storage.md "Revision and
// hash").

import { posix } from 'node:path';
import { ApiError } from '@livedoc/api-client';
import { revOfEtag } from '@livedoc/api-schema';
import { textDocumentFormatOf } from '@livedoc/document';
import type { LinkFile } from '../link-file';
import type { NativeAdapter, NativeTabRef } from './native-adapter';

const ODF_EXTENSION = { flat: '.fodt', package: '.odt' } as const;
const OOXML_EXTENSION = '.docx';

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
};
