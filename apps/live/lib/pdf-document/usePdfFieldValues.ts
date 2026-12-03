'use client';

// The values people filled in, drawn into the file's fields (docs/specs/035-pdf-documents/fields.md "Filling": a value
// filled shows on the page for everyone, drawn by the file's own form). Whoever filled one, the engine is told every
// value, and then the key changes, so the pages, tiles and thumbnails drawn before are drawn again. A picture field's
// picture is read from the document first, once a key ("Picture fields"); one that cannot be read is left out, and the
// field shows as the file drew it.
import { useEffect, useState } from 'react';
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { ReadPicture } from './download-pdf';

/** A key that changes each time the engine has been told the values: empty while none was ever filled. */
export function usePdfFieldValues(
  engine: Pick<PdfEngine, 'showFieldValues'> | null,
  doc: Y.Doc | null,
  readPicture?: ReadPicture,
): string {
  const [key, setKey] = useState('');
  useEffect(() => {
    if (!engine || !doc) return;
    const root = doc.getMap('fieldValues');
    // Each picture read, by its key: read once while the document is open.
    const read = new Map<string, Promise<Uint8Array | null>>();
    const pictureOf = (key: BlobKey) => {
      let reading = read.get(key);
      if (!reading) {
        reading = readPicture
          ? readPicture(key).catch((error: unknown) => {
              debugLog(`[pdf] picture-read-failed key=${key.slice(0, 8)}`, String(error));
              read.delete(key);
              return null;
            })
          : Promise.resolve(null);
        read.set(key, reading);
      }
      return reading;
    };
    let told = 0;
    let gone = false;
    const tell = async () => {
      const values = PdfLiveChanges.fieldValues(doc);
      // Nothing filled and nothing told: the pages are as the file has them.
      if (values.length === 0 && told === 0) return;
      const now = (told += 1);
      const named = [
        ...new Set(values.flatMap((value) => (value.picture ? [value.picture.key] : []))),
      ];
      const pictures = new Map<string, Uint8Array>();
      for (const [at, bytes] of (await Promise.all(named.map(pictureOf))).entries())
        if (bytes) pictures.set(named[at]!, bytes);
      // A later tell overtook this one while its pictures were read.
      if (gone || now !== told) return;
      try {
        await engine.showFieldValues(values, pictures);
        if (!gone && now === told) setKey(`fields-${now}`);
      } catch (error) {
        debugLog(`[pdf] field-values-failed reason=${String(error)}`);
      }
    };
    const tellNow = () => void tell();
    tellNow();
    root.observeDeep(tellNow);
    return () => {
      gone = true;
      root.unobserveDeep(tellNow);
    };
  }, [engine, doc, readPicture]);
  return key;
}
