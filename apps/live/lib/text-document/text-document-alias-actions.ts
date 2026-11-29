// Two menu items that open what another opens (docs/specs/034-text-documents/text-and-paragraphs.md "Borders and
// shading", editing-surface.md "Context menus"): Format > Borders & lines is the paragraph's Borders and shading, and
// the context menu's Format options opens the side panel of what is selected: Image options on a picture, Indentation
// options on text (both default). Each is bound only where what it opens is.
import type { OfficeActions } from '@/lib/office/office-catalogue';

const BORDERS = 'borders-and-shading';
const IMAGE_OPTIONS = 'image-options';
const INDENTATION_OPTIONS = 'indentation-options';

export function withAliasActions(actions: OfficeActions): OfficeActions {
  const borders = actions[BORDERS];
  const image = actions[IMAGE_OPTIONS];
  const indentation = actions[INDENTATION_OPTIONS];
  const picture = () => image !== undefined && !image.disabled;
  return {
    ...actions,
    ...(borders ? { 'borders-and-lines': borders } : {}),
    ...(image || indentation
      ? {
          'format-options': {
            run: () => (picture() ? image!.run() : indentation?.run()),
          },
        }
      : {}),
  };
}
