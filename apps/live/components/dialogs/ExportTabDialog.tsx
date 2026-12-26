import { usePlan } from '@/components/plan/PlanContext';
import { tabCsvText } from '@/lib/export-plan/tab-csv';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DialogCloseButton, DialogHeader } from '@livedoc/ui';
import { Dialog } from '@/components/dialogs/Dialog';
import { FormatCard } from './FormatCard';
import { FormatIcon } from './export-format-icons';
import { TextExportPanel } from './TextExportPanel';
import { ImageExportPanel } from './ImageExportPanel';
import { DomainModelExportPanel } from './DomainModelExportPanel';
import {
  hiddenLayersHoldElements,
  isEventStormingTab,
  isLayerVisible,
  tabLayers,
  withoutHiddenLayers,
  mermaidFromTab,
  type Tab,
  tabToJsonText,
  tabToMarkdownText,
  type TabPlanData,
} from '@livedoc/document';
import {
  downloadBlob,
  exportTabAsPng,
  exportTabAsSvg,
  loadTabImages,
  renderTabToSvg,
} from '@/lib/export-tab';
import { exportTabAsPdf } from '@/lib/export-tab-pdf';
import { sanitizeFilename } from '@/lib/export-filename';
import { tabToExcalidrawText } from '@/lib/excalidraw-export';
import { ensureIconCatalogs } from '@/lib/icon-registry';
import { track } from '@/lib/telemetry';
import { useToast } from '@/hooks/ui/useToast';
import {
  KEEP_PDF_FAILED_COPY,
  keepPdfCopy,
  keptCopy,
  pdfCopySubject,
} from '@/lib/pdf-document/keep-pdf-copy';
import { HelpArticleLink } from '@/components/primitives/HelpArticleLink';
import { useTabWindowExport } from './useTabWindowExport';
import { usePlanImageExport } from './usePlanImageExport';
import type { ExportFormatKey } from '@livedoc/plan-art';

// Telemetry (docs/specs/017-telemetry/telemetry.md): map the internal format key to the public label
// the dashboard shows. 'file' is the portable .json export.
const EXPORT_LABEL: Record<Format, string> = {
  file: 'JSON',
  mermaid: 'Mermaid',
  markdown: 'Markdown',
  csv: 'CSV',
  excalidraw: 'Excalidraw',
  png: 'PNG',
  svg: 'SVG',
  pdf: 'PDF',
  'domain-model': 'DomainModel',
};

// A text format taken (downloaded or copied): CSV counts as its board's or Sheet's own CSV download, as the tab menu's
// Download CSV did; every other format as the document's export.
function trackTextExport(format: TextFormat, tab: Pick<Tab, 'kind'>): void {
  // Literal pairs, so the telemetry coverage test finds both.
  if (format === 'csv' && tab.kind === 'sheet') track('Sheet', 'Exported', 'Csv');
  else if (format === 'csv') track('Plan', 'Exported', 'Csv');
  else track('Document', 'Exported', EXPORT_LABEL[format]);
}

// A Board, Sheet or Dashboard tab's image: flat, no backdrop pattern, every element it draws.
const PLAIN_IMAGE = { isometric: false, pattern: false, hiddenLayers: true } as const;

type ImageChoices = { isometric: boolean; pattern: boolean; hiddenLayers: boolean };

const KEEPS_HIDDEN_LAYERS = "It keeps the layers you've hidden, so it imports back whole.";

type ExportTabDialogProps = {
  tab: Tab;
  documentName: string;
  onClose: () => void;
  // 'tab' (default) exports the whole active tab; 'selection' exports a
  // derived tab whose `elements` are just the multi-selection. The caller
  // does the element filtering and hands us the already-scoped `tab`; this
  // flag only drives the copy, filename suffix, and telemetry so the dialog
  // stays a dumb renderer over whatever Tab it's given.
  scope?: 'tab' | 'selection';
  // Owner / document / share context for fetching image bytes so PNG / SVG /
  // PDF embed image + avatar elements (the bitmaps live behind an
  // authenticated endpoint). Absent (e.g. no document id) → images export as
  // their placeholder, same as before.
  imageContext?: { ownerId: string; documentId: string; shareCode: string | null };
  // Whether this person may take what is on a hidden layer: an Editor may, and nobody else is given it in any format
  // (docs/specs/006-document/layers.md "Who takes a hidden layer").
  mayTakeHiddenLayers: boolean;
  // False while the Layers panel is off in Settings (docs/specs/007-editor/user-preferences.md): the
  // image options then leave out "Hidden layers", and hidden layers stay out
  // of the export as they stay off the canvas.
  offerHiddenLayers?: boolean;
  // The document's tabs, for a Dashboard's slots that show one (docs/specs/026-plan/plan-tabs.md "Export") and for
  // the tabs a tab window shows (docs/specs/009-elements/tab-window.md "Exports").
  documentTabs?: readonly Tab[];
  // Fetch tabs' content (a tab window's tab, which arrives only when opened or fetched); resolves to the failures.
  loadTabs?: (only: readonly string[]) => Promise<string[]>;
  // Where a whole tab's PDF copy is kept (docs/specs/007-editor/live-app.md): whose, which document, and whether it is
  // kept in This Browser. Absent (no document), the PDF panel offers no copy.
  keepPlace?: { ownerId: string; documentId: string; local: boolean };
  // Opens a document in a new browser tab: the kept copy's Open.
  openTab?: (documentId: string) => void;
};

const openInNewTab = (documentId: string) =>
  void window.open(`/document/${documentId}`, '_blank', 'noopener');

const NO_DOCUMENT_TABS: readonly Tab[] = [];

// The format keys (plan-export-formats.ts).
export type Format = ExportFormatKey;

// The four text formats each open a view/edit/copy panel; the three image
// formats each open an options-and-download panel (docs/specs/010-palette/style-presets.md / 73).
type TextFormat = 'file' | 'mermaid' | 'markdown' | 'csv' | 'excalidraw';
type ImageFormat = 'png' | 'svg' | 'pdf';
const isTextFormat = (f: Format): f is TextFormat =>
  f === 'file' || f === 'mermaid' || f === 'markdown' || f === 'csv' || f === 'excalidraw';

// Grid card copy, in display order: text formats first, then image formats.
const CARDS: { kind: Format; title: string; description: string }[] = [
  {
    kind: 'file',
    title: 'JSON',
    description: 'A LiveDoc file. Copy it or save a .json to import back with full fidelity.',
  },
  {
    kind: 'mermaid',
    title: 'Mermaid',
    description:
      'This tab as Mermaid flowchart text. Keeps every connection. Copy it or save a .mmd.',
  },
  {
    kind: 'markdown',
    title: 'Markdown',
    description: "A text outline of this tab's elements and connections. Copy it or save a .md.",
  },
  {
    kind: 'csv',
    title: 'CSV',
    description:
      'The cards or cells as comma-separated values, for a spreadsheet. Copy it or save a .csv.',
  },
  {
    kind: 'excalidraw',
    title: 'Excalidraw',
    description:
      'An .excalidraw scene to open at excalidraw.com. Rich shapes simplify to labelled boxes.',
  },
  {
    kind: 'png',
    title: 'PNG',
    description: 'A high-resolution image of this tab, for slides or screenshots.',
  },
  {
    kind: 'svg',
    title: 'SVG',
    description: 'A scalable vector image, crisp at any size and editable in design tools.',
  },
  {
    kind: 'pdf',
    title: 'PDF',
    description: 'A single-page PDF of this tab, ready to print or share.',
  },
  {
    // An Event Storming board only (docs/specs/021-event-storming/domain-export.md "The zip").
    kind: 'domain-model',
    title: 'Domain Model',
    description: 'A spec of the domain and its types, from this board, in one .zip.',
  },
];

// Per-text-format panel config: the blurb, the download button label + file
// extension + mime, and how to serialise the tab to the editable text.
const TEXT_PANELS: Record<
  TextFormat,
  {
    blurb: string;
    downloadLabel: string;
    ext: string;
    mime: string;
    getText: (tab: Tab, plan?: TabPlanData) => string;
  }
> = {
  file: {
    blurb:
      "This tab as a LiveDoc JSON export. Edit it here to copy a variant; your edits don't change the tab.",
    downloadLabel: 'Download .json',
    ext: 'livedoc-tab.json',
    mime: 'application/json',
    getText: tabToJsonText,
  },
  mermaid: {
    blurb:
      "This tab as a Mermaid flowchart. Edit it here to copy a variant; your edits don't change the tab.",
    downloadLabel: 'Download .mmd',
    ext: 'mmd',
    mime: 'text/plain',
    getText: (tab) => mermaidFromTab(tab),
  },
  markdown: {
    blurb:
      "This tab as a Markdown outline. Edit it here to copy a variant; your edits don't change the tab.",
    downloadLabel: 'Download .md',
    ext: 'md',
    mime: 'text/markdown',
    getText: tabToMarkdownText,
  },
  csv: {
    blurb:
      "This tab's cards or cells as CSV, formulas made safe to open in a spreadsheet. Edit it here to copy a variant.",
    downloadLabel: 'Download .csv',
    ext: 'csv',
    mime: 'text/csv',
    getText: (tab) => tabCsvText(tab),
  },
  excalidraw: {
    blurb:
      'This tab as an Excalidraw scene: shapes Excalidraw lacks become labelled boxes. Edit it here to copy a variant.',
    downloadLabel: 'Download .excalidraw',
    ext: 'excalidraw',
    mime: 'application/json',
    getText: tabToExcalidrawText,
  },
};

// Welcome-style overlay: export options as a card grid. Text formats (JSON /
// Mermaid / Markdown) open an editable view/copy panel; image formats
// (PNG / SVG / PDF) open an options-and-download panel with the isometric +
// background-pattern toggles. The main grid stays clean — no format-specific
// options bleed onto it.
export function ExportTabDialog({
  tab,
  documentName,
  onClose,
  scope = 'tab',
  imageContext,
  mayTakeHiddenLayers,
  offerHiddenLayers = true,
  documentTabs,
  loadTabs,
  keepPlace,
  openTab = openInNewTab,
}: ExportTabDialogProps) {
  const toast = useToast();
  // A Board, Sheet or Dashboard tab offers only its formats and exports as laid out; a plan view anywhere draws as its
  // chart (docs/specs/026-plan/plan-tabs.md "Export").
  const planImage = usePlanImageExport(tab, documentTabs, scope);
  // Every format but the images reads this one, so none of them has hidden layers to leave out by itself.
  const readableTab = useMemo(
    () => (mayTakeHiddenLayers ? tab : withoutHiddenLayers(tab)),
    [mayTakeHiddenLayers, tab],
  );
  const imageTab = planImage.imageTab;
  // Plan boards and cards export with their items (docs/specs/026-plan/plan-board.md).
  const plan = usePlan();
  // Keyed on the items and types alone: the context value also changes with presence and the open item.
  const planItems = plan?.items;
  const planTypes = plan?.types;
  const planCatalogue = plan?.itemTypes.catalogue ?? null;
  const planOpts = useMemo(
    () => (planItems ? { items: planItems, itemTypes: planTypes } : {}),
    [planItems, planTypes],
  );
  // The text formats' view of the same (docs/specs/026-plan/items.md "Copies and exports").
  const planData = useMemo<TabPlanData | undefined>(
    () =>
      planItems && planTypes
        ? { items: planItems, types: planTypes, catalogue: planCatalogue }
        : undefined,
    [planItems, planTypes, planCatalogue],
  );
  // null = the format grid; otherwise the picked format's sub-panel.
  const [active, setActive] = useState<Format | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Image / avatar bitmaps + icon catalogues loaded for the image-format
  // preview (docs/specs/010-palette/style-presets.md). Loaded once when an image format is picked, then
  // reused for both the live preview and the actual export so nothing is
  // fetched twice. `ready` gates the preview on the (async) load.
  const [previewImages, setPreviewImages] = useState<
    Awaited<ReturnType<typeof loadTabImages>> | undefined
  >(undefined);
  const [previewReady, setPreviewReady] = useState(false);
  // A Plan tab offers its own formats, CSV among them; any other tab has no cards or cells, so its CSV was an empty
  // file.
  const cards = CARDS.filter((c) =>
    planImage.formats
      ? planImage.formats.includes(c.kind)
      : c.kind !== 'csv' &&
        (c.kind !== 'domain-model' || (isEventStormingTab(tab) && !!imageContext)),
  );

  const isSelection = scope === 'selection';
  const suffix = isSelection ? ' - selection' : '';
  const baseName = sanitizeFilename(
    `${documentName || 'document'} - ${tab.name || 'tab'}${suffix}`,
  );

  // A new image load (format picked, tab or image context changed) is not ready until it lands;
  // adjusted during render so the panel never shows the previous load as ready.
  const [loadInputs, setLoadInputs] = useState({ active, tab, imageContext });
  if (
    loadInputs.active !== active ||
    loadInputs.tab !== tab ||
    loadInputs.imageContext !== imageContext
  ) {
    setLoadInputs({ active, tab, imageContext });
    if (active && !isTextFormat(active)) setPreviewReady(false);
  }

  // When an image format is picked, load the icon catalogues + image bitmaps
  // so the preview (and export) renders the real glyphs, not placeholders.
  useEffect(() => {
    if (!active || isTextFormat(active)) return;
    let cancelled = false;
    void (async () => {
      await ensureIconCatalogs();
      const images = imageContext ? await loadTabImages(imageTab, imageContext) : undefined;
      if (cancelled) return;
      setPreviewImages(images);
      setPreviewReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [active, imageTab, imageContext]);

  // The open text format's text, built once per format, tab and item change rather than on every render: a JSON
  // export with a full item store is up to 2,000 cards. The panel reads it only as its starting text.
  const activeText = useMemo(
    () =>
      active && isTextFormat(active) ? TEXT_PANELS[active].getText(readableTab, planData) : '',
    [active, readableTab, planData],
  );

  // Build the preview SVG for the current options — the same SVG the .svg
  // export produces, which PNG / PDF rasterise, so it faithfully previews all
  // three. Stable across renders so the panel can memoise on the toggles.
  const plain = planImage.plain;
  const planExtras = planImage.opts;
  // Each tab window's tab, fetched and drawn once an image format is picked (docs/specs/009-elements/tab-window.md
  // "Exports").
  const windows = useTabWindowExport({
    tab: imageTab,
    tabs: documentTabs ?? NO_DOCUMENT_TABS,
    loadTabs,
    imageContext,
    active: !!active && !isTextFormat(active),
    items: planOpts,
  });
  const windowOpts = useMemo(
    () =>
      windows.resolveTabWindow
        ? {
            resolveTabWindow: windows.resolveTabWindow,
            tabWindowFontIds: windows.tabWindowFontIds ?? [],
          }
        : {},
    [windows],
  );
  const imageChoices = useCallback(
    (chosen: ImageChoices): ImageChoices => {
      const opts = plain ? PLAIN_IMAGE : chosen;
      return { ...opts, hiddenLayers: opts.hiddenLayers && mayTakeHiddenLayers };
    },
    [plain, mayTakeHiddenLayers],
  );
  const renderPreview = useCallback(
    (opts: ImageChoices) =>
      renderTabToSvg(imageTab, {
        ...imageChoices(opts),
        images: previewImages,
        ...planOpts,
        ...planExtras,
        ...windowOpts,
      }),
    [imageTab, imageChoices, previewImages, planOpts, planExtras, windowOpts],
  );

  // Render + download an image format with the chosen options (docs/specs/010-palette/style-presets.md).
  const runImageExport = async (format: ImageFormat, opts: ImageChoices) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Reuse the images already loaded for the preview when they're ready;
      // otherwise load them now (icon glyphs come from the async catalogues).
      await ensureIconCatalogs();
      const images = previewReady
        ? previewImages
        : imageContext
          ? await loadTabImages(imageTab, imageContext)
          : undefined;
      const renderOpts = {
        ...imageChoices(opts),
        images,
        ...planOpts,
        ...planExtras,
        ...windowOpts,
      };
      if (format === 'png') {
        downloadBlob(await exportTabAsPng(imageTab, renderOpts), `${baseName}.png`);
      } else if (format === 'svg') {
        downloadBlob(await exportTabAsSvg(imageTab, renderOpts), `${baseName}.svg`);
      } else {
        downloadBlob(await exportTabAsPdf(imageTab, renderOpts), `${baseName}.pdf`);
      }
      track('Document', 'Exported', EXPORT_LABEL[format]);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed.');
      setBusy(false);
    }
  };

  // Keep a PDF copy in LiveDoc (docs/specs/007-editor/live-app.md): the PDF Download would write, its Subject naming the
  // document, stored as a PDF document named as the download; said by a toast with Open.
  const runKeepCopy = async (opts: ImageChoices) => {
    if (busy || !keepPlace) return;
    setBusy(true);
    setError(null);
    try {
      await ensureIconCatalogs();
      const images = previewReady
        ? previewImages
        : imageContext
          ? await loadTabImages(imageTab, imageContext)
          : undefined;
      const { ownerId, documentId, local } = keepPlace;
      const blob = await exportTabAsPdf(
        imageTab,
        { ...imageChoices(opts), images, ...planOpts, ...planExtras, ...windowOpts },
        pdfCopySubject(baseName, documentId, window.location.origin),
      );
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const kept = await keepPdfCopy(bytes, { ownerId, name: baseName, local });
      if (!kept.ok) {
        console.warn('[export] pdf copy refused', kept.refusal);
        setError(KEEP_PDF_FAILED_COPY);
        setBusy(false);
        return;
      }
      track('Document', 'Exported', 'TabPdfCopy');
      onClose();
      const key = `pdf-copy-kept:${kept.documentId}`;
      toast.action({
        key,
        message: keptCopy(baseName),
        actions: [
          {
            label: 'Open',
            ariaLabel: `Open the PDF copy of “${baseName}”`,
            onSelect: () => {
              toast.dismissAction(key);
              openTab(kept.documentId);
            },
          },
        ],
      });
    } catch (e) {
      console.warn('[export] pdf copy failed', String(e));
      setError(KEEP_PDF_FAILED_COPY);
      setBusy(false);
    }
  };

  const activeCard = active ? CARDS.find((c) => c.kind === active) : null;
  const subtitle = activeCard
    ? active === 'domain-model'
      ? 'Turn this board into a spec of the domain and its types.'
      : isTextFormat(active!)
        ? `Copy this tab as ${activeCard.title}, or download a file.`
        : `Set the image options for ${activeCard.title}, then download.`
    : isSelection
      ? 'Pick a format to export the selected elements.'
      : 'Pick a format to export the current tab.';

  return (
    <Dialog
      open
      onClose={onClose}
      ariaLabel={isSelection ? 'Export Selection' : 'Export Tab'}
      size="xl"
      className="max-h-[90vh]"
    >
      <DialogHeader title={isSelection ? 'Export Selection' : 'Export Tab'} subtitle={subtitle}>
        <HelpArticleLink article="exportingDiagrams" size="md" />
        <DialogCloseButton onClick={onClose} />
      </DialogHeader>
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {active && isTextFormat(active) ? (
          <TextExportPanel
            formatTitle={CARDS.find((c) => c.kind === active)?.title ?? ''}
            initialText={activeText}
            blurb={TEXT_PANELS[active].blurb}
            note={
              active === 'file' && hiddenLayersHoldElements(readableTab)
                ? KEEPS_HIDDEN_LAYERS
                : undefined
            }
            downloadLabel={TEXT_PANELS[active].downloadLabel}
            onDownload={(text) => {
              const cfg = TEXT_PANELS[active];
              downloadBlob(new Blob([text], { type: cfg.mime }), `${baseName}.${cfg.ext}`);
              trackTextExport(active, tab);
            }}
            onCopied={() => trackTextExport(active, tab)}
            onBack={() => setActive(null)}
          />
        ) : active === 'domain-model' && imageContext ? (
          <DomainModelExportPanel
            tab={readableTab}
            documentName={documentName}
            context={imageContext}
            onDone={onClose}
            onBack={() => setActive(null)}
          />
        ) : active ? (
          <ImageExportPanel
            label={activeCard!.title}
            // A Plan tab as laid out: no canvas to tilt or pattern.
            pageExport={plain}
            // Held until each tab window's tab is drawn, so a download never misses one.
            busy={busy || !windows.ready}
            error={error}
            hasHiddenLayers={
              !plain &&
              mayTakeHiddenLayers &&
              offerHiddenLayers &&
              tabLayers(tab.layers).some((l) => !isLayerVisible(l))
            }
            renderPreview={renderPreview}
            previewReady={previewReady && planImage.ready && windows.ready}
            onExport={(opts) => void runImageExport(active as ImageFormat, opts)}
            {...(active === 'pdf' && keepPlace && !isSelection
              ? { onKeep: (opts: Parameters<typeof runKeepCopy>[0]) => void runKeepCopy(opts) }
              : {})}
            onBack={() => {
              setError(null);
              setActive(null);
            }}
          />
        ) : (
          <div
            // Two columns on a phone: three left each card about 110px wide, its description wrapping to eight lines.
            className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          >
            {cards.map((c) => (
              <FormatCard
                key={c.kind}
                title={c.title}
                description={c.description}
                onClick={() => {
                  setError(null);
                  setActive(c.kind);
                }}
              >
                <FormatIcon kind={c.kind} />
              </FormatCard>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
