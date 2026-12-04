'use client';

// An image watermark's picture as the pages draw it (docs/specs/034-text-documents/page-layout.md "Watermark"): its
// media read from the live state as it arrives, drawn from the state's bytes or the gallery as a picture is
// (objects.md "Where the bytes live"); each address given back once another takes its place or the surface goes.
import { useEffect, useState, type RefObject } from 'react';
import type * as Y from 'yjs';
import { TextDocumentState } from '@livedoc/text-documents';
import { debugLog } from '@/lib/debug-log';
import type { GalleryPictures } from '@/lib/text-document/text-document-gallery-pictures';

/** The address the watermark's picture is drawn from; null until it is to hand, or when there is none. */
export function useWatermarkPicture({
  liveDoc,
  ready,
  media,
  gallery,
}: {
  liveDoc: RefObject<Y.Doc | null>;
  ready: boolean;
  /** The image watermark's media key; none for a text watermark or none. */
  media: string | undefined;
  gallery: GalleryPictures;
}): string | null {
  // The address drawn, with the media it is of: an address of another media is no longer drawn.
  const [drawn, setDrawn] = useState<{ media: string; url: string } | null>(null);
  useEffect(() => {
    const doc = liveDoc.current;
    if (!ready || !doc || !media) return;
    const setUrl = (url: string) =>
      setDrawn((was) => (was?.media === media && was.url === url ? was : { media, url }));
    let gone = false;
    let shown: { key: string; give: () => void } | null = null;
    const giveBack = () => {
      shown?.give();
      shown = null;
    };
    const load = () => {
      const held = TextDocumentState.media(doc, media);
      if (!held || shown?.key === media) return;
      if (held.bytes) {
        const address = URL.createObjectURL(
          new Blob([new Uint8Array(held.bytes)], { type: held.mediaType }),
        );
        shown = { key: media, give: () => URL.revokeObjectURL(address) };
        setUrl(address);
        return;
      }
      shown = { key: media, give: () => {} };
      void gallery.gallery(held.image).then(
        (address) => {
          if (gone) {
            if (address) gallery.release(address);
            return;
          }
          if (!address) {
            debugLog('[text-document] watermark picture unavailable', { media });
            return;
          }
          shown = { key: media, give: () => gallery.release(address) };
          setUrl(address);
        },
        () => debugLog('[text-document] watermark picture unavailable', { media }),
      );
    };
    const map = TextDocumentState.mediaType(doc);
    load();
    map.observe(load);
    return () => {
      gone = true;
      map.unobserve(load);
      giveBack();
    };
  }, [liveDoc, ready, media, gallery]);
  return ready && drawn && drawn.media === media ? drawn.url : null;
}
