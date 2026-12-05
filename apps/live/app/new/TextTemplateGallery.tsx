'use client';

// The text document template gallery as a page (docs/specs/034-text-documents/starting-and-finding.md "Where the
// gallery shows"): `/new?gallery=text-document`, where File > New > From template gallery leads, as Google's does. A
// Blank document card, then the gallery's sections, each card the template's whole first page and its name.
import { TEXT_TEMPLATE_SECTIONS } from '@livedoc/text-documents/templates/gallery';
import { TextTemplatePicture } from '@/lib/text-document/templates/TextTemplatePicture';
import { useTextTemplatePictures } from '@/lib/text-document/templates/useTextTemplatePictures';
import { TemplateGalleryPage } from './TemplateGalleryPage';

export function TextTemplateGallery({
  busy,
  onChoose,
}: {
  busy: boolean;
  onChoose: (choice: string) => void;
}) {
  const pictures = useTextTemplatePictures();
  return (
    <TemplateGalleryPage
      kind="text"
      busy={busy}
      start="Start a new document"
      blank="Blank document"
      aspect="aspect-[17/22]"
      sections={TEXT_TEMPLATE_SECTIONS.map((section) => ({
        id: section.id,
        name: section.name,
        templates: section.templates.map((template) => ({
          id: template.id,
          name: template.name,
          picture: <TextTemplatePicture picture={pictures?.get(template.id)} crop={false} />,
        })),
      }))}
      onChoose={onChoose}
    />
  );
}
