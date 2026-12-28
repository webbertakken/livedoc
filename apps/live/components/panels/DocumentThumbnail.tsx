'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ThumbnailSize } from '@livedoc/api-schema';
import { MOTION_MS } from '@livedoc/tailwind-config/motion';
import { useAppearance } from '@livedoc/ui';
import {
  holdThumbnail,
  loadThumbnail,
  peekThumbnail,
  thumbnailKey,
  type ThumbnailEntry,
  subscribeThumbnailEpochs,
  thumbnailEpoch,
} from '@/lib/thumbnail-cache';
import { thumbnailSizeFor } from '@/lib/thumbnail-bitmap';
import type { DocumentGlyph } from '@/lib/document-glyph';
import { loaderStillMs, ThumbnailLoader } from './ThumbnailLoader';
import { ThumbnailPlaceholder } from './ThumbnailPlaceholder';
import { keepThumbnailMotionToItself } from './thumbnail-motion-events';

// A cached SVG snapshot of a document (docs/specs/006-document/document-snapshots.md) so you can recognise it
// without opening it. Shared by every Explorer surface that lists
// documents: the full-page rows, the "Shared With Me" list, the team
// library, and the floating in-editor panel.
//
// The bytes come from the api worker's render-cache fetched through the
// authenticated client (an <img src> can't carry auth headers), then
// hung on an <img> via a blob URL. The document list endpoints stay
// lightweight (no element data); a thumbnail is fetched only once its
// row/card scrolls into view, so a long list never fires dozens of
// requests / server renders for things the user never reaches. While
// idle / loading it shows that sketch, still and then, for a slower
// picture, drawing itself (ThumbnailLoader);
// broken, the still sketch of an undrawn diagram (and, where there's
// room, says so). Same box throughout, so the layout never shifts, and an
// empty or access-denied document degrades gracefully. Settled snapshots
// live in a page-wide cache (lib/thumbnail-cache.ts), so a remount (a
// view switch, a folder, back to the Explorer) paints straight away.
//
// Size is controlled by the caller via `className` (a small box in a
// row, a large preview in a card); the <img> fills it with object-fit
// contain so the whole canvas stays visible at any aspect ratio. A box
// that may be wide says so (`wide`): it asks for the large picture, and
// shows the small one meanwhile when the page has it.

type State = { status: 'idle' } | ThumbnailEntry;
// A fetch's outcome, tagged with the inputs it was fetched for.
type Loaded = ThumbnailEntry & { key: string };
const IDLE: State = { status: 'idle' };
/** A row's or a tile's box: its small picture is sharp there on any screen. */
const ROW_WIDE_PX = 160;
const UNDRAWN: State = { status: 'broken' };

const DEFAULT_BOX =
  'h-chip w-8 rounded-control border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40';

export function DocumentThumbnail({
  ownerId,
  documentId,
  version,
  shareCode,
  offline = false,
  empty = false,
  glyph = 'diagram',
  className = DEFAULT_BOX,
  wide = ROW_WIDE_PX,
}: {
  // Viewer identity for the authenticated fetch. Null while a guest id
  // is still resolving — we just hold the placeholder until it lands.
  ownerId: string | null;
  documentId: string;
  // The document's savedAt, forwarded as the cache-bust version so an
  // edited document re-fetches a fresh snapshot.
  version: number;
  // Present on a "shared with me" row (docs/specs/013-workspace/team-shared-documents.md): authorises the read via
  // the share code instead of ownership / team membership.
  shareCode?: string | null;
  // Offline Mode (docs/specs/006-document/offline-mode.md): an offline document has no server snapshot, so
  // show a fixed offline illustration instead of fetching a thumbnail.
  offline?: boolean;
  // The list says nothing is drawn (docs/specs/006-document/document-snapshots.md): there is no snapshot to
  // ask for, so show the undrawn sketch at once and send no request.
  empty?: boolean;
  // The kind's sketch shown with no picture (lib/document-glyph.ts): a spreadsheet's grid, else the undrawn diagram.
  glyph?: DocumentGlyph;
  // Container sizing/appearance. Defaults to the compact row box; a card
  // passes a larger box (e.g. a full-width 16:9 area).
  className?: string;
  /** How wide the box may be drawn, in CSS px, where that is past a tile's. */
  wide?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  // The latest outcome counts only for the inputs it was fetched for: anything else (a new version
  // still loading, no viewer yet) is idle, so an older version's picture is never shown.
  // Drawn in the viewer's half (document-snapshots.md "In the viewer's half"): a switch of appearance is a new key.
  const { appearance } = useAppearance();
  // A picture changed without a save (a dropped file's preview) is asked for again (thumbnail-cache.ts).
  const epoch = useSyncExternalStore(
    subscribeThumbnailEpochs,
    () => thumbnailEpoch(documentId),
    () => 0,
  );
  const size = thumbnailSizeFor(wide);
  const keyOf = (sized: ThumbnailSize) =>
    thumbnailKey({
      ownerId: ownerId ?? '',
      documentId,
      version,
      shareCode: shareCode ?? null,
      appearance,
      size: sized,
      epoch,
    });
  const fetchKey = keyOf(size);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Our own outcome first, else one the cache already holds for these
  // inputs (fetched by an earlier mount or another thumbnail).
  const state: State = empty
    ? UNDRAWN
    : loaded?.key === fetchKey
      ? loaded
      : (ownerId && peekThumbnail(fetchKey)) || IDLE;

  // The small picture a list already has stands in for the large one until that is drawn over it, in place of the
  // loader: a document chosen in a list shows in the same frame.
  const small = size === 'large' && ownerId && !empty ? peekThumbnail(keyOf('small')) : undefined;
  const standIn = small?.status === 'ready' ? small : null;

  // Loader to picture is a crossfade, not a cut. The <img> stays invisible
  // until the browser has DECODED it (onLoad), so there is never a blank
  // frame between the two; then the picture fades and settles in while the
  // loader fades out, and the loader unmounts once the fade is over. A
  // snapshot already in the cache when this thumbnail mounted (a view
  // switch, a folder) skips all of that and paints at once.
  const [instantKey] = useState(() =>
    ownerId && peekThumbnail(fetchKey)?.status === 'ready' ? fetchKey : null,
  );
  const [decodedKey, setDecodedKey] = useState<string | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const instant = instantKey === fetchKey;
  const shown = state.status === 'ready' && (instant || decodedKey === fetchKey);
  const settled = shown && (instant || settledKey === fetchKey);
  useEffect(() => {
    if (!shown || settled) return;
    // A timer rather than transitionend: under reduced motion transitions
    // collapse to 0s and never fire it.
    const timer = setTimeout(() => setSettledKey(fetchKey), MOTION_MS.long);
    return () => clearTimeout(timer);
  }, [shown, settled, fetchKey]);

  // The loader's animations and the crossfade fire events nobody listens for; kept from React (web-performance.md).
  useEffect(keepThumbnailMotionToItself, []);

  // While mounted, this thumbnail holds its picture in the cache, so another one loading never evicts it
  // (document-snapshots.md): an evicted picture still on screen would be asked for again.
  useEffect(() => {
    if (offline || empty || !ownerId) return;
    return holdThumbnail(fetchKey);
  }, [offline, empty, ownerId, fetchKey]);

  // Near the view (within 200px of it), until the picture has an answer. The first time, the picture is asked for,
  // and the loader, still until then, starts drawing (`data-drawing`) if the picture has not landed loaderStillMs
  // later. A drawing loader moves only while near (`data-near`). Both mark the box directly (thumbnail-loader.css),
  // so neither a scroll nor the drawing renders anything: a list draws rows past the view's edge, whose loaders nobody
  // sees.
  const answered = state.status !== 'idle';
  useEffect(() => {
    const el = ref.current;
    if (offline || empty || !el || answered) return;
    el.removeAttribute('data-drawing');
    let drawing: ReturnType<typeof setTimeout> | undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        const near = entries.at(-1)?.isIntersecting ?? false;
        el.toggleAttribute('data-near', near);
        if (!near) return;
        setVisible(true);
        drawing ??= setTimeout(
          () => el.setAttribute('data-drawing', ''),
          loaderStillMs(documentId),
        );
      },
      { rootMargin: '200px' },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      clearTimeout(drawing);
    };
  }, [offline, empty, answered, documentId]);

  useEffect(() => {
    // Whether this drawing has its answer, never whether the cache holds one by now: another thumbnail of the document
    // may have had it land since, and nothing would draw this one again.
    if (offline || empty || !visible || !ownerId || answered) return;
    let cancelled = false;
    // The cache owns the blob URL (and revokes it on eviction), so there is
    // nothing to release when this thumbnail unmounts.
    loadThumbnail({
      ownerId,
      documentId,
      version,
      shareCode: shareCode ?? null,
      appearance,
      size,
      epoch,
    })
      .then((entry) => {
        if (!cancelled) setLoaded({ ...entry, key: fetchKey });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key: fetchKey, status: 'broken' });
      });
    return () => {
      cancelled = true;
    };
  }, [
    offline,
    empty,
    visible,
    answered,
    ownerId,
    documentId,
    version,
    shareCode,
    appearance,
    size,
    epoch,
    fetchKey,
  ]);

  const picture = shown && state.status === 'ready' ? state : standIn;
  const background = picture?.backgroundColor;

  // Offline Mode (docs/specs/006-document/offline-mode.md): a fixed illustration, no fetch, no snapshot.
  if (offline) {
    return (
      <span
        ref={ref}
        aria-hidden
        className={`flex shrink-0 items-center justify-center overflow-hidden bg-amber-50 dark:bg-amber-500/10 ${className}`}
      >
        <OfflineIllustration />
      </span>
    );
  }

  return (
    <span
      ref={ref}
      aria-hidden
      data-document-thumbnail=""
      // Paint the box in the document's own background colour once the
      // snapshot shows, so the object-contain letterbox blends into the
      // preview instead of clashing with a generic slate fill (docs/specs/006-document/document-snapshots.md).
      // Eased in with the picture rather than switched under the loader.
      style={background ? { backgroundColor: background } : undefined}
      // `@container`, so the placeholder can decide by its OWN width
      // whether there is room for a caption: a card preview gets the
      // words, a row thumb gets the sketch alone.
      className={`@container relative flex shrink-0 items-center justify-center overflow-hidden text-slate-400 ${
        instant || standIn ? '' : 'transition-colors duration-long ease-out'
      } ${className}`}
    >
      {standIn && !settled ? (
        <img
          src={standIn.src}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-contain"
        />
      ) : null}
      {state.status === 'ready' ? (
        // A blob URL, not a remote asset, so a plain <img> is correct
        // here (next/image can't load object URLs) — same as the canvas
        // ImageElementView.
        <img
          src={state.src}
          alt=""
          // Never a drag of its own: its card or row is dragged whole, as the document (folders.md "Drag-and-drop").
          draggable={false}
          onLoad={() => setDecodedKey(fetchKey)}
          className={`absolute inset-0 h-full w-full object-contain ${
            instant ? '' : 'transition duration-long ease-out'
          } ${shown ? 'scale-100 opacity-100' : standIn ? 'opacity-0' : 'scale-95 opacity-0'}`}
        />
      ) : null}
      {state.status === 'broken' && !standIn ? (
        // The api saying there is no snapshot, which for a document you can
        // open means it has nothing drawn on it yet; the caption says so,
        // because a bare sketch in a big preview box reads as a broken image.
        <ThumbnailPlaceholder glyph={glyph} />
      ) : settled || standIn || state.status === 'broken' ? null : (
        // Idle / loading: the picture is still coming, so the sketch draws
        // itself rather than sitting there looking like an empty diagram.
        // Stays mounted through the crossfade, fading out as the picture
        // fades in.
        <span
          className={`flex h-full items-center justify-center transition-opacity duration-long ease-out ${
            shown ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <ThumbnailLoader />
        </span>
      )}
    </span>
  );
}

// Fixed illustration for an offline document (docs/specs/006-document/offline-mode.md): a "cloud off" mark,
// amber to match the Offline badge. h-full fits it to small row thumbs, but
// the height cap keeps it a modest centred glyph inside the big explorer
// cards — uncapped it scaled to fill the whole card, a giant heavy-stroked
// cloud that shouted over every neighbouring thumbnail.
function OfflineIllustration() {
  return (
    <svg
      viewBox="0 0 48 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-full max-h-10 w-auto p-1 text-amber-500 dark:text-amber-400"
    >
      {/* A cloud with a slash through it — the universal "offline" mark. */}
      <path d="M16.5 22h12a4.8 4.8 0 0 0 .5-9.55 6.8 6.8 0 0 0-12.7-1.7A4.55 4.55 0 0 0 16.5 22Z" />
      <path d="M11.5 8.5l25 16.5" />
    </svg>
  );
}
