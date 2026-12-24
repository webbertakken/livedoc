'use client';

import { AuthControls } from '@/components/chrome/AuthControls';
import { InToolbarGroup } from '@/components/chrome/ToolbarGroup';
import { useExplorer } from '../../ExplorerContext';

/** The account, as a flat button of a design's bar. */
export function BarAccount() {
  const { openSettingsOn } = useExplorer();
  return (
    // On a phone the picture alone: the name is in its menu.
    <span className="flex max-sm:[&_button>span:last-child]:sr-only">
      <InToolbarGroup value={true}>
        <AuthControls onOpenAccount={() => openSettingsOn('account')} />
      </InToolbarGroup>
    </span>
  );
}
