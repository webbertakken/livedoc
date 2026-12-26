// The PDF reader itself (docs/specs/035-pdf-documents/performance.md "Where the engine runs"): the one place of the
// api's code that hands a file to the engine or bakes one. It runs in a Worker of its own (index.ts); a host without
// one runs it where it is asked (ask-reader.ts). It knows object storage and nothing else.
import { blobKeyOf } from '@livedoc/document';
import {
  applyPdfChangeset,
  PDF_INSERT_FROM_MAX_BYTES,
  PDF_SERVER_READ_MAX_PAGES,
  PDF_SIGNATURE_ADDITION_MAX_BYTES,
  pdfDigest,
  PdfLiveChanges,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { UndoSteps } from '@livedoc/live-updates';
import { readBlob } from '../blob-store/blob-store';
import { isAdditionTo } from '../pdf-documents/pdf-addition';
import type { NotRead, PdfReader, PdfReadRefusal, PdfTabFiles } from './pdf-reader';

type Files = { readonly FILES: R2Bucket };
type Entry = typeof import('@livedoc/pdf-documents/agent-engine');
type LiveChanges = ReturnType<typeof PdfLiveChanges.load>;

/** (default) The letters of a file one answer carries from Worker to Worker: two bytes each, of 32 MiB. */
const VIEW_LETTERS_MAX = 12 * 1024 * 1024;

const notRead = <T extends string>(refusal: T, found: string): NotRead<T> => ({
  ok: false,
  refusal,
  found,
});

/** Reading other things waits between two pages: in a room, an open of its document. */
const answerWhatWaits = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const isPdf = (bytes: Uint8Array): boolean =>
  new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-');

/** Object storage failed: nothing the file did. */
class FilesFailed extends Error {}

async function blobBytes(files: Files, object: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const body = await readBlob(files.FILES, object, null);
    return body ? new Uint8Array(await new Response(body).arrayBuffer()) : null;
  } catch (error) {
    throw new FilesFailed(String(error));
  }
}

/** The stored file's bytes, or null where they are gone or are not the ones its key names. */
async function storedBytes(
  files: Files,
  { object, blob }: PdfTabFiles['stored'],
): Promise<Uint8Array<ArrayBuffer> | null> {
  const bytes = await blobBytes(files, object);
  return bytes && (await blobKeyOf(bytes)) === blob ? bytes : null;
}

/**
 * Answers with `work`. A file that asks too much is refused by name; anything thrown under the engine is a failure of
 * it, after which its reader answers nothing sound and is let go of.
 */
async function answered<T>(
  work: () => Promise<T>,
): Promise<T | NotRead<'pdf_asks_too_much' | 'pdf_reader_failed' | 'files_unavailable'>> {
  const { PdfAsksTooMuch } = await import('@livedoc/pdf-documents/server-engine');
  const { forgetWorkerReader } = await import('@livedoc/pdf-documents/worker-reader');
  try {
    return await work();
  } catch (error) {
    if (error instanceof PdfAsksTooMuch)
      return notRead('pdf_asks_too_much', `${error.what}-${error.found}`);
    if (error instanceof FilesFailed) return notRead('files_unavailable', error.message);
    forgetWorkerReader();
    console.error('[pdf] reader-failed', String(error));
    return notRead('pdf_reader_failed', error instanceof Error ? error.name : 'thrown');
  }
}

/** Runs `work` on an engine held to what a server gives a file, closed after. */
async function onEngine<T>(
  work: (engine: PdfEngine, entry: Entry) => Promise<T>,
  pages: 'all' | 'some' = 'all',
): Promise<T> {
  const { workerReader } = await import('@livedoc/pdf-documents/worker-reader');
  const entry = await import('@livedoc/pdf-documents/agent-engine');
  const { PdfAsksTooMuch, serverEngine } = await import('@livedoc/pdf-documents/server-engine');
  const engine = await serverEngine(workerReader, pages);
  try {
    const answer = await work(engine, entry);
    await engine.close();
    return answer;
  } catch (error) {
    // A page it does not draw leaves the engine sound; whatever else was thrown under it does not.
    if (error instanceof PdfAsksTooMuch) await engine.close();
    throw error;
  }
}

/** The bake of `live` over `stored`, as the browser makes it, or why it cannot be made. */
async function bakeOf(
  files: Files,
  { objectOf }: PdfTabFiles,
  stored: Uint8Array<ArrayBuffer>,
  live: LiveChanges,
  { unclaimed = false }: { readonly unclaimed?: boolean } = {},
) {
  const read = async (key: string): Promise<Uint8Array<ArrayBuffer> | null> => {
    const object = await objectOf(key);
    return object === null ? null : blobBytes(files, object);
  };
  const { heldToAsks } = await import('@livedoc/pdf-documents/server-engine');
  heldToAsks(stored);
  const pictures = new Map<string, Uint8Array>();
  for (const key of pdfDigest(live).blobKeys) {
    const bytes = await read(key);
    if (!bytes) continue;
    // Pages inserted from another PDF bring that file.
    if (isPdf(bytes)) heldToAsks(bytes);
    pictures.set(key, bytes);
  }
  const { roomBake, roomFaces } = await import('@livedoc/pdf-documents/room');
  // The shaper and the reader as a Worker starts them, each only by a bake that needs it; under Node's tests, their own
  // way (src/test-worker-harfbuzz.ts, src/test-worker-reader.ts).
  const { workerHarfBuzz: harfbuzz } = await import('@livedoc/pdf-documents/worker-harfbuzz');
  const { workerReader: reader } = await import('@livedoc/pdf-documents/worker-reader');
  return roomBake({
    stored,
    liveChanges: PdfLiveChanges.encode(live),
    pictures,
    // A face is taken only where LiveDoc ships it: its key is its SHA-256, which the blob store holds it to.
    faces: roomFaces(read),
    harfbuzz,
    reader,
    unclaimed,
    log: (line) => console.log(line),
  });
}

type Loaded = {
  readonly ok: true;
  readonly stored: Uint8Array<ArrayBuffer>;
  readonly file: Uint8Array<ArrayBuffer>;
  readonly live: LiveChanges;
  readonly notBaked: string | null;
};

/** The stored file, and the file as Download writes it where the live changes can be baked into it. */
async function loaded(files: Files, tab: PdfTabFiles): Promise<Loaded | NotRead> {
  const stored = await storedBytes(files, tab.stored);
  if (!stored) return notRead('pdf_unreadable', 'stored-file-missing');
  const live = PdfLiveChanges.load([tab.state]);
  if (PdfLiveChanges.isEmpty(live)) return { ok: true, stored, file: stored, live, notBaked: null };
  const baked = await bakeOf(files, tab, stored, live);
  return baked.ok
    ? { ok: true, stored, file: baked.bytes, live, notBaked: null }
    : { ok: true, stored, file: stored, live, notBaked: baked.refusal };
}

const forAgents = ({ stored, file, live }: Loaded) => ({
  stored,
  file,
  baked: file !== stored,
  liveChanges: live,
});

const byEngine = <
  T extends { readonly refusal: PdfReadRefusal | 'page_not_found' | 'pdf_too_large_for_server' },
>(
  read: T,
) => ({
  ...read,
  found: 'engine',
});

/** The reader over the files of `files`, run where it is called. */
export const readHere = (files: Files): PdfReader => ({
  text: (file, slice) =>
    answered(async () => {
      const bytes = await storedBytes(files, file);
      if (!bytes) return notRead('pdf_unreadable', 'stored-file-missing');
      const read = await onEngine(
        (engine, { readStoredText }) =>
          readStoredText(engine, bytes, { ...slice, between: answerWhatWaits }),
        'some',
      );
      return read.ok ? read : byEngine(read);
    }),

  view: (tab) =>
    answered(async () => {
      const load = await loaded(files, tab);
      if (!load.ok) return load;
      const read = await onEngine((engine, { readPdfForAgents }) =>
        readPdfForAgents(engine, { ...forAgents(load), mostPages: PDF_SERVER_READ_MAX_PAGES }),
      );
      if (!read.ok) return byEngine(read);
      const letters = read.reading.pages.reduce((sum, { text }) => sum + text.length, 0);
      if (letters > VIEW_LETTERS_MAX)
        return notRead('pdf_too_large_for_server', `letters-${letters}`);
      return { ...read, notBaked: load.notBaked };
    }),

  page: (tab, page, width) =>
    answered(async () => {
      const load = await loaded(files, tab);
      if (!load.ok) return load;
      const drawn = await onEngine(
        (engine, { previewPdfPage }) => previewPdfPage(engine, load.file, page, width),
        'some',
      );
      return drawn.ok ? { ok: true, png: drawn.png, pages: drawn.pages } : byEngine(drawn);
    }),

  changeset: (tab, asked) =>
    answered(async () => {
      const load = await loaded(files, tab);
      if (!load.ok) return load;
      const textBoxes = asked.ops.some(({ op }) => op.op === 'replace-text');
      const read = await onEngine((engine, { readPdfForChangeset }) =>
        readPdfForChangeset(engine, forAgents(load), { textBoxes }),
      );
      if (!read.ok) return byEngine(read);
      const { storedPages, ...reading } = read.reading;
      const applied = applyPdfChangeset({
        ...reading,
        ...asked,
        state: [tab.state],
        stored: { blob: tab.stored.blob, pages: storedPages },
        newId: () => crypto.randomUUID(),
      });
      if (!applied.ok) return { ok: true, applied };
      const { step } = applied;
      const encoded = UndoSteps.isEmpty(step) ? null : UndoSteps.encode(step);
      return { ok: true, applied: { ...applied, step: encoded } };
    }),

  pages: (tab) =>
    answered(async () => {
      const load = await loaded(files, tab);
      if (!load.ok) return load;
      if (load.notBaked)
        return notRead(
          load.notBaked === 'protected' ? 'pdf_protected' : 'pdf_unreadable',
          `not-baked-${load.notBaked}`,
        );
      const { file } = load;
      if (file.byteLength > PDF_INSERT_FROM_MAX_BYTES)
        return notRead('pdf_too_large_for_server', `bake-bytes-${file.byteLength}`);
      const facts = await onEngine((engine) => engine.fileFacts(file, null));
      if (facts.kind === 'locked') return notRead('pdf_protected', `asks-${facts.asks}`);
      if (facts.kind === 'unreadable') return notRead('pdf_unreadable', 'engine');
      return { ok: true, bytes: file, key: await blobKeyOf(file), pages: facts.pages };
    }),

  signature: (tab, signed) =>
    answered(async () => {
      const stored = await storedBytes(files, tab.stored);
      if (!stored) return notRead('not_the_bake', 'stored-file-missing');
      const live = PdfLiveChanges.load([tab.state]);
      const baked = await bakeOf(files, tab, stored, live, { unclaimed: true });
      if (!baked.ok) {
        if (baked.refusal === 'protected') return notRead('cannot_check_protected', 'encrypt');
        if (baked.refusal === 'calculated') return notRead('cannot_check_calculated', 'reckons');
        return notRead('not_the_bake', baked.refusal);
      }
      const bake = baked.bytes;
      const head = { blob: await blobKeyOf(bake), size: bake.byteLength };
      if (!(await isAdditionTo(files.FILES, signed, head)))
        return notRead('not_the_bake', 'prefix');
      const length = signed.size - bake.byteLength;
      if (length > PDF_SIGNATURE_ADDITION_MAX_BYTES) return notRead('not_a_signature', 'too-large');
      const tail = await readBlob(files.FILES, signed.object, { offset: bake.byteLength, length });
      if (!tail) return notRead('not_a_signature', 'tail-missing');
      const { judgeSignatureTail } = await import('@livedoc/pdf-documents/room');
      const judged = await judgeSignatureTail(
        bake,
        new Uint8Array(await new Response(tail).arrayBuffer()),
      );
      return judged.ok ? { ok: true } : notRead('not_a_signature', judged.found);
    }),
});
