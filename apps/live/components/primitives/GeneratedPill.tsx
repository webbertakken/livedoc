'use client';

import { isGeneratedSource } from '@livedoc/api-schema';
import { HoverCard } from '@livedoc/ui';
import { SparkleIcon } from '@/components/primitives/explorer-icons';

// The Generated badge (docs/specs/013-workspace/explorer-designs.md "Whose work it is"): every row and card of a
// document a tool made for the person carries it, for good, so what the Generated filter reads is visible. A sparkle
// and the word, never colour alone; built like the This Browser pill, in violet.

export const GENERATED_LABEL = 'Generated';
export const GENERATED_DESCRIPTION =
  'An AI tool made this document for you, through the assistant, MCP or the command line.';

// The words meet 4.5:1 on the fill, the ring 3:1 against the row. One line, so a squeezed row never wraps the
// words and lets the pill spill over the chip beside it.
const PILL =
  'optical-edges inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-supporting bg-violet-50 text-violet-800 ring-1 ring-violet-600 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-400';

/** Whether a tool made a listed document: the AI assistant, the MCP server or the CLI. */
export function isGenerated(doc: { source?: string | null }): boolean {
  return isGeneratedSource(doc.source);
}

/** `compact` (the floating panel's narrow rows): the sparkle alone, its words kept for assistive
 *  technology and on hover. */
export function GeneratedPill({ compact = false }: { compact?: boolean }) {
  return (
    <HoverCard title={GENERATED_LABEL} description={GENERATED_DESCRIPTION}>
      <span className={compact ? `${PILL} px-1` : PILL} data-generated>
        <SparkleIcon size={10} />
        <span className={compact ? 'sr-only' : 'text-optical-line'}>{GENERATED_LABEL}</span>
      </span>
    </HoverCard>
  );
}
