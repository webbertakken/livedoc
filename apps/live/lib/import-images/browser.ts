// The browser half of the import image pipeline: the canvas codec and the
// session wired to the api and Offline Mode
// (docs/specs/020-import-export/import-image-pipeline.md).
// Proven end to end in the running editor; everything it composes is unit-tested.

import { sha256Hex } from '@livedoc/api-schema';
import { apiUploadImage } from '../api/images';
import { isOfflineIdSync } from '../offline/offline-store';
import { browserImageCodec } from './browser-codec';
import { createImportImageSession } from './session';
import type { ImportImageSession } from './types';
import { blobToDataUrl } from '@/lib/blob-data-url';

// One session per import: cloud documents upload to the owner's gallery,
// Offline Mode documents embed (docs/specs/006-document/offline-mode.md).
// `offline` states it outright where there is no open document to ask (an import from the
// Explorer page); otherwise the document's id decides.
export function createBrowserImportImageSession({
  ownerId,
  documentId,
  offline,
}: {
  ownerId: string;
  documentId: string | null;
  offline?: boolean;
}): ImportImageSession {
  return createImportImageSession({
    offline: offline ?? (!!documentId && isOfflineIdSync(documentId)),
    codec: browserImageCodec,
    toDataUrl: blobToDataUrl,
    upload: async (prepared, name) => {
      const bytes = await prepared.blob.arrayBuffer();
      const { image, deduped } = await apiUploadImage(ownerId, {
        bytes,
        contentType: prepared.mimeType,
        sha256: await sha256Hex(bytes),
        width: prepared.width,
        height: prepared.height,
        originalName: name,
      });
      return { imageId: image.id, deduped };
    },
  });
}
