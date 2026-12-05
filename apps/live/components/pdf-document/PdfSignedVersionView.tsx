'use client';

// A signed version over the whole window (docs/specs/035-pdf-documents/signing.md "The signatures panel": View signed
// version): a bar saying whose version it is, with Back to now, and under it the version as any PDF is drawn. It is a
// modal: the bar's words name it, Tab stays inside, and focus goes back to the row's button once closed. Its DOM sits
// outside the surface behind it, so that surface's shortcuts never hear its keys; its React events stop here too.
import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from 'react';
import { lucideHistory } from '@livedoc/icons/lucide';
import { Glyph, Portal, Prims, useFocusTrap } from '@livedoc/ui';
import { useModalGuard } from '@/hooks/ui/useModalGuard';
import { PDF_SIGNATURES_COPY } from '@/lib/pdf-document/pdf-signatures';
import type { PdfVersion } from '@/lib/pdf-document/pdf-version';
import type { PdfSignedVersionShown } from '@/lib/pdf-document/usePdfSignedVersion';

const BACK =
  'touch-target relative inline-flex h-row shrink-0 items-center rounded-full border border-(--office-line) px-4 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

const kept = (event: SyntheticEvent) => event.stopPropagation();

function Layer({
  line,
  version,
  onBack,
  children,
}: PdfSignedVersionShown & {
  onBack: () => void;
  children: (version: PdfVersion) => ReactNode;
}) {
  const layer = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const lineId = useId();
  useModalGuard(true);
  useFocusTrap(layer);
  // Focus starts on Back to now, after the trap has placed it: the first thing anyone may want is the way back.
  const back = useRef<HTMLButtonElement | null>(null);
  useEffect(() => back.current?.focus(), []);
  return (
    <div
      ref={layer}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={lineId}
      tabIndex={-1}
      data-dialog-panel=""
      data-pdf-signed-version=""
      className="office-shell fixed inset-0 z-[var(--z-modal)] flex flex-col bg-(--office-ground) outline-none"
      onKeyDown={kept}
      onKeyUp={kept}
      onFocus={kept}
      onBlur={kept}
    >
      <div
        className="flex items-center gap-3 border-b border-(--office-line) bg-(--office-chrome) px-4 py-2 text-(--office-ink)"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          onBack();
        }}
      >
        <span aria-hidden="true" className="flex shrink-0 text-(--office-icon)">
          <Glyph size={20} units={24}>
            <Prims prims={lucideHistory} />
          </Glyph>
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id={titleId} className="text-body font-medium">
            {PDF_SIGNATURES_COPY.version}
          </h2>
          <p id={lineId} className="truncate text-supporting text-(--office-muted)">
            {line}
          </p>
        </div>
        <button ref={back} type="button" className={BACK} onClick={onBack}>
          {PDF_SIGNATURES_COPY.backToNow}
        </button>
      </div>
      {children(version)}
    </div>
  );
}

export function PdfSignedVersionView({
  shown,
  onBack,
  children,
}: {
  shown: PdfSignedVersionShown | null;
  onBack: () => void;
  /** The version's surface. */
  children: (version: PdfVersion) => ReactNode;
}) {
  if (!shown) return null;
  return (
    <Portal>
      <Layer {...shown} onBack={onBack}>
        {children}
      </Layer>
    </Portal>
  );
}
