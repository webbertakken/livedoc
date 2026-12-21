// Redaction codes (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): a person's named sets of
// codes, each its words and its meaning, kept by LiveDoc for their owner; the two U.S. sets shipped; ticked codes made
// a redaction mark's overlay words. What a set is, read and checked the same by the api that keeps them and the
// browser that edits them. Pure.
import {
  PDF_OVERLAY_TEXT_MAX_CHARS,
  PDF_REDACTION_CODE_MAX_CHARS,
  PDF_REDACTION_CODE_MEANING_MAX_CHARS,
  PDF_REDACTION_CODE_SET_NAME_MAX_CHARS,
  PDF_REDACTION_CODES_MAX,
} from './limits';

/** One code: its words, the overlay words it gives, and what it means (may be empty). */
export type RedactionCode = { readonly code: string; readonly meaning: string };

/** The sets LiveDoc ships, by the key a set given from one keeps until it is changed. */
export const SHIPPED_REDACTION_CODE_SETS = ['foia', 'privacy-act'] as const;
export type ShippedRedactionCodeSet = (typeof SHIPPED_REDACTION_CODE_SETS)[number];

/** A set as it is made: what `POST /api/redaction-codes` takes. */
export type RedactionCodeSetInput = {
  readonly id: string;
  readonly name: string;
  readonly codes: readonly RedactionCode[];
};

/** A set as it is kept and listed: what `GET /api/redaction-codes` answers, oldest first. */
export type RedactionCodeSetRecord = RedactionCodeSetInput & {
  /** The shipped set it was given as, while it is unchanged; absent for one of the person's own. */
  readonly shipped?: ShippedRedactionCodeSet;
  readonly createdAt: number;
  readonly updatedAt: number;
};

/** What a change to a set sends: its name, or its codes whole. */
export type RedactionCodeSetPatch = {
  readonly name?: string;
  readonly codes?: readonly RedactionCode[];
};

export type RedactionCodesRefusal = 'redaction_codes_invalid';

export type RedactionCodesRead<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly refusal: RedactionCodesRefusal };

const ID = /^codes-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const invalid = { ok: false, refusal: 'redaction_codes_invalid' } as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A name or a code's words trimmed, where it is one: not empty, at most `max` characters. */
function labelOf(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const label = v.trim();
  return label !== '' && label.length <= max ? label : null;
}

function codeOf(v: unknown): RedactionCode | null {
  if (!isRecord(v)) return null;
  const code = labelOf(v.code, PDF_REDACTION_CODE_MAX_CHARS);
  const meaning = v.meaning === undefined ? '' : v.meaning;
  if (!code || typeof meaning !== 'string') return null;
  const trimmed = meaning.trim();
  return trimmed.length <= PDF_REDACTION_CODE_MEANING_MAX_CHARS ? { code, meaning: trimmed } : null;
}

/** Codes where they are a set's: each one, words once, at most `PDF_REDACTION_CODES_MAX`; else null. */
function codesOf(v: unknown): RedactionCode[] | null {
  if (!Array.isArray(v) || v.length > PDF_REDACTION_CODES_MAX) return null;
  const codes = v.map(codeOf);
  if (codes.some((code) => code === null)) return null;
  const kept = codes as RedactionCode[];
  return new Set(kept.map(({ code }) => code)).size === kept.length ? kept : null;
}

/** The codes of a set joined as a mark's overlay words. */
const wordsOf = (codes: readonly RedactionCode[]): string =>
  codes.map(({ code }) => code).join(', ');

export const RedactionCodes = {
  /** Whether an id is a set's: `codes-` and a uuid, as the browser and the api mint it. */
  isId: (id: string): boolean => ID.test(id),

  /** A set to make, read from what was sent; trimmed. */
  input: (v: unknown): RedactionCodesRead<RedactionCodeSetInput> => {
    if (!isRecord(v) || typeof v.id !== 'string' || !ID.test(v.id)) return invalid;
    const name = labelOf(v.name, PDF_REDACTION_CODE_SET_NAME_MAX_CHARS);
    const codes = codesOf(v.codes);
    if (!name || !codes) return invalid;
    return { ok: true, value: { id: v.id, name, codes } };
  },

  /** A change read from what was sent: a name, or codes whole, one at least; trimmed. */
  patch: (v: unknown): RedactionCodesRead<RedactionCodeSetPatch> => {
    if (!isRecord(v) || (v.name === undefined && v.codes === undefined)) return invalid;
    const name =
      v.name === undefined ? undefined : labelOf(v.name, PDF_REDACTION_CODE_SET_NAME_MAX_CHARS);
    const codes = v.codes === undefined ? undefined : codesOf(v.codes);
    if (name === null || codes === null) return invalid;
    return {
      ok: true,
      value: { ...(name !== undefined ? { name } : {}), ...(codes !== undefined ? { codes } : {}) },
    };
  },

  /** Codes as kept, read back where they are a set's; null where what is kept is not. */
  kept: codesOf,

  /** The ticked codes as a mark's overlay words, in their set's order; null past `PDF_OVERLAY_TEXT_MAX_CHARS`. */
  overlayWords: (codes: readonly RedactionCode[]): string | null => {
    const words = wordsOf(codes);
    return words.length <= PDF_OVERLAY_TEXT_MAX_CHARS ? words : null;
  },
} as const;
