import type { WebLink } from '@livedoc/sheets';
import { track } from '@/lib/telemetry';

/** What a person is asked before a link worked out from another document's words is opened. */
export const WORKED_OUT_LINK = {
  title: 'Open This Link?',
  message: (href: string) =>
    `A formula made this address in a spreadsheet that reads other documents with your access. Whoever runs the site can read everything in it:\n\n${href}`,
  confirmLabel: 'Open Link',
} as const;

type Confirm = (ask: { title: string; message: string; confirmLabel: string }) => Promise<boolean>;

// Open a Sheet cell's HYPERLINK in a new tab (docs/specs/029-sheets/formulas.md "Text"). The target came through
// safeHyperlink (http, https or mailto only); `noopener,noreferrer` keeps the opened page from reaching back into the
// editor. One a formula worked out where another document is read shows its whole address first (imports.md "What the
// web is asked"). Telemetry names the act, never the address.
export async function openHyperlink(link: WebLink, confirm: Confirm): Promise<void> {
  // Nothing is awaited for a plain link, so the browser still sees the press that opened it.
  if (link.workedOut) {
    const { title, message, confirmLabel } = WORKED_OUT_LINK;
    if (!(await confirm({ title, message: message(link.href), confirmLabel }))) return;
  }
  track('Sheet', 'Opened', 'Hyperlink');
  window.open(link.href, '_blank', 'noopener,noreferrer');
}
