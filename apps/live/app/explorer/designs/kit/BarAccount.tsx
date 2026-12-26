'use client';

import { AccountControls } from '@/components/chrome/AccountControls';
import { InToolbarGroup } from '@/components/chrome/ToolbarGroup';
import { useExplorer } from '../../ExplorerContext';

/** Report a Bug and the account, as flat buttons of a design's bar. */
export function BarAccount() {
  const { openSettingsOn } = useExplorer();
  return (
    // On a phone the picture alone: the name is in its menu.
    <span className="flex items-center gap-1 max-sm:[&_button>span:last-child]:sr-only">
      <InToolbarGroup value={true}>
        <AccountControls look="chrome" onOpenAccount={() => openSettingsOn('account')} />
      </InToolbarGroup>
    </span>
  );
}
