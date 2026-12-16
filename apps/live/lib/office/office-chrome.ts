// The office shell's chrome (docs/specs/004-interface-design/office-shell.md): its menu bar, its menus, its toolbar and
// the popups its controls open. What a kind's own caret keeps while focus is in the chrome, as a text box keeps its
// caret while its format is chosen (docs/specs/035-pdf-documents/editing-text.md "Formatting").
import { OFFICE_POPUP } from '@/components/office/OfficePopup';

export const OFFICE_CHROME = `[role="menubar"], [role="menu"], [role="toolbar"], ${OFFICE_POPUP}`;

/** Whether a node is part of the shell's chrome. */
export const inOfficeChrome = (node: EventTarget | null): boolean =>
  node instanceof Element && node.closest(OFFICE_CHROME) !== null;
