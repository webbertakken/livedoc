'use client';

// The right of the office title row (docs/specs/034-text-documents/editing-surface.md "The title row"): Comment
// history where the kind has comments, Settings, Share or Make a copy, the people here, and the account at the far
// right, as Google places its account picture. On a phone Share and Make a copy keep their glyph alone, and the rest
// moves into More (office-shell.md "Phone and tablet").
import type { ReactNode } from 'react';
import { HoverCard } from '@livedoc/ui';
import { AuthControls } from '@/components/chrome/AuthControls';
import { TourOfferButton } from '@/components/tour/TourOfferButton';
import type { OfficeChrome, OfficePerson } from './office-chrome';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  OfficeCommentHistoryIcon,
  OfficeCopyIcon,
  OfficeLockIcon,
  OfficeSettingsIcon,
  OfficeSharedIcon,
} from './office-icons';
import { OfficeModeSwitch, type OfficeModeChoice } from './OfficeModeSwitch';
import { OfficePeople } from './OfficePeople';

// A round icon button of the title row: 32 px, 44 px reach on touch.
export const OFFICE_ICON_BUTTON =
  'relative flex size-field shrink-0 items-center justify-center rounded-full text-(--office-icon) outline-none touch-target hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-pressed:text-(--office-ink)';

const PILL =
  'relative flex h-10 shrink-0 touch-target items-center gap-2 rounded-full px-6 phone:size-10 phone:justify-center phone:px-0 text-body font-medium outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-offset-2 focus-visible:ring-offset-(--office-chrome) disabled:cursor-wait disabled:opacity-60';

export function OfficeIconButton({
  label,
  onClick,
  pressed,
  className = '',
  children,
}: {
  label: string;
  // Where it shows (`phone:hidden`).
  className?: string;
  onClick: () => void;
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <HoverCard title={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
        className={`${OFFICE_ICON_BUTTON} ${className}`}
      >
        {children}
      </button>
    </HoverCard>
  );
}

export function OfficeTitleActions({
  chrome,
  onFollow,
  mode = null,
  comments = null,
  tourOffer = false,
}: {
  chrome: OfficeChrome;
  onFollow: (person: OfficePerson) => void;
  // The person's editing mode, between Settings and Share.
  mode?: OfficeModeChoice | null;
  // Comment history: opens and closes the comments panel, first in the row (editing-surface.md "The title row").
  comments?: OfficeActions[string] | null;
  // The Start Tour button, first, for a kind with a tour of its own (docs/specs/029-sheets/spreadsheet-tour.md, D516).
  tourOffer?: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 phone:gap-1">
      {tourOffer ? <TourOfferButton labelled={false} /> : null}
      {comments ? (
        <OfficeIconButton
          label="Open comment history"
          pressed={comments.checked ?? false}
          onClick={() => comments.run()}
        >
          <OfficeCommentHistoryIcon />
        </OfficeIconButton>
      ) : null}
      <OfficeIconButton className="phone:hidden" label="Settings" onClick={chrome.onOpenSettings}>
        <OfficeSettingsIcon />
      </OfficeIconButton>
      {mode ? <OfficeModeSwitch {...mode} /> : null}
      {chrome.share ? (
        <HoverCard
          title={chrome.share.shareable ? 'Shared' : 'Private to you'}
          description={
            chrome.share.shareable ? 'Manage its links.' : 'Invite collaborators with a link.'
          }
        >
          <button
            type="button"
            data-office-share=""
            onClick={chrome.share.onOpen}
            aria-label="Share"
            className={`${PILL} bg-(--office-share) text-(--office-share-ink) hover:brightness-95`}
          >
            {chrome.share.shareable ? (
              <span className="hidden phone:contents">
                <OfficeSharedIcon />
              </span>
            ) : (
              <OfficeLockIcon />
            )}
            <span className="phone:sr-only">Share</span>
          </button>
        </HoverCard>
      ) : chrome.makeCopy ? (
        <HoverCard title="Make a copy" description="Copy this document into your own files.">
          <button
            type="button"
            onClick={chrome.makeCopy.run}
            disabled={chrome.makeCopy.copying}
            className={`${PILL} border border-(--office-line) text-(--office-ink) hover:bg-(--office-hover)`}
          >
            <OfficeCopyIcon />
            <span className="phone:sr-only">
              {chrome.makeCopy.copying ? 'Copying' : 'Make a copy'}
            </span>
          </button>
        </HoverCard>
      ) : null}
      <div className="contents phone:hidden">
        <OfficePeople people={chrome.people} onFollow={onFollow} />
        <AuthControls onOpenAccount={chrome.onOpenAccount} />
      </div>
    </div>
  );
}
