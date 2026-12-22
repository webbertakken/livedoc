'use client';

// File > Make a copy for a text document (docs/specs/034-text-documents/files-and-print.md "Make a copy") and a
// spreadsheet (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing"): the Copy document dialog, the folder picker it hands over to, and the copy itself, opened in a new browser tab. Drawn by the
// page beside the title row's Move dialog; the shell and the Make a copy pill open it.
import { useCallback, useState, type ReactNode } from 'react';
import type { Folder } from '@/lib/api-client';
import { MoveToFolderDialog } from '@/components/dialogs/MoveToFolderDialog';
import dynamic from 'next/dynamic';
import type { OfficeCopyChoice, OfficeCopyKind } from '@/components/office/OfficeCopyDialog';
import { copyOpenDocument } from '@/lib/office/office-copy';
import { openBlankTab } from '@/lib/browser-tab';
import { track } from '@/lib/telemetry';
import { useToast } from '@/hooks/ui/useToast';
import { COPY_DOES_NOT_FIT, COPY_FAILED, COPY_NOT_SHARED } from '@/lib/write-failure-copy';

// Drawn only once File > Make a copy is pressed, so the document page loads without it.
const OfficeCopyDialog = dynamic(
  () => import('@/components/office/OfficeCopyDialog').then((m) => m.OfficeCopyDialog),
  { ssr: false },
);

/** What a signed PDF's copy says it keeps (035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions"). */
export const COPY_KEEPS_SIGNATURES = 'The copy keeps the file’s signatures, and they stay valid.';

// Each kind's log prefix and its telemetry type.
const COPY_KIND: Record<OfficeCopyKind, { log: string; telemetry: string }> = {
  'text-document': { log: '[text-document]', telemetry: 'TextDocument' },
  spreadsheet: { log: '[spreadsheet]', telemetry: 'Spreadsheet' },
  'pdf-document': { log: '[pdf]', telemetry: 'PdfDocument' },
};

export type OfficeCopySource = {
  kind: OfficeCopyKind;
  documentId: string | null;
  documentName: string;
  ownerId: string;
  shareCode: string | null;
  // In This Browser: copied there, with no folder row.
  local: boolean;
  isOwner: boolean;
  // Where a copy goes unless the person picks (`defaultCopyFolder`, worked out once by the page): null, My Documents.
  defaultFolderId: string | null;
  // The person's own folders, the only places a copy goes.
  folders: readonly Folder[];
  // A Viewer is offered no review choice: they receive no comment or suggestion.
  viewer: boolean;
  // A PDF whose file holds certificate signatures: the dialog says the copy keeps them, still valid.
  signed?: boolean;
  onCreateFolder?: (input: { name: string; parentId: string | null }) => Promise<Folder | void>;
};

type Phase =
  { kind: 'closed' } | { kind: 'open'; picking: boolean; copying: boolean; failure: string | null };

export function useOfficeCopy(source: OfficeCopySource): {
  open: () => void;
  copying: boolean;
  dialog: ReactNode;
} {
  const [phase, setPhase] = useState<Phase>({ kind: 'closed' });
  const toast = useToast();
  // The folder the person picked; undefined until they pick, so the default follows the source.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const { documentId, documentName, ownerId, shareCode, local, isOwner, folders } = source;
  const createFolder = source.onCreateFolder;
  const folderId = picked !== undefined ? picked : source.defaultFolderId;

  const open = useCallback(() => {
    if (!documentId) return;
    setPicked(undefined);
    setPhase({ kind: 'open', picking: false, copying: false, failure: null });
  }, [documentId]);
  const close = () => setPhase({ kind: 'closed' });

  const copy = async ({ name, review, share }: OfficeCopyChoice) => {
    if (!documentId || phase.kind !== 'open' || phase.copying) return;
    setPhase({ kind: 'open', picking: false, copying: true, failure: null });
    const tab = openBlankTab();
    const made = await copyOpenDocument({
      ownerId,
      documentId,
      shareCode,
      local,
      name,
      folderId: local ? null : folderId,
      review,
      share: !local && isOwner && share,
    });
    if (!made.ok) {
      tab?.close();
      console.warn(`${COPY_KIND[source.kind].log} copy refused name=${made.reason}`);
      const failure = made.reason === 'usage_exceeded' ? COPY_DOES_NOT_FIT : COPY_FAILED;
      setPhase({ kind: 'open', picking: false, copying: false, failure });
      return;
    }
    track('Document', 'Duplicated', COPY_KIND[source.kind].telemetry);
    // Made, but left private: said, as the copy opens.
    if (made.shared === false) {
      console.warn(`${COPY_KIND[source.kind].log} copy not shared`);
      toast.error(COPY_NOT_SHARED);
    }
    const url = `${window.location.origin}/document/${made.id}`;
    if (tab) tab.location.href = url;
    else window.location.assign(url);
    close();
  };

  const folderName =
    folderId === null
      ? 'My Documents'
      : (folders.find((f) => f.id === folderId)?.name ?? 'My Documents');
  const dialog =
    phase.kind === 'open' ? (
      <>
        <OfficeCopyDialog
          kind={source.kind}
          open={!phase.picking}
          documentName={documentName}
          folder={
            local
              ? null
              : {
                  name: folderName,
                  onChange: () => setPhase({ ...phase, picking: true, failure: null }),
                }
          }
          // A Viewer receives no review; a spreadsheet in This Browser holds no comment (D656).
          offerReview={!source.viewer && !(source.kind === 'spreadsheet' && local)}
          offerShare={isOwner && !local}
          copying={phase.copying}
          failure={phase.failure}
          note={source.signed ? COPY_KEEPS_SIGNATURES : null}
          onCopy={(choice) => void copy(choice)}
          onClose={close}
        />
        {phase.picking ? (
          <MoveToFolderDialog
            purpose="copy"
            subjectName={documentName}
            subjectKind="document"
            personalFolders={folders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId }))}
            currentFolderId={folderId}
            onCreateFolder={
              createFolder
                ? async (name, parentId) => {
                    const created = await createFolder({ name, parentId });
                    return created
                      ? { id: created.id, name: created.name, parentId: created.parentId }
                      : null;
                  }
                : undefined
            }
            onPick={(dest) => setPicked(dest.folderId)}
            onClose={() => setPhase({ ...phase, picking: false })}
          />
        ) : null}
      </>
    ) : null;

  return { open, copying: phase.kind === 'open' && phase.copying, dialog };
}
