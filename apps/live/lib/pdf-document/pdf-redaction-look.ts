// A redaction mark's look when applied changed in its Properties (docs/specs/035-pdf-documents/redaction-and-
// protection.md "A redaction mark"): its fill, or none; its overlay words, emptied taking the overlay away; and, while
// it has words, their font, size, colour, repeat and alignment. One change; a file's own mark becomes LiveDoc's in it.
import type * as Y from 'yjs';
import {
  PdfChange,
  PDF_OVERLAY_TEXT_MAX_CHARS,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
  RedactionLook,
  type Mark,
  type OverlayAlign,
  type RedactionMark,
  type RedactionOverlay,
} from '@livedoc/pdf-documents';
import { adopting, changeAsOne, markIn } from './pdf-mark-change';

/** What of a redaction's overlay a person changes at once: its words, or one of their looks. */
export type OverlayAsked =
  | { readonly words: string }
  | { readonly font: string | null }
  | { readonly size: number }
  | { readonly colour: string }
  | { readonly repeat: boolean }
  | { readonly align: OverlayAlign };

/** What a person changes of a redaction's look when applied: its fill (null for none), or its overlay. */
export type RedactionLookAsked =
  { readonly fill: string | null } | { readonly overlay: OverlayAsked };

/** The part changed, as its log and telemetry name it. */
export const lookPart = (asked: RedactionLookAsked): string =>
  'fill' in asked ? 'fill' : Object.keys(asked.overlay)[0]!;

/** A size typed: whole points within a Text's sizes; null for what is none. */
export function overlaySizeTyped(typed: string): number | null {
  const size = Math.round(Number(typed.trim().replace(',', '.')));
  return typed.trim() !== '' &&
    Number.isFinite(size) &&
    size >= PDF_TEXT_SIZE_MIN_PT &&
    size <= PDF_TEXT_SIZE_MAX_PT
    ? size
    : null;
}

/**
 * The overlay `asked` makes of `held`: words emptied take it away (null); words on none start in the first look; a
 * look asked of no overlay changes nothing (undefined).
 */
export function overlayAfter(
  held: RedactionOverlay | undefined,
  asked: OverlayAsked,
): RedactionOverlay | null | undefined {
  if ('words' in asked) {
    const words = asked.words.slice(0, PDF_OVERLAY_TEXT_MAX_CHARS);
    if (!/\S/.test(words)) return held ? null : undefined;
    return held ? { ...held, words } : (RedactionLook.overlay(words) ?? undefined);
  }
  if (!held) return undefined;
  const font = 'font' in asked ? asked.font : (held.font ?? null);
  const repeat = 'repeat' in asked ? asked.repeat : held.repeat === true;
  const align = 'align' in asked ? asked.align : (held.align ?? 'centre');
  const parsed = RedactionLook.parse({
    overlay: {
      words: held.words,
      size: 'size' in asked ? asked.size : held.size,
      colour: 'colour' in asked ? asked.colour.toLowerCase() : held.colour,
      ...(font ? { font } : {}),
      ...(repeat ? { repeat: true } : {}),
      ...(align === 'centre' ? {} : { align }),
    },
  });
  return parsed?.overlay;
}

const same = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

/** The change `asked` makes to a redaction mark; null where it changes nothing. */
function changeOf(mark: RedactionMark, asked: RedactionLookAsked, now: number): PdfChange | null {
  if ('fill' in asked) {
    const fill = asked.fill?.toLowerCase() ?? null;
    if (fill === (mark.fill ?? null)) return null;
    return fill === null
      ? { root: 'marks', id: mark.id, set: { modifiedAt: now }, unset: ['fill'] }
      : PdfChange.changeMark(mark.id, { fill, modifiedAt: now });
  }
  const overlay = overlayAfter(mark.overlay, asked.overlay);
  if (overlay === undefined || same(overlay, mark.overlay ?? null)) return null;
  return overlay === null
    ? { root: 'marks', id: mark.id, set: { modifiedAt: now }, unset: ['overlay'] }
    : PdfChange.changeMark(mark.id, { overlay, modifiedAt: now });
}

/** The redaction mark of `id` given the look `asked`, as one change; answers whether it changed. */
export function changeRedactionLook(
  doc: Y.Doc,
  id: string,
  asked: RedactionLookAsked,
  now: number,
  fileOwn: ReadonlyMap<string, Mark>,
): boolean {
  const mark = markIn(doc, id, fileOwn);
  if (!mark || mark.kind !== 'redaction') return false;
  const change = changeOf(mark, asked, now);
  return change ? changeAsOne(doc, [...adopting(doc, mark), change]) : false;
}
