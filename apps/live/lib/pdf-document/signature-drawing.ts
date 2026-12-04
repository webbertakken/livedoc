// The browser's drawing of a drawn signature (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): strokes
// drawn on a canvas twice the pad's size, the pen's width by its pressure; a name set in a script face of the mark
// faces, once the face has loaded; each cropped to its ink on clear paper and encoded as a PNG. An upload's paper made
// clear, pixel by pixel. What is decided about the picture is signature-picture.ts's.
import { debugLog } from '@/lib/debug-log';
import { addMarkFont } from './pdf-mark-faces';
import {
  inkBounds,
  paperCleared,
  penWidth,
  type SignatureFace,
  type SignatureRendering,
  type SignatureStroke,
} from './signature-picture';

/** (default) Canvas pixels a pad pixel: strokes drawn at twice the size they were made at. */
const STROKE_SCALE = 2;

/** (default) The size a typed name is set at, in canvas pixels. */
const TYPED_PX = 120;

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

async function pngOf(canvas: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer> | null> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** The canvas cropped to its ink, as a PNG; null where nothing was drawn on it. */
async function croppedPng(canvas: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer> | null> {
  const context = canvas.getContext('2d')!;
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const box = inkBounds({ rgba: data, width: canvas.width, height: canvas.height });
  if (!box) return null;
  const cropped = canvasOf(box.width, box.height);
  cropped
    .getContext('2d')!
    .drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
  return pngOf(cropped);
}

async function strokes(
  drawn: readonly SignatureStroke[],
  colour: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const points = drawn.flat();
  if (points.length === 0) return null;
  const right = Math.max(...points.map((point) => point.x)) + penWidth(1);
  const bottom = Math.max(...points.map((point) => point.y)) + penWidth(1);
  const canvas = canvasOf(right * STROKE_SCALE, bottom * STROKE_SCALE);
  const context = canvas.getContext('2d')!;
  context.scale(STROKE_SCALE, STROKE_SCALE);
  context.strokeStyle = colour;
  context.fillStyle = colour;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of drawn) {
    const [first] = stroke;
    if (!first) continue;
    if (stroke.length === 1) {
      context.beginPath();
      context.arc(first.x, first.y, penWidth(first.pressure) / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    // Each segment its own width, so the line swells and thins with the pressure.
    for (let at = 1; at < stroke.length; at += 1) {
      const from = stroke[at - 1]!;
      const to = stroke[at]!;
      context.beginPath();
      context.lineWidth = penWidth(to.pressure);
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
    }
  }
  return croppedPng(canvas);
}

async function typed(
  name: string,
  face: SignatureFace,
  colour: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  addMarkFont(face);
  const font = `${TYPED_PX}px "LiveDoc ${face}"`;
  await document.fonts.load(font, name).catch((error: unknown) => {
    debugLog(`[pdf] faces-failed face=${face}`, String(error));
  });
  const measure = canvasOf(1, 1).getContext('2d')!;
  measure.font = font;
  const width = measure.measureText(name).width + TYPED_PX;
  const canvas = canvasOf(width, TYPED_PX * 2);
  const context = canvas.getContext('2d')!;
  context.font = font;
  context.fillStyle = colour;
  context.textBaseline = 'middle';
  context.fillText(name, TYPED_PX / 2, TYPED_PX);
  return croppedPng(canvas);
}

async function cleared(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = canvasOf(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    context.putImageData(
      new ImageData(paperCleared(image.data), canvas.width, canvas.height),
      0,
      0,
    );
    return pngOf(canvas);
  } catch (error) {
    debugLog('[pdf] signature-refused reason=unreadable', String(error));
    return null;
  }
}

/** The browser's rendering of a drawn signature's three ways. */
export const browserSignatureRendering: SignatureRendering = { strokes, typed, cleared };
