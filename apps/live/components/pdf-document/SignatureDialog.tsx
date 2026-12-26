'use client';

// Add signature and Add initials (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): the shell's dialog with
// three ways, Draw, Type and Upload, as tabs; one colour for Draw and Type; Keep this signature; the line that a drawn
// signature proves nothing by itself; Place takes the Sign tool holding it, Cancel and Escape make nothing. What it
// decides is useSignatureForm's.
import { useEffect, useId, useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import { browserPictureDrawing } from '@/lib/pdf-document/custom-stamp-drawing';
import type { PictureDrawing } from '@/lib/pdf-document/custom-stamp-picture';
import { startPdfEngineWorker } from '@/lib/pdf-document/pdf-engine-client';
import { PDF_SIGNATURES_COPY } from '@/lib/pdf-document/pdf-signatures';
import { addMarkFont } from '@/lib/pdf-document/pdf-mark-faces';
import { browserSignatureRendering } from '@/lib/pdf-document/signature-drawing';
import {
  penWidth,
  SIGNATURE_FACES,
  SIGNATURE_WAYS,
  type SignaturePoint,
  type SignatureRendering,
  type SignatureWay,
} from '@/lib/pdf-document/signature-picture';
import { KEPT_WHERE_COPY } from '@/lib/pdf-document/keep-stamp';
import type { SignatureDialogProps } from '@/lib/pdf-document/usePdfSignTool';
import {
  SIGNATURE_BLACK,
  SIGNATURE_BLUE,
  useSignatureForm,
} from '@/lib/pdf-document/useSignatureForm';

const WAY_LABELS: Readonly<Record<SignatureWay, string>> = {
  drawn: 'Draw',
  typed: 'Type',
  uploaded: 'Upload',
};

/** The files Upload takes; their bytes decide what each is. */
const ACCEPT = '.png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml';

const FIELD =
  'h-field w-full min-w-0 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11 pointer-coarse:text-base';
const LABEL = 'flex flex-col gap-1 text-supporting text-(--office-muted)';
const CHECK =
  'flex h-row cursor-pointer items-center gap-2 text-body text-(--office-ink) pointer-coarse:h-11';
const PILL =
  'h-row rounded-control border px-3 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11';
const pill = (on: boolean) =>
  `${PILL} ${on ? 'border-(--office-focus) bg-(--office-pressed) text-(--office-ink)' : 'border-(--office-line) text-(--office-muted)'}`;

export function SignatureDialog({
  drawing,
  rendering,
  ...props
}: SignatureDialogProps & {
  drawing?: PictureDrawing<unknown>;
  rendering?: SignatureRendering;
}) {
  // Not drawn while closed: each opening begins with nothing made.
  return props.open ? <SignatureForm {...props} drawing={drawing} rendering={rendering} /> : null;
}

function SignatureForm({
  kind,
  ownerId,
  keeps,
  author,
  onClose,
  onMade,
  drawing,
  rendering,
}: SignatureDialogProps & {
  drawing?: PictureDrawing<unknown>;
  rendering?: SignatureRendering;
}) {
  const id = useId();
  const browser = useMemo(
    () => drawing ?? (browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>),
    [drawing],
  );
  const form = useSignatureForm({
    ownerId,
    keeps,
    kind,
    author,
    rendering: rendering ?? browserSignatureRendering,
    drawing: browser,
    onMade,
  });
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const word = kind === 'signature' ? 'signature' : 'initials';
  // Type's four faces, added to the page's fonts once Type is shown, so each style is drawn in its own face.
  const typing = form.way === 'typed';
  useEffect(() => {
    if (typing && typeof document.fonts?.add === 'function')
      for (const face of SIGNATURE_FACES) addMarkFont(face);
  }, [typing]);

  // A tab list's keys: Left and Right move between the ways, Home and End to the ends.
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const last = SIGNATURE_WAYS.length - 1;
    const to =
      e.key === 'ArrowRight'
        ? (at + 1) % SIGNATURE_WAYS.length
        : e.key === 'ArrowLeft'
          ? (at + last) % SIGNATURE_WAYS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (to === null) return;
    e.preventDefault();
    form.setWay(SIGNATURE_WAYS[to]!);
    tabs.current[to]?.focus();
  };

  return (
    <OfficeDialog
      helpArticle="pdfSigning"
      open
      onClose={onClose}
      title={kind === 'signature' ? 'Add signature' : 'Add initials'}
      primary={{
        label: form.making ? 'Placing…' : 'Place',
        onPress: () => void form.place(),
        disabled: !form.ready,
      }}
    >
      <div className="flex flex-col gap-4">
        <div role="tablist" aria-label={`How to make your ${word}`} className="flex gap-2">
          {SIGNATURE_WAYS.map((way, at) => (
            <button
              key={way}
              ref={(el) => {
                tabs.current[at] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${way}`}
              aria-selected={form.way === way}
              aria-controls={`${id}-panel`}
              tabIndex={form.way === way ? 0 : -1}
              onClick={() => form.setWay(way)}
              onKeyDown={(e) => onTabKey(e, at)}
              className={pill(form.way === way)}
            >
              {WAY_LABELS[way]}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${form.way}`}
          className="flex flex-col gap-3"
        >
          {form.way === 'drawn' ? (
            <SignaturePad
              label={`Draw your ${word}`}
              colour={form.colour}
              strokes={form.strokes}
              onStroke={form.addStroke}
              onClear={form.clear}
            />
          ) : null}
          {form.way === 'typed' ? (
            <>
              <label className={LABEL}>
                Name
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => form.setName(e.target.value)}
                  className={FIELD}
                />
              </label>
              <div role="radiogroup" aria-label="Style" className="grid grid-cols-2 gap-2">
                {SIGNATURE_FACES.map((face) => (
                  <button
                    key={face}
                    type="button"
                    role="radio"
                    aria-checked={form.face === face}
                    aria-label={face}
                    onClick={() => form.setFace(face)}
                    className={`h-prominent truncate rounded-control border bg-(--pdf-paper) px-3 text-left text-dialog-title outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${form.face === face ? 'border-(--office-focus) ring-2 ring-(--office-focus)' : 'border-(--office-line)'}`}
                    style={{ fontFamily: `"LiveDoc ${face}", cursive`, color: form.colour }}
                  >
                    {form.name.trim() || face}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {form.way === 'uploaded' ? (
            <>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-control border border-dashed border-(--office-line) px-3 py-4 text-center text-body">
                <span>{form.fileName ?? 'Choose a PNG, JPEG or SVG'}</span>
                <input
                  type="file"
                  accept={ACCEPT}
                  aria-label="Picture"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void form.choose(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <label className={CHECK}>
                <input
                  type="checkbox"
                  checked={form.transparent}
                  onChange={(e) => form.setTransparent(e.target.checked)}
                  className="size-icon-row accent-(--office-primary)"
                />
                Make the paper transparent
              </label>
            </>
          ) : (
            <div role="radiogroup" aria-label="Colour" className="flex items-center gap-2">
              {[
                { colour: SIGNATURE_BLACK, label: 'Black' },
                { colour: SIGNATURE_BLUE, label: 'Blue' },
              ].map((ink) => (
                <button
                  key={ink.colour}
                  type="button"
                  role="radio"
                  aria-checked={form.colour === ink.colour}
                  onClick={() => form.setColour(ink.colour)}
                  className={`${pill(form.colour === ink.colour)} flex items-center gap-2`}
                >
                  <span
                    aria-hidden="true"
                    className="size-icon-row rounded-full"
                    style={{ background: ink.colour }}
                  />
                  {ink.label}
                </button>
              ))}
              <OfficeDialogColourField
                label="Your own colour"
                value={form.colour}
                className={pill(form.colour !== SIGNATURE_BLACK && form.colour !== SIGNATURE_BLUE)}
                onPick={form.setColour}
              />
            </div>
          )}
        </div>
        <label className={CHECK}>
          <input
            type="checkbox"
            checked={form.keep}
            onChange={(e) => form.setKeep(e.target.checked)}
            aria-describedby={form.keep ? `${id}-keeps` : undefined}
            className="size-icon-row accent-(--office-primary)"
          />
          {kind === 'signature' ? 'Keep this signature' : 'Keep these initials'}
        </label>
        {form.keep ? (
          <p id={`${id}-keeps`} className="text-supporting text-(--office-muted)">
            {KEPT_WHERE_COPY[keeps]}
          </p>
        ) : null}
        <p className="text-supporting text-(--office-muted)">{PDF_SIGNATURES_COPY.provesNothing}</p>
        {form.problem ? (
          <p role="alert" className="text-body text-(--office-error)">
            {form.problem}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}

/** The pad a signature is drawn on: each stroke from a press to its letting go, drawn as it is made. */
function SignaturePad({
  label,
  colour,
  strokes,
  onStroke,
  onClear,
}: {
  label: string;
  colour: string;
  strokes: readonly (readonly SignaturePoint[])[];
  onStroke: (stroke: readonly SignaturePoint[]) => void;
  onClear: () => void;
}) {
  const drawing = useRef<SignaturePoint[] | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  const pointOf = (e: PointerEvent<HTMLCanvasElement>): SignaturePoint => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top, pressure: e.pressure };
  };
  const ink = (from: SignaturePoint, to: SignaturePoint) => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.strokeStyle = colour;
    context.lineCap = 'round';
    context.lineWidth = penWidth(to.pressure);
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  };
  // The pad sized to its box, in its own pixels, and every stroke so far drawn again in the colour chosen.
  const sized = (el: HTMLCanvasElement | null) => {
    canvas.current = el;
    if (!el) return;
    el.width = el.clientWidth;
    el.height = el.clientHeight;
    for (const stroke of strokes)
      for (let at = 1; at < stroke.length; at += 1) ink(stroke[at - 1]!, stroke[at]!);
  };

  return (
    <div className="flex flex-col gap-2">
      <canvas
        key={`${colour}-${strokes.length}`}
        ref={sized}
        role="img"
        aria-label={label}
        data-signature-pad=""
        className="h-40 w-full touch-none rounded-control border border-(--office-line) bg-(--pdf-paper)"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = [pointOf(e)];
        }}
        onPointerMove={(e) => {
          const stroke = drawing.current;
          if (!stroke) return;
          const point = pointOf(e);
          ink(stroke[stroke.length - 1]!, point);
          stroke.push(point);
        }}
        onPointerUp={() => {
          if (drawing.current) onStroke(drawing.current);
          drawing.current = null;
        }}
        onPointerCancel={() => {
          drawing.current = null;
        }}
      />
      <button
        type="button"
        onClick={onClear}
        disabled={strokes.length === 0}
        className={`${PILL} self-start border-(--office-line) text-(--office-ink) disabled:opacity-50`}
      >
        Clear
      </button>
    </div>
  );
}
