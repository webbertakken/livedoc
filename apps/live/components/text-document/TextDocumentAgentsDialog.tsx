'use client';

// Extensions > Agents (docs/specs/034-text-documents/editing-surface.md "Extensions holds Agents"): how an agent reaches
// this document, through LiveDoc's MCP server and the `livedoc` command line; its id and the command that reads it, each
// to copy, and the help centre's guides to both, in new tabs. It changes nothing.
import { HelpArticleLink } from '@/components/primitives/HelpArticleLink';
import { OfficeCopyField } from '@/components/office/OfficeCopyField';
import { OfficeDialog } from '@/components/office/OfficeDialog';

export function TextDocumentAgentsDialog({
  documentId,
  onClose,
}: {
  documentId: string;
  onClose: () => void;
}) {
  return (
    <OfficeDialog open onClose={onClose} title="Agents">
      <div className="flex flex-col gap-3">
        <p className="text-body text-(--office-ink)">
          Agents read and write this document through LiveDoc&rsquo;s MCP server and the{' '}
          <code>livedoc</code> command line.
        </p>
        <OfficeCopyField label="Document id" value={documentId} />
        <OfficeCopyField
          label="Read it from the command line"
          value={`livedoc text view ${documentId}`}
        />
        <div className="flex flex-wrap gap-4">
          <HelpArticleLink
            article="connectAiTool"
            variant="text"
            label="Connect an AI tool (MCP)"
          />
          <HelpArticleLink article="commandLine" variant="text" label="The command line" />
        </div>
      </div>
    </OfficeDialog>
  );
}
