import { Dialog } from '@/components/dialogs/Dialog';
import { DialogCloseButton, DialogHeader } from '@livedoc/ui';
import { HelpArticleLink } from '@/components/primitives/HelpArticleLink';
import type { ImportNotebooks } from '@/hooks/persistence/useRemarkableImport';
import { RemarkableImportPanel } from './RemarkableImportPanel';

export const REMARKABLE_IMPORT_TITLE = 'Import from reMarkable';

// The Explorer's reMarkable import as a dialog (docs/specs/020-import-export/remarkable-import.md "Where it lives"):
// host-agnostic, the host supplies the commit (one new document per notebook).
export function RemarkableImportDialog({
  importNotebooks,
  onClose,
}: {
  importNotebooks: ImportNotebooks;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} ariaLabel={REMARKABLE_IMPORT_TITLE} size="lg">
      <DialogHeader
        title={REMARKABLE_IMPORT_TITLE}
        subtitle="Each notebook becomes its own document, a tab per page."
      >
        <HelpArticleLink article="remarkableImport" size="md" />
        <DialogCloseButton onClick={onClose} />
      </DialogHeader>
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <RemarkableImportPanel importNotebooks={importNotebooks} onClose={onClose} />
      </div>
    </Dialog>
  );
}
