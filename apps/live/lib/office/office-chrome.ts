// The office shell's chrome (docs/specs/004-interface-design/office-shell.md): its menu bar, its menus, its toolbar,
// the popups its controls open, and a side panel that formats what the caret is in. What a kind's own caret keeps
// while focus is in the chrome, as a text box keeps its caret while its format is chosen
// (docs/specs/035-pdf-documents/editing-text.md "Formatting").
import { OFFICE_POPUP } from '@/components/office/OfficePopup';

/** Marks a side panel whose fields format what the caret is in: focus there keeps the caret's place. */
export const OFFICE_HOLDS_CARET = 'data-office-holds-caret';

export const OFFICE_CHROME = `[role="menubar"], [role="menu"], [role="toolbar"], ${OFFICE_POPUP}, [${OFFICE_HOLDS_CARET}]`;

/** Whether a node is part of the shell's chrome. */
export const inOfficeChrome = (node: EventTarget | null): boolean =>
  node instanceof Element && node.closest(OFFICE_CHROME) !== null;
