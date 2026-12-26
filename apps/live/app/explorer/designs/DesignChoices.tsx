'use client';

// The designs to choose from (docs/specs/013-workspace/explorer-designs.md "Choosing one"), as a menu's rows: under
// More in a drawn design, behind a button of its own in Classic's bottom bar.
import { useState } from 'react';
import { CheckIcon, HoverCard } from '@livedoc/ui';
import { useChromeButtonClass } from '@/components/chrome/chrome-button';
import { ShapesIcon } from '@/components/primitives/explorer-icons';
import { MenuActionRow, PortalMenu } from '@/components/primitives/PortalMenu';
import {
  DESIGN_LABELS,
  EXPLORER_DESIGNS,
  pickExplorerDesign,
  useExplorerDesign,
} from './explorer-design';

export function DesignChoices({ onPicked }: { onPicked: () => void }) {
  const design = useExplorerDesign();
  return EXPLORER_DESIGNS.map((choice) => (
    <MenuActionRow
      key={choice}
      icon={
        choice === design ? (
          <span className="flex text-brand-700 dark:text-brand-300">
            <CheckIcon />
          </span>
        ) : null
      }
      label={DESIGN_LABELS[choice]}
      checked={choice === design}
      onClick={() => {
        onPicked();
        pickExplorerDesign(choice);
      }}
    />
  ));
}

/** Classic's way to the other designs, so whoever picks it can always come back. */
export function DesignButton() {
  const button = useChromeButtonClass(false);
  // In state, so the menu anchors to the button on the render that opens it.
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <HoverCard title="Design" description="Choose how the Explorer is drawn.">
        <button
          ref={setAnchor}
          type="button"
          aria-label="Design"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={button}
        >
          <ShapesIcon />
        </button>
      </HoverCard>
      {open ? (
        <PortalMenu anchor={anchor} placement="above" onClose={close} label="Design">
          <DesignChoices onPicked={close} />
        </PortalMenu>
      ) : null}
    </>
  );
}
