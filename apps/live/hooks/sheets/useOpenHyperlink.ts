import { useCallback } from 'react';
import type { WebLink } from '@livedoc/sheets';
import { useConfirm } from '@/hooks/ui/useConfirm';
import { openHyperlink } from '@/lib/open-hyperlink';

/** Opens a cell's web link, asking first where a formula worked its address out (lib/open-hyperlink.ts). */
export function useOpenHyperlink(): (link: WebLink) => void {
  const confirm = useConfirm();
  return useCallback((link: WebLink) => void openHyperlink(link, confirm), [confirm]);
}
