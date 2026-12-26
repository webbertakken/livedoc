'use client';

// The Sign tool (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): the Sign control, holding the person's
// kept signatures and initials behind its chevron, then Add signature… and Add initials…; Insert > Signature's Drawn
// signature and Initials opening their dialog; and a press on a page with the tool in hand placing the signature it
// holds, its picture sent for the document first, one step of the person's undo; inside a signature field it is fitted
// to the field's box, the page's fields asked of the engine (where they cannot be read, placed as on the page). A kept one stays in hand; one not
// kept is placed once and Select is in hand again. The tool in hand is usePdfMarkTools'; this names what takes it.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { BlobKey } from '@livedoc/document';
import { lucidePlus, lucideSettings, lucideSignature } from '@livedoc/icons/lucide';
import {
  CustomStamp,
  type CustomStampRecord,
  type PageField,
  type PagePoint,
  type PageReading,
  type PdfEngine,
  type SigningKind,
} from '@livedoc/pdf-documents';
import type { OfficeChoices } from '@/components/office/OfficeChoiceMenu';
import type { OfficeGridCell } from '@/components/office/OfficeChoiceGrid';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { SaveLocationId } from '@/lib/save-locations';
import { track } from '@/lib/telemetry';
import { customStampPicture, useCustomStamps } from './custom-stamps';
import { SIGNATURE_COPY } from './make-signature';
import { placePicturedStamp } from './place-pictured-stamp';
import { SIGN_DRAWN_SIGNATURE, SIGN_INITIALS } from './pdf-menus';
import { signatureFieldAt } from './pdf-signature-field';
import { createToolPick } from './pdf-tool-pick';
import { SIGN_TOOLS } from './pdf-toolbar';
import type { SignatureWay } from './signature-picture';
import { useStampPictureUrls, type StampPictureUrl } from './stamp-picture-urls';
import type { PdfCustomStampsHome } from './usePdfCustomStamps';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageTool } from './usePdfMarkTools';
import type { PdfPageStamping } from './usePdfStampTool';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'storedPages' | 'storedFile' | 'binding' | 'undo'
>;

/** A drawn signature made in its dialog: its record, its picture's bytes, and the way it was made. */
export type SignaturePlaced = {
  readonly stamp: CustomStampRecord;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly way: SignatureWay;
};

/** What Add signature and Add initials, the dialog, is told. */
export type SignatureDialogProps = {
  readonly open: boolean;
  readonly kind: SigningKind;
  readonly ownerId: string;
  // Where a kept one is kept.
  readonly keeps: SaveLocationId;
  // The person's display name: what Type begins with.
  readonly author: string;
  readonly onClose: () => void;
  readonly onMade: (placed: SignaturePlaced) => void;
};

/** What Manage signatures, the dialog, is told: their kept signatures and initials, and their pictures as drawn. */
export type ManageSignaturesDialogProps = {
  readonly open: boolean;
  readonly ownerId: string;
  readonly kept: readonly CustomStampRecord[];
  readonly pictures: ReadonlyMap<BlobKey, StampPictureUrl>;
  readonly onClose: () => void;
  // Closes this and opens Add signature.
  readonly onAdd: () => void;
};

/** The Sign control's cells past the kept ones: Add signature…, Add initials… and Manage signatures…. */
export const SIGN_ADD_SIGNATURE = 'sign-add-signature';
export const SIGN_ADD_INITIALS = 'sign-add-initials';
export const SIGN_MANAGE = 'sign-manage-signatures';

/** A kept signature's cell in the Sign control's grid. */
export const signCell = (id: string): string => `sign-pick-${id}`;

/** (default) The Sign control's grid: three signatures to a row. */
const SIGN_COLUMNS = 3;

/** The kept signature last taken, kept in the browser for every PDF; `newest` until one is taken. */
const NEWEST = 'newest';
const pick = createToolPick<string>('livedoc:v2:pdf-sign', [NEWEST], CustomStamp.isId);
// A hook by its name, so the compiler keeps it a hook: never `pick.use()` in a render.
const useSignPick = pick.use;
export const resetSignPick = pick.reset;

/** A way's name in telemetry (signing.md "Telemetry and observability": `Signature.<Drawn|Typed|Uploaded|Kept>`). */
const WAY_NAMES: Readonly<Record<SignatureWay | 'kept', string>> = {
  drawn: 'Drawn',
  typed: 'Typed',
  uploaded: 'Uploaded',
  kept: 'Kept',
};

/** A page's fields, by its place; none where there is no engine or they cannot be read. */
async function fieldsOf(
  engine: Pick<PdfEngine, 'fields'> | null,
  index: number,
): Promise<readonly PageField[]> {
  if (!engine) return [];
  try {
    return await engine.fields(index);
  } catch (error) {
    debugLog(`[pdf] form-fields-failed reason=${String(error)}`);
    return [];
  }
}

/** Kept signatures first, then kept initials, each newest first. */
const signingOrder = (stamps: readonly CustomStampRecord[]): CustomStampRecord[] =>
  [...stamps]
    .filter((stamp) => stamp.signing)
    .sort(
      (a, b) =>
        Number(a.signing === 'initials') - Number(b.signing === 'initials') ||
        b.createdAt - a.createdAt,
    );

export function usePdfSignTool({
  ready,
  author,
  authorKey,
  offered,
  inHand,
  pickTool,
  onProblem,
  home,
  engine,
}: {
  ready: Ready | null;
  author: string;
  authorKey: string | null;
  // Whether the Sign tool may be taken now: an open PDF, in Reviewing, for a session that reviews.
  offered: boolean;
  inHand: PdfPageTool;
  pickTool: (tool: PdfPageTool) => void;
  onProblem: (problem: string | null) => void;
  // Where kept signatures come from and a placed one's picture goes; null where none may be (no file storage).
  home: PdfCustomStampsHome | null;
  // What reads a page's fields: the open PDF's engine; null before it is, when a signature is placed as on the page.
  engine: Pick<PdfEngine, 'fields'> | null;
}) {
  const enabled = offered && home !== null;
  const ownerId = home?.ownerId ?? '';
  const keeps = home?.keeps ?? 'browser';
  const all = useCustomStamps(ownerId, enabled);
  const kept = useMemo(() => signingOrder(all), [all]);
  const picked = useSignPick();
  // One just made: held until placed, its way said with its first placing.
  const [fresh, setFresh] = useState<SignaturePlaced | null>(null);
  const [asking, setAsking] = useState<SigningKind | null>(null);
  const [managing, setManaging] = useState(false);
  const sending = useRef(false);

  const keptPick = kept.find((stamp) => stamp.id === picked) ?? kept[0] ?? null;
  const held = fresh?.stamp ?? keptPick;

  // Another tool taken while it was in hand: one not kept is let go, nothing placed.
  const [lastInHand, setLastInHand] = useState(inHand);
  if (inHand !== lastInHand) {
    setLastInHand(inHand);
    if (lastInHand === 'sign' && fresh && !kept.some((stamp) => stamp.id === fresh.stamp.id)) {
      setFresh(null);
      debugLog('[pdf] signature-let-go');
    }
  }

  const byKey = useMemo(() => new Map(kept.map((stamp) => [stamp.picture.key, stamp])), [kept]);
  const read = useCallback(
    (key: BlobKey) => customStampPicture(ownerId, byKey.get(key)!),
    [ownerId, byKey],
  );
  const pictures = useMemo(() => kept.map((stamp) => stamp.picture), [kept]);
  const urls = useStampPictureUrls(pictures, enabled ? read : null);

  const take = useCallback(
    (id: string) => {
      pick.set(id);
      setFresh(null);
      pickTool('sign');
    },
    [pickTool],
  );
  const ask = useCallback((kind: SigningKind) => {
    track('UI', 'Opened', 'PdfDocumentSignatureDialog');
    setManaging(false);
    setAsking(kind);
  }, []);
  const manage = useCallback(() => {
    track('UI', 'Opened', 'PdfDocumentManageSignaturesDialog');
    setManaging(true);
  }, []);

  const onStamp = useCallback(
    (index: number, at: PagePoint, reading: PageReading): Promise<string | null> => {
      if (!ready || !home || !held || sending.current || !ready.pages[index])
        return Promise.resolve(null);
      const placing = fresh?.stamp.id === held.id ? fresh : null;
      const isKept = kept.some((stamp) => stamp.id === held.id);
      sending.current = true;
      return fieldsOf(engine, index)
        .then((fields) => {
          const field = signatureFieldAt(fields, at);
          return placePicturedStamp({
            ready,
            stamp: held,
            bytes: async () => placing?.bytes ?? customStampPicture(ownerId, held),
            send: home.send,
            where: { index, at, reading, ...(field ? { fit: field.rect } : {}) },
            by: { author, authorKey },
            onPlaced: () => {
              const way = placing?.way ?? 'kept';
              debugLog(`[pdf] signature-placed way=${way} field=${field !== null}`);
              track('Pdf', 'Added', `Signature.${WAY_NAMES[way]}`);
              setFresh(null);
              if (!isKept) pickTool('select');
            },
            onFailed: (error) => {
              debugLog('[pdf] signature-refused reason=not_placed', String(error));
              onProblem(SIGNATURE_COPY.not_placed);
            },
            onProblem,
          });
        })
        .finally(() => {
          sending.current = false;
        });
    },
    [ready, home, held, fresh, kept, ownerId, author, authorKey, engine, pickTool, onProblem],
  );
  const stamping = useMemo<PdfPageStamping | null>(
    () => (inHand === 'sign' && held ? { onStamp } : null),
    [inHand, held, onStamp],
  );

  const actions = useMemo<OfficeActions>(() => {
    if (!enabled) return {};
    const cells = Object.fromEntries(
      kept.map(({ id }) => [
        signCell(id),
        { run: () => take(id), checked: inHand === 'sign' && held?.id === id },
      ]),
    );
    return {
      ...cells,
      [SIGN_ADD_SIGNATURE]: { run: () => ask('signature') },
      [SIGN_ADD_INITIALS]: { run: () => ask('initials') },
      [SIGN_MANAGE]: { run: manage },
      [SIGN_DRAWN_SIGNATURE]: { run: () => ask('signature') },
      [SIGN_INITIALS]: { run: () => ask('initials') },
      // The control: the signature last taken; pressed again, back to Select; with none kept, Add signature.
      [SIGN_TOOLS]: {
        run: () => {
          if (inHand === 'sign') pickTool('select');
          else if (held) pickTool('sign');
          else ask('signature');
        },
        checked: inHand === 'sign',
        label: held ? `Sign: ${held.name}` : 'Sign',
      },
    };
  }, [enabled, kept, inHand, held, take, ask, manage, pickTool]);

  const grid = useMemo(() => {
    const cells: OfficeGridCell[] = kept.map((stamp) => ({
      id: signCell(stamp.id),
      label: stamp.name,
      picture: { src: urls.get(stamp.picture.key) ?? null, name: stamp.name },
    }));
    const signatures = kept.filter((stamp) => stamp.signing === 'signature').length;
    return {
      columns: SIGN_COLUMNS,
      wide: true,
      cells: [
        ...cells,
        { id: SIGN_ADD_SIGNATURE, label: 'Add signature…', icon: lucidePlus, command: true },
        { id: SIGN_ADD_INITIALS, label: 'Add initials…', icon: lucidePlus, command: true },
        { id: SIGN_MANAGE, label: 'Manage signatures…', icon: lucideSettings, command: true },
      ],
      sections: [
        ...(signatures > 0 ? [{ label: 'Signatures', count: signatures }] : []),
        ...(kept.length > signatures
          ? [{ label: 'Initials', count: kept.length - signatures }]
          : []),
        { label: '', count: 3 },
      ],
    };
  }, [kept, urls]);

  const choices = useMemo<OfficeChoices>(
    (): OfficeChoices =>
      enabled
        ? {
            [SIGN_TOOLS]: {
              read: () => (held ? signCell(held.id) : SIGN_ADD_SIGNATURE),
              entries: [],
              actions,
              iconOf: () => lucideSignature,
              grid,
            },
          }
        : {},
    [enabled, held, actions, grid],
  );

  const dialog = useMemo<SignatureDialogProps>(
    () => ({
      open: asking !== null && enabled,
      kind: asking ?? 'signature',
      ownerId,
      keeps,
      author,
      onClose: () => setAsking(null),
      onMade: (placed) => {
        setAsking(null);
        // The control shows it from now on, where it is kept; one not kept is held until placed.
        pick.set(placed.stamp.id);
        setFresh(placed);
        pickTool('sign');
      },
    }),
    [asking, enabled, ownerId, keeps, author, pickTool],
  );

  const manageDialog = useMemo<ManageSignaturesDialogProps>(
    () => ({
      open: managing && enabled,
      ownerId,
      kept,
      pictures: urls,
      onClose: () => setManaging(false),
      onAdd: () => ask('signature'),
    }),
    [managing, enabled, ownerId, kept, urls, ask],
  );

  /** G (keyboard-shortcuts.md "Tools"): the Sign tool taken holding the signature it shows, or, with none kept, Add
   *  signature; false where signing is not offered here. */
  const takeByKey = useCallback((): boolean => {
    if (!enabled) return false;
    if (held) pickTool('sign');
    else ask('signature');
    return true;
  }, [enabled, held, pickTool, ask]);

  return { actions, choices, stamping, dialog, manageDialog, takeByKey };
}
