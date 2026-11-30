'use client';

// Share (docs/specs/004-interface-design/share-button.md): one icon button in every document kind's chrome, like
// Settings and Report a Bug beside it. Pressed, and filled with the bar's accent, while the document is shared or the
// form published; it opens the same dialog either way.
import { HoverCard, lucideGlyph } from '@livedoc/ui';
import { lucideShare2 } from '@livedoc/icons/lucide';
import { useChromeButtonClass, ChromeLabel } from '@/components/chrome/chrome-button';
import { TOOLBAR_BUTTON_ON } from '@/components/chrome/toolbar-surface';
import { OFFICE_ROUND_BUTTON } from '@/components/office/office-icon-button';

// The chrome icons' size (Search, Settings, Report a Bug), and the office title row's (its Settings).
const SHARE_GLYPH_PX = { group: 16, office: 20 } as const;
const ShareGlyph = lucideGlyph(lucideShare2, SHARE_GLYPH_PX.group);

// The office title row's two fills: the share colour while shared, the row's icon ink while private.
const OFFICE_SHARED = 'bg-(--office-share) text-(--office-share-ink) hover:brightness-95';
const OFFICE_PRIVATE = 'text-(--office-icon) hover:bg-(--office-hover)';

export type ShareButtonLook = 'group' | 'office';

// The words a Share button says, by what it shares and its state.
export const SHARE_COPY = {
  document: {
    name: 'Share',
    on: 'Shared. Manage its links.',
    off: 'Private to you. Invite people with a link.',
  },
  form: {
    name: 'Share Form',
    on: 'Published. Copy its link, or close it.',
    off: 'Publish the form and copy its link.',
  },
} as const;

export function ShareButton({
  look,
  subject = 'document',
  pressed,
  onOpen,
  labelled = false,
  tourId,
}: {
  look: ShareButtonLook;
  // What it shares: the document, or a form tab's form (its stand-in on a form tab).
  subject?: keyof typeof SHARE_COPY;
  // Shared, or the form published.
  pressed: boolean;
  onOpen: () => void;
  // Button Labels, in the editor's actions group.
  labelled?: boolean;
  // The tour's anchor (`data-tour-id`).
  tourId?: string;
}) {
  const copy = SHARE_COPY[subject];
  const groupClass = useChromeButtonClass(labelled);
  const className =
    look === 'office'
      ? `${OFFICE_ROUND_BUTTON} ${pressed ? OFFICE_SHARED : OFFICE_PRIVATE}`
      : `${groupClass} ${pressed ? TOOLBAR_BUTTON_ON : ''}`;
  return (
    <HoverCard title={copy.name} description={pressed ? copy.on : copy.off}>
      <button
        type="button"
        data-share-button=""
        data-tour-id={tourId}
        aria-label={copy.name}
        aria-pressed={pressed}
        onClick={onOpen}
        className={className}
      >
        <ShareGlyph size={SHARE_GLYPH_PX[look]} />
        {look === 'group' ? <ChromeLabel show={labelled}>{copy.name}</ChromeLabel> : null}
      </button>
    </HoverCard>
  );
}
