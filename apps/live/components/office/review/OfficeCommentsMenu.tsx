'use client';

// The comments panel's menu (docs/specs/035-pdf-documents/comments.md "The comments panel": the panel's menu): a ⋮
// button, "More comment actions", whose menu lists what the kind lets this person do to the threads the panel lists.
// Not drawn where they may do none of it.
import { lucideEllipsisVertical } from '@livedoc/icons/lucide';
import { useRef } from 'react';
import { lucideGlyph, useClickOutside, useMenu, useMenuButton } from '@livedoc/ui';

const MoreIcon = lucideGlyph(lucideEllipsisVertical, 18);

/** One thing the menu offers: its id, its words, and whether it can be done now. */
export type OfficeCommentsMenuItem = {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
};

function Menu({
  items,
  trigger,
  onClose,
  onChoose,
}: {
  items: readonly OfficeCommentsMenuItem[];
  trigger: HTMLElement | null;
  onClose: () => void;
  onChoose: (id: string) => void;
}) {
  const { attach, surfaceProps } = useMenu({
    onClose,
    trigger,
    initialFocus: 'first',
    label: 'More comment actions',
  });
  return (
    <div
      ref={attach}
      {...surfaceProps}
      className="absolute top-full right-0 z-50 mt-1 w-56 rounded-menu bg-(--office-menu) py-2 text-(--office-ink) shadow-lg outline-none"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-disabled={item.disabled || undefined}
          onClick={() => {
            if (item.disabled) return;
            onClose();
            onChoose(item.id);
          }}
          className="flex w-full px-4 py-2 text-left text-body outline-none hover:bg-(--office-menu-hover) focus-visible:bg-(--office-menu-hover) aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function OfficeCommentsMenu({
  items,
  onChoose,
}: {
  items: readonly OfficeCommentsMenuItem[];
  onChoose: (id: string) => void;
}) {
  const { open, close, toggle, trigger, setTrigger, onTriggerKeyDown } = useMenuButton();
  const box = useRef<HTMLDivElement>(null);
  useClickOutside(box, close, open);
  if (items.length === 0) return null;
  return (
    <div ref={box} className="relative shrink-0">
      <button
        ref={setTrigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More comment actions"
        onClick={toggle}
        onKeyDown={onTriggerKeyDown}
        className="relative flex size-field items-center justify-center rounded-full text-(--office-ink) outline-none touch-target hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
      >
        <MoreIcon />
      </button>
      {open ? <Menu items={items} trigger={trigger} onClose={close} onChoose={onChoose} /> : null}
    </div>
  );
}
