// The engine over a started reader (docs/specs/035-pdf-documents/security.md "The boundary"): one reader and one
// writer behind the one interface. It holds one open stored file.
import type { PDF } from '@libpdf/core';
import type { BakeResult, PageInfo, PdfEngine, PdfEngineLog, PdfOpened } from '../engine-contract';
import { StampPictureBytes } from '../custom-stamp';
import { pdfDigest } from '../digest';
import { FileSignature } from '../file-signature';
import { FieldTabOrder } from '../field-tab-order';
import { DARK_PAGES_LOG_EVERY } from '../limits';
import { PdfLiveChanges } from '../live-changes';
import { PdfThreads } from '../threads';
import type { FileThread } from '../file-threads';
import type { FieldValue } from '../field-value';
import { bakeChanges } from './bake';
import { appendPdf } from './append-pdf';
import { exportComments } from './comments-export';
import { importComments, type ImportPage } from './comments-import';
import { calculationOrder } from './calculation-order';
import { tabsOf } from './tab-orders';
import { cutPages } from './cut-pages';
import { readThreads } from './read-threads';
import { PdfReader, type Pdfium } from './reader';
import type { FieldsShown } from './show-fields';
import { signerOf } from './signer';
import { loadTypesetter, markRunsOf, type MarkFaceSource, type Typesetter } from './typesetter';
import { layersOf, openWriter, withLayersSet } from './writer';

/**
 * The engine over a started reader; `write` is the writer, the engine's own unless a test hands another, and `log`
 * takes what the engine decides: fingerprints of its own words, never a file's. `faces` answers the mark faces' files
 * (marks.md "Loading"); with none, a bake whose marks need a face is refused.
 */
export function pdfEngineOver(
  pdfium: Pdfium,
  write: typeof bakeChanges = bakeChanges,
  log: PdfEngineLog = () => {},
  faces: MarkFaceSource | null = null,
): PdfEngine {
  const reader = new PdfReader(pdfium);
  /** An answer on its way out: what was held back in reading it is logged, once a call (security.md "The boundary"). */
  const said = <T>(answer: T): T => {
    for (const [what, count] of reader.takeClamped())
      log(`[pdf] value-clamped what=${what} count=${count}`);
    return answer;
  };
  // Dark pages (dark-pages.md "Telemetry and observability"): a step's time logged for the first and then one in
  // DARK_PAGES_LOG_EVERY; a failed step always.
  let darkSteps = 0;
  const stepped = <T>(drawer: PdfReader, drawn: T): T => {
    const step = drawer.takeDarkStep();
    if (step && 'failed' in step) log('[pdf] dark-pages step-failed');
    else if (step && darkSteps++ % DARK_PAGES_LOG_EVERY === 0)
      log(`[pdf] dark-pages step ms=${Math.round(step.ms)} pictures=${step.pictures}`);
    return drawn;
  };
  let stored: Uint8Array<ArrayBuffer> | null = null;
  // The file held while its password is asked, and the password it opened with: both the engine's alone.
  let waiting: Uint8Array<ArrayBuffer> | null = null;
  let password: string | null = null;
  let pages: readonly PageInfo[] = [];
  // The open file as the writer reads it, read once and only when asked: it reads the whole file a second time.
  let written: Promise<PDF | null> | null = null;
  const writer = (): Promise<PDF | null> =>
    stored ? (written ??= openWriter(stored, password)) : Promise.resolve(null);
  // The file's own threads, read once a file and only when asked (comments.md "In the file").
  let threadsRead: Promise<readonly FileThread[]> | null = null;
  const readFileThreads = async (): Promise<readonly FileThread[]> => {
    const pdf = await writer();
    const threads = pdf
      ? readThreads(
          pdf,
          pages.map((page) => page.name),
        )
      : [];
    const comments = threads.reduce((sum, thread) => sum + thread.comments.length, 0);
    // A thread's replies are its comments after its first.
    const replies = comments - threads.length;
    log(`[pdf] threads-read count=${threads.length} replies=${replies} from-file=${comments}`);
    return threads;
  };

  // A person's layers (reading-surface.md "Layers"): pages drawn from a copy of the file whose layers are set so,
  // read by a reader of its own, made when asked and kept while the same layers are asked. The stored file and the
  // writer's copy of it are never touched: the copy is written from a writer of its own.
  let view: { key: string; reader: PdfReader | null } | null = null;
  // The file's own marks the pages are drawn without (marks.md "Changing a mark"), for every reader that draws them.
  let marksHidden: readonly string[] = [];
  // The values people filled in, drawn into the fields by every reader that draws the pages (fields.md "Filling").
  let fieldValues: readonly FieldValue[] = [];
  // The form's calculation order, read once a file through the writer; and whether its form is an XFA form.
  let calculating: Promise<readonly string[] | null> | null = null;
  let xfa = false;
  const orderOf = () =>
    (calculating ??= writer().then((pdf) => (pdf ? calculationOrder(pdf) : null)));
  // fields.md "Filling": what each page says of its tab order, read once a file through the writer, and only once a
  // page has two fields to order.
  let tabbing: Promise<readonly (string | null)[]> | null = null;
  const tabsRead = () =>
    (tabbing ??= writer().then((pdf) => {
      const tabs = pdf ? tabsOf(pdf) : [];
      const count = (name: string | null) => tabs.filter((each) => each === name).length;
      const named = count('R') + count('C') + count('S');
      log(
        `[pdf] field-tab-orders declared=${tabs.length - named} rows=${count('R')} columns=${count('C')} structure=${count('S')}`,
      );
      return tabs;
    }));
  const fieldsInOrder = async (index: number) => {
    const fields = said(reader.fields(index));
    if (fields.length < 2) return fields;
    return FieldTabOrder.sort(fields, FieldTabOrder.of((await tabsRead())[index] ?? null));
  };
  const logged = ({ refused, skipped, read }: FieldsShown) => {
    if (read)
      log(
        `[pdf] fields-read count=${read.count} scripted=${read.scripted} understood=${read.understood} xfa=${xfa}`,
      );
    for (const reason of skipped) log(`[pdf] calculation-skipped reason=${reason}`);
    return refused;
  };
  const dropView = () => {
    view?.reader?.close();
    view = null;
  };
  const drawerFor = async (hidden: readonly string[] | undefined): Promise<PdfReader> => {
    if (!hidden || !stored) return reader;
    const key = [...new Set(hidden)].toSorted().join(' ');
    if (view?.key !== key) {
      dropView();
      const bytes = await withLayersSet(await openWriter(stored, password), new Set(hidden));
      const copy = bytes ? new PdfReader(pdfium) : null;
      const read = copy?.open(bytes!, password ?? '');
      if (copy && read?.ok) {
        copy.hideMarks(marksHidden);
        copy.showFieldValues(fieldValues, await orderOf());
        view = { key, reader: copy };
        log(`[pdf] layer-view hidden=${new Set(hidden).size}`);
      } else {
        copy?.close();
        view = { key, reader: null };
        if (bytes) log('[pdf] layer-view-failed');
      }
    }
    return view?.reader ?? reader;
  };

  const opening = (bytes: Uint8Array<ArrayBuffer>, given: string | null): PdfOpened => {
    const opened = reader.open(bytes, given ?? '');
    stored = opened.ok ? bytes : null;
    password = opened.ok ? given : null;
    waiting = !opened.ok && opened.needsPassword ? bytes : null;
    written = null;
    threadsRead = null;
    dropView();
    // Another file hides none of its marks until asked.
    marksHidden = [];
    reader.hideMarks(marksHidden);
    fieldValues = [];
    calculating = null;
    tabbing = null;
    xfa = opened.ok && opened.document.form === 'xfa';
    pages = opened.ok ? opened.pages : [];
    // security.md "Scripts": counted and never run.
    if (opened.ok && opened.document.scripts > 0)
      log(`[pdf] script-ignored count=${opened.document.scripts}`);
    return said(opened);
  };

  async function bake(
    liveChanges: Uint8Array,
    pictures: ReadonlyMap<string, Uint8Array> = new Map(),
  ): Promise<BakeResult> {
    if (!stored) return { ok: false, refusal: 'unreadable' };
    if (!PdfLiveChanges.decodes(liveChanges)) return { ok: false, refusal: 'unreadable' };
    const changes = PdfLiveChanges.load([liveChanges]);
    // Empty live changes are never baked: the stored file itself is handed out (saving.md "An unchanged file").
    if (PdfLiveChanges.isEmpty(changes))
      return { ok: true, bytes: stored, kind: 'unchanged', anchorsLost: 0, fieldsLost: 0 };
    const turns = PdfLiveChanges.pageTurns(changes);
    const marks = PdfLiveChanges.marks(changes);
    // A custom stamp's picture not handed in stops the bake by name, never a stamp written without it.
    const missing = pdfDigest(changes).blobKeys.filter((key) => !pictures.has(key));
    const unfit = marks.filter(
      (mark) =>
        mark.kind === 'stamp' &&
        mark.picture &&
        pictures.has(mark.picture.key) &&
        !StampPictureBytes.fit(mark.picture.type, pictures.get(mark.picture.key)!),
    );
    if (missing.length + unfit.length > 0) {
      log(`[pdf] pictures-missing count=${missing.length} unfit=${unfit.length}`);
      return { ok: false, refusal: 'pictures-unavailable' };
    }
    // The mark faces load only for a bake whose marks need them, and a face that does not load stops it by name,
    // never a silent question mark (marks.md "Loading").
    const needed = markRunsOf(marks);
    let typesetter: Typesetter | null = null;
    if (needed.length > 0) {
      const started = Date.now();
      const loaded = faces
        ? await loadTypesetter(needed, faces)
        : ({ ok: false, face: needed[0]!.face } as const);
      if (!loaded.ok) {
        log(`[pdf] faces-failed face=${loaded.face}`);
        return { ok: false, refusal: 'faces-unavailable' };
      }
      typesetter = loaded.typesetter;
      log(
        `[pdf] faces-loaded count=${typesetter.count} bytes=${typesetter.bytes} ms=${Date.now() - started}`,
      );
    }
    // fields.md "Formats and calculations": the calculations reckoned over the values filled, each value written in
    // its field's format.
    const fieldValues = PdfLiveChanges.fieldValues(changes);
    const reckoning = reader.reckonFieldValues(fieldValues, await orderOf());
    logged({ refused: 0, ...reckoning });
    const baked = await write(
      stored,
      {
        marks,
        fieldValues,
        reckoned: reckoning.reckoned,
        behaviours: reckoning.behaviours,
        removed: PdfLiveChanges.removed(changes),
        turns,
        pictures,
        threads: PdfThreads.read(changes),
      },
      password,
      typesetter,
    );
    if (!baked.ok) return baked;
    const { count, replies, lost } = baked.threadsWritten;
    if (count + lost > 0)
      log(`[pdf] threads-written count=${count} replies=${replies} lost=${lost}`);
    if (baked.glyphsMissing > 0) log(`[pdf] glyphs-missing count=${baked.glyphsMissing}`);
    // Handed out only once the reader has opened it again with the pages it had, each turned page standing as it
    // was turned (saving.md "The validators' claim").
    const check = new PdfReader(pdfium);
    const reopened = check.open(baked.bytes, password ?? '');
    check.close();
    const stands =
      reopened.ok &&
      reopened.pages.length === pages.length &&
      pages.every(
        ({ name }, at) => !turns.has(name) || reopened.pages[at]!.rotation === turns.get(name),
      );
    return stands ? baked : { ok: false, refusal: 'reopen' };
  }

  return {
    open: async (bytes) => opening(bytes, null),
    unlock: async (given) => {
      const held = waiting ?? stored;
      if (!held) return { ok: false, refusal: 'pdf_damaged' };
      const before = { stored, password };
      const opened = opening(held, given);
      if (opened.ok || !opened.needsPassword) return opened;
      // A wrong permissions password leaves an open file open, as it was.
      if (before.stored) opening(before.stored, before.password);
      return { ...opened, wrong: true };
    },
    drawPage: async (index, scale, turns, hidden, look) => {
      const drawer = await drawerFor(hidden);
      return stepped(drawer, drawer.drawPage(index, scale, undefined, turns, look));
    },
    drawTile: async (index, scale, turns, rect, hidden, look) => {
      const drawer = await drawerFor(hidden);
      return stepped(drawer, drawer.drawTile(index, scale, turns, rect, look));
    },
    pageMatrix: async (index, turns) => said(reader.pageMatrix(index, turns)),
    outline: async () => said(reader.outline()),
    links: async (index) => said(reader.links(index)),
    pageText: async (index) => said(reader.pageText(index)),
    pageTags: async (index) => said(reader.pageTags(index)),
    pagePictures: async (index) => said(reader.pagePictures(index)),
    selectText: async (index, from, to) => said(reader.selectText(index, from, to)),
    fileMarks: async (index) => said(reader.fileMarks(index)),
    fileThreads: () => (threadsRead ??= readFileThreads()),
    fields: fieldsInOrder,
    signatures: async () => {
      const bytes = stored?.length ?? 0;
      return said(reader.signatures()).map(({ read, contents }) =>
        FileSignature.of(read, bytes, contents ? signerOf(contents) : null),
      );
    },
    embeddedFiles: async () => said(reader.embeddedFiles()),
    embeddedFile: async (at) => {
      const read = reader.embeddedFile(at);
      log(
        read.ok
          ? `[pdf] embedded-read bytes=${read.bytes.length}`
          : `[pdf] embedded-refused reason=${read.refusal}`,
      );
      return read;
    },
    layers: async () => {
      const { layers, cut } = layersOf(await writer());
      if (cut) log('[pdf] value-clamped what=list count=1');
      return layers;
    },
    layerView: async (hidden) => (await drawerFor(hidden)) !== reader,
    hideMarks: async (ids) => {
      marksHidden = [...new Set(ids)];
      reader.hideMarks(marksHidden);
      view?.reader?.hideMarks(marksHidden);
      log(`[pdf] marks-hidden count=${marksHidden.length}`);
    },
    showFieldValues: async (values) => {
      fieldValues = [...values];
      const order = await orderOf();
      const refused = logged(reader.showFieldValues(fieldValues, order));
      view?.reader?.showFieldValues(fieldValues, order);
      log(`[pdf] field-values-shown count=${fieldValues.length} refused=${refused}`);
      return refused;
    },
    canAppend: async () => (await writer())?.canSaveIncrementally() === null,
    repaired: async () => (await writer())?.recoveredViaBruteForce ?? false,
    bake,
    cutPages: async (bytes, indexes) => cutPages(bytes, indexes, password),
    appendPdf: async (first, more) => appendPdf(first, more, password),
    exportComments: async (bytes, format, marks, pdfName) =>
      exportComments(bytes, format, marks, pdfName, password),
    importComments: async (bytes, format) => {
      const boxes = (await writer())?.getPages() ?? [];
      const laid = pages.map((info, at): ImportPage => {
        const box = boxes[at]?.getMediaBox();
        const turned = info.rotation === 90 || info.rotation === 270;
        return {
          info,
          box: box
            ? [box.x, box.y, box.x + box.width, box.y + box.height]
            : [0, 0, turned ? info.height : info.width, turned ? info.width : info.height],
        };
      });
      const held = new Set(pages.flatMap((_, at) => reader.fileMarks(at).map((mark) => mark.id)));
      return said(await importComments(bytes, format, laid, pdfium, held));
    },
    heldBytes: async () => reader.heldBytes(),
    close: async () => {
      dropView();
      reader.close();
      stored = waiting = password = written = threadsRead = null;
      pages = [];
    },
  };
}
