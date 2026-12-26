'use client';

// Add signature's and Add initials' fields (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): the way it is
// made (Draw, Type, Upload), what each holds (strokes, a name in a face, a file and whether its paper goes clear), one
// colour for Draw and Type, Keep this signature, and Place, which makes its picture, keeps it where ticked and hands
// it on. Each refusal is said in the spec's words; a file chosen while another is read wins.
import { useCallback, useMemo, useState } from 'react';
import type { SigningKind } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { SaveLocationId } from '@/lib/save-locations';
import type { PictureDrawing } from './custom-stamp-picture';
import { makeSignature, SIGNATURE_COPY } from './make-signature';
import {
  hasInk,
  signaturePicture,
  SIGNATURE_FACES,
  type SignatureFace,
  type SignatureRendering,
  type SignatureSource,
  type SignatureStroke,
  type SignatureWay,
} from './signature-picture';
import type { SignaturePlaced } from './usePdfSignTool';

/** (default) The ink a signature is made in until another is chosen: black. */
export const SIGNATURE_BLACK = '#000000';
/** (default) The other ready ink: a fountain pen's blue. */
export const SIGNATURE_BLUE = '#1d4ed8';

type Upload = { readonly bytes: Uint8Array<ArrayBuffer>; readonly name: string };

export function useSignatureForm<Held>({
  ownerId,
  keeps,
  kind,
  author,
  rendering,
  drawing,
  onMade,
}: {
  ownerId: string;
  // Where a kept one is kept, as the dialog says beside the tick.
  keeps: SaveLocationId;
  kind: SigningKind;
  // The person's display name: what Type begins with (default).
  author: string;
  // The browser's drawing of a signature and of pictures, handed in so tests draw without one.
  rendering: SignatureRendering;
  drawing: PictureDrawing<Held>;
  onMade: (placed: SignaturePlaced) => void;
}) {
  const [way, setWay] = useState<SignatureWay>('drawn');
  const [strokes, setStrokes] = useState<readonly SignatureStroke[]>([]);
  const [name, setName] = useState(author.trim());
  const [face, setFace] = useState<SignatureFace>(SIGNATURE_FACES[0]);
  const [colour, setColour] = useState(SIGNATURE_BLACK);
  const [upload, setUpload] = useState<Upload | null>(null);
  // "Make the paper transparent": ticked (default).
  const [transparent, setTransparent] = useState(true);
  // "Keep this signature": ticked (default).
  const [keep, setKeep] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  const source = useMemo<SignatureSource>(() => {
    if (way === 'drawn') return { way, strokes, colour };
    if (way === 'typed') return { way, name, face, colour };
    return { way, bytes: upload?.bytes ?? new Uint8Array(), transparent };
  }, [way, strokes, colour, name, face, upload, transparent]);

  const ready = hasInk(source) && !making;

  const choose = useCallback(async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    setProblem(null);
    setUpload({ bytes, name: file.name });
  }, []);

  const place = useCallback(async () => {
    if (!ready) return;
    setMaking(true);
    setProblem(null);
    const picture = await signaturePicture(source, rendering, drawing);
    if (!picture.ok) {
      debugLog(`[pdf] signature-refused reason=${picture.refusal}`);
      setMaking(false);
      return setProblem(SIGNATURE_COPY[picture.refusal]);
    }
    const made = await makeSignature(ownerId, { kind, picture: picture.picture, keep }, keeps);
    setMaking(false);
    if (made.ok) onMade({ stamp: made.stamp, bytes: made.bytes, way: source.way });
    else setProblem(made.problem);
  }, [ready, source, rendering, drawing, ownerId, keeps, kind, keep, onMade]);

  return {
    way,
    setWay,
    strokes,
    addStroke: (stroke: SignatureStroke) => setStrokes((drawn) => [...drawn, stroke]),
    clear: () => setStrokes([]),
    name,
    setName,
    face,
    setFace,
    colour,
    setColour,
    fileName: upload?.name ?? null,
    choose,
    transparent,
    setTransparent,
    keep,
    setKeep,
    problem,
    making,
    ready,
    place,
  };
}
