// What an agent reads of a PDF document (docs/specs/035-pdf-documents/agents.md "What a view reads"): the file as
// Download writes it, read by the engine, with LiveDoc's own marks, threads, field values and recognised words from the
// live changes. A plain value the views in `@livedoc/document-views` print; the api and the CLI build it alike.
import type * as Y from 'yjs';
import type { PdfDocumentInfo, PdfEngine } from './engine-contract';
import type { PageField, PdfFieldType } from './file-field';
import { PdfFileThreads } from './file-threads';
import type { FileSignature, SignatureCheck } from './file-signature';
import { PdfLiveChanges } from './live-changes';
import { Mark, MARK_KIND_LABELS } from './mark';
import type { PageName } from './page-name';
import type { PageTurn } from './page-reading';
import { RecognisedPage } from './recognised-page';
import { PdfThreads } from './threads';

export type AgentPage = {
  /** Its number in the document, from 1. */
  readonly number: number;
  /** The label the file gives it, where that is not its number. */
  readonly label: string | null;
  readonly text: string;
  /** Its text is recognised words, not the file's own. */
  readonly recognised: boolean;
  /** A scan with no text, not recognised. */
  readonly scan: boolean;
};

export type AgentBookmark = {
  readonly title: string;
  readonly depth: number;
  readonly page: number | null;
};

export type AgentField = {
  readonly name: string;
  readonly type: PdfFieldType;
  /** The value as text; `on`/`off` for a tick box, `signed`/`not signed` for a signature, empty for a password. */
  readonly value: string;
  readonly filled: boolean;
  readonly page: number;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly options: readonly string[];
};

export type AgentMark = {
  readonly id: string;
  /** Its kind as a person reads it (`Highlight`), or the file's own word for a mark LiveDoc has no kind for. */
  readonly kind: string;
  readonly page: number;
  /** The top of its box in page space: what orders a page's marks, top first. */
  readonly top: number;
  /** What a text mark covers, a typed mark's or a note's words; empty for every other. */
  readonly text: string;
  readonly author: string;
  /** Only the file holds it: no person made or changed it here. */
  readonly fromFile: boolean;
  readonly thread: 'open' | 'resolved' | null;
};

export type AgentComment = { readonly author: string; readonly at: number; readonly words: string };

export type AgentThread = {
  readonly mark: string;
  readonly page: number | null;
  readonly anchor: string;
  readonly resolved: boolean;
  readonly comments: readonly AgentComment[];
};

export type AgentSignature = {
  readonly signer: string;
  readonly time: string;
  readonly covers: FileSignature['covers'];
  readonly check: SignatureCheck;
  readonly certifies: FileSignature['certifies'];
};

export type PdfAgentReading = {
  readonly version: string | null;
  readonly bytes: number;
  readonly properties: {
    readonly title: string;
    readonly author: string;
    readonly subject: string;
  };
  readonly pages: readonly AgentPage[];
  readonly outline: readonly AgentBookmark[];
  readonly fields: readonly AgentField[];
  readonly marks: readonly AgentMark[];
  readonly threads: readonly AgentThread[];
  readonly signatures: readonly AgentSignature[];
};

/** Why the engine could not read a file for an agent. */
export type PdfReadRefused = {
  readonly ok: false;
  readonly refusal: 'pdf_protected' | 'pdf_unreadable';
};

export type PdfAgentRead =
  { readonly ok: true; readonly reading: PdfAgentReading } | PdfReadRefused;

/** The file holds more pages than its reader asked for at most. */
export type PdfTooManyPages = { readonly ok: false; readonly refusal: 'pdf_too_large_for_server' };

export type PdfAgentReadInput = {
  /** The stored file. */
  readonly stored: Uint8Array<ArrayBuffer>;
  /** What is read: the bake, or the stored file itself where the room could not bake. */
  readonly file: Uint8Array<ArrayBuffer>;
  /** Whether `file` is the bake, the live changes' pages in it. */
  readonly baked: boolean;
  readonly liveChanges: Y.Doc;
};

/** A file the engine opened for an agent: its pages' names, labels and turns, and the document's properties. */
export type OpenedForAgents = {
  readonly names: readonly PageName[];
  readonly labels: readonly (string | null)[];
  readonly turns: readonly PageTurn[];
  readonly document: PdfDocumentInfo;
};

/** Opens `bytes` on the engine, or names why an agent cannot read them. */
export async function openForAgents(
  engine: PdfEngine,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<OpenedForAgents | PdfReadRefused> {
  const read = await engine.open(bytes.slice());
  if (read.ok)
    return {
      names: read.pages.map((page) => page.name),
      labels: read.pages.map((page) => page.label),
      turns: read.pages.map((page) => page.rotation),
      document: read.document,
    };
  return { ok: false, refusal: read.needsPassword ? 'pdf_protected' : 'pdf_unreadable' };
}

export const isReadRefusal = (value: OpenedForAgents | PdfReadRefused): value is PdfReadRefused =>
  'ok' in value;

/** The words a mark carries: what a text mark covers, or what was typed. */
export const markWords = (mark: Mark): string =>
  'text' in mark && typeof mark.text === 'string'
    ? mark.text
    : 'words' in mark && typeof mark.words === 'string'
      ? mark.words
      : '';

function fieldsOf(
  pages: readonly (readonly PageField[])[],
  signed: ReadonlySet<string>,
  live: Y.Doc,
): AgentField[] {
  const values = new Map(PdfLiveChanges.fieldValues(live).map((v) => [v.field, v.value]));
  const byName = new Map<string, AgentField>();
  pages.forEach((fields, index) => {
    for (const field of fields) {
      const held = byName.get(field.name);
      const liveValue = values.get(field.name);
      const own =
        field.type === 'signature'
          ? signed.has(field.name)
            ? 'signed'
            : 'not signed'
          : field.type === 'tick-box'
            ? field.on
              ? 'on'
              : 'off'
            : field.type === 'radio'
              ? field.on
                ? field.onValue
                : ''
              : field.value;
      const value =
        liveValue === undefined || field.type === 'signature'
          ? own
          : typeof liveValue === 'string'
            ? liveValue
            : liveValue.join(', ');
      const filled =
        field.type === 'tick-box'
          ? value === 'on'
          : field.type === 'signature'
            ? value === 'signed'
            : value !== '';
      // A radio group or a field on several pages reads once: where it is first, with the value one of them holds.
      if (held) {
        if (!held.filled && filled) byName.set(field.name, { ...held, value, filled });
        continue;
      }
      byName.set(field.name, {
        name: field.name,
        type: field.type,
        value,
        filled,
        page: index + 1,
        required: field.required,
        readOnly: field.readOnly,
        options: field.options.map((option) => option.label),
      });
    }
  });
  return [...byName.values()];
}

/** The PDF as an agent reads it, or why it cannot be read; the engine is left holding the file, for its caller to close. */
export async function readPdfForAgents(
  engine: PdfEngine,
  // A server reads so many pages (PDF_SERVER_READ_MAX_PAGES); on a person's own computer there is no such end.
  input: PdfAgentReadInput & { readonly mostPages: number },
): Promise<PdfAgentRead | PdfTooManyPages>;
export async function readPdfForAgents(
  engine: PdfEngine,
  input: PdfAgentReadInput,
): Promise<PdfAgentRead>;
export async function readPdfForAgents(
  engine: PdfEngine,
  input: PdfAgentReadInput & { readonly mostPages?: number },
): Promise<PdfAgentRead | PdfTooManyPages> {
  const { liveChanges: live } = input;
  // The stored file's page names place LiveDoc's marks; the bake holds its pages in the live changes' order.
  const stored = await openForAgents(engine, input.stored);
  if (isReadRefusal(stored)) return stored;
  if (stored.names.length > (input.mostPages ?? Infinity))
    return { ok: false, refusal: 'pdf_too_large_for_server' };
  const order = input.baked ? PdfLiveChanges.pageOrder(live, stored.names) : [...stored.names];
  const numberOf = new Map(order.map((name, index) => [name, index + 1]));
  const file = input.file === input.stored ? stored : await openForAgents(engine, input.file);
  if (isReadRefusal(file)) return file;
  const indexes = file.names.map((_, index) => index);
  const scans = await engine.pageScans(indexes);
  const recognised = PdfLiveChanges.recognised(live);
  const pages: AgentPage[] = [];
  const fileFields: PageField[][] = [];
  const fileMarks: { page: number; mark: Awaited<ReturnType<PdfEngine['fileMarks']>>[number] }[] =
    [];
  for (const index of indexes) {
    const name = order[index];
    const layer = name ? recognised.get(name) : undefined;
    const own = await engine.pageText(index);
    const label = file.labels[index] ?? null;
    const scanned = scans[index]?.scan === true && !(scans[index]?.text ?? false);
    const text = own?.text.trim() ? own.text : layer ? RecognisedPage.pageText(layer).text : '';
    pages.push({
      number: index + 1,
      label: label !== null && label !== String(index + 1) ? label : null,
      text,
      recognised: !own?.text.trim() && layer !== undefined,
      scan: scanned && layer === undefined,
    });
    fileFields.push([...(await engine.fields(index))]);
    for (const mark of await engine.fileMarks(index)) fileMarks.push({ page: index + 1, mark });
  }
  const signatures = await engine.signatures();
  const checks = await Promise.all(
    signatures.map((signature, at) =>
      signature.check === 'not-yet' ? engine.checkSignature(at) : Promise.resolve(signature.check),
    ),
  );
  const outline = await engine.outline();
  const fileThreads = await engine.fileThreads();
  const properties = file.document.properties;

  const liveMarks = PdfLiveChanges.marks(live);
  const liveIds = new Set(liveMarks.map((mark) => mark.id));
  const removed = PdfLiveChanges.removed(live);
  const threads = PdfFileThreads.merge(PdfThreads.read(live), fileThreads);
  const threadOf = new Map(
    threads.map((thread) => [thread.mark, thread.resolved ? 'resolved' : 'open'] as const),
  );
  const marks: AgentMark[] = [
    ...liveMarks.flatMap((mark): AgentMark[] => {
      const page = numberOf.get(mark.page);
      if (page === undefined) return [];
      return [
        {
          id: mark.id,
          kind: MARK_KIND_LABELS[mark.kind],
          page,
          top: Mark.bounds(mark)[3],
          text: markWords(mark),
          author: mark.author,
          fromFile: false,
          thread: threadOf.get(mark.id) ?? null,
        },
      ];
    }),
    ...fileMarks.flatMap(({ page, mark }): AgentMark[] =>
      liveIds.has(mark.id) || removed.has(mark.id) || mark.answers !== null
        ? []
        : [
            {
              id: mark.id,
              kind: mark.subtype,
              page,
              top: mark.rect[3],
              text: mark.words,
              author: mark.author,
              fromFile: true,
              thread: threadOf.get(mark.id) ?? null,
            },
          ],
    ),
  ].sort((a, b) => a.page - b.page || b.top - a.top);
  const markOf = new Map(marks.map((mark) => [mark.id, mark]));
  const fileThreadPages = PdfFileThreads.pages(fileThreads);
  const signedFields = new Set(
    signatures.flatMap((signature) => (signature.field ? [signature.field] : [])),
  );
  return {
    ok: true,
    reading: {
      version: file.document.version,
      bytes: input.file.byteLength,
      properties: {
        title: properties.title,
        author: properties.author,
        subject: properties.subject,
      },
      pages,
      outline: outline.items.map((item) => ({
        title: item.title,
        depth: item.depth,
        page:
          item.target?.kind === 'place' ? file.names.indexOf(item.target.page) + 1 || null : null,
      })),
      fields: fieldsOf(fileFields, signedFields, live),
      marks,
      threads: threads
        .map((thread) => {
          const mark = markOf.get(thread.mark);
          const filePage = fileThreadPages.get(thread.mark);
          return {
            mark: thread.mark,
            page: mark?.page ?? (filePage ? file.names.indexOf(filePage) + 1 || null : null),
            anchor: mark?.text ?? '',
            resolved: thread.resolved,
            comments: thread.comments.map((comment) => ({
              author: comment.author.name,
              at: comment.at,
              words: comment.text,
            })),
          };
        })
        .sort((a, b) => (a.page ?? Infinity) - (b.page ?? Infinity)),
      signatures: signatures.map((signature, at) => ({
        signer: signature.signer?.name ?? 'Unknown signer',
        time: signature.time,
        covers: signature.covers,
        check: checks[at] ?? signature.check,
        certifies: signature.certifies,
      })),
    },
  };
}
