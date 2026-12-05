'use client';

// The spreadsheet template gallery as a page (docs/specs/029-sheets/templates.md "Where they show"):
// `/new?gallery=spreadsheet`, where File › New › From Template Gallery leads, as Google's does. A Blank spreadsheet
// card, then New Document's Spreadsheet pane's groups (Money, Work, People and Life), each card a template's preview.
import { TemplatePicture } from '@/components/start/template-card';
import { templateOf } from '@/components/start/start-template-items';
import { spreadsheetGroups } from '@/lib/new-document/pane-groups';
import { TemplateGalleryPage } from './TemplateGalleryPage';

export function SpreadsheetTemplateGallery({
  busy,
  onChoose,
}: {
  busy: boolean;
  onChoose: (choice: string) => void;
}) {
  return (
    <TemplateGalleryPage
      kind="spreadsheet"
      busy={busy}
      start="Start a new spreadsheet"
      blank="Blank spreadsheet"
      aspect="aspect-[4/3]"
      sections={spreadsheetGroups().map((group) => ({
        id: group.id.toLowerCase().replace(/\W+/g, '-'),
        name: group.name,
        templates: group.kinds.map((kind) => ({
          id: kind,
          name: templateOf(kind).title,
          picture: (
            <span className="block aspect-[4/3] bg-white p-2 dark:bg-[#1e1f20]">
              <TemplatePicture kind={kind} />
            </span>
          ),
        })),
      }))}
      onChoose={onChoose}
    />
  );
}
