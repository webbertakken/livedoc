// What one operation of a PDF changeset came to (docs/specs/035-pdf-documents/agents.md "How a changeset is written"):
// its result line, or why it was refused, which refuses the whole changeset.
import type { PdfOpError, PdfOpRejection } from './pdf-ops';

export type Refused = { readonly refused: Omit<PdfOpRejection, 'line' | 'operation'> };
/** An operation's result line, its new mark's ref still to be named (`{ref}`), or why it was refused. */
export type Outcome = { readonly line: string; readonly made?: string } | Refused;

export const refused = (
  error: PdfOpError,
  message: string,
  occurrences?: PdfOpRejection['occurrences'],
): Refused => ({ refused: { error, message, ...(occurrences ? { occurrences } : {}) } });

export const isRefused = (value: object): value is Refused => 'refused' in value;
