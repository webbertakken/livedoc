// A PDF document changeset applied (docs/specs/035-pdf-documents/agents.md "Changesets", "How a changeset is
// written"): every operation in order, each against what the ones before it left, in one transaction by a client of
// its own on the live changes as they stand, text found in the file as a view reads it. One refusal refuses the
// changeset and nothing is answered to write; otherwise the update to send the room, a result line an operation, the
// undo step a revert needs, and the threads it began, which a revert resolves.
import * as Y from 'yjs';
import type { BlobKey, OfficeComment } from '@livedoc/document';
import { UndoSteps, type UndoStep } from '@livedoc/live-updates';
import { FieldBehaviour } from '../field-scripts';
import type { PageField } from '../file-field';
import { PdfLiveChanges } from '../live-changes';
import { MadeMarks, TEXT_MARK_LOOKS, type MarkBy } from '../made-marks';
import type { Box } from '../mark';
import { markOfRef, markRefs } from '../mark-refs';
import type { PageName } from '../page-name';
import { PageReading, type PageTurn } from '../page-reading';
import type { PageText } from '../page-text';
import { PdfChange } from '../pdf-change';
import { TextFind } from '../text-find';
import { TextRange, type TextSpan } from '../text-range';
import { PdfThreads } from '../threads';
import { AGENT_PDF_ORIGIN, applyEditing, type EditingContext } from './editing';
import { replaceText } from './replace-text';
import type { PdfChangesetBox } from './text-boxes-read';
import { isRefused, refused, type Outcome, type Refused } from './outcome';
import {
  EDITING_OPS,
  type PdfOp,
  type PdfOpLine,
  type PdfOpRejection,
  type PdfTextTarget,
} from './pdf-ops';

export { AGENT_PDF_ORIGIN } from './editing';

/** A page as the changeset finds text on it: its stored name, its text, its box and the file's turn of it. */
export type PdfChangesetPage = {
  readonly name: PageName;
  readonly text: PageText | null;
  /** Its crop box in page space. */
  readonly box: Box;
  readonly turn: PageTurn;
};

export type PdfChangesetInput = {
  /** The live changes' updates as stored. */
  readonly state: readonly Uint8Array[];
  /** The stored file the live changes stand on: named the first time anything is changed. */
  readonly stored: { readonly blob: BlobKey; readonly pages: number };
  /** The file's pages as a view reads them, in the live changes' order. */
  readonly pages: readonly PdfChangesetPage[];
  /** Every place of every field the file shows. */
  readonly fields: readonly PageField[];
  /** The marks only the file holds: their ids, and whether locked. */
  readonly fileMarks: readonly { readonly id: string; readonly locked: boolean }[];
  readonly ops: readonly PdfOpLine[];
  /** The token's owner: the author of its marks, comments and values. */
  readonly author: { readonly key: string; readonly name: string; readonly colour: string };
  /** Whether the owner may edit; a Participant reviews. */
  readonly edits: boolean;
  /** The stored file's pages by name in its own order, and each one's own turn. */
  readonly storedFile: EditingContext['storedFile'];
  /** The stored file's bookmarks, each with its id, as the engine reads them. */
  readonly outline: EditingContext['outline'];
  /** The stored file's own label ranges; null where they were not read. */
  readonly fileLabels: EditingContext['fileLabels'];
  /** Whether the stored file holds a certificate signature, which an Editing operation invalidates. */
  readonly signed: boolean;
  /** The pages' own text boxes by stored page name, for replace-text; absent where the changeset holds none. */
  readonly boxes?: ReadonlyMap<PageName, readonly PdfChangesetBox[]>;
  /** The PDF documents insert-from names, by id, each as its bake was kept. */
  readonly insertFiles?: EditingContext['insertFiles'];
  readonly now: number;
  readonly newId: () => string;
};

export type PdfChangesetApplied = {
  readonly ok: true;
  readonly results: readonly string[];
  /** The update to send the room; null when the operations changed nothing. */
  readonly update: Uint8Array | null;
  readonly step: UndoStep;
  /** The threads it began, resolved on revert. */
  readonly threads: readonly string[];
};

export type PdfChangesetRefused = { readonly ok: false } & PdfOpRejection;

type Context = Omit<PdfChangesetInput, 'boxes'> & {
  readonly doc: Y.Doc;
  readonly threads: string[];
  readonly boxes: Map<PageName, PdfChangesetBox[]> | null;
};

/** The one occurrence of the target's text: its page, its selection and where it starts; or why not one. */
function found(ctx: Context, target: PdfTextTarget) {
  if (target.page !== null && target.page > ctx.pages.length)
    return refused(
      'page_not_found',
      `the PDF has ${ctx.pages.length} ${ctx.pages.length === 1 ? 'page' : 'pages'}; page ${target.page} is none of them`,
    );
  const hits: { number: number; page: PdfChangesetPage; text: PageText; span: TextSpan }[] = [];
  for (const [index, page] of ctx.pages.entries()) {
    if (target.page !== null && target.page !== index + 1) continue;
    if (!page.text) continue;
    for (const span of TextFind.spans(page.text.text, target.text))
      hits.push({ number: index + 1, page, text: page.text, span });
  }
  const where = target.page === null ? '' : ` on page ${target.page}`;
  if (hits.length === 0)
    return refused('text_not_found', `"${target.text}" is nowhere${where} in the PDF`);
  if (hits.length > 1)
    return refused(
      'text_ambiguous',
      `"${target.text}" is in the PDF ${hits.length} times${where}; quote more of it, or name its page with --page`,
      hits.map((hit) => {
        const [start, end] = TextRange.line(hit.text, hit.span[0]);
        return { page: hit.number, line: hit.text.text.slice(start, end).trim() };
      }),
    );
  const [hit] = hits as [(typeof hits)[number]];
  const quads = TextRange.quads(hit.text, [hit.span]);
  return {
    number: hit.number,
    page: hit.page,
    selection: { text: TextRange.copied(hit.text, [hit.span]), quads },
  };
}

const byOf = (ctx: Context): MarkBy => ({
  author: ctx.author.name,
  authorKey: ctx.author.key,
  now: ctx.now,
  id: ctx.newId(),
});

const commentOf = (ctx: Context, words: string): OfficeComment => ({
  id: ctx.newId(),
  text: words,
  at: ctx.now,
  author: { key: ctx.author.key, name: ctx.author.name, colour: ctx.author.colour },
});

const where = (ctx: Context, page: PdfChangesetPage) => ({ page: page.name, stored: ctx.stored });

/** Every mark's id a ref may name: LiveDoc's, the file's own, and those a thread is kept by. */
const markIds = (ctx: Context): string[] => [
  ...PdfLiveChanges.marks(ctx.doc).map((mark) => mark.id),
  ...ctx.fileMarks.map((mark) => mark.id),
  ...PdfThreads.read(ctx.doc).map((thread) => thread.mark),
];

const markOf = (ctx: Context, ref: string): string | Refused =>
  markOfRef(markIds(ctx), ref) ??
  refused('ref_not_found', `${ref} names no one mark; read the marks view for refs`);

const limitRefusal = (reason: string): Refused =>
  reason === 'pdf_certified'
    ? refused('pdf_certified', 'the file is certified against this change')
    : refused('pdf_too_many_marks', 'the PDF holds as many marks as it may');

const MARK_RESULTS = {
  highlight: 'highlighted',
  underline: 'underlined',
  strikeout: 'struck through',
  squiggly: 'underlined',
} as const;

function mark(ctx: Context, op: Extract<PdfOp, { op: 'mark' }>): Outcome {
  const hit = found(ctx, op.target);
  if (isRefused(hit)) return hit;
  const made = MadeMarks.text(
    ctx.doc,
    op.kind,
    where(ctx, hit.page),
    hit.selection,
    byOf(ctx),
    TEXT_MARK_LOOKS[op.kind],
    AGENT_PDF_ORIGIN,
  );
  if (!made.ok) return limitRefusal(made.reason);
  return {
    line: `${MARK_RESULTS[op.kind]} {ref} page ${hit.number} ${JSON.stringify(hit.selection.text)}`,
    made: made.mark.id,
  };
}

function note(ctx: Context, op: Extract<PdfOp, { op: 'note' }>): Outcome {
  let page: PdfChangesetPage;
  let number: number;
  let at: { x: number; y: number };
  if (op.at.kind === 'text') {
    const hit = found(ctx, op.at.target);
    if (isRefused(hit)) return hit;
    [page, number] = [hit.page, hit.number];
    const [x1, y1] = hit.selection.quads[0]!;
    at = { x: x1, y: y1 };
  } else {
    if (op.at.page > ctx.pages.length)
      return refused(
        'page_not_found',
        `the PDF has ${ctx.pages.length} pages; page ${op.at.page} is none of them`,
      );
    [page, number] = [ctx.pages[op.at.page - 1]!, op.at.page];
    const reading = PageReading.of(page.box, page.turn);
    const [left, , , top] = PageReading.box(reading);
    at = PageReading.toPage(reading, { x: left + op.at.x, y: top - op.at.y });
  }
  const made = MadeMarks.note(
    ctx.doc,
    { ...where(ctx, page), reading: PageReading.of(page.box, page.turn) },
    at,
    byOf(ctx),
    commentOf(ctx, op.words),
    AGENT_PDF_ORIGIN,
  );
  if (!made.ok) return limitRefusal(made.reason);
  ctx.threads.push(made.mark.id);
  return { line: `noted {ref} page ${number}`, made: made.mark.id };
}

function comment(ctx: Context, op: Extract<PdfOp, { op: 'comment' }>): Outcome {
  if (op.on.kind === 'text') {
    const hit = found(ctx, op.on.target);
    if (isRefused(hit)) return hit;
    const made = MadeMarks.commented(
      ctx.doc,
      where(ctx, hit.page),
      hit.selection,
      byOf(ctx),
      commentOf(ctx, op.words),
      AGENT_PDF_ORIGIN,
    );
    if (!made.ok) return limitRefusal(made.reason);
    ctx.threads.push(made.mark.id);
    return { line: `commented {ref} page ${hit.number}`, made: made.mark.id };
  }
  const id = markOf(ctx, op.on.ref);
  if (typeof id !== 'string') return id;
  const words = commentOf(ctx, op.words);
  const replied = PdfThreads.one(ctx.doc, id)
    ? PdfThreads.reply(ctx.doc, id, words, AGENT_PDF_ORIGIN)
    : PdfThreads.begin(ctx.doc, id, words, AGENT_PDF_ORIGIN) && (ctx.threads.push(id), true);
  if (!replied) return refused('pdf_certified', 'the file is certified against comments');
  return { line: `replied ${op.on.ref}` };
}

function threadState(ctx: Context, op: { op: 'resolve' | 'reopen'; ref: string }): Outcome {
  const id = markOf(ctx, op.ref);
  if (typeof id !== 'string') return id;
  const thread = PdfThreads.one(ctx.doc, id);
  if (!thread) return refused('ref_not_found', `${op.ref} has no thread`);
  const resolve = op.op === 'resolve';
  if (thread.resolved === resolve)
    return { line: `already ${resolve ? 'resolved' : 'open'} ${op.ref}` };
  const given = PdfThreads.give(
    ctx.doc,
    id,
    {
      id: ctx.newId(),
      state: resolve ? 'Completed' : 'None',
      at: ctx.now,
      by: { name: ctx.author.name, key: ctx.author.key },
    },
    AGENT_PDF_ORIGIN,
  );
  if (!given) return refused('pdf_certified', 'the file is certified against comments');
  return { line: `${resolve ? 'resolved' : 'reopened'} ${op.ref}` };
}

function remove(ctx: Context, op: { ref: string }): Outcome {
  const id = markOf(ctx, op.ref);
  if (typeof id !== 'string') return id;
  const live = PdfLiveChanges.mark(ctx.doc, id);
  const file = ctx.fileMarks.find((mark) => mark.id === id);
  if (!live && !file) return refused('ref_not_found', `${op.ref} is a thread whose mark is gone`);
  if (!ctx.edits && !(live && live.authorKey === ctx.author.key))
    return refused(
      'level_too_low',
      `${op.ref} is not the token's own: removing it needs an Editor`,
    );
  if (live?.locked || (!live && file?.locked)) return refused('mark_locked', `${op.ref} is locked`);
  const refusal = PdfChange.apply(
    ctx.doc,
    live ? PdfChange.removeMark(id) : PdfChange.removeFromFile(id, 'mark'),
    AGENT_PDF_ORIGIN,
  );
  if (refusal) return limitRefusal(refusal);
  return { line: `removed ${op.ref}` };
}

/** The value a field takes from what an agent wrote, or why it takes none. */
function fieldValue(
  places: readonly PageField[],
  value: string,
): { readonly value: string | readonly string[] } | Refused {
  const field = places[0]!;
  const invalid = (why: string) => refused('field_value_invalid', `${field.name}: ${why}`);
  switch (field.type) {
    case 'tick-box':
    case 'radio': {
      const ons = [...new Set(places.map((place) => place.onValue).filter(Boolean))];
      const asked = value.trim();
      if (/^off$/i.test(asked)) return { value: 'Off' };
      if (field.type === 'tick-box' && /^on$/i.test(asked) && ons.length === 1)
        return { value: ons[0]! };
      const named = ons.find((on) => on.toLowerCase() === asked.toLowerCase());
      if (named !== undefined) return { value: named };
      const takes = [...(field.type === 'tick-box' ? ['on'] : []), ...ons, 'off'];
      return invalid(`it takes ${takes.join(', ')}`);
    }
    case 'dropdown':
    case 'list': {
      const labels = field.options.map((option) => option.label);
      if (field.type === 'list' && field.severalChoices) {
        const chosen = value
          .split('|')
          .map((each) => each.trim())
          .filter(Boolean);
        const unknown = chosen.find((each) => !labels.includes(each));
        return unknown === undefined
          ? { value: chosen }
          : invalid(`"${unknown}" is none of its options: ${labels.join(' | ')}`);
      }
      if (labels.includes(value) || (field.type === 'dropdown' && field.ownValue)) return { value };
      return invalid(`it takes one of ${labels.join(' | ')}`);
    }
    case 'picture':
      return invalid('a picture field takes a picture, which a person places');
    case 'button':
      return invalid('a button holds no value');
    default: {
      if (field.maxLength > 0 && value.length > field.maxLength)
        return invalid(`it takes at most ${field.maxLength} characters`);
      const left = FieldBehaviour.left(field.behaviour, value);
      return left.ok ? { value: left.value } : invalid(left.message);
    }
  }
}

function fill(ctx: Context, op: { field: string; value: string }): Outcome {
  const places = ctx.fields.filter((place) => place.name === op.field);
  if (places.length === 0)
    return refused(
      'field_not_found',
      `the PDF has no field ${JSON.stringify(op.field)}; read the fields view`,
    );
  const [field] = places as [PageField];
  if (field.type === 'signature')
    return refused(
      'signature_is_a_persons',
      `${op.field} is a signature field: signing is a person's`,
    );
  if (field.readOnly) return refused('field_read_only', `${op.field} is read-only`);
  const value = fieldValue(places, op.value);
  if (isRefused(value)) return value;
  const refusal = PdfChange.apply(
    ctx.doc,
    PdfChange.fill({
      field: op.field,
      value: value.value,
      by: ctx.author.name,
      at: ctx.now,
      byKey: ctx.author.key,
    }),
    AGENT_PDF_ORIGIN,
  );
  if (refusal) return limitRefusal(refusal);
  return { line: `filled ${JSON.stringify(op.field)}` };
}

function applyOne(ctx: Context, op: PdfOp): Outcome {
  switch (op.op) {
    case 'mark':
      return mark(ctx, op);
    case 'note':
      return note(ctx, op);
    case 'comment':
      return comment(ctx, op);
    case 'resolve':
    case 'reopen':
      return threadState(ctx, op);
    case 'remove':
      return remove(ctx, op);
    case 'fill':
      return fill(ctx, op);
    case 'replace-text':
      return replaceText(ctx, op);
    case 'allow-invalidating-signatures':
      return { line: 'allowing invalidating signatures' };
    default:
      return applyEditing(ctx, op, ctx.newId);
  }
}

/**
 * The first Editing operation the changeset may not run, refused before anything is applied: a Participant's, or one on
 * a file holding a certificate signature where the changeset does not allow invalidating it. Null where none is.
 */
function editingBarred(input: PdfChangesetInput): PdfChangesetRefused | null {
  const editing = input.ops.find(({ op }) => EDITING_OPS.has(op.op));
  if (!editing) return null;
  const at = { ok: false as const, line: editing.line, operation: editing.operation };
  if (!input.edits)
    return { ...at, error: 'level_too_low', message: 'an Editing operation needs an Editor' };
  const allowed = input.ops.some(({ op }) => op.op === 'allow-invalidating-signatures');
  if (input.signed && !allowed)
    return {
      ...at,
      error: 'would_invalidate_signatures',
      message:
        'the PDF holds a certificate signature this change invalidates; add the line allow-invalidating-signatures to make it anyway',
    };
  return null;
}

/** Applies the changeset as one transaction, or names the first operation refused; nothing is written then. */
export function applyPdfChangeset(
  input: PdfChangesetInput,
): PdfChangesetApplied | PdfChangesetRefused {
  const barred = editingBarred(input);
  if (barred) return barred;
  const doc = PdfLiveChanges.load(input.state);
  const before = Y.encodeStateVector(doc);
  const boxes = input.boxes
    ? new Map([...input.boxes].map(([name, list]) => [name, [...list]]))
    : null;
  const ctx: Context = { ...input, doc, threads: [], boxes };
  const lines: { line: string; made?: string }[] = [];
  let refusal: PdfChangesetRefused | null = null;
  doc.transact(() => {
    for (const { line, operation, op } of input.ops) {
      const outcome = applyOne(ctx, op);
      if (isRefused(outcome)) {
        refusal = { ok: false, line, operation, ...outcome.refused };
        return;
      }
      lines.push(outcome);
    }
  }, AGENT_PDF_ORIGIN);
  if (refusal) return refusal;
  const refOf = markRefs(markIds(ctx));
  const results = lines.map(({ line, made }) => (made ? line.replace('{ref}', refOf(made)) : line));
  const update = Y.encodeStateAsUpdate(doc, before);
  const empty = Y.decodeUpdate(update);
  const changed = empty.structs.length > 0 || empty.ds.clients.size > 0;
  return {
    ok: true,
    results,
    update: changed ? update : null,
    step: changed ? UndoSteps.ofUpdate(update) : UndoSteps.ofUpdate(PdfLiveChanges.merge([])),
    threads: ctx.threads,
  };
}

/** The update that reverts a changeset's step on the state as it stands, its threads resolved; null for none. */
export function revertPdfChangeset(
  state: readonly Uint8Array[],
  step: UndoStep,
  threads: readonly string[],
  by: {
    readonly key: string;
    readonly name: string;
    readonly now: number;
    readonly newId: () => string;
  },
): Uint8Array | null {
  const doc = PdfLiveChanges.load(state);
  // Every root in the undo's scope, those the changeset touched among them.
  PdfLiveChanges.roots(doc);
  const before = Y.encodeStateVector(doc);
  doc.transact(() => {
    UndoSteps.undoUpdate(doc, step, ['threads']);
    for (const mark of threads) {
      const thread = PdfThreads.one(doc, mark);
      if (!thread || thread.resolved) continue;
      PdfThreads.give(
        doc,
        mark,
        { id: by.newId(), state: 'Completed', at: by.now, by: { name: by.name, key: by.key } },
        AGENT_PDF_ORIGIN,
      );
    }
  }, AGENT_PDF_ORIGIN);
  const update = Y.encodeStateAsUpdate(doc, before);
  const { structs, ds } = Y.decodeUpdate(update);
  return structs.length > 0 || ds.clients.size > 0 ? update : null;
}
