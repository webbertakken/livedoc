// The copy of the stored file the pages are drawn from when they cannot be drawn from the file itself: a person's
// layers set as they ask (reading-surface.md "Layers"), and each picture field's value written as its face, as the
// bake will write it (fields.md "Picture fields": how every reader draws it). Written by the writer as an addition to
// its own copy; the stored file is never touched.
import type { PDF } from '@libpdf/core';
import type { FieldValue } from '../field-value';
import { placePicture } from './picture-fields';
import { setLayers } from './writer';

/** What the copy is asked to show. */
export type DrawingAsked = {
  /** The layers a person turned off, every other on; null where they asked nothing of the layers. */
  readonly hidden: ReadonlySet<string> | null;
  /** The values of the file's picture fields. */
  readonly pictures: readonly FieldValue[];
  /** The bytes of each picture the values name, by key, as far as they were read. */
  readonly bytes: ReadonlyMap<string, Uint8Array>;
};

/** The copy: its bytes, null where nothing of it differs from the file; whether its layers were set; pictures not read. */
export type DrawingCopy = {
  readonly bytes: Uint8Array<ArrayBuffer> | null;
  readonly layered: boolean;
  readonly missing: number;
};

/** The copy as asked, from the writer's own copy of the file; null where the writer cannot write it. */
export async function drawingCopy(
  pdf: PDF | null,
  asked: DrawingAsked,
): Promise<DrawingCopy | null> {
  if (!pdf) return null;
  try {
    const layered = asked.hidden !== null && setLayers(pdf, asked.hidden);
    let missing = 0;
    let placed = 0;
    for (const { field, picture } of asked.pictures) {
      const bytes = picture ? (asked.bytes.get(picture.key) ?? null) : null;
      // A picture not read yet leaves its field as the file drew it.
      if (picture && !bytes) missing += 1;
      else if (placePicture(pdf, field, picture ?? null, bytes)) placed += 1;
    }
    if (!layered && placed === 0) return { bytes: null, layered, missing };
    return { bytes: new Uint8Array(await pdf.save({ incremental: true })), layered, missing };
  } catch {
    return null;
  }
}
