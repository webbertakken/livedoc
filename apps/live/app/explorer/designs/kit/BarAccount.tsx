'use client';

import { AuthControls } from '@/components/chrome/AuthControls';
import { InToolbarGroup } from '@/components/chrome/ToolbarGroup';
import { useExplorer } from '../../ExplorerContext';

/** The account, as a flat button of a design's bar. */
export function BarAccount() {
  const { openSettingsOn } = useExplorer();
  return (
    <InToolbarGroup value={true}>
      <AuthControls onOpenAccount={() => openSettingsOn('account')} />
    </InToolbarGroup>
  );
}
