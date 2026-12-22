// The bake as the browser and the room both make it (docs/specs/035-pdf-documents/saving.md "Addition or rewrite";
// signing.md "The signed file is checked by the room"): the stored file with the live changes written in, from the
// live changes, their pictures and the mark faces alone. No reader is needed: what the form's calculations come to is
// handed in by the engine, and the room bakes only a form that calculates nothing. Deterministic: the same inputs give
// the same bytes wherever it runs.
import type { BakeGuard, BakeRefusal, PdfEngineLog } from '../engine-contract';
import { StampPictureBytes } from '../custom-stamp';
import { pdfDigest } from '../digest';
import type { FieldBehaviour } from '../field-scripts';
import type { FieldValue } from '../field-value';
import { PdfLiveChanges } from '../live-changes';
import { PageName } from '../page-name';
import { PageOrder } from '../page-order';
import { withPagesWritten } from './pages-written';
import { PdfThreads } from '../threads';
import { bakeChanges, type Written } from './bake';
import { HEADER_FOOTER_OTHERS, HeaderFooter, type ShownHeaderFooter } from '../header-footer';
import { readBackgrounds, readHeaderFooters, readWatermarks } from './header-footers-file';
import { BACKGROUND_OTHERS, Background, type ShownBackground } from '../background';
import { WATERMARK_OTHERS, Watermark, type ShownWatermark } from '../watermark';
import type { ArtifactKind } from './artifact-sections';
import { readPageArtifacts } from './artifacts-file';
import { openWriter } from './writer';
import { logClaimsRemoved } from './conformance-claims';
import type { HeaderFootersWrite, TextRewrite } from './text-rewrite';
import {
  loadTypesetter,
  markRunsOf,
  type HarfBuzzLoad,
  type MarkFaceSource,
  type Typesetter,
} from './typesetter';

/** What the form's calculations come to over the values filled, and each field's format, by full name. */
export type FieldReckoning = {
  readonly reckoned: ReadonlyMap<string, string>;
  readonly behaviours: ReadonlyMap<string, FieldBehaviour>;
};

export type LiveBakeInputs = {
  readonly stored: Uint8Array<ArrayBuffer>;
  /** The live changes as one update. */
  readonly liveChanges: Uint8Array;
  /** Each picture the live changes name, by key. */
  readonly pictures: ReadonlyMap<string, Uint8Array>;
  /** The mark faces' files; with none, a bake whose marks need a face is refused. */
  readonly faces: MarkFaceSource | null;
  /**
   * The form's reckoning over the values filled, in the calculation order set where one is (building-fields.md "Tab
   * order and calculation order"); none for a form that calculates and formats nothing.
   */
  readonly reckon?: (
    values: readonly FieldValue[],
    calculationOrder: readonly string[] | null,
  ) => Promise<FieldReckoning>;
  readonly password?: string | null;
  readonly log?: PdfEngineLog;
  readonly write?: typeof bakeChanges;
  /** How the shaper is loaded where the runtime needs its help (a Worker). */
  readonly harfbuzz?: HarfBuzzLoad;
  /** How edited text boxes are written (editing-text.md "In the file"); with none, a bake holding one is refused. */
  readonly rewrite?: TextRewrite;
  /** Whether the recognised words are written (scans.md "Writing it into the file"): every bake's but a download's. */
  readonly recognised?: boolean;
};

export type LiveBake =
  | (Extract<Written, { ok: true }> & {
      /** The pages turned, by name: the engine checks the bake stands so. */
      readonly turns: ReadonlyMap<PageName, 0 | 90 | 180 | 270>;
      /** The face files text boxes were set in (editing-text.md "Missing glyphs"): the room needs them too. */
      readonly boxFaces: readonly string[];
      /** The inserted pages written in before any other change, those deleted since included (organising-pages.md). */
      readonly pagesInserted: number;
    })
  | { readonly ok: true; readonly kind: 'unchanged'; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly refusal: BakeRefusal; readonly guard?: BakeGuard };

/** The stored file with the live changes written in; the stored file itself where there are none. */
export async function bakeLiveChanges(inputs: LiveBakeInputs): Promise<LiveBake> {
  const { stored, pictures, faces, log = () => {}, write = bakeChanges } = inputs;
  if (!PdfLiveChanges.decodes(inputs.liveChanges)) return { ok: false, refusal: 'unreadable' };
  const changes = PdfLiveChanges.load([inputs.liveChanges]);
  // scans.md "Writing it into the file": a download leaves the recognised words out unless asked; with nothing else,
  // it is the stored file itself.
  if (inputs.recognised === false) changes.getMap('recognised').clear();
  // Empty live changes are never baked: the stored file itself is handed out (saving.md "An unchanged file").
  if (PdfLiveChanges.isEmpty(changes)) return { ok: true, kind: 'unchanged', bytes: stored };
  const marks = PdfLiveChanges.marks(changes);
  const fieldValues = PdfLiveChanges.fieldValues(changes);
  const turns = PdfLiveChanges.pageTurns(changes);
  // A custom stamp's picture not handed in stops the bake by name, never a stamp written without it.
  const missing = pdfDigest(changes).blobKeys.filter((key) => !pictures.has(key));
  const named = [
    ...marks.flatMap((mark) => (mark.kind === 'stamp' && mark.picture ? [mark.picture] : [])),
    ...fieldValues.flatMap((value) => (value.picture ? [value.picture] : [])),
    ...PdfLiveChanges.objectEdits(changes).flatMap((edit) => (edit.picture ? [edit.picture] : [])),
    ...PdfLiveChanges.addedPictures(changes).map((added) => added.picture),
    ...[...PdfLiveChanges.watermarks(changes).values()].flatMap((entry) =>
      'picture' in entry ? [entry.picture] : [],
    ),
    ...[...PdfLiveChanges.backgrounds(changes).values()].flatMap((entry) =>
      'picture' in entry ? [entry.picture] : [],
    ),
  ];
  const unfit = named.filter(
    (picture) =>
      pictures.has(picture.key) && !StampPictureBytes.fit(picture.type, pictures.get(picture.key)!),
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
      ? await loadTypesetter(needed, faces, new Map(), inputs.harfbuzz)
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
  // organising-pages.md "Deleting, extracting and replacing": what was changed on a deleted page leaves with it.
  const places = PdfLiveChanges.pagePlaces(changes);
  const standing = <T extends { readonly page: PageName }>(list: readonly T[]): T[] =>
    list.filter(({ page }) => !places.get(page)?.deleted);
  // editing-text.md "In the file": edited boxes are a rewrite, made first; what Reviewing added is appended to it.
  const edits = standing(PdfLiveChanges.textBoxEdits(changes));
  // objects.md "In the file": pictures and shapes placed or deleted are a rewrite too, written with the boxes.
  const objects = standing(PdfLiveChanges.objectEdits(changes));
  const added = standing([
    ...PdfLiveChanges.addedPictures(changes),
    ...PdfLiveChanges.addedShapes(changes),
  ]);
  // organising-pages.md "In the file": the inserted pages are written first, at the end of the file, then the
  // replaced pages' content; every edit and mark on them then written as on any page.
  let base = stored;
  let names: ReadonlyMap<number, PageName> = new Map();
  let pagesInserted = 0;
  const replaced = PdfLiveChanges.pageContents(changes);
  if ([...places.values()].some(({ from }) => from) || replaced.size > 0) {
    const written = await withPagesWritten(
      stored,
      inputs.password ?? null,
      (own) => ({ inserted: PageOrder.inserted(own, places), replaced }),
      log,
      // The PDFs and pictures the pages take are blobs handed in with the pictures (live-editing-and-storage.md).
      pictures,
    );
    if (!written) return { ok: false, refusal: 'unreadable' };
    base = written.bytes;
    names = written.inserted.names;
    pagesInserted = written.inserted.count;
  }
  // document-tools.md "In the file": the sets added or updated here drawn into their pages, the file's own updated or
  // taken out drawn without; every set standing kept in the file.
  // "A watermark in the file": the watermarks drawn and kept with them, the same way.
  const headerEntries = PdfLiveChanges.headerFooters(changes);
  const watermarkEntries = PdfLiveChanges.watermarks(changes);
  // "A background in the file": the background drawn and kept with them too.
  const backgroundEntries = PdfLiveChanges.backgrounds(changes);
  let headerFooters: HeaderFootersWrite | undefined;
  let headerSets: ShownHeaderFooter[] | undefined;
  let watermarkSets: ShownWatermark[] | undefined;
  let backgroundSets: ShownBackground[] | undefined;
  if (headerEntries.size + watermarkEntries.size + backgroundEntries.size > 0) {
    const own = await openWriter(base, inputs.password ?? null);
    if (!own) return { ok: false, refusal: 'unreadable' };
    const fileSets = readHeaderFooters(own).sets;
    const fileWatermarks = readWatermarks(own).sets;
    const fileBackgrounds = readBackgrounds(own).sets;
    headerSets = HeaderFooter.shown(fileSets, headerEntries);
    watermarkSets = Watermark.shown(fileWatermarks, watermarkEntries);
    backgroundSets = Background.shown(fileBackgrounds, backgroundEntries);
    const othersHidden = new Set<ArtifactKind>([
      ...(headerEntries.has(HEADER_FOOTER_OTHERS) ? (['header'] as const) : []),
      ...(watermarkEntries.has(WATERMARK_OTHERS) ? (['watermark'] as const) : []),
      ...(backgroundEntries.has(BACKGROUND_OTHERS) ? (['background'] as const) : []),
    ]);
    // "Another program's headers and footers": theirs on the stored file's pages, an inserted page keeping its own.
    const others =
      othersHidden.size > 0
        ? new Map(
            [...readPageArtifacts(own, names)].filter(
              ([name]) => PageName.objectNumber(name) !== null,
            ),
          )
        : undefined;
    headerFooters = {
      sets: HeaderFooter.shown(new Map(), headerEntries),
      watermarks: Watermark.shown(new Map(), watermarkEntries),
      backgrounds: Background.shown(new Map(), backgroundEntries),
      hidden: new Set([
        ...[...headerEntries.keys()].filter((id) => fileSets.has(id)),
        ...[...watermarkEntries.keys()].filter((id) => fileWatermarks.has(id)),
        ...[...backgroundEntries.keys()].filter((id) => fileBackgrounds.has(id)),
      ]),
      othersHidden,
      ...(others ? { others } : {}),
      places,
      turns,
      boxes: PdfLiveChanges.pageBoxes(changes),
    };
  }
  let boxFaces: readonly string[] = [];
  if (edits.length > 0 || objects.length > 0 || added.length > 0 || headerFooters) {
    if (!inputs.rewrite) {
      log('[pdf] text-rewrite unavailable');
      return { ok: false, refusal: 'rewrite-unavailable' };
    }
    const started = Date.now();
    let rewritten: Awaited<ReturnType<TextRewrite>>;
    try {
      rewritten = await inputs.rewrite(base, edits, {
        password: inputs.password ?? null,
        faces,
        log,
        objects,
        added,
        pictures,
        names,
        ...(headerFooters ? { headerFooters } : {}),
      });
    } catch {
      // The reader did not start, or did not write the file: the edits are kept, the bake refused by name.
      log('[pdf] text-rewrite unavailable');
      return { ok: false, refusal: 'rewrite-unavailable' };
    }
    if (!rewritten) return { ok: false, refusal: 'unreadable' };
    // editing-text.md "Missing glyphs": a face a box needs that did not load stops the bake by name, as a mark's.
    if ('faceFailed' in rewritten) return { ok: false, refusal: 'faces-unavailable' };
    // editing-text.md "Guards": a page that would not be written as drawn refuses the bake, naming the page.
    if ('guardFailed' in rewritten) {
      const { page, reason } = rewritten.guardFailed;
      return { ok: false, refusal: 'edit-guard', guard: { page, reason } };
    }
    boxFaces = rewritten.faces;
    if (headerFooters)
      log(
        `[pdf] headers-written sets=${headerFooters.sets.length} pages=${rewritten.headerFooters?.pages ?? 0} removed=${headerFooters.hidden.size}`,
      );
    if (headerFooters && watermarkEntries.size > 0)
      log(
        `[pdf] watermarks-written count=${headerFooters.watermarks?.length ?? 0} pages=${rewritten.headerFooters?.pages ?? 0} removed=${[...watermarkEntries.values()].filter((entry) => 'removed' in entry).length} layered=${(headerFooters.watermarks ?? []).filter(({ set }) => Watermark.isLayered(set)).length}`,
      );
    if (headerFooters && backgroundEntries.size > 0)
      log(
        `[pdf] backgrounds-written count=${headerFooters.backgrounds?.length ?? 0} pages=${rewritten.headerFooters?.pages ?? 0} removed=${[...backgroundEntries.values()].filter((entry) => 'removed' in entry).length}`,
      );
    log(
      `[pdf] text-rewrite count=${rewritten.count} lost=${rewritten.lost} ms=${Date.now() - started}`,
    );
    base = rewritten.bytes;
  }
  // fields.md "Formats and calculations": the calculations reckoned over the values filled, each value written in
  // its field's format.
  const reckoning = inputs.reckon
    ? await inputs.reckon(fieldValues, PdfLiveChanges.calculationOrder(changes))
    : null;
  const baked = await write(
    base,
    {
      marks,
      fieldValues,
      ...(reckoning ? { reckoned: reckoning.reckoned, behaviours: reckoning.behaviours } : {}),
      removed: PdfLiveChanges.removed(changes),
      turns,
      boxes: PdfLiveChanges.pageBoxes(changes),
      pictures,
      threads: PdfThreads.read(changes),
      links: PdfLiveChanges.addedLinks(changes),
      namedPlaces: PdfLiveChanges.placeEntries(changes),
      places,
      labels: PdfLiveChanges.pageLabels(changes),
      properties: PdfLiveChanges.properties(changes),
      initialView: PdfLiveChanges.initialView(changes),
      bookmarks: PdfLiveChanges.bookmarks(changes),
      embeddedFiles: PdfLiveChanges.embeddedFiles(changes),
      builtFields: PdfLiveChanges.builtFields(changes),
      fileFields: PdfLiveChanges.fileFieldChanges(changes),
      tabs: PdfLiveChanges.pageTabs(changes),
      calculationOrder: PdfLiveChanges.calculationOrder(changes),
      recognised: PdfLiveChanges.recognised(changes),
      ...(headerSets
        ? { headerFooters: headerSets, watermarks: watermarkSets, backgrounds: backgroundSets }
        : {}),
      names,
    },
    inputs.password ?? null,
    typesetter,
  );
  if (!baked.ok) return baked;
  const { count, replies, lost } = baked.threadsWritten;
  if (count + lost > 0) log(`[pdf] threads-written count=${count} replies=${replies} lost=${lost}`);
  if (baked.labelsWritten !== null) log(`[pdf] page-labels-written ranges=${baked.labelsWritten}`);
  if (baked.bookmarksWritten)
    log(
      `[pdf] bookmarks-written count=${baked.bookmarksWritten.count} lost=${baked.bookmarksWritten.lost}`,
    );
  if (baked.propertiesWritten) {
    const { info, xmp } = baked.propertiesWritten;
    if (xmp === 'unwritable') log('[pdf] xmp-unwritable');
    log(`[pdf] properties-written info=${info} xmp=${xmp}`);
  }
  if (baked.builtFieldsWritten) {
    const { count, lost } = baked.builtFieldsWritten;
    log(`[pdf] built-fields-written count=${count} lost=${lost}`);
  }
  if (baked.fileFieldsWritten) {
    const { count, removed, lost, drawn } = baked.fileFieldsWritten;
    log(`[pdf] file-fields-written count=${count} removed=${removed} lost=${lost} drawn=${drawn}`);
  }
  if (baked.calculationOrderWritten !== null)
    log(`[pdf] calculation-order-written count=${baked.calculationOrderWritten}`);
  if (baked.embeddedFilesWritten) {
    const { added, renamed, removed, lost } = baked.embeddedFilesWritten;
    log(
      `[pdf] embedded-files-written added=${added} renamed=${renamed} removed=${removed} lost=${lost}`,
    );
  }
  if (baked.initialViewWritten) {
    const { open, layout, mode } = baked.initialViewWritten;
    log(`[pdf] initial-view-written open=${open} layout=${layout} mode=${mode}`);
  }
  if (baked.linksWritten.count + baked.linksWritten.lost > 0)
    log(`[pdf] links-written count=${baked.linksWritten.count} lost=${baked.linksWritten.lost}`);
  if (baked.placesWritten.written)
    log(`[pdf] places-written count=${baked.placesWritten.count} lost=${baked.placesWritten.lost}`);
  if (baked.pagesRemoved) {
    const { count, fields, links, bookmarks, places: named, other } = baked.pagesRemoved;
    log(
      `[pdf] pages-removed count=${count} fields=${fields.length} links=${links} bookmarks=${bookmarks} places=${named} other=${other}`,
    );
  }
  if (baked.glyphsMissing > 0) log(`[pdf] glyphs-missing count=${baked.glyphsMissing}`);
  if (baked.xfaRemoved) log('[pdf] xfa-removed');
  logClaimsRemoved(log, baked.claimsRemoved);
  if (baked.recognisedWritten) {
    const { pages, words, dropped } = baked.recognisedWritten;
    log(`[pdf] recognised-text-written pages=${pages} words=${words} dropped=${dropped}`);
  }
  // Written on a rewrite of the stored file, the bake is one whatever the writer appended to it.
  return {
    ...baked,
    ...(base === stored ? {} : { kind: 'rewrite' as const }),
    turns,
    boxFaces,
    pagesInserted,
  };
}
