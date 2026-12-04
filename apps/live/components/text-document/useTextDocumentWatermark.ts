'use client';

// Insert > Watermark (docs/specs/034-text-documents/page-layout.md "Watermark"): the document's watermark, read live
// from the document map (anyone's change, an undo), and set or taken away as one undo step, counted when it changed;
// an image watermark's picture chosen as Replace image brings one, and drawn from the state's media.
// An Editor's only (the panel is offered to no other); everyone's pages draw it.
import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import type { EditorView } from 'prosemirror-view';
import type * as Y from 'yjs';
import {
  TextDocumentState,
  Watermarks,
  type TextDocumentFormat,
  type Watermark,
} from '@livedoc/text-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { GalleryPictures } from '@/lib/text-document/text-document-gallery-pictures';
import { ownPictureSize } from '@/lib/text-document/text-document-picture-insert';
import { applyWatermark } from '@/lib/text-document/text-document-watermark';
import type { Bringing, PictureBring } from './useTextDocumentPictures';
import { useWatermarkPicture } from './useWatermarkPicture';

export function useTextDocumentWatermark({
  view,
  liveDoc,
  ready,
  writes,
  format,
  gallery,
  bring,
}: {
  view: EditorView | null;
  liveDoc: RefObject<Y.Doc | null>;
  ready: boolean;
  writes: boolean;
  format: TextDocumentFormat;
  // How an image watermark's picture is read from the gallery.
  gallery: GalleryPictures;
  // How an image watermark's picture is brought: the picker, or the file chooser without image storage.
  bring: PictureBring;
}) {
  const [watermark, setWatermark] = useState<Watermark | undefined>(undefined);
  useEffect(() => {
    const doc = liveDoc.current;
    if (!ready || !doc) return;
    const meta = TextDocumentState.metaType(doc);
    const read = () => setWatermark(TextDocumentState.watermark(doc));
    read();
    meta.observe(read);
    return () => meta.unobserve(read);
  }, [liveDoc, ready]);

  const apply = useCallback(
    (next: Watermark | undefined) => {
      const doc = liveDoc.current;
      if (!writes || !doc || !view || view.isDestroyed) return;
      if (applyWatermark(view, doc, next)) track('Tab', 'Changed', 'TextDocumentWatermark');
    },
    [liveDoc, view, writes],
  );

  // A picture brought becomes the watermark at 100%, faded, its own size fitted to the first section's text area.
  const bringing = useMemo(
    (): Bringing => ({
      most: 1,
      put:
        ({ key, pixels }) =>
        () => {
          const doc = liveDoc.current;
          if (!writes || !doc) return false;
          const { setup } = TextDocumentState.section(doc, format);
          const area = {
            width: setup.width - setup.margins.left - setup.margins.right,
            height: setup.height - setup.margins.top - setup.margins.bottom,
          };
          TextDocumentState.setWatermark(doc, Watermarks.image(key, ownPictureSize(pixels), area));
          debugLog('[text-document] watermark', { change: 'set', kind: 'image', key });
          return true;
        },
      placed: () => track('Tab', 'Changed', 'TextDocumentWatermark'),
    }),
    [liveDoc, writes, format],
  );
  const selectImage = useCallback(() => {
    if (!writes) return;
    if (bring.storage === 'ready') bring.openPicker('upload', bringing);
    else bring.chooseFile(bringing);
  }, [writes, bring, bringing]);

  const picture = useWatermarkPicture({
    liveDoc,
    ready,
    media: Watermarks.mediaOf(watermark),
    gallery,
  });

  return { watermark, apply, picture, selectImage };
}
