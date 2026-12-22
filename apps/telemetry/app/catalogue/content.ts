// What gets made: documents, tabs, elements added and edited, undo, export and import (docs/specs/017-telemetry/telemetry.md).
// Part of the metric catalogue: import from ../metric-catalogue.

import { PALETTE_TELEMETRY_TYPES, SHEET_CHANGE_KINDS } from '@livedoc/api-schema';
import { FORM_STARTERS, QUESTION_TYPE_TELEMETRY } from '@livedoc/forms';
import { canonicalElementType, PALETTE_KINDS, type PaletteTab } from '../palette-types';
import type { Metric, MetricStack } from '../metric-series';
import { chart } from './helpers';
import {
  LOCAL_MOVE_OFFERED,
  TEXT_DOCUMENT_PARAGRAPH_FORMATTING,
  TEXT_DOCUMENT_LISTS,
  TEXT_DOCUMENT_PASTE,
  TEXT_DOCUMENT_RULER,
  TEXT_DOCUMENT_PARAGRAPH_STYLE,
} from './features';

// The Element types that are a table's rows and columns, not elements, and
// the table's own switches (docs/specs/017-telemetry/telemetry.md).
const TABLE_PARTS: readonly string[] = ['TableRow', 'TableColumn'];
const TABLE_TOGGLES: readonly string[] = ['TableHeaderRow', 'TableHeaderColumn', 'TableZebra'];
const isTablePart = (type: string | null): boolean => TABLE_PARTS.includes(type ?? '');

// Filling out existing stacks.
export const JUST_DRAW = chart(
  'UI',
  'Used',
  'Start Blank',
  'Straight to a blank canvas, skipping the wizard: the Start Blank shortcut into /new, or Start Blank in the template picker.',
  { types: ['JustDraw'] },
);

// Escape in the New Document wizard: back to where they came from, nothing made
// (docs/specs/007-editor/new-document-route.md "Escape backs out").
export const NEW_DOCUMENT_BACKED_OUT = chart(
  'UI',
  'Closed',
  'New Document Backed Out',
  'Escape or the X in the New Document wizard went back to the page that opened it, creating nothing.',
  { types: ['NewDocument'] },
);

export const TEMPLATE_LINKS = chart(
  'UI',
  'Used',
  'Template Links',
  'A document made straight from a template link into /new, skipping the wizard.',
  { types: ['TemplateLink'] },
);

// The Explorer's New Document menu (docs/specs/013-workspace/new-document-menu.md "Telemetry"): how a new document
// was started from it.
export const NEW_DOCUMENT_MENU = chart(
  'UI',
  'Used',
  'New Document Menu',
  "How documents were started from the Explorer's New Document menu: a blank, a template, or a PDF file opened.",
  { types: ['NewDocumentBlank', 'NewDocumentTemplate', 'NewDocumentFile'] },
);

export const TAB_TEXT_DEFAULTS = chart(
  'Tab',
  'Changed',
  'Tab Text Defaults',
  'A tab’s font or default text size changed.',
  { types: ['Font', 'DefaultTextSize'] },
);

export const TAB_FINISH = chart(
  'Tab',
  'Changed',
  'Tab Finish',
  'A tab’s finish changed (Flexible, Professional, Sketch or Marker).',
  { types: ['Finish'] },
);

export const TAB_LOOKS_PICKED = chart(
  'Tab',
  'Changed',
  'Tab Looks',
  'A look picked in Tab Style: theme, finish, font and canvas pattern set at once, a random Mashup rolled, or a seasonal look picked.',
  { types: ['Look', 'Mashup', 'SeasonalLook'] },
);

export const TABS_ARRANGED = chart(
  'Tab',
  'Aligned',
  'Tabs Auto-Arranged',
  'A tab laid out automatically (tree, flowchart or mindmap), or an infographic page tidied.',
);

export const TABS_REORDERED = chart(
  'Tab',
  'Reordered',
  'Tabs Reordered',
  'Tabs dragged into a new order in the tab list.',
);

// The tab list (docs/specs/007-editor/toolbar-layout.md "The tab list"): a tab switched to from its row.
export const TABS_SWITCHED_FROM_LIST: Metric = {
  category: 'Tab',
  action: 'Selected',
  type: 'TabList',
  title: 'Tabs Switched From the List',
  blurb:
    'A tab switched to from its row in the tab list, which the tab stack and the contributors open.',
};

export const LINKS_ADDED = chart(
  'Element',
  'Linked',
  'Links Added',
  'A link put on an element or a table cell: a web address, another document, or another tab.',
  { types: ['Url', 'Document', 'Tab'] },
);

export const LINKS_REMOVED = chart(
  'Element',
  'Unlinked',
  'Links Removed',
  'A link taken off an element or a table cell.',
  { rising: 'neutral' },
);

export const TABS_CLEARED = chart(
  'Tab',
  'Cleared',
  'Tabs Cleared',
  'Everything on a tab removed at once. (A discarded dot vote is counted under Votes Discarded instead.)',
  { typeIn: (t) => t === null, rising: 'neutral' },
);

export const TABS_LINKED = chart(
  'Tab',
  'Linked',
  'Tabs Linked',
  'A tab linked into another document, so both documents share it and edits in either show in both.',
);

export const TABS_LOCKED = chart(
  'Tab',
  'Locked',
  'Tabs Locked & Unlocked',
  'A tab locked against edits, or unlocked.',
  { actionIn: ['Unlocked'] },
);

// Document lifecycle.
export const DOCUMENTS_LOADED: Metric = {
  category: 'Document',
  action: 'Loaded',
  type: null,
  title: 'Documents Loaded',
  blurb:
    'A document was opened, counted on every open (including a page refresh), not just the first time. Includes the first open of every new document, straight after it is created.',
};

export const DOCUMENTS_CREATED: Metric = {
  category: 'Document',
  action: 'Created',
  allTypes: true,
  title: 'Documents Created',
  blurb:
    'New documents from the New Document wizard, stored in the cloud or in This Browser, and comparisons of two text documents.',
};

export const DOCUMENTS_RENAMED: Metric = {
  category: 'Document',
  action: 'Renamed',
  type: null,
  title: 'Documents Renamed',
};

export const DOCUMENTS_DELETED: Metric = {
  rising: 'neutral',
  category: 'Document',
  action: 'Deleted',
  type: null,
  title: 'Documents Deleted',
};

export const DOCUMENTS_DUPLICATED: Metric = {
  category: 'Document',
  action: 'Duplicated',
  allTypes: true,
  title: 'Documents Duplicated',
  blurb:
    'A document copied from the Explorer, a shared document cloned into your own account, or a copy made of a text document’s version.',
};

// Offline Mode (docs/specs/006-document/offline-mode.md): a document kept only in this browser, and the two
// conversions between the stores. Created in This Browser is a subset of Documents
// Created, so it sits in Document Actions outside the headline as well as
// heading its own stack.
export const CREATED_OFFLINE = chart(
  'Document',
  'Created',
  'Created in This Browser',
  'A new document kept only in this browser (Offline Mode), never sent to the server. Part of Documents Created.',
  { types: ['Offline'] },
);

export const TAKEN_OFFLINE = chart(
  'Document',
  'Moved',
  'Taken Offline',
  'A cloud document converted to Offline Mode with Take Offline, so it now lives only in this browser.',
  { types: ['TakenOffline'] },
);

export const SAVED_TO_CLOUD = chart(
  'Document',
  'Moved',
  'Saved to Cloud',
  'A document in This Browser synced up to the server with Sync Document, so it can be shared.',
  { types: ['SavedToCloud'], rising: 'neutral' },
);

// The move prompt after signing in (docs/specs/014-identity/auth-and-guest-access.md "Moving documents in This Browser
// after signing in"): offered (homed with the other opens, features.ts), taken, or put off.
// Each document it moves is a Saved to Cloud.
export const LOCAL_MOVE_ACCEPTED = chart(
  'UI',
  'Selected',
  'Move Prompt Accepted',
  'Move, pressed on that prompt. Each document it moved also counts in Saved to Cloud.',
  { types: ['LocalMovePrompt'] },
);

export const LOCAL_MOVE_DISMISSED = chart(
  'UI',
  'Closed',
  'Move Prompt Put Off',
  'Not Now on that prompt: asked again only when there are more documents to move.',
  { types: ['LocalMovePrompt'], rising: 'neutral' },
);

// A comparison made from Tools > Compare documents (docs/specs/034-text-documents/review.md "Compare documents"): once
// per comparison stored, a new document of suggestions. Part of Documents Created.
export const TEXT_DOCUMENT_COMPARED = chart(
  'Document',
  'Created',
  'Text Documents Compared',
  'Someone compared two text documents, making a new document holding the differences as suggestions. Part of Documents Created.',
  { types: ['TextDocumentCompare'], rising: 'good' },
);

// A text document made from the template gallery (docs/specs/034-text-documents/starting-and-finding.md "The
// template gallery's text documents"). Part of Documents Created; the template itself is a Template Used.
export const TEXT_DOCUMENT_FROM_TEMPLATE = chart(
  'Document',
  'Created',
  'Text Documents From Templates',
  'Someone made a text document from the template gallery: a letter, a resume, a report or another of its templates. Part of Documents Created.',
  { types: ['TextDocumentTemplate'], rising: 'good' },
);

// A text document's version history (docs/specs/034-text-documents/review.md "Version history"): opened, a version
// named, a version restored. Editors only.
export const TEXT_DOCUMENT_VERSION_HISTORY_OPENED = chart(
  'Document',
  'Opened',
  'Version History Opened',
  'An Editor opened a text document’s version history, from File or its keys.',
  { types: ['TextDocumentVersionHistory'], rising: 'good' },
);

export const TEXT_DOCUMENT_VERSION_NAMED = chart(
  'Document',
  'Changed',
  'Versions Named',
  'An Editor named a version of a text document, in the history or from File > Name current version.',
  { types: ['TextDocumentVersionNamed'], rising: 'good' },
);

export const TEXT_DOCUMENT_VERSION_RESTORED = chart(
  'Document',
  'Changed',
  'Versions Restored',
  'An Editor restored a text document to an earlier version; the document read as that version in one change.',
  { types: ['TextDocumentVersionRestored'], rising: 'neutral' },
);

// A text document converted to the other format (docs/specs/034-text-documents/standard-mapping.md "Conversion").
export const TEXT_DOCUMENT_CONVERTED = chart(
  'Document',
  'Changed',
  'Text Documents Converted',
  'An Editor converted a text document to the other file format (ODF or Word) from File > Convert.',
  { types: ['TextDocumentConverted'], rising: 'neutral' },
);

// A text document's import report reopened (docs/specs/034-text-documents/files-and-print.md "Import report").
export const TEXT_DOCUMENT_SECURITY_LIMITATIONS = chart(
  'UI',
  'Used',
  'Text Document Security Limitations Opened',
  'Someone opened File > Security limitations in a text document: what opening its file left out, and what converting it could not carry.',
  { types: ['TextDocumentSecurityLimitations'], rising: 'neutral' },
);

// A text document printed, and its Print preview opened (docs/specs/034-text-documents/files-and-print.md "Printing").
export const TEXT_DOCUMENT_PRINTED = chart(
  'UI',
  'Used',
  'Text Documents Printed',
  'A text document handed to the browser’s print dialog (File > Print, ⌘P, the toolbar’s printer), and its Print preview opened.',
  { types: ['TextDocumentPrint', 'TextDocumentPrintPreview'] },
);

// A text document's File > Details opened (docs/specs/034-text-documents/files-and-print.md "Details").
export const TEXT_DOCUMENT_DETAILS = chart(
  'UI',
  'Used',
  'Text Document Details Opened',
  'Someone opened File > Details in a text document: its owner, place, dates, format, size and counts.',
  { types: ['TextDocumentDetails'], rising: 'neutral' },
);

// File > New in a text document (docs/specs/034-text-documents/starting-and-finding.md "Where the gallery shows"): a
// blank document, or the template gallery's page, opened in a new browser tab.
export const TEXT_DOCUMENT_FILE_NEW = chart(
  'UI',
  'Used',
  'Text Document File New Used',
  'Someone used File > New in a text document: Document for a blank one, or From template gallery for the gallery.',
  { types: ['TextDocumentFileNew', 'TextDocumentFileNewFromGallery'], rising: 'good' },
);

// A copy made through the Copy document dialog of a text document, a spreadsheet or a PDF
// (docs/specs/034-text-documents/files-and-print.md "Make a copy"; 035-pdf-documents/live-editing-and-storage.md).
export const TEXT_DOCUMENT_COPIED = chart(
  'Document',
  'Duplicated',
  'Office Documents Copied',
  'Someone made a copy of a text document, a spreadsheet or a PDF from File > Make a copy, choosing its name, folder and review.',
  { types: ['TextDocument', 'Spreadsheet', 'PdfDocument'], rising: 'good' },
);

// Spelling in a text document (docs/specs/034-text-documents/tools.md "Spelling and grammar"): never the word.
export const TEXT_DOCUMENT_SPELLING_ACCEPTED = chart(
  'Document',
  'Changed',
  'Spelling Suggestions Taken',
  'Someone replaced a misspelt word in a text document with one of its suggestions.',
  { types: ['TextDocumentSpellingAccepted'], rising: 'good' },
);

export const TEXT_DOCUMENT_SPELLING_CORRECTED = chart(
  'Document',
  'Changed',
  'Spelling Corrected While Typing',
  'A misspelt word in a text document was corrected automatically as it was typed.',
  { types: ['TextDocumentSpellingCorrected'], rising: 'good' },
);

export const TEXT_DOCUMENT_ALWAYS_CORRECT = chart(
  'Document',
  'Changed',
  'Always Correct To Chosen',
  'Someone chose Always correct to on a misspelt word in a text document.',
  { types: ['TextDocumentAlwaysCorrect'], rising: 'good' },
);

export const TEXT_DOCUMENT_DICTIONARY_ADDED = chart(
  'Document',
  'Changed',
  'Words Added To Dictionaries',
  'Someone added a word to their personal dictionary from a text document.',
  { types: ['TextDocumentDictionaryAdded'], rising: 'good' },
);

// A text document's notification setting saved (docs/specs/034-text-documents/review.md "Notifications"): the two
// choices as one type, never who or which document.
export const TEXT_DOCUMENT_NOTICES_CHOSEN = chart(
  'Document',
  'Changed',
  'Notification Settings Chosen',
  'Someone saved a text document’s Tools > Notification settings: which comments and edits it emails them about.',
  { typeIn: (t) => t?.startsWith('TextDocumentNotices') ?? false, rising: 'neutral' },
);

export const OFFLINE_MODE: MetricStack = {
  stack: true,
  title: 'Offline Mode',
  blurb:
    'Documents kept only in this browser (where a guest starts): made there, taken offline from the cloud, synced back up, and the offer to move them after signing in.',
  members: [
    CREATED_OFFLINE,
    TAKEN_OFFLINE,
    SAVED_TO_CLOUD,
    LOCAL_MOVE_OFFERED,
    LOCAL_MOVE_ACCEPTED,
    LOCAL_MOVE_DISMISSED,
  ],
};

// Tab lifecycle.
export const TABS_LOADED: Metric = {
  category: 'Tab',
  action: 'Loaded',
  type: null,
  title: 'Tabs Loaded',
  blurb:
    "A tab's content was fetched for viewing, counted each time (the first tab when a document opens, then each tab switched to).",
};

// Every tab added, a Board, Sheet or Dashboard from the + menu included (docs/specs/007-editor/editor-modes.md).
export const TABS_CREATED: Metric = {
  category: 'Tab',
  action: 'Created',
  allTypes: true,
  title: 'Tabs Created',
};

export const TABS_RENAMED: Metric = {
  category: 'Tab',
  action: 'Renamed',
  type: null,
  title: 'Tabs Renamed',
};

// Every tab deleted, a document's last tab included (`LastTab`: it deletes the document,
// docs/specs/006-document/document-structure.md "The last tab").
export const TABS_DELETED: Metric = {
  rising: 'neutral',
  category: 'Tab',
  action: 'Deleted',
  allTypes: true,
  title: 'Tabs Deleted',
};

export const TABS_DUPLICATED: Metric = {
  category: 'Tab',
  action: 'Duplicated',
  type: null,
  title: 'Tabs Duplicated',
};

// Exports sit in the Export & Import stack below.

export const EXPORTS: Metric = {
  category: 'Document',
  action: 'Exported',
  allTypes: true,
  title: 'Exports',
  blurb:
    'A tab or selection exported, across every format (PNG, SVG, PDF, JSON, Mermaid, Markdown, Excalidraw). For the text formats, copying to the clipboard counts as an export too.',
};

// The document + tab lifecycle as stacks (Dashboard). Loaded is the opens
// signal (every open, including a page refresh and a new document's first),
// read against the once-per-object Created beside it. It is a different unit
// from the changes, and counts every new document a second time, so neither
// head adds it in: each totals the changes made.
export const DOCUMENT_ACTIONS: MetricStack = {
  stack: true,
  title: 'Document Actions',
  blurb:
    'Documents opened, made, renamed, deleted and duplicated, and how new ones were started: Start Blank, a template link, in This Browser, or a comparison of two text documents (those four are part of Documents Created), how often the wizard was backed out of with Escape, and text documents’ version history: opened, versions named and restored.',
  members: [
    DOCUMENTS_LOADED,
    DOCUMENTS_CREATED,
    DOCUMENTS_RENAMED,
    DOCUMENTS_DELETED,
    DOCUMENTS_DUPLICATED,
    JUST_DRAW,
    TEMPLATE_LINKS,
    NEW_DOCUMENT_MENU,
    CREATED_OFFLINE,
    TEXT_DOCUMENT_COMPARED,
    TEXT_DOCUMENT_FROM_TEMPLATE,
    TEXT_DOCUMENT_VERSION_HISTORY_OPENED,
    TEXT_DOCUMENT_VERSION_NAMED,
    TEXT_DOCUMENT_VERSION_RESTORED,
    TEXT_DOCUMENT_NOTICES_CHOSEN,
    TEXT_DOCUMENT_CONVERTED,
    TEXT_DOCUMENT_SECURITY_LIMITATIONS,
    TEXT_DOCUMENT_PRINTED,
    TEXT_DOCUMENT_DETAILS,
    TEXT_DOCUMENT_FILE_NEW,
    TEXT_DOCUMENT_COPIED,
    TEXT_DOCUMENT_SPELLING_ACCEPTED,
    TEXT_DOCUMENT_DICTIONARY_ADDED,
    TEXT_DOCUMENT_SPELLING_CORRECTED,
    TEXT_DOCUMENT_ALWAYS_CORRECT,
    NEW_DOCUMENT_BACKED_OUT,
  ],
  headline: [DOCUMENTS_CREATED, DOCUMENTS_RENAMED, DOCUMENTS_DELETED, DOCUMENTS_DUPLICATED],
};

// The Trash (docs/specs/013-workspace/trash.md): the backstop behind every
// document delete. Whether anyone comes back for a deleted document is the
// question, so restores lead; each chart counts every Trash (Personal, Team,
// Local).
export const TRASH_OPENED = chart(
  'Trash',
  'Opened',
  'Trash Opened',
  'The Trash opened from Settings.',
);

export const DOCUMENTS_RESTORED = chart(
  'Trash',
  'Restored',
  'Documents Restored',
  'A deleted document brought back from the Trash, from the Trash itself or from its deleted page.',
);

export const DOCUMENTS_DELETED_FOR_GOOD = chart(
  'Trash',
  'Deleted',
  'Deleted for Good',
  'A document in the Trash deleted permanently, ahead of its 30 days.',
  { rising: 'neutral' },
);

export const TRASH_EMPTIED = chart(
  'Trash',
  'Cleared',
  'Trash Emptied',
  'Empty Trash on one group: your documents, a team, or this browser.',
  { rising: 'neutral' },
);

export const TRASH: MetricStack = {
  rising: 'neutral',
  stack: true,
  title: 'Trash',
  blurb:
    'Deleted documents wait 30 days in the Trash. Opening it, restoring from it, deleting for good, and emptying it.',
  members: [DOCUMENTS_RESTORED, TRASH_OPENED, DOCUMENTS_DELETED_FOR_GOOD, TRASH_EMPTIED],
};

const TAB_CHANGES = [
  TABS_CREATED,
  TABS_RENAMED,
  TABS_DELETED,
  TABS_DUPLICATED,
  TAB_TEXT_DEFAULTS,
  TAB_FINISH,
  TAB_LOOKS_PICKED,
  TABS_ARRANGED,
  TABS_REORDERED,
  TABS_SWITCHED_FROM_LIST,
  TABS_LINKED,
  TABS_LOCKED,
  TABS_CLEARED,
];

export const TAB_ACTIONS: MetricStack = {
  stack: true,
  title: 'Tab Actions',
  blurb:
    'Tabs opened, then everything done to one: made, renamed, deleted, duplicated, restyled, auto-arranged, reordered, linked into another document, locked and cleared.',
  headline: TAB_CHANGES,
  members: [
    TABS_LOADED,
    TABS_CREATED,
    TABS_RENAMED,
    TABS_DELETED,
    TABS_DUPLICATED,
    TAB_TEXT_DEFAULTS,
    TAB_FINISH,
    TAB_LOOKS_PICKED,
    TABS_ARRANGED,
    TABS_REORDERED,
    TABS_SWITCHED_FROM_LIST,
    TABS_LINKED,
    TABS_LOCKED,
    TABS_CLEARED,
  ],
};

// Side by side tabs (docs/specs/007-editor/split-view.md): a tab opened beside the one being
// edited (by dragging its pill to the right edge, or from the tab menu), the editor moved between
// the panes, and
// the split closed.
export const SIDE_BY_SIDE_OPENED: Metric = {
  category: 'Tab',
  action: 'Opened',
  typeIn: (type) => type === 'SideBySideDrag' || type === 'SideBySideMenu',
  title: 'Opened Side by Side',
  blurb: 'A tab opened beside the one being edited: dragged to the right edge, or from its menu.',
};

export const SIDE_BY_SIDE_FOCUSED: Metric = {
  category: 'Tab',
  action: 'Selected',
  typeIn: (type) => type === 'SideBySideClick' || type === 'SideBySideHover',
  title: 'Side by Side Switches',
  blurb:
    'The editor moved to the other pane: a click there, or the pointer resting there. Ranked by which.',
};

export const SIDE_BY_SIDE_CLOSED: Metric = {
  rising: 'neutral',
  category: 'Tab',
  action: 'Closed',
  type: 'SideBySide',
  title: 'Side by Side Closed',
};

export const SIDE_BY_SIDE: MetricStack = {
  stack: true,
  title: 'Side by Side',
  blurb: 'Two tabs on screen at once: how often a split is opened, worked across and closed.',
  headline: SIDE_BY_SIDE_OPENED,
  members: [SIDE_BY_SIDE_OPENED, SIDE_BY_SIDE_FOCUSED, SIDE_BY_SIDE_CLOSED],
};

// Elements added, one chart per palette tab (Palette tab ranks inside each),
// plus every kind the catalogue doesn't list, so together they cover every
// Element·Added exactly once and the stack's total is every element added.
// Copies count: a duplicate or paste adds one per element it creates.
const addedFrom = (tab: PaletteTab, title: string, blurb: string): Metric => ({
  category: 'Element',
  action: 'Added',
  typeIn: (type) =>
    (PALETTE_TELEMETRY_TYPES[tab] as readonly string[]).includes(canonicalElementType(type)),
  title,
  blurb,
});

export const SHAPES_ADDED = addedFrom(
  'shapes',
  'Shapes Added',
  'Boxes, circles, flowchart symbols and other primitives.',
);

export const TOOLS_ADDED = addedFrom(
  'tools',
  'Tools Added',
  'Text, arrows, stickies, tables, charts and other building blocks.',
);

export const COLLABORATE_ADDED = addedFrom(
  'collaborate',
  'Collaborate Added',
  'Estimate cards, temperature checks, idea boxes, agendas, decisions and roll calls.',
);

export const COMPONENTS_ADDED = addedFrom(
  'components',
  'Components Added',
  'Blocks that lay themselves out: cards, badges, step numbers, banners, callouts, stat rows, heroes.',
);

export const CONCEPTS_ADDED = addedFrom(
  'concepts',
  'Concepts Added',
  'Concept graphics that lay out their own rows: layer stacks, pyramids, funnels and cycles.',
);

export const DEVICES_ADDED = addedFrom('devices', 'Devices Added', 'Device frames and mockups.');

export const ICONS_ADDED = addedFrom('icons', 'Icons Added', 'Line-art and technology icons.');

// The data-model types Data Models charts (docs/specs/009-elements/entity.md), kept out of the catch-alls.
const DATA_MODEL_ADDED = ['EntityField'];
const DATA_MODEL_CHANGED = ['Entity', 'Cardinality'];

export const OTHER_ELEMENTS_ADDED: Metric = {
  category: 'Element',
  action: 'Added',
  // Article inserts (`Article…`) are their own card (Article Inserts, features.ts), and a text document's breaks
  // theirs (`TextDocumentBreak…`, Text Document Breaks), its page numbers too (`TextDocumentPage…`, Text Document
  // Page Numbers), its footnotes (`TextDocumentFootnote`, Text Document Footnotes), its pictures
  // (`TextDocumentImage…`, `TextDocumentDrawing`, Text Document Pictures), its tables (`TextDocumentTable…`, Text Document Tables; its tables
  // of contents, Text Document Tables of Contents) and its links and bookmarks (`TextDocumentLink`,
  // `TextDocumentBookmark`, Text Document Links), its document tabs (`TextDocumentTab`, Text Document Tabs Added) and
  // its suggestions (`TextDocumentSuggestion`, Text Document Suggestion).
  typeIn: (type) =>
    !PALETTE_KINDS.has(canonicalElementType(type)) &&
    !isTablePart(type) &&
    !DATA_MODEL_ADDED.includes(type ?? '') &&
    !/^Article[A-Z]/.test(type ?? '') &&
    !(type ?? '').startsWith('TextDocumentBreak') &&
    !(type ?? '').startsWith('TextDocumentPage') &&
    type !== 'TextDocumentFootnote' &&
    !(type ?? '').startsWith('TextDocumentImage') &&
    type !== 'TextDocumentDrawing' &&
    !(type ?? '').startsWith('TextDocumentTable') &&
    type !== 'TextDocumentLink' &&
    type !== 'TextDocumentBookmark' &&
    type !== 'TextDocumentTab' &&
    type !== 'TextDocumentSuggestion',
  title: 'Other Elements Added',
  blurb:
    'Kinds the palette catalogue does not list, such as pasted images. Table rows and columns are in Tables, entity fields in Data Models.',
};

export const ELEMENTS_ADDED: MetricStack = {
  stack: true,
  title: 'Elements Added',
  blurb:
    'Everything put on a canvas, by the palette tab it comes from. Copies count too: a duplicate or paste adds one per element.',
  members: [
    SHAPES_ADDED,
    TOOLS_ADDED,
    COLLABORATE_ADDED,
    COMPONENTS_ADDED,
    CONCEPTS_ADDED,
    DEVICES_ADDED,
    ICONS_ADDED,
    OTHER_ELEMENTS_ADDED,
  ],
  seeAlso: { section: 'palette', label: 'See Each Element in Features › Palette' },
};

// ---- Every other event, so nothing lands only in Search (docs/specs/017-telemetry/telemetry.md) ----------
// `metric-emitters.test` fails if an event the repo can send has no chart.

// Element editing: everything done to an element after it is placed.
export const ELEMENTS_CHANGED = chart(
  'Element',
  'Changed',
  'Elements Changed',
  'Restyled or edited: colour, text, arrow ends, size, presets, the format painter and more.',
  // An article's writing formatted (`Article…`) is its own card (Article Formatting, features.ts), as is a text
  // document's (`TextDocumentFormat…`, Text Document Formatting; its styles, Text Document Paragraph Style),
  // as are a logo page's tools (Logo Tools Used), a text document's tables' changes (Text Document Table Changes),
  // its pictures' (Text Document Picture Changes), its links' (Text Document Links Edited) and its tables of contents'
  // (Text Document Tables of Contents Changed), its document tabs' (Text Document Tabs Changed) and its suggestions
  // settled (Text Document Suggestions Settled).
  // An entity's fields and a relationship's cardinality are Data Models'.
  {
    typeIn: (t) =>
      !/^Article[A-Z]/.test(t ?? '') &&
      !(t ?? '').startsWith('TextDocumentFormat') &&
      !TEXT_DOCUMENT_PARAGRAPH_STYLE.typeIn!(t) &&
      !TEXT_DOCUMENT_PARAGRAPH_FORMATTING.typeIn!(t) &&
      !TEXT_DOCUMENT_LISTS.typeIn!(t) &&
      !TEXT_DOCUMENT_PASTE.typeIn!(t) &&
      !TEXT_DOCUMENT_RULER.typeIn!(t) &&
      !(t ?? '').startsWith('TextDocumentTable') &&
      !(t ?? '').startsWith('TextDocumentImage') &&
      t !== 'TextDocumentLink' &&
      t !== 'TextDocumentTab' &&
      !(t ?? '').startsWith('TextDocumentSuggestion') &&
      !DATA_MODEL_CHANGED.includes(t ?? ''),
  },
);

export const ELEMENTS_DELETED = chart(
  'Element',
  'Deleted',
  'Elements Deleted',
  'Elements removed, by a delete or the eraser. One per gesture, however many it took. Table rows and columns are in Tables.',
  { typeIn: (t) => !isTablePart(t), rising: 'neutral' },
);

export const ELEMENTS_DUPLICATED = chart(
  'Element',
  'Duplicated',
  'Elements Duplicated',
  'A duplicate made in place.',
  // A text document's tab duplicated is its own card (Text Document Tabs Duplicated).
  { typeIn: (t) => t !== 'TextDocumentTab' },
);

export const ELEMENTS_COPIED = chart(
  'Element',
  'Copied',
  'Elements Copied',
  'Copied to the clipboard.',
);

export const ARROW_ENDS_ATTACHED = chart(
  'Element',
  'Linked',
  'Arrow Ends Attached',
  'An arrow end dropped onto a shape so it follows it.',
  { types: ['ArrowPoint'] },
);

export const ELEMENTS_REORDERED = chart(
  'Element',
  'Reordered',
  'Elements Reordered',
  'Sent to the back or brought to the front. A table row or column moved is in Tables.',
  { typeIn: (t) => !isTablePart(t) },
);

export const ELEMENT_OPTIONS_TOGGLED = chart(
  'Element',
  'Toggled',
  'Element Options Toggled',
  'Per-element switches: bold, italic and other text styles, and aspect lock. Table header and zebra switches are in Tables.',
  { typeIn: (t) => !TABLE_TOGGLES.includes(t ?? '') },
);

export const ELEMENTS_LOCKED = chart(
  'Element',
  'Locked',
  'Locked & Unlocked',
  'Elements locked in place or unlocked.',
  { actionIn: ['Unlocked'] },
);

export const ELEMENT_ACTIONS_USED = chart(
  'Element',
  'Used',
  'Element Actions Used',
  'Using an element in place: a reaction pad, Bring into Focus, playing a video.',
  // Image search picks have their own chart below.
  { typeIn: (type) => type !== 'ImageSearch' },
);

// Image search (docs/specs/009-elements/image-search.md): searches run in the
// image picker, and the results attached to an image.
export const IMAGE_SEARCHES = chart(
  'Element',
  'Searched',
  'Image Searches',
  "Searches run in the image picker's Search tab, for openly licensed pictures.",
  { types: ['Image'] },
);

export const IMAGE_SEARCH_PICKS = chart(
  'Element',
  'Used',
  'Image Search Picks',
  'A searched picture attached to an image element.',
  { types: ['ImageSearch'] },
);

export const KEYBOARD_SELECTIONS = chart(
  'Element',
  'Selected',
  'Keyboard & Filter Selections',
  'Elements selected from the keyboard, or by selecting everything matching a filter.',
);

export const INSERTED_BETWEEN = chart(
  'Canvas',
  'Used',
  'Inserted Between',
  'A note dropped into the gap between two notes on an event-storming board, the board making room for it.',
  { types: ['InsertBetween'] },
);

export const NEXT_NOTES_ADDED = chart(
  'Canvas',
  'Used',
  'Next Notes Added',
  'A next-note tab beside an event-storming note clicked, adding the note the notation puts there.',
  { types: ['AddNextNote'] },
);

export const NOTE_KINDS_CHANGED = chart(
  'Canvas',
  'Used',
  'Note Kinds Changed',
  'An event-storming note turned into another kind, say a domain event into a hotspot.',
  { types: ['ChangeNoteKind'] },
);

export const LANES_SETTLED = chart(
  'Canvas',
  'Used',
  'Boards Lined Up On Lanes',
  'An older event-storming board opened for the first time since notes always sit on a lane, its stray notes lined up in one undoable step.',
  { types: ['LanesSettled'] },
);

// Suggestions on an event-storming board (docs/specs/021-event-storming/suggestions.md "Applying and dismissing").
export const SUGGESTIONS_HANDLED = chart(
  'Canvas',
  'Used',
  'Suggestions Handled',
  "An agent's suggested note on an event-storming board applied or dismissed, one at a time or all at once, or every suggestion shown in place.",
  {
    types: [
      'SuggestionApplied',
      'SuggestionDismissed',
      'SuggestionsAppliedAll',
      'SuggestionsDismissedAll',
      'SuggestionsShown',
    ],
  },
);

// Candidate contexts on an event-storming board (docs/specs/021-event-storming/candidate-contexts.md "Telemetry").
export const CONTEXTS_HANDLED = chart(
  'Canvas',
  'Used',
  'Candidate Contexts Handled',
  "A candidate context on an event-storming board applied or dismissed from an agent's suggestion, made by hand from a selection or a drawn loop, renamed, deleted or merged with others, or a note joining or leaving one.",
  {
    types: [
      'ContextApplied',
      'ContextDismissed',
      'ContextRenamed',
      'ContextDeleted',
      'ContextNoteJoined',
      'ContextNoteLeft',
      'ContextsMerged',
      'ContextCreated',
      'ContextDrawn',
    ],
  },
);

// Changes an agent suggests to what is already on an event-storming board
// (docs/specs/021-event-storming/suggested-changes.md "Telemetry").
export const SUGGESTED_CHANGES_HANDLED = chart(
  'Canvas',
  'Used',
  'Suggested Changes Handled',
  "An agent's suggested name for a candidate context chosen or dismissed, or its suggested change to a note (other words, another kind, a split, a removal) accepted or dismissed.",
  {
    types: [
      'NameSuggestionApplied',
      'NameSuggestionDismissed',
      'NoteChangeApplied',
      'NoteChangeDismissed',
    ],
  },
);
// A whole event-storming board rearranged (docs/specs/021-event-storming/lane-plans.md "Telemetry",
// docs/specs/021-event-storming/arrange.md "Telemetry").
export const BOARD_REARRANGED = chart(
  'Canvas',
  'Used',
  'Board Rearranged',
  "An agent's lane plan for an event-storming board applied or dismissed, or the board arranged along its timeline and kept.",
  { types: ['LanePlanApplied', 'LanePlanDismissed', 'BoardArranged'] },
);
// Asking for suggestions on an event-storming board (docs/specs/021-event-storming/asks.md "Telemetry").
export const ASKS = chart(
  'Canvas',
  'Used',
  'Asks',
  "Someone asked for suggestions on an event-storming board: a prompt copied for their agent, the built-in model asked, the board's own fold offered, the About kept or the declined list forgotten.",
  {
    types: ['AskPromptCopied', 'AskedBuiltIn', 'LanesFolded', 'AboutEdited', 'DeclinedForgotten'],
  },
);
// An event-storming board's structure (docs/specs/021-event-storming/board-structure.md "Telemetry").
export const BOARD_STRUCTURE = chart(
  'Canvas',
  'Used',
  'Board Structure',
  'Someone marked or unmarked a pivotal event on an event-storming board, named one of its lanes, or kept the answer to one of its hotspots.',
  { types: ['PivotalMarked', 'PivotalUnmarked', 'LaneNamed', 'HotspotAnswered'] },
);
// An event-storming board looked over in the Review panel (docs/specs/021-event-storming/board-review.md
// "Telemetry", board-language.md "Telemetry").
export const BOARD_REVIEW = chart(
  'Canvas',
  'Used',
  'Board Review',
  'Someone opened the Review panel of an event-storming board, walked its story, added the note that closes a gap, or renamed a term where it is used.',
  { types: ['ReviewOpened', 'StoryWalked', 'GapNoteAdded', 'TermRenamed'] },
);
export const ELEMENT_EDITING: MetricStack = {
  stack: true,
  title: 'Element Editing',
  blurb:
    'Everything done to an element after it is placed: changed, deleted, copied, attached, reordered.',
  members: [
    ELEMENTS_CHANGED,
    ELEMENTS_DELETED,
    ELEMENTS_DUPLICATED,
    ELEMENTS_COPIED,
    ARROW_ENDS_ATTACHED,
    ELEMENTS_REORDERED,
    ELEMENT_OPTIONS_TOGGLED,
    ELEMENTS_LOCKED,
    ELEMENT_ACTIONS_USED,
    IMAGE_SEARCHES,
    IMAGE_SEARCH_PICKS,
    KEYBOARD_SELECTIONS,
    INSERTED_BETWEEN,
    NEXT_NOTES_ADDED,
    NOTE_KINDS_CHANGED,
    LANES_SETTLED,
    SUGGESTIONS_HANDLED,
    CONTEXTS_HANDLED,
    SUGGESTED_CHANGES_HANDLED,
    BOARD_REARRANGED,
    ASKS,
    BOARD_STRUCTURE,
    BOARD_REVIEW,
    LINKS_ADDED,
    LINKS_REMOVED,
  ],
  seeAlso: { section: 'editing', label: 'See Each Formatting Control in Features › Editing' },
};

// Tables: the row and column edits inside a table element. They are sent as
// Element events typed TableRow / TableColumn, and the element charts above
// leave them out, so a table row never counts as an element. The table
// itself (Element·Added·Table) stays in Tools Added, and cell and preset
// edits in Elements Changed with the other formatting controls.
export const TABLE_ROWS_ADDED = chart(
  'Element',
  'Added',
  'Rows & Columns Added',
  'A row or column inserted into a table.',
  { types: TABLE_PARTS },
);

export const TABLE_ROWS_REMOVED = chart(
  'Element',
  'Deleted',
  'Rows & Columns Removed',
  'A row or column taken out of a table.',
  { types: TABLE_PARTS, rising: 'neutral' },
);

export const TABLE_ROWS_MOVED = chart(
  'Element',
  'Reordered',
  'Rows & Columns Moved',
  'A table row or column dragged to a new position.',
  { types: TABLE_PARTS },
);

export const TABLE_STYLE_TOGGLES = chart(
  'Element',
  'Toggled',
  'Header & Zebra Toggles',
  'A table header row, header column or zebra striping switched on or off.',
  { types: TABLE_TOGGLES },
);

export const TABLES: MetricStack = {
  stack: true,
  title: 'Tables',
  blurb:
    'Editing inside a table: rows and columns added, removed and moved, and its header and zebra switches.',
  members: [TABLE_ROWS_ADDED, TABLE_ROWS_REMOVED, TABLE_ROWS_MOVED, TABLE_STYLE_TOGGLES],
};

// Data models (docs/specs/009-elements/entity.md): entities grown where they stand and joined into a model.
export const ENTITY_RELATED_ADDED = chart(
  'Element',
  'Created',
  'Related Entities Added',
  "An entity added from another's quick-connect ring, already joined to it by a foreign key.",
  { types: ['RelatedEntity'] },
);

export const ENTITY_FIELDS_STARTED = chart(
  'Element',
  'Added',
  'Entity Fields Started',
  "A new field started on an entity from its ring's Add Field.",
  { types: DATA_MODEL_ADDED },
);

export const ENTITY_FIELDS_SAVED = chart(
  'Element',
  'Changed',
  'Entity Fields Saved',
  "An entity's fields saved, in place on the canvas or from its Fields menu.",
  { types: ['Entity'] },
);

export const RELATIONSHIP_CARDINALITY = chart(
  'Element',
  'Changed',
  'Cardinality Set',
  "A relationship's cardinality picked from its toolbar (one to many, many to many and the rest).",
  { types: ['Cardinality'] },
);

export const DATA_MODELS: MetricStack = {
  stack: true,
  title: 'Data Models',
  blurb:
    'Entities grown into a model: related entities added, fields started and saved, and relationship cardinality set.',
  members: [
    ENTITY_RELATED_ADDED,
    ENTITY_FIELDS_STARTED,
    ENTITY_FIELDS_SAVED,
    RELATIONSHIP_CARDINALITY,
  ],
};

// Undo and redo. (Document·Reverted, the removed Activity panel's per-entry revert, is a
// retired event: dropped before any chart, see retired-events.ts.)
export const UNDOS = chart('Document', 'Undone', 'Undos', 'A change undone.', {
  rising: 'neutral',
});

export const REDOS = chart('Document', 'Redone', 'Redos', 'An undo redone.', { rising: 'neutral' });

export const UNDO_AND_REDO: MetricStack = {
  stack: true,
  title: 'Undo & Redo',
  blurb: 'Changes taken back with undo, or put back with redo.',
  members: [UNDOS, REDOS],
  rising: 'neutral',
};

// Export and import.
export const EXPORT_OPTIONS = chart(
  'UI',
  'Toggled',
  'Export Options',
  'Image export options: the canvas pattern, the isometric view, hidden layers.',
  { types: ['PatternExport', 'IsometricExport', 'HiddenLayersExport'] },
);

export const TAB_IMPORTS = chart(
  'Tab',
  'Imported',
  'Tabs Imported',
  'A tab imported from draw.io, Excalidraw, Mermaid, Markdown or JSON, or a text document opened from a file.',
);

export const PASTES_FROM_EXCALIDRAW = chart(
  'Element',
  'Imported',
  'Pasted from Excalidraw',
  'Drawings copied in Excalidraw and pasted or dropped onto the canvas.',
);

export const EXPORT_AND_IMPORT: MetricStack = {
  stack: true,
  title: 'Export & Import',
  blurb:
    'Diagrams leaving LiveDoc as files and text, and tabs and drawings coming in from other tools.',
  members: [EXPORTS, EXPORT_OPTIONS, TAB_IMPORTS, PASTES_FROM_EXCALIDRAW],
  seeAlso: { section: 'editing', label: 'See Each Export Format in Features › Editing' },
};

// Plan mode (docs/specs/026-plan/plan-mode.md "Telemetry"): items made, moved, opened, voted on and
// deleted, and boards set up and revealed. Whether boards are used for work, not just drawn.
export const PLAN_ITEMS_ADDED = chart(
  'Plan',
  'Added',
  'Items Added',
  'An item made on a Plan board, or a Plan card placed from the palette or dragged off a board.',
);

export const PLAN_ITEMS_MOVED = chart(
  'Plan',
  'Moved',
  'Cards Moved',
  'A card moved to another column, row or place on a Plan board, or to the archive (Archive).',
);

export const PLAN_ITEMS_RESTORED = chart(
  'Plan',
  'Restored',
  'Cards Restored',
  'An archived card brought back onto the boards.',
  { rising: 'neutral' },
);

export const PLAN_REMOVED = chart(
  'Plan',
  'Removed',
  'Filters Removed',
  'A filter taken off a Card Search view.',
  { rising: 'neutral' },
);

export const PLAN_ITEMS_OPENED = chart(
  'Plan',
  'Opened',
  'Items Opened',
  'An item opened in the item panel, from a board or a Plan card.',
);

export const PLAN_ITEMS_DELETED = chart(
  'Plan',
  'Deleted',
  'Items Deleted',
  'An item deleted from the item panel or with the keyboard.',
  { rising: 'neutral' },
);

export const PLAN_FLAGS = chart(
  'Plan',
  'Toggled',
  'Cards Flagged',
  'A card flagged for attention, or its flag taken off, from its menu or the item panel.',
  { types: ['FlagOn', 'FlagOff'] },
);

export const PLAN_MAXIMISED = chart(
  'Plan',
  'Toggled',
  'Boards Maximised',
  'A board or a view maximised to fill the screen from its header, or restored to the canvas.',
  {
    types: [
      'BoardMaximised',
      'ViewMaximised',
      'SheetMaximised',
      'BoardRestored',
      'ViewRestored',
      'SheetRestored',
    ],
    rising: 'neutral',
  },
);

export const PLAN_FOCUSED = chart(
  'Plan',
  'Toggled',
  'Boards and Sheets Focused',
  "A board's or a Sheet's Focus pressed in its header: the view glides to fit it (or, pressed again, the whole tab).",
  { types: ['BoardFocused', 'SheetFocused'], rising: 'neutral' },
);

export const PLAN_FILL_TAB = chart(
  'Plan',
  'Toggled',
  'Boards and Sheets Filling a Tab',
  'A board or Sheet set to fill its tab for everyone (the rest of its canvas deleted), or put back on the canvas.',
  { types: ['FillTabOn', 'FillTabOff', 'SheetFillTabOn', 'SheetFillTabOff'], rising: 'neutral' },
);

export const PLAN_CARD_TYPES_DUPLICATED = chart(
  'Plan',
  'Duplicated',
  'Card Types Duplicated',
  'A new card type made by duplicating an existing one in the Card Types panel.',
  { rising: 'neutral' },
);

export const PLAN_SETUP_CHANGED = chart(
  'Plan',
  'Changed',
  'Boards Set Up',
  "A Plan board's set-up changed: columns, WIP limits, rows, scope, card fields, voting or hide writing.",
);

export const PLAN_CALENDAR_MOVES = chart(
  'Plan',
  'Changed',
  'Cards Moved on a Calendar',
  "A card's date moved on a Due Calendar or a Start Calendar, dragged to another day or moved with Alt and the arrow keys.",
  { types: ['CalendarDue', 'CalendarStart'] },
);

export const PLAN_TABS_CREATED = chart(
  'Plan',
  'Created',
  'Plan Tabs Started',
  'A Board, Sheet, Dashboard or Visualisation tab started from Start Planning, or a dashboard it suggested.',
  { types: ['BoardTab', 'SheetTab', 'DashboardTab', 'VisualisationTab', 'SuggestedDashboard'] },
);

export const PLAN_REVEALED = chart(
  'Plan',
  'Revealed',
  'Boards Revealed',
  'Reveal pressed on a board hiding writing, turning every card face up.',
);

export const PLAN_CSV_IMPORTED = chart(
  'Plan',
  'Imported',
  'Boards From CSV',
  "A CSV file read into a board's cards from a Board tab's Import CSV (each row a new card).",
  { types: ['Csv'] },
);

export const PLAN_CSV_EXPORTED = chart(
  'Plan',
  'Exported',
  'Boards Downloaded as CSV',
  "A board's cards downloaded as a CSV file from a Board tab's Download CSV.",
  { types: ['Csv'] },
);

export const PLAN_VIEW_STATUSES = chart(
  'Plan',
  'Changed',
  'Chart Statuses Chosen',
  'The statuses a chart of the cards counts were chosen from its settings cog (Cards by Field, Priority by Status).',
  { types: ['ViewStatuses'] },
);

export const PLAN_CARD_STYLES = chart(
  'Plan',
  'Changed',
  'Dashboard Cards Styled',
  "A card on a Dashboard tab styled from its Slot Options' Style row: a preset, a colour, its border or its shadow. One per change.",
  { types: ['DashboardCardStyle'] },
);

export const SHEET_CHANGES = chart(
  'Sheet',
  'Changed',
  'Sheet Changes',
  'A change to a Sheet: a cell or formula saved, formatting, rows or columns, a sort, filter, paste or fill. One per change, never what was typed.',
  { types: [...SHEET_CHANGE_KINDS] },
);

export const SHEET_FUNCTIONS = chart(
  'Sheet',
  'Used',
  'Sheet Functions Used',
  'A function used in a Sheet formula for the first time in that formula, by name.',
);

export const SHEET_FUNCTIONS_SEARCHED = chart(
  'Sheet',
  'Searched',
  'Sheet Function Searches',
  "A search of the functions a Sheet formula can use, from the toolbar's function picker. Never what was typed.",
  { types: ['Function'] },
);

export const SHEET_FIND = chart(
  'Sheet',
  'Opened',
  'Sheet Panels Opened',
  "Find, or a Sheet's settings cog, opened on a Sheet.",
  { types: ['Find', 'Settings'] },
);

export const SHEET_LINKS = chart(
  'Sheet',
  'Opened',
  'Sheet Links Opened',
  "A HYPERLINK cell's link opened, by Ctrl/⌘ and a click or the cell menu's Open Link. Never the address.",
  { types: ['Hyperlink'] },
);

export const SHEET_CREATED = chart(
  'Sheet',
  'Created',
  'Sheets Set Up and Charts Made',
  'A Sheet set up from Setup Sheet (by how it started: blank, a template or a CSV), or a chart made from its cells.',
  {
    types: [
      'Blank',
      'Budget',
      'Tracker',
      'Timesheet',
      'Contacts',
      'Invoice',
      'ExpenseReport',
      'SalesPipeline',
      'Inventory',
      'ThreatRegister',
      'DriverModel',
      'ValueStream',
      'GuestList',
      'GradeBook',
      'HabitTracker',
      'LoanCalculator',
      'Csv',
      'Chart',
    ],
  },
);

export const SHEET_CSV_IMPORTED = chart(
  'Sheet',
  'Imported',
  'Sheets From CSV',
  'A Sheet filled from a CSV file: Import CSV, or a CSV dropped on the canvas in Plan mode.',
  { types: ['Csv'] },
);

export const SHEET_DELETED = chart(
  'Sheet',
  'Deleted',
  'Sheets Deleted With Their Element',
  'Deleting a Sheet element whose sheet nothing else used asked first: Confirmed deleted the sheet too, Cancelled kept both.',
  { types: ['Confirmed', 'Cancelled'] },
);

export const SHEET_CSV_EXPORTED = chart(
  'Sheet',
  'Exported',
  'Sheets Downloaded as CSV',
  "A Sheet's cells downloaded as a CSV file.",
  { types: ['Csv'] },
);

export const SHEETS: MetricStack = {
  stack: true,
  title: 'Sheets',
  blurb:
    'Work in Sheets, the spreadsheet tabs on Plan tabs: setup, changes, functions, charts, panels and CSV.',
  members: [
    SHEET_CREATED,
    SHEET_CHANGES,
    SHEET_FUNCTIONS,
    SHEET_FUNCTIONS_SEARCHED,
    SHEET_FIND,
    SHEET_LINKS,
    SHEET_CSV_IMPORTED,
    SHEET_CSV_EXPORTED,
    SHEET_DELETED,
  ],
};

// Spreadsheets (docs/specs/029-sheets/spreadsheet.md "Telemetry"): spreadsheets made, opened from a file and
// downloaded, by how and in which format. Never content.
export const SPREADSHEETS_CREATED = chart(
  'Spreadsheet',
  'Created',
  'Spreadsheets Made',
  'A spreadsheet made blank, from a template, or from a file opened in LiveDoc.',
  { types: ['Blank', 'Template', 'Import'] },
);

export const SPREADSHEETS_IMPORTED = chart(
  'Spreadsheet',
  'Imported',
  'Spreadsheets Opened From Files',
  'A file opened as a new spreadsheet or imported into one, by its format.',
  { types: ['Ods', 'Fods', 'Xlsx', 'Csv', 'Tsv'] },
);

// files-and-print.md "Import": where File › Import put a file.
export const SPREADSHEET_IMPORT_LOCATIONS = chart(
  'Spreadsheet',
  'Imported',
  'Spreadsheet Imports by Location',
  'An editor imported a file through File › Import, by where it went.',
  {
    types: [
      'NewSpreadsheet',
      'InsertSheets',
      'ReplaceSpreadsheet',
      'ReplaceSheet',
      'AppendRows',
      'AtSelectedCell',
    ],
  },
);

export const SPREADSHEETS_EXPORTED = chart(
  'Spreadsheet',
  'Exported',
  'Spreadsheets Downloaded',
  'A spreadsheet downloaded as a file, by its format, printed, or kept in LiveDoc as a PDF copy.',
  { types: ['Ods', 'Fods', 'Xlsx', 'Csv', 'Tsv', 'Pdf', 'Html', 'Print', 'PdfCopy'] },
);

// files-and-print.md "Converting": a spreadsheet converted to the other file format, by the format it went to.
export const SPREADSHEETS_CONVERTED = chart(
  'Spreadsheet',
  'Converted',
  'Spreadsheets Converted',
  'An editor converted a spreadsheet to the other file format, by the format it went to.',
  { types: ['Xlsx', 'Ods'] },
);

// docs/specs/029-sheets/formatting.md "Themes": an Editor picked or customised a spreadsheet's theme.
export const SPREADSHEETS_THEMED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Themes Changed',
  'An editor picked or customised a spreadsheet’s theme.',
  { types: ['Theme'] },
);

// docs/specs/029-sheets/settings.md "Telemetry": an Editor saved File › Settings.
export const SPREADSHEET_SETTINGS_SAVED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Settings Saved',
  'An editor saved a spreadsheet’s settings: locale, time zone, cards’ document or calculation.',
  { types: ['Settings'] },
);

// docs/specs/029-sheets/settings.md "Notification rules": someone saved their rules, in the editor or through an
// email's link; the two frequencies as one type, never who or which spreadsheet.
export const SPREADSHEET_NOTIFICATION_RULES_SAVED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Notification Rules Saved',
  'Someone saved a spreadsheet’s Notification Rules: how often it emails them of its changes and its form responses.',
  { typeIn: (t) => t?.startsWith('NotificationRules') ?? false, rising: 'neutral' },
);

// docs/specs/029-sheets/review.md "Version history", "A cell's edit history": an Editor opened a spreadsheet's version
// history or a cell's edit history, named a version or restored one.
export const SPREADSHEET_HISTORY_OPENED = chart(
  'Spreadsheet',
  'Opened',
  'Spreadsheet History Opened',
  'An editor opened a spreadsheet’s version history (File or its keys), or a cell’s edit history.',
  { types: ['VersionHistory', 'EditHistory'], rising: 'good' },
);

// A spreadsheet's Tools › Manage Form used (docs/specs/029-sheets/settings.md "Manage Form", D821).
export const SPREADSHEET_MANAGE_FORM = chart(
  'UI',
  'Used',
  'Spreadsheet Form Managed',
  "Someone used Tools › Manage Form in a spreadsheet: Edit Form, Go to Live Form or Send Form, on the open sheet's form.",
  { types: ['ManageFormEdit', 'ManageFormLive', 'ManageFormSend'], rising: 'good' },
);

// A spreadsheet's File › Details opened (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing").
export const SPREADSHEET_DETAILS = chart(
  'UI',
  'Used',
  'Spreadsheet Details Opened',
  'Someone opened File › Details in a spreadsheet: its owner, place, dates, format and sheets.',
  { types: ['SpreadsheetDetails'], rising: 'neutral' },
);

// File › New in a spreadsheet (docs/specs/029-sheets/templates.md "Where they show"): a blank spreadsheet, or the
// template gallery's page, opened in a new browser tab.
export const SPREADSHEET_FILE_NEW = chart(
  'UI',
  'Used',
  'Spreadsheet File New Used',
  'Someone used File › New in a spreadsheet: Spreadsheet for a blank one, or From Template Gallery for the gallery.',
  { types: ['SpreadsheetFileNew', 'SpreadsheetFileNewFromGallery'], rising: 'good' },
);

// docs/specs/029-sheets/settings.md "Spelling": an Editor opened Spell Check, or changed a misspelt word with it.
export const SPREADSHEET_SPELL_CHECK = chart(
  'Spreadsheet',
  'Opened',
  'Spreadsheet Spell Check Opened',
  'An editor opened Spell Check in a spreadsheet.',
  { types: ['SpellCheck'], rising: 'good' },
);

// docs/specs/029-sheets/settings.md "Create a New Form", "Activity Dashboard": an Editor made a form from a spreadsheet,
// or opened who edited it.
export const SPREADSHEET_FORM_CREATED = chart(
  'Spreadsheet',
  'Created',
  'Forms Made From Spreadsheets',
  'An editor made a form from Tools, its responses landing in a new sheet.',
  { types: ['Form'], rising: 'good' },
);

export const SPREADSHEET_ACTIVITY_OPENED = chart(
  'Spreadsheet',
  'Opened',
  'Spreadsheet Activity Opened',
  'An editor opened a spreadsheet’s Activity Dashboard.',
  { types: ['ActivityDashboard'] },
);

export const SPREADSHEET_SPELLING_CHANGED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Spelling Changed',
  'An editor changed a misspelt word from Spell Check in a spreadsheet.',
  { types: ['SpellingChange'] },
);

export const SPREADSHEET_VERSIONS_CHANGED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Versions Named Or Restored',
  'An editor named a version of a spreadsheet, or restored the spreadsheet to one in one write.',
  { types: ['VersionNamed', 'VersionRestored'] },
);

// docs/specs/029-sheets/imports.md "Telemetry": an Editor's Allow Access, once per spreadsheet; and formulas.md
// "Connecting two spreadsheets": an Editor connecting the spreadsheets its IMPORTRANGEs read.
export const SPREADSHEETS_IMPORTS_ALLOWED = chart(
  'Spreadsheet',
  'Unlocked',
  'Spreadsheet Imports Allowed',
  'An editor allowed a spreadsheet’s imports to fetch from the web, or connected the spreadsheets it imports ranges from.',
  { types: ['ImportAccess', 'RangeAccess'] },
);

// docs/specs/029-sheets/charts.md "Telemetry": a chart Insert › Chart made, by its type.
export const SPREADSHEET_CHARTS_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Charts Added',
  'An editor inserted a chart into a spreadsheet, by its type.',
  { types: ['Column', 'Bar', 'Line', 'Area', 'Scatter', 'Pie', 'Doughnut'] },
);

// docs/specs/029-sheets/pivot-tables.md "Telemetry": a pivot table Create Pivot Table placed, and a value's details
// shown on a sheet of their own.
export const SPREADSHEET_PIVOT_TABLES_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Pivot Tables Added',
  "An editor made a pivot table with Insert › Pivot Table, or showed a value's details on a new sheet.",
  { types: ['PivotTable', 'PivotDetails'] },
);

// docs/specs/029-sheets/inserted-objects.md "Telemetry": a picture Insert › Image placed over the cells or in a cell.
export const SPREADSHEET_IMAGES_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Images Added',
  'An editor placed a picture over the cells, or in a cell, of a spreadsheet with Insert › Image.',
  { types: ['ImageOverCells', 'ImageInCell'] },
);

// docs/specs/029-sheets/inserted-objects.md "Telemetry": an emoji Insert › Emoji put into a cell's edit.
export const SPREADSHEET_EMOJI_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Emoji Added',
  'An editor put an emoji into a spreadsheet cell with Insert › Emoji.',
  { types: ['Emoji'] },
);

// docs/specs/029-sheets/inserted-objects.md "Functions": a function Insert › Function or Σ started in a cell.
export const SPREADSHEET_FUNCTIONS_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Functions Inserted',
  'Someone started a function in a spreadsheet cell from Insert › Function or the toolbar’s Σ.',
  { types: ['Function'] },
);

// docs/specs/029-sheets/inserted-objects.md "Insert Link": a link applied to cells that had none.
export const SPREADSHEET_LINK_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Links Added',
  'An editor linked spreadsheet cells to an address, a sheet or a range with Insert Link.',
  { types: ['Link'] },
);

// docs/specs/029-sheets/review.md "Notes": a note saved from the note box (added, changed or taken off) or Delete Notes.
export const SPREADSHEET_NOTES_CHANGED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Notes Changed',
  "An editor saved a cell's note from the note box, added, changed or taken off, or used Delete Notes.",
  { types: ['Note'] },
);

// docs/specs/029-sheets/data-tools.md "Filters, filter views and slicers" and "Group by view": a filter view or a
// group by view made, saved (an Editor's) or temporary (a Participant's or a Viewer's).
export const SPREADSHEET_FILTER_VIEWS_ADDED = chart(
  'Spreadsheet',
  'Added',
  'Spreadsheet Filter Views Added',
  'Someone made a filter view or a group by view of a spreadsheet: saved for everyone, or temporary and their own.',
  { types: ['FilterView', 'TemporaryFilterView', 'GroupByView', 'TemporaryGroupByView'] },
);

// docs/specs/029-sheets/data-tools.md "Group by view": someone collapsed or expanded a group of a group by view, for
// themselves alone.
// docs/specs/029-sheets/data-tools.md "Group by view": someone chose a column's aggregation (D501) or hid them (D502).
export const SPREADSHEET_GROUP_AGGREGATIONS = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Group Totals Changed',
  'Someone chose how a column totals each group of a group by view, or hid the totals.',
  { types: ['GroupAggregation', 'GroupAggregationsHidden'] },
);

export const SPREADSHEET_GROUPS_TOGGLED = chart(
  'Spreadsheet',
  'Toggled',
  'Spreadsheet Groups Toggled',
  'Someone collapsed or expanded a group in a group by view of a spreadsheet, for themselves alone.',
  { types: ['GroupByViewGroup'] },
);

// docs/specs/029-sheets/settings.md "Suggestion controls", "Accessibility settings": someone turned one of their own
// spreadsheet tools over.
export const SPREADSHEET_TOOLS_TOGGLED = chart(
  'Spreadsheet',
  'Toggled',
  'Spreadsheet Tools Toggled',
  'Someone turned their spreadsheet autocomplete, named function suggestions, screen reader support or formula announcement on or off.',
  {
    types: [
      'Autocomplete',
      'NamedFunctionSuggestions',
      'ScreenReaderSupportOn',
      'ScreenReaderSupportOff',
      'AnnounceFormulaOn',
      'AnnounceFormulaOff',
    ],
  },
);

// docs/specs/029-sheets/data-tools.md "Named ranges and named functions": an Editor made, changed or removed a named
// function in Data › Named Functions.
export const SPREADSHEET_NAMED_FUNCTIONS = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Named Functions Changed',
  'An editor made, changed or removed a named function in a spreadsheet.',
  { types: ['NamedFunction'] },
);

// docs/specs/029-sheets/data-tools.md "Find and replace": a Replace All that changed cells.
export const SPREADSHEET_REPLACED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Replace All',
  'Someone replaced every match of a search in a spreadsheet with Find and Replace.',
  { types: ['Replace'] },
);

// docs/specs/029-sheets/data-tools.md "Clean-up, split, randomise, stats": an Editor cleaned up, shuffled or split.
export const SPREADSHEET_CLEANED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Data Clean-up',
  'An editor removed duplicates, trimmed whitespace, applied a clean-up suggestion, randomised a range or split text to columns.',
  { types: ['Cleanup', 'Randomise', 'Split'] },
);

// docs/specs/029-sheets/data-tools.md "Slicers": an Editor added a slicer over a sheet's cells.
export const SPREADSHEET_SLICERS_ADDED = chart(
  'Spreadsheet',
  'Changed',
  'Spreadsheet Slicers Added',
  'An editor added a slicer, a control floating over the cells that filters a range by one column.',
  { types: ['Slicer'] },
);

export const SPREADSHEETS: MetricStack = {
  stack: true,
  title: 'Spreadsheets',
  blurb:
    'Spreadsheet documents on the open standards: made, opened from files, downloaded, converted, themed, settings saved, imports allowed, charts, pivot tables, images and filter views added, named functions, Replace All, data clean-up.',
  members: [
    SPREADSHEETS_CREATED,
    SPREADSHEETS_IMPORTED,
    SPREADSHEET_IMPORT_LOCATIONS,
    SPREADSHEETS_EXPORTED,
    SPREADSHEETS_CONVERTED,
    SPREADSHEETS_THEMED,
    SPREADSHEET_SETTINGS_SAVED,
    SPREADSHEET_NOTIFICATION_RULES_SAVED,
    SPREADSHEET_HISTORY_OPENED,
    SPREADSHEET_DETAILS,
    SPREADSHEET_FILE_NEW,
    SPREADSHEET_SPELL_CHECK,
    SPREADSHEET_FORM_CREATED,
    SPREADSHEET_MANAGE_FORM,
    SPREADSHEET_ACTIVITY_OPENED,
    SPREADSHEET_SPELLING_CHANGED,
    SPREADSHEET_VERSIONS_CHANGED,
    SPREADSHEETS_IMPORTS_ALLOWED,
    SPREADSHEET_CHARTS_ADDED,
    SPREADSHEET_PIVOT_TABLES_ADDED,
    SPREADSHEET_IMAGES_ADDED,
    SPREADSHEET_EMOJI_ADDED,
    SPREADSHEET_FUNCTIONS_ADDED,
    SPREADSHEET_LINK_ADDED,
    SPREADSHEET_NOTES_CHANGED,
    SPREADSHEET_FILTER_VIEWS_ADDED,
    SPREADSHEET_GROUPS_TOGGLED,
    SPREADSHEET_TOOLS_TOGGLED,
    SPREADSHEET_GROUP_AGGREGATIONS,
    SPREADSHEET_NAMED_FUNCTIONS,
    SPREADSHEET_REPLACED,
    SPREADSHEET_CLEANED,
    SPREADSHEET_SLICERS_ADDED,
  ],
};

// PDF documents (docs/specs/035-pdf-documents/pdf-document.md "Telemetry and observability"): PDFs arriving, marks
// made, tools taken in hand and downloads. Never a name or any text of a file.
export const PDFS_IMPORTED = chart(
  'Pdf',
  'Imported',
  'PDFs Opened From Files',
  'A PDF from the computer, or one carried inside a PDF, opened as a new PDF document or added as a PDF tab (from the + menu, or dropped or pasted on a canvas), by the way it arrived; and a comments file read onto a PDF.',
  {
    types: [
      'Explorer',
      'Tab',
      'EmbeddedFile',
      'NewDocument',
      'Open',
      'PagesDrop',
      'Drop',
      'Paste',
      'Comments',
      'FieldData',
    ],
  },
);

export const PDF_MARKS_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Marks Made',
  'A mark made on a PDF page, by its kind.',
  {
    types: [
      'Mark.Highlight',
      'Mark.Underline',
      'Mark.Strikethrough',
      'Mark.SquigglyUnderline',
      'Mark.Drawing',
      'Mark.Line',
      'Mark.Arrow',
      'Mark.Rectangle',
      'Mark.Ellipse',
      'Mark.AreaHighlight',
      'Mark.Polygon',
      'Mark.Cloud',
      'Mark.ConnectedLines',
      'Mark.Text',
      'Mark.Callout',
      'Mark.Note',
      'Mark.Insert',
      'Mark.Replace',
      'Mark.PinnedFile',
      'RedactionMark.Text',
      'RedactionMark.Area',
      'RedactionMark.Page',
      'RedactionMark.Found',
      'Stamp.Standard',
      'Stamp.Dynamic',
      'Stamp.Custom',
      'Signature.Drawn',
      'Signature.Typed',
      'Signature.Uploaded',
      'Signature.Kept',
      'FillMark.Tick',
      'FillMark.Cross',
      'FillMark.Dot',
      'FillMark.Circle',
      'FillMark.Line',
      'FillMark.Text',
    ],
  },
);

export const PDF_TOOLS_SELECTED = chart(
  'Pdf',
  'Selected',
  'PDF Tools Taken In Hand',
  'A tool chosen on a PDF document, from its toolbar, its Tools menu or its key.',
  {
    types: [
      'Tool.Select',
      'Tool.Hand',
      'Tool.Zoom',
      'Tool.Snapshot',
      'Tool.Highlight',
      'Tool.Underline',
      'Tool.Strikethrough',
      'Tool.SquigglyUnderline',
      'Tool.Drawing',
      'Tool.Line',
      'Tool.Arrow',
      'Tool.Rectangle',
      'Tool.Ellipse',
      'Tool.Polygon',
      'Tool.Cloud',
      'Tool.ConnectedLines',
      'Tool.Erase',
      'Tool.Text',
      'Tool.Callout',
      'Tool.Stamp',
      'Tool.Sign',
      'Tool.Note',
      'Tool.Insert',
      'Tool.PinnedFile',
      'Tool.Redact',
      'Tool.Tick',
      'Tool.Cross',
      'Tool.Dot',
      'Tool.Circle',
      'Tool.FillLine',
      'Tool.FillText',
    ],
    rising: 'neutral',
  },
);

// docs/specs/035-pdf-documents/custom-stamps.md "Telemetry and observability": one made, from a picture or a page alike.
export const PDF_CUSTOM_STAMPS_CREATED = chart(
  'Pdf',
  'Created',
  'Custom Stamps Made',
  'A person’s own stamp made from a picture or a page of a PDF, in Create custom stamp.',
  { types: ['CustomStamp'] },
);

// custom-stamps.md "Managing them": a person's own stamps renamed, moved, or deleted, alone or a category at once.
export const PDF_CUSTOM_STAMPS_MANAGED = chart(
  'Pdf',
  'Changed',
  'Custom Stamps Managed',
  'A person’s own stamp renamed or moved to another category, or a category of them renamed, in Manage stamps.',
  {
    types: ['CustomStamp.Renamed', 'CustomStamp.Moved', 'CustomStamp.CategoryRenamed'],
    rising: 'neutral',
  },
);

// marks.md "Stamps": a person's stamp identity, a field kept in Manage stamps; never its words.
export const PDF_STAMP_IDENTITY_CHANGED = chart(
  'Pdf',
  'Changed',
  'Stamp Identity Changed',
  'A person’s title, organisation, unit or email for their dynamic stamps, kept in Manage stamps.',
  {
    types: [
      'StampIdentity.Title',
      'StampIdentity.Organisation',
      'StampIdentity.Unit',
      'StampIdentity.Email',
    ],
    rising: 'neutral',
  },
);

// fields.md "Telemetry and observability": a value sent to one of a PDF's fields, by the field's type; never its
// name or value.
export const PDF_FIELDS_FILLED = chart(
  'Pdf',
  'Changed',
  'Fields Filled',
  'A value filled into one of a PDF’s own fields, by the field’s type.',
  {
    types: [
      'Field.Text',
      'Field.MultiLine',
      'Field.Comb',
      'Field.TickBox',
      'Field.Radio',
      'Field.Dropdown',
      'Field.List',
      'Field.Picture',
    ],
    rising: 'good',
  },
);

// editing-text.md "Telemetry and observability": a PDF page's own text changed in Editing, by how; never the text.
export const PDF_TEXT_CHANGED = chart(
  'Pdf',
  'Changed',
  'Text Edited',
  'A PDF page’s own text changed in Editing, by how it changed.',
  {
    types: [
      'Text.Typed',
      'Text.Formatted',
      'Text.Replaced',
      'Text.ReplacedOne',
      'ReplaceAll',
      'Text.Moved',
      'Text.Resized',
      'Text.Rotated',
      'Text.Split',
      'Text.Joined',
      'Text.Listed',
    ],
    rising: 'good',
  },
);

// organising-pages.md "Telemetry and observability": a PDF document's pages changed in Editing, by how; never a page's
// content.
export const PDF_PAGES_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Pages Organised',
  'A PDF document’s pages changed in Editing, by how they changed.',
  {
    types: [
      'Pages.Moved',
      'Pages.Rotated',
      'Pages.Duplicated',
      'Pages.Reversed',
      'Pages.Cropped',
      'Pages.WhiteMarginsRemoved',
      'Pages.CropReset',
      'Pages.BoxSet',
      'Pages.Resized',
      'Pages.Scaled',
      'Pages.Replaced',
      'Pages.Labelled',
    ],
    rising: 'good',
  },
);

// organising-pages.md "Inserting": pages inserted into a PDF in Editing, by where they came from.
export const PDF_PAGES_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Pages Inserted',
  'Pages inserted into a PDF document in Editing, by where they came from.',
  { types: ['Pages.Blank', 'Pages.Pdf', 'Pages.LiveDoc', 'Pages.Clipboard'], rising: 'good' },
);

// organising-pages.md "Deleting, extracting and replacing", "Splitting", "Combining files": new PDF documents made of a
// PDF's pages, by how.
export const PDF_DOCUMENTS_FROM_PAGES = chart(
  'Pdf',
  'Created',
  'PDF Documents Made From Pages',
  'New PDF documents made of a PDF document’s pages, by how they were made.',
  { types: ['Extract', 'Split', 'Combine'], rising: 'good' },
);

// organising-pages.md "The organise view": the grid of thumbnails opened in Editing.
export const PDF_ORGANISE_VIEW_OPENED = chart(
  'Pdf',
  'Opened',
  'PDF Organise View Opened',
  'The organise view of a PDF document opened in Editing: its pages as a grid of thumbnails, to select and organise.',
  { types: ['OrganiseView'], rising: 'good' },
);

// organising-pages.md "Deleting, extracting and replacing": pages of a PDF deleted in Editing.
export const PDF_PAGES_DELETED = chart(
  'Pdf',
  'Deleted',
  'PDF Pages Deleted',
  'Pages of a PDF document deleted in Editing, one delete at a time.',
  { types: ['Pages'], rising: 'neutral' },
);

// editing-text.md "Boxes as objects": a text box added to a PDF page with the Text box tool, once typed in.
export const PDF_TEXT_BOXES_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Text Boxes Added',
  'A text box added to a PDF page and typed in, in Editing.',
  { types: ['TextBox'], rising: 'good' },
);

// editing-text.md "Boxes as objects": a text box of a PDF page's own text deleted in Editing.
export const PDF_TEXT_BOXES_DELETED = chart(
  'Pdf',
  'Deleted',
  'PDF Text Boxes Deleted',
  'A text box of a PDF page’s own text deleted in Editing.',
  { types: ['TextBox'], rising: 'neutral' },
);

// objects.md "Telemetry and observability": a picture or a shape of a PDF page placed in Editing, by how.
export const PDF_OBJECTS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Objects Placed',
  'A picture or a shape of a PDF page moved, resized, turned or flipped, a picture cropped, replaced or described, a shape restyled, or either brought forward, sent back, aligned, distributed or matched in size, in Editing.',
  {
    types: [
      'Object.Moved',
      'Object.Resized',
      'Object.Rotated',
      'Object.Flipped',
      'Object.Cropped',
      'Object.Replaced',
      'Object.Restyled',
      'Object.Arranged',
      'Object.Aligned',
      'Object.Distributed',
      'Object.Matched',
      'Object.Centred',
      'AltText',
    ],
    rising: 'good',
  },
);

// objects.md "Telemetry and observability": a picture added to a PDF page in Editing, by how it came.
export const PDF_PICTURES_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Pictures Added',
  'A picture added to a PDF page in Editing: from Insert > Picture, dropped or pasted.',
  { types: ['Picture', 'PictureDropped', 'PicturePasted'], rising: 'good' },
);

// objects.md "Arranging": Copy, Paste, Duplicate. Pictures and shapes copied, pasted and duplicated in Editing.
export const PDF_OBJECTS_COPIED = chart(
  'Pdf',
  'Copied',
  'PDF Objects Copied',
  'Pictures and shapes, a text box, or fields, of a PDF page copied, or cut, in Editing; or marks copied.',
  { types: ['Objects', 'Marks', 'TextBoxes', 'Fields'], rising: 'good' },
);
export const PDF_OBJECTS_PASTED = chart(
  'Pdf',
  'Added',
  'PDF Objects Pasted',
  'Copied pictures, shapes, text boxes and fields pasted onto a PDF page in Editing, or copied marks pasted.',
  { types: ['ObjectsPasted', 'MarksPasted', 'TextBoxesPasted', 'FieldsPasted'], rising: 'good' },
);
// building-fields.md "Detecting fields": Detect fields run while fields are built.
export const PDF_FIELDS_DETECTED = chart(
  'Pdf',
  'Used',
  'PDF Fields Detected',
  'Detect fields run on a PDF while fields are built, in Editing: the blanks of a flat form proposed as fields.',
  { types: ['DetectFields'], rising: 'good' },
);
// building-fields.md "Tab order and calculation order": a page's tab order, or the calculation order, set while
// fields are built.
export const PDF_FIELDS_REORDERED = chart(
  'Pdf',
  'Reordered',
  'PDF Fields Reordered',
  "A page's tab order, or the form's calculation order, set while fields are built on a PDF, in Editing.",
  { types: ['TabOrder', 'CalculationOrder'], rising: 'neutral' },
);
export const PDF_OBJECTS_DUPLICATED = chart(
  'Pdf',
  'Duplicated',
  'PDF Objects Duplicated',
  'Pictures and shapes, a text box, or marks, of a PDF page duplicated with Edit > Duplicate.',
  {
    types: ['Objects', 'Marks', 'TextBoxes', 'Fields', 'FieldGrid', 'FieldsAcrossPages'],
    rising: 'good',
  },
);

// objects.md "Shapes": Add. A line, rectangle, ellipse or polygon drawn into a PDF page in Editing.
export const PDF_SHAPES_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Shapes Added',
  'A line, rectangle, ellipse or polygon drawn into a PDF page as its content, in Editing.',
  { types: ['Shape'], rising: 'good' },
);

// objects.md "Links": a link added to a PDF page in Editing, by where it goes.
export const PDF_LINKS_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Links Added',
  'A link added to a PDF page in Editing, by where it goes: another page, a named place, an address or a LiveDoc document; or the addresses written on its pages linked at once.',
  {
    types: ['Link.Page', 'Link.Place', 'Link.Address', 'Link.Document', 'AddressLinks'],
    rising: 'good',
  },
);

// objects.md "Links": where a link added to a PDF page goes, changed in Editing.
export const PDF_LINKS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Links Changed',
  'A link of a PDF page changed in Editing: where it goes now, moved, resized, restyled, locked or unlocked.',
  {
    types: [
      'Link.Page',
      'Link.Place',
      'Link.Address',
      'Link.Document',
      'Link.Moved',
      'Link.Resized',
      'Link.Restyled',
      'Link.Locked',
      'Link.Unlocked',
    ],
    rising: 'neutral',
  },
);

// objects.md "Named places": a named place of a PDF added, renamed or deleted in Editing.
export const PDF_PLACES_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Places Added',
  'A named place added to a PDF with Add place, in Editing.',
  { types: ['Place'], rising: 'good' },
);

export const PDF_PLACES_RENAMED = chart(
  'Pdf',
  'Changed',
  'PDF Places Renamed',
  'A named place of a PDF renamed in the Places tab, in Editing.',
  { types: ['Place.Renamed'], rising: 'neutral' },
);

// objects.md "Telemetry and observability": a picture of a PDF page saved as the file holds it.
export const PDF_PICTURES_SAVED = chart(
  'Pdf',
  'Exported',
  'PDF Pictures Saved',
  'A picture of a PDF page saved, as the file holds it.',
  { types: ['Picture'], rising: 'neutral' },
);

// objects.md "Telemetry and observability": a picture or a shape of a PDF page deleted in Editing.
export const PDF_OBJECTS_DELETED = chart(
  'Pdf',
  'Deleted',
  'PDF Objects Deleted',
  'A picture, a shape, a link or a named place of a PDF deleted in Editing, or every link with Remove all links.',
  { types: ['Picture', 'Shape', 'Link', 'AllLinks', 'Place'], rising: 'neutral' },
);

// editing-text.md "Missing glyphs": a PDF text box set partly in a face of LiveDoc's, its file's font lacking a glyph.
export const PDF_FONTS_SUBSTITUTED = chart(
  'Pdf',
  'Changed',
  'Fonts Stood In',
  'A PDF text box typed in needed a font of LiveDoc’s for characters its file’s font has no glyph for.',
  { types: ['FontSubstituted'], rising: 'neutral' },
);

// document-tools.md "Flattening": Tools > Flatten, by what was flattened into the stored file's pages.
export const PDF_FLATTENED = chart(
  'Pdf',
  'Changed',
  'PDFs Flattened',
  'Marks, fields or both written into a PDF document’s pages with Tools > Flatten, replacing its stored file.',
  { types: ['Flattened.Marks', 'Flattened.Fields', 'Flattened.Both'], rising: 'neutral' },
);

// document-tools.md "Reducing file size": Tools > Reduce file size kept, by its preset.
export const PDF_REDUCED = chart(
  'Pdf',
  'Changed',
  'PDFs Reduced',
  'PDF documents rewritten smaller with Tools > Reduce file size and kept, replacing their stored file, by preset.',
  {
    types: ['Reduced.Light', 'Reduced.Balanced', 'Reduced.Smallest', 'Reduced.Advanced'],
    rising: 'neutral',
  },
);

// files-print-and-sync.md "Replacing": File > Replace file, another PDF taken as the stored file.
export const PDF_FILE_REPLACED = chart(
  'Pdf',
  'Changed',
  'PDFs Replaced',
  'PDF documents whose stored file was replaced with another PDF from the computer, with File > Replace file.',
  { types: ['Replaced.File'], rising: 'neutral' },
);

// scans.md "Telemetry and observability": text recognition started, and how each run ended.
export const PDF_RECOGNITION_STARTED = chart(
  'Pdf',
  'Started',
  'PDF Text Recognitions Started',
  'Runs of Tools > Recognise text started on a PDF document’s scanned pages, in the browser.',
  { types: ['Recognition'], rising: 'good' },
);

export const PDF_RECOGNITION_ENDED = chart(
  'Pdf',
  'Ended',
  'PDF Text Recognitions Ended',
  'Runs of Tools > Recognise text that ended: every page read, cancelled, or failed to load or ran out of memory.',
  { types: ['Recognition.Done', 'Recognition.Cancelled', 'Recognition.Failed'], rising: 'neutral' },
);

// scans.md "Reviewing recognised text": a low-confidence word set otherwise than it was read.
export const PDF_RECOGNISED_WORDS_CORRECTED = chart(
  'Pdf',
  'Changed',
  'PDF Recognised Words Corrected',
  'Low-confidence words of a scan corrected in Tools > Review recognised text.',
  { types: ['RecognisedWordCorrected'], rising: 'neutral' },
);

// scans.md "Writing it into the file": Tools > Include recognised text, the words written into the stored file.
export const PDF_RECOGNISED_INCLUDED = chart(
  'Pdf',
  'Changed',
  'PDF Recognised Text Included',
  'PDF documents whose recognised words were written into the file as invisible text with Tools > Include recognised text, replacing their stored file.',
  { types: ['RecognisedTextIncluded'], rising: 'good' },
);

// redaction-and-protection.md "Protection": Tools > Protect, a PDF's passwords and permissions set, changed or removed.
export const PDF_PROTECTION = chart(
  'Pdf',
  'Changed',
  'PDFs Protected',
  'PDF documents whose passwords and permissions were set, changed or removed with Tools > Protect.',
  {
    types: ['Protection.Set', 'Protection.Changed', 'Protection.Removed'],
    rising: 'neutral',
  },
);

// redaction-and-protection.md "Removing hidden information": Tools > Protect > Remove hidden information applied.
export const PDF_HIDDEN_REMOVED = chart(
  'Pdf',
  'Changed',
  'PDFs Rid of Hidden Information',
  'PDF documents whose metadata, scripts, comments and other hidden information were removed, earlier files purged.',
  { types: ['HiddenInformationRemoved'], rising: 'neutral' },
);

// redaction-and-protection.md "Applying": Tools > Redact > Apply redactions, as a redacted copy or in place.
export const PDF_REDACTIONS_APPLIED = chart(
  'Pdf',
  'Changed',
  'PDFs Redacted',
  'PDF documents whose redactions were applied, as a redacted copy beside them or in place with earlier files purged.',
  { types: ['RedactionsApplied'], rising: 'neutral' },
);

// document-tools.md "Changing bookmarks": a PDF's bookmarks added, renamed, retargeted or deleted in Editing.
export const PDF_BOOKMARKS_ADDED = chart(
  'Pdf',
  'Added',
  'PDF Bookmarks Added',
  'A bookmark added to a PDF with Add bookmark or Insert > Bookmark, in Editing.',
  { types: ['Bookmark'], rising: 'good' },
);

export const PDF_BOOKMARKS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Bookmarks Changed',
  'A bookmark of a PDF renamed, led to the view, moved or styled, or bookmarks made from headings, in Editing.',
  {
    types: [
      'Bookmark.Renamed',
      'Bookmark.Retargeted',
      'Bookmark.Moved',
      'Bookmark.Look',
      'BookmarksFromHeadings',
    ],
    rising: 'neutral',
  },
);

export const PDF_BOOKMARKS_REMOVED = chart(
  'Pdf',
  'Removed',
  'PDF Bookmarks Deleted',
  'A bookmark of a PDF deleted, with those under it, in Editing.',
  { types: ['Bookmark'], rising: 'neutral' },
);

// document-tools.md "Headers and footers": a set of headers and footers added, updated or removed, in Editing.
export const PDF_HEADER_FOOTERS = chart(
  'Pdf',
  'Added',
  'PDF Headers and Footers Added',
  'A set of headers and footers added to a PDF document with Insert > Header and footer, in Editing.',
  { types: ['HeaderFooter'], rising: 'good' },
);

export const PDF_HEADER_FOOTERS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Headers and Footers Updated',
  'A set of headers and footers of a PDF document updated with Insert > Header and footer > Update, in Editing.',
  { types: ['HeaderFooter'], rising: 'neutral' },
);

export const PDF_HEADER_FOOTERS_REMOVED = chart(
  'Pdf',
  'Removed',
  'PDF Headers and Footers Removed',
  'A set of headers and footers taken out of a PDF document with Insert > Header and footer > Remove, in Editing.',
  { types: ['HeaderFooter'], rising: 'neutral' },
);

// document-tools.md "Presets": a header and footer preset kept, and one chosen to start a set from.
export const PDF_HEADER_PRESETS = chart(
  'Pdf',
  'Changed',
  'PDF Header and Footer Presets Saved',
  'Header and footer settings kept as a named preset with Save as preset…, in the header and footer dialog.',
  { types: ['HeaderFooter.PresetSaved'], rising: 'good' },
);

export const PDF_HEADER_PRESETS_CHOSEN = chart(
  'Pdf',
  'Selected',
  'PDF Header and Footer Presets Chosen',
  'A kept header and footer preset chosen to fill the header and footer dialog.',
  { types: ['HeaderFooter.Preset'], rising: 'good' },
);

// document-tools.md "A watermark": a watermark added, updated or removed, in Editing.
export const PDF_WATERMARKS = chart(
  'Pdf',
  'Added',
  'PDF Watermarks Added',
  'A watermark added to a PDF document with Insert > Watermark, in Editing.',
  { types: ['Watermark'], rising: 'good' },
);

export const PDF_WATERMARKS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Watermarks Updated',
  'A watermark of a PDF document updated with Insert > Watermark > Update, in Editing.',
  { types: ['Watermark'], rising: 'neutral' },
);

export const PDF_WATERMARKS_REMOVED = chart(
  'Pdf',
  'Removed',
  'PDF Watermarks Removed',
  'A watermark taken out of a PDF document with Insert > Watermark > Remove, in Editing.',
  { types: ['Watermark'], rising: 'neutral' },
);

// document-tools.md "A background": a background added, updated or removed, in Editing.
export const PDF_BACKGROUNDS = chart(
  'Pdf',
  'Added',
  'PDF Backgrounds Added',
  'A background added to a PDF document with Insert > Background, in Editing.',
  { types: ['Background'], rising: 'good' },
);

export const PDF_BACKGROUNDS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Backgrounds Updated',
  'A PDF document’s background updated with Insert > Background > Update, in Editing.',
  { types: ['Background'], rising: 'neutral' },
);

export const PDF_BACKGROUNDS_REMOVED = chart(
  'Pdf',
  'Removed',
  'PDF Backgrounds Removed',
  'A background taken out of a PDF document with Insert > Background > Remove, in Editing.',
  { types: ['Background'], rising: 'neutral' },
);

// document-tools.md "Changing embedded files": a file added, renamed or described, or deleted, in Editing.
export const PDF_EMBEDDED_FILES = chart(
  'Pdf',
  'Added',
  'PDF Embedded Files Added',
  'Files embedded in a PDF document with Add file…, Insert > Embedded file or a drop, in Editing.',
  { types: ['EmbeddedFile'], rising: 'good' },
);

export const PDF_EMBEDDED_FILES_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Embedded Files Edited',
  'An embedded file of a PDF document renamed or described with Edit…, in Editing.',
  { types: ['EmbeddedFile'], rising: 'neutral' },
);

export const PDF_EMBEDDED_FILES_REMOVED = chart(
  'Pdf',
  'Removed',
  'PDF Embedded Files Deleted',
  'An embedded file deleted from a PDF document in the Embedded files panel, in Editing.',
  { types: ['EmbeddedFile'], rising: 'neutral' },
);

// building-fields.md "The field tools": a field built on a PDF page in Editing, by its type, or a field built deleted.
export const PDF_FIELDS_BUILT = chart(
  'Pdf',
  'Added',
  'PDF Fields Built',
  "A field built on a PDF page with Insert > Field, the toolbar's Field or F, in Editing, by its type.",
  {
    types: [
      'Field.Text',
      'Field.Date',
      'Field.TickBox',
      'Field.Radio',
      'Field.Dropdown',
      'Field.List',
      'Field.Picture',
      'Field.Button',
      'Field.Signature',
    ],
    rising: 'good',
  },
);

export const PDF_FIELDS_DELETED = chart(
  'Pdf',
  'Deleted',
  'PDF Fields Deleted',
  'A field built on a PDF page deleted with Delete, in Editing.',
  { types: ['Field'], rising: 'neutral' },
);

// building-fields.md "A field of the file": a custom script of a field the file arrived with removed, in Editing.
export const PDF_FIELD_SCRIPTS_REMOVED = chart(
  'Pdf',
  'Removed',
  'PDF Field Scripts Removed',
  "A field's custom script, which LiveDoc doesn't run, removed with Remove script in the Field panel, in Editing.",
  { types: ['FieldScript'], rising: 'neutral' },
);

// building-fields.md "Properties": a built field's property changed in the Field panel, by its tab.
export const PDF_FIELD_PROPERTIES_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Field Properties Changed',
  'A property of a field built on a PDF page changed in the Field panel, in Editing, by its tab.',
  {
    types: [
      'FieldProperty.General',
      'FieldProperty.Look',
      'FieldProperty.Options',
      'FieldProperty.Format',
      'FieldProperty.Validate',
      'FieldProperty.Calculate',
    ],
    rising: 'good',
  },
);

// building-fields.md "Arranging fields": a built field moved or resized, by a drag, a handle or the keys.
export const PDF_FIELDS_ARRANGED = chart(
  'Pdf',
  'Changed',
  'PDF Fields Arranged',
  'Fields built on a PDF page moved, resized, aligned, distributed, matched or centred, in Editing.',
  {
    types: [
      'Field.Moved',
      'Field.Resized',
      'Field.Aligned',
      'Field.Distributed',
      'Field.Matched',
      'Field.Centred',
    ],
    rising: 'good',
  },
);

// document-tools.md "Description": File > Properties applied, the title, author, subject, keywords or custom ones.
export const PDF_PROPERTIES_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Properties Changed',
  'A PDF document’s title, author, subject, keywords or custom properties changed with File > Properties.',
  { types: ['Properties'], rising: 'neutral' },
);

// document-tools.md "Initial view": File > Properties applied with the page, zoom, display or panel a reader opens at.
export const PDF_INITIAL_VIEW_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Initial Views Changed',
  'A PDF document’s initial view (the page, zoom, page display or bookmarks panel it opens with) changed with File > Properties.',
  { types: ['InitialView'], rising: 'neutral' },
);

// signing.md "Certificate signatures": a PDF signed with a person's certificate, by the level signed at.
export const PDF_CERTIFICATE_SIGNATURES_ADDED = chart(
  'Pdf',
  'Added',
  'PDFs Signed With a Certificate',
  'A PDF document signed with a person’s own certificate, the signed file becoming its stored file, by the level signed at.',
  {
    types: ['CertificateSignature.BB', 'CertificateSignature.BT', 'CertificateSignature.BLT'],
    rising: 'good',
  },
);

// signing.md "Certified files": a PDF certified as it was signed, by what it allows afterwards.
export const PDF_CERTIFICATIONS_ADDED = chart(
  'Pdf',
  'Added',
  'PDFs Certified',
  'A PDF document certified by an Editor as they signed it with their certificate, by what it allows afterwards.',
  {
    types: [
      'Certification.NoChanges',
      'Certification.FillAndSign',
      'Certification.FillSignAndMark',
    ],
    rising: 'good',
  },
);

// signing.md "Changes after a signature" (fork F8): Editing's question before a rewrite of a signed PDF, answered.
export const PDF_INVALIDATE_SIGNATURES_ANSWERED = chart(
  'Pdf',
  'Selected',
  'Signed PDFs Edited Anyway',
  'Editing’s question before a rewrite of a signed PDF, answered with Edit anyway or Cancel.',
  { types: ['InvalidateSignatures.Edit', 'InvalidateSignatures.Cancel'], rising: 'neutral' },
);

// signing.md "A time stamp alone": a PDF time-stamped by the host's authority, with no signer.
export const PDF_TIME_STAMPS_ADDED = chart(
  'Pdf',
  'Added',
  'PDFs Time-Stamped',
  'A PDF document time-stamped by the host’s time stamp authority, with no signer, the time-stamped file becoming its stored file.',
  { types: ['TimeStamp'], rising: 'good' },
);

// signing.md "Verification information after signing": a signature's revocation data added to a PDF from its row.
export const PDF_VERIFICATION_INFORMATION_ADDED = chart(
  'Pdf',
  'Added',
  'Verification Information Added',
  'Verification information (the issuer’s revocation data) added to a signed PDF from its signature’s row, the file becoming its stored file.',
  { types: ['VerificationInformation'], rising: 'good' },
);

// signing.md "The signatures panel": View signed version, the file as it stood when a signature was made.
export const PDF_SIGNED_VERSIONS_OPENED = chart(
  'Pdf',
  'Opened',
  'Signed Versions Viewed',
  'A PDF’s signed version opened from its signature’s row: the file as it stood when it was signed, read only.',
  { types: ['SignedVersion'], rising: 'neutral' },
);

// version-history.md "The mode": a PDF's version history opened, from File > Version history.
export const PDF_VERSION_HISTORY_OPENED = chart(
  'Pdf',
  'Opened',
  'PDF Version Histories Opened',
  'A PDF document’s version history opened from File > Version history: its versions listed, each drawn read only.',
  { types: ['VersionHistory'], rising: 'neutral' },
);

// version-history.md "Taking a version", "Restoring a version": versions named, and restored in their term or an
// earlier one.
export const PDF_VERSIONS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Versions Named and Restored',
  'A PDF document’s version named, or restored: in its own term by one change, or in an earlier term by bringing its file back.',
  {
    types: ['VersionNamed', 'VersionRestored.Same', 'VersionRestored.Earlier'],
    rising: 'neutral',
  },
);

// document-tools.md "Comparing": Tools > Compare's view opened, by what this PDF was compared with.
export const PDF_COMPARED = chart(
  'Pdf',
  'Opened',
  'PDFs Compared',
  'A PDF document compared with another PDF, or with an earlier version of itself, by what it was compared with.',
  {
    types: ['Compare.File', 'Compare.Document', 'Compare.Signed', 'Compare.Version'],
    rising: 'neutral',
  },
);

export const PDF_CUSTOM_STAMPS_DELETED = chart(
  'Pdf',
  'Deleted',
  'Custom Stamps Deleted',
  'A person’s own stamp deleted, or a category of them with every stamp in it, in Manage stamps.',
  { types: ['CustomStamp.Stamp', 'CustomStamp.Category'], rising: 'neutral' },
);

export const PDFS_EXPORTED = chart(
  'Pdf',
  'Exported',
  'PDFs Downloaded and Printed',
  'A PDF document downloaded or printed, opened as a text document copy, or a file it carries saved, by what left it.',
  {
    types: [
      'Pdf',
      'Flattened',
      'WithoutComments',
      'Pages',
      'Pictures',
      'Text',
      'TextDocument',
      'Print',
      'EmbeddedFile',
      'CommentsSummary',
      'CompareReport',
      'Comments',
      'PinnedFile',
      'FieldData',
    ],
  },
);

export const PDF_UNDOS = chart(
  'Pdf',
  'Undone',
  'PDF Undos',
  'A person’s own change to a PDF document taken back.',
  { rising: 'neutral' },
);

export const PDF_REDOS = chart(
  'Pdf',
  'Redone',
  'PDF Redos',
  'A change to a PDF document made again after it was taken back.',
  { rising: 'neutral' },
);

export const PDF_TOOL_LOOKS = chart(
  'Pdf',
  'Changed',
  'PDF Tool Looks Chosen',
  "A colour chosen or reset; a line width, line style, fill or line end; or an opacity, font or size chosen, for the mark tool in hand on a PDF document; or a mark's look made its tool's from Properties.",
  {
    types: [
      'ToolColour',
      'ToolLine',
      'ToolLook',
      ...[
        'Highlight',
        'Underline',
        'Strikethrough',
        'SquigglyUnderline',
        'Drawing',
        'Line',
        'Arrow',
        'Rectangle',
        'Ellipse',
        'Polygon',
        'Cloud',
        'ConnectedLines',
        'Text',
        'Callout',
        'Note',
      ].map((kind) => `LookDefault.${kind}`),
    ],
    rising: 'neutral',
  },
);

export const PDF_MARKS_CHANGED = chart(
  'Pdf',
  'Changed',
  'PDF Marks Changed',
  'Marks on a PDF page changed after they were made: moved, resized by a handle or the keys, restyled, grouped or ungrouped.',
  {
    types: [
      'Mark.Moved',
      'Mark.Resized',
      'Mark.Restyled',
      'Mark.Grouped',
      'Mark.Arranged',
      'Mark.Ungrouped',
      'Mark.Locked',
      'Mark.Unlocked',
      'Mark.Erased',
      'Mark.Subject',
      'Mark.Turned',
      'RedactionMark.Codes',
    ],
    rising: 'neutral',
  },
);

export const PDF_MARKS_DELETED = chart(
  'Pdf',
  'Deleted',
  'PDF Marks Deleted',
  'A mark deleted from a PDF page, by its kind.',
  {
    types: [
      'Mark.Highlight',
      'Mark.Underline',
      'Mark.Strikethrough',
      'Mark.SquigglyUnderline',
      'Mark.Drawing',
      'Mark.Line',
      'Mark.Arrow',
      'Mark.Rectangle',
      'Mark.Ellipse',
      'Mark.AreaHighlight',
      'Mark.Polygon',
      'Mark.Cloud',
      'Mark.ConnectedLines',
      'Mark.Text',
      'Mark.Callout',
      'Mark.Stamp',
      'Mark.Note',
      'Mark.Insert',
      'Mark.PinnedFile',
      'Mark.Redaction',
    ],
    rising: 'neutral',
  },
);

export const PDF_PAGE_DISPLAYS = chart(
  'Pdf',
  'Changed',
  'PDF Page Displays Chosen',
  'A page display chosen for reading a PDF document: one page or two, a row or a column, a cover page.',
  {
    types: [
      'PageDisplay.Single',
      'PageDisplay.Continuous',
      'PageDisplay.Two',
      'PageDisplay.TwoContinuous',
      'PageDisplay.CoverShown',
      'PageDisplay.CoverHidden',
    ],
    rising: 'neutral',
  },
);

export const PDF_VIEW_TURNS = chart(
  'Pdf',
  'Changed',
  'PDF Views Turned',
  'Every page of a PDF document turned a quarter for the person reading it, by which way.',
  { types: ['RotateView.Clockwise', 'RotateView.Counterclockwise'], rising: 'neutral' },
);

export const PDF_ZOOMS = chart(
  'Pdf',
  'Zoomed',
  'PDF Zooms',
  'A PDF document zoomed, by how: fitted, actual size, a step, or a percentage of the person’s own.',
  {
    types: ['FitWidth', 'FitPage', 'Actual', 'In', 'Out', 'Custom', 'Area', 'Selection'],
    rising: 'neutral',
  },
);

export const PDF_LAYERS_TOGGLED = chart(
  'Pdf',
  'Toggled',
  'PDF Layers Shown And Hidden',
  'A PDF layer shown or hidden by a person for their own view, in the Layers panel.',
  { types: ['Layer.Shown', 'Layer.Hidden'], rising: 'neutral' },
);

export const PDF_FIELDS_CLEARED = chart(
  'Pdf',
  'Cleared',
  'PDF Fields Cleared',
  'Clear all fields used in a PDF: every field the person may fill emptied, as one step.',
  { types: ['Fields'], rising: 'neutral' },
);

export const PDF_REMEMBERED_ENTRIES_FORGOTTEN = chart(
  'Pdf',
  'Cleared',
  'PDF Form Entries Forgotten',
  'Forget All Entries used in Settings: the PDF form entries remembered in this browser emptied.',
  { types: ['RememberedEntries'], rising: 'neutral' },
);

export const PDF_ROOM_TOGGLED = chart(
  'Pdf',
  'Toggled',
  'PDF Read Mode And Full Screen',
  'A person gave a PDF document’s pages the room: Read mode or Full screen, counted on entering.',
  { types: ['ReadMode', 'FullScreen'], rising: 'neutral' },
);

export const PDF_MARKS_TOGGLED = chart(
  'Pdf',
  'Toggled',
  'PDF Marks Hidden And Shown',
  'A person hid or showed every mark of a PDF document for themselves, from View > Marks or its key.',
  { types: ['MarksHidden', 'MarksShown'], rising: 'neutral' },
);

export const PDF_TEXT_COPIED = chart(
  'Pdf',
  'Copied',
  'PDF Text And Snapshots Copied',
  'Text selected on a PDF document’s pages and copied, from Edit or by its key; or a dragged area copied as a picture.',
  { types: ['Text', 'Snapshot'] },
);

export const PDF_SEARCHES = chart(
  'Pdf',
  'Searched',
  'PDF Searches',
  'A search of a PDF document’s text, from its find field, once the query rests. Never the query.',
  { types: ['Find'] },
);

export const PDF_OPENS = chart(
  'Pdf',
  'Opened',
  'PDF Opens',
  'A PDF document opened on its surface, by how it came out: read, opened with its password, found repaired, or refused by name.',
  {
    types: [
      'Read',
      'PasswordGiven',
      'Repaired',
      'Refused.Damaged',
      'Refused.Newer',
      'Refused.CertificateProtected',
      'Refused.RightsProtected',
      'Refused.Stopped',
      'Refused.TooLarge',
      'Refused.NoFileStorage',
      'Refused.BlobMissing',
    ],
    rising: 'neutral',
  },
);

// fields.md "Telemetry and observability": the form of each PDF opened, so XFA forms' share is known.
export const PDF_FORMS_OPENED = chart(
  'Pdf',
  'Opened',
  'PDF Forms Opened',
  'A PDF document opened, by its form: fields of its own, an older XFA form, or none.',
  { types: ['Fields.AcroForm', 'Fields.Xfa', 'Fields.None'], rising: 'neutral' },
);

export const PDF_DOCUMENTS: MetricStack = {
  stack: true,
  title: 'PDF Documents',
  blurb:
    'PDF documents: opened from files, marked, marks moved and deleted, fields filled, changes taken back, downloaded with every change in the file, and how they are read.',
  members: [
    PDFS_IMPORTED,
    PDF_MARKS_ADDED,
    PDF_TOOLS_SELECTED,
    PDF_TOOL_LOOKS,
    PDF_MARKS_CHANGED,
    PDF_MARKS_DELETED,
    PDF_UNDOS,
    PDF_REDOS,
    PDF_CUSTOM_STAMPS_CREATED,
    PDF_CUSTOM_STAMPS_MANAGED,
    PDF_STAMP_IDENTITY_CHANGED,
    PDF_CUSTOM_STAMPS_DELETED,
    PDF_FIELDS_FILLED,
    PDF_TEXT_CHANGED,
    PDF_TEXT_BOXES_ADDED,
    PDF_TEXT_BOXES_DELETED,
    PDF_PAGES_CHANGED,
    PDF_PAGES_ADDED,
    PDF_DOCUMENTS_FROM_PAGES,
    PDF_PAGES_DELETED,
    PDF_ORGANISE_VIEW_OPENED,
    PDF_OBJECTS_CHANGED,
    PDF_OBJECTS_DELETED,
    PDF_PICTURES_ADDED,
    PDF_SHAPES_ADDED,
    PDF_OBJECTS_COPIED,
    PDF_OBJECTS_PASTED,
    PDF_OBJECTS_DUPLICATED,
    PDF_FIELDS_REORDERED,
    PDF_FIELDS_DETECTED,
    PDF_LINKS_ADDED,
    PDF_LINKS_CHANGED,
    PDF_PLACES_ADDED,
    PDF_PLACES_RENAMED,
    PDF_PICTURES_SAVED,
    PDF_FONTS_SUBSTITUTED,
    PDF_FIELDS_CLEARED,
    PDF_REMEMBERED_ENTRIES_FORGOTTEN,
    PDF_FLATTENED,
    PDF_REDUCED,
    PDF_FILE_REPLACED,
    PDF_RECOGNITION_STARTED,
    PDF_RECOGNITION_ENDED,
    PDF_RECOGNISED_INCLUDED,
    PDF_RECOGNISED_WORDS_CORRECTED,
    PDF_PROTECTION,
    PDF_HIDDEN_REMOVED,
    PDF_REDACTIONS_APPLIED,
    PDF_PROPERTIES_CHANGED,
    PDF_INITIAL_VIEW_CHANGED,
    PDF_BOOKMARKS_ADDED,
    PDF_BOOKMARKS_CHANGED,
    PDF_BOOKMARKS_REMOVED,
    PDF_HEADER_FOOTERS,
    PDF_HEADER_FOOTERS_CHANGED,
    PDF_HEADER_FOOTERS_REMOVED,
    PDF_HEADER_PRESETS,
    PDF_HEADER_PRESETS_CHOSEN,
    PDF_WATERMARKS,
    PDF_WATERMARKS_CHANGED,
    PDF_WATERMARKS_REMOVED,
    PDF_BACKGROUNDS,
    PDF_BACKGROUNDS_CHANGED,
    PDF_BACKGROUNDS_REMOVED,
    PDF_EMBEDDED_FILES,
    PDF_EMBEDDED_FILES_CHANGED,
    PDF_EMBEDDED_FILES_REMOVED,
    PDF_FIELDS_BUILT,
    PDF_FIELDS_DELETED,
    PDF_FIELD_SCRIPTS_REMOVED,
    PDF_FIELD_PROPERTIES_CHANGED,
    PDF_FIELDS_ARRANGED,
    PDF_CERTIFICATE_SIGNATURES_ADDED,
    PDF_CERTIFICATIONS_ADDED,
    PDF_INVALIDATE_SIGNATURES_ANSWERED,
    PDF_TIME_STAMPS_ADDED,
    PDF_VERIFICATION_INFORMATION_ADDED,
    PDF_SIGNED_VERSIONS_OPENED,
    PDF_VERSION_HISTORY_OPENED,
    PDF_VERSIONS_CHANGED,
    PDF_COMPARED,
    PDFS_EXPORTED,
    PDF_PAGE_DISPLAYS,
    PDF_VIEW_TURNS,
    PDF_ZOOMS,
    PDF_LAYERS_TOGGLED,
    PDF_ROOM_TOGGLED,
    PDF_MARKS_TOGGLED,
    PDF_TEXT_COPIED,
    PDF_SEARCHES,
    PDF_OPENS,
    PDF_FORMS_OPENED,
  ],
};

// Forms (docs/specs/030-forms/forms.md "Telemetry"): forms started and built, published, opened and closed, and the
// responses and reports their links take. Never a form's words.
export const FORMS_CREATED = chart(
  'Form',
  'Created',
  'Forms Started',
  "A Form tab started from Start Planning, by its starter, or made from a board's cog.",
  { types: [...FORM_STARTERS.map((s) => s.telemetry), 'FromBoard'] },
);

export const FORM_QUESTIONS_ADDED = chart(
  'Form',
  'Added',
  'Form Questions Added',
  'A question added to a form, by its type.',
  { types: Object.values(QUESTION_TYPE_TELEMETRY) },
);

export const FORMS_CONNECTED = chart(
  'Form',
  'Linked',
  'Forms Connected',
  'A form connected to where its responses go: from the box above its title (a new board, a new spreadsheet, a new sheet before spreadsheets, or Responses Go To opened), or a spreadsheet chosen or made in Responses Go To.',
  {
    types: [
      'ConnectNewBoard',
      'ConnectNewSpreadsheet',
      'ConnectNewSheet',
      'ConnectChoose',
      'ChooseSpreadsheet',
      'NewSpreadsheet',
    ],
  },
);

export const FORMS_PUBLISHED = chart(
  'Form',
  'Shared',
  'Forms Published',
  "A form published: its public link made from Share Form, or copied from the form's pill on a board.",
  { types: ['Link', 'BoardCopy'] },
);

export const FORMS_OPENED_CLOSED = chart(
  'Form',
  'Toggled',
  'Forms Opened and Closed',
  'Accepting Responses switched on or off for a published form.',
  { types: ['Open', 'Closed'] },
);

export const FORMS_NOT_TAKING_OPENED = chart(
  'Form',
  'Opened',
  'Not Taking Responses Pressed',
  "A published form's red Not Taking Responses warning pressed, by why it takes none: suspended, paused, switched off, past its Close On time, at its Response Limit, or its document full.",
  {
    types: [
      'NotTakingSuspended',
      'NotTakingPaused',
      'NotTakingSwitchedOff',
      'NotTakingClosesAt',
      'NotTakingLimit',
      'NotTakingFull',
    ],
  },
);

export const FORMS_SYNCED_TO_SHARE = chart(
  'Form',
  'Moved',
  'Documents Synced to Share a Form',
  'A document in This Browser synced from Share Form, so its form could be published.',
  { types: ['SyncedToShare'] },
);

export const FORM_RESPONSES = chart(
  'Form',
  'Sent',
  'Form Responses',
  "A response sent through a form link and made into a card (Response), or dropped because it filled the form's hidden field (Dropped), counted by the api; or a card made by trying the form in the builder's Preview (Preview).",
  { types: ['Response', 'Dropped', 'Preview'] },
);

export const FORM_REPORTS = chart(
  'Form',
  'Reported',
  'Forms Reported',
  'A form reported by someone it was sent to, by the reason given. Three networks reporting one link suspend it.',
  { types: ['Spam', 'Phishing', 'Offensive', 'Other'] },
);

// A form cover's animated background (docs/specs/030-forms/forms.md "The form card"), sent as a page background.
export const FORM_COVER_BACKGROUNDS = chart(
  'Tab',
  'Changed',
  'Animated Backgrounds Set',
  "A form cover's animated background chosen, or its speed changed.",
  { types: ['PageBackgroundAnimated', 'PageBackgroundAnimatedSpeed'] },
);

export const FORMS: MetricStack = {
  stack: true,
  title: 'Forms',
  blurb:
    'Form tabs: forms started and built, published, opened and closed, and the responses and reports their links take.',
  members: [
    FORMS_CREATED,
    FORM_QUESTIONS_ADDED,
    FORM_COVER_BACKGROUNDS,
    FORMS_CONNECTED,
    FORMS_PUBLISHED,
    FORMS_OPENED_CLOSED,
    FORMS_NOT_TAKING_OPENED,
    FORMS_SYNCED_TO_SHARE,
    FORM_RESPONSES,
    FORM_REPORTS,
  ],
};

const PLAN_BOARDS_MEMBERS = [
  PLAN_TABS_CREATED,
  PLAN_ITEMS_ADDED,
  PLAN_ITEMS_MOVED,
  PLAN_ITEMS_OPENED,
  PLAN_ITEMS_DELETED,
  PLAN_ITEMS_RESTORED,
  PLAN_REMOVED,
  PLAN_FLAGS,
  PLAN_MAXIMISED,
  PLAN_FOCUSED,
  PLAN_FILL_TAB,
  PLAN_SETUP_CHANGED,
  PLAN_CALENDAR_MOVES,
  PLAN_VIEW_STATUSES,
  PLAN_CARD_STYLES,
  PLAN_CARD_TYPES_DUPLICATED,
  PLAN_REVEALED,
  PLAN_CSV_IMPORTED,
  PLAN_CSV_EXPORTED,
];

export const PLAN_BOARDS: MetricStack = {
  stack: true,
  title: 'Plan boards',
  blurb: 'Work on Plan boards: items made, moved, opened, voted on and deleted, and boards set up.',
  members: PLAN_BOARDS_MEMBERS,
  // Calendar moves, chart statuses and card styles are slices of Boards Set Up (every Plan·Changed), so the head
  // counts them once.
  headline: PLAN_BOARDS_MEMBERS.filter(
    (m) => m !== PLAN_CALENDAR_MOVES && m !== PLAN_VIEW_STATUSES && m !== PLAN_CARD_STYLES,
  ),
};
