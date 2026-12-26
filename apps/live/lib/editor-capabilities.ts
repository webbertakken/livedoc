// What this session may do in the editor (docs/specs/013-workspace/share-roles.md).
// Presentation only: the server is the rule, so a flag here decides what renders and what a gesture starts,
// never what is allowed. An Editor holds every flag; a Viewer none; a Participant the content ones.
//
// `isReadOnly` stays true for a Participant, so every structural gate in the editor (the mode switch, tabs, the
// full palette, connectors, frames, layers, templates) stays shut without a change; these flags open the few
// content gestures a Participant has.

import {
  addedByAdder,
  isMindNode,
  isParticipantPlaceable,
  participantWritesOn,
  type Element,
} from '@livedoc/document';
import { mayCopyOut, type AccessLevel } from '@livedoc/api-schema';

export type EditorCapabilities = {
  level: AccessLevel;
  // The tab is locked (docs/specs/006-document/locked-tabs.md): nothing on it changes, for anyone, whatever the level.
  // The flags below say so already; this one is for saying why.
  tabLocked: boolean;
  // Changes what the tab is set up as: a board's columns, a Sheet's rows and columns, a form's questions. An Editor's,
  // on an unlocked tab.
  shapesTab: boolean;
  // Session tools: dots, estimates, temperature checks, the Done check, quizzes, ideas.
  takePart: boolean;
  // Add a sticky, text or image, or grow a mind map (PARTICIPANT_ADDABLE_TYPES, `addableOn`).
  addContent: boolean;
  // Every content flag is an Editor's beyond this point; for a Participant it follows the participant rule.
  writeText: (el: Element) => boolean;
  move: (el: Element) => boolean;
  resize: (el: Element) => boolean;
  recolour: (el: Element) => boolean;
  remove: (el: Element) => boolean;
  // Plan cards (add, edit, move) and Sheet cells.
  planCards: boolean;
  sheetCells: boolean;
  // A text document's writing (docs/specs/034-text-documents/text-document.md "Share roles"): an Editor's; a
  // Participant suggests and comments once Review lands (fork D7).
  textDocumentEdits: boolean;
  // The key this session signs its text document comments with (docs/specs/034-text-documents/review.md "Threads in
  // the margin"): its adder key, for an Editor or a Participant; null where it may not comment.
  commentKey: string | null;
  // A PDF document (docs/specs/035-pdf-documents/editing-modes.md "Share roles"): everything Reviewing changes (marks,
  // comments, field values, signatures) and everything Editing changes (the pages themselves). Reviewing is a
  // Participant's by ruling F7: the room checks what a Participant's update touches (live-editing-and-storage.md
  // "The room's op kinds").
  pdfReviews: boolean;
  pdfEdits: boolean;
  // An event-storming board's suggestions (docs/specs/021-event-storming/suggestions.md "Share roles"): seen and
  // acted on by an Editor alone, since applying one reshapes the board.
  suggestions: boolean;
  // An event-storming board's kept candidate contexts (docs/specs/021-event-storming/candidate-contexts.md "Share
  // roles"): renamed, deleted and their notes changed by an Editor alone; everyone sees them.
  contexts: boolean;
  // An event-storming board's structure (docs/specs/021-event-storming/board-structure.md "Share roles"): a pivotal
  // event marked, a hotspot answered and a lane named by an Editor alone, since each reshapes the board; everyone
  // sees them.
  structure: boolean;
  // Copy out (docs/specs/013-workspace/copy-out.md): download, print, make a copy and copy. An Editor's always; a
  // Participant's and a Viewer's while the document's sharing leaves it on. Every kind and the canvas hide their
  // controls by it.
  copyOut: boolean;
};

const never = () => false;
const always = () => true;

const isLocked = (el: Element) => (el as { locked?: boolean }).locked === true;

// What a lock takes from everyone; taking part, comments and copying out stay as the level has them.
const HELD_BY_LOCK = {
  tabLocked: true,
  shapesTab: false,
  addContent: false,
  writeText: never,
  move: never,
  resize: never,
  recolour: never,
  remove: never,
  planCards: false,
  sheetCells: false,
  textDocumentEdits: false,
  pdfReviews: false,
  pdfEdits: false,
  suggestions: false,
  contexts: false,
  structure: false,
} as const satisfies Partial<EditorCapabilities>;

// May this session change the open tab now? Its level and the tab's lock, asked in this one place.
export function resolveEditorCapabilities(input: {
  level: AccessLevel;
  adderKey: string | null;
  viewersCopyOut: boolean;
  // Whether the open tab is locked.
  tabLocked: boolean;
}): EditorCapabilities {
  const can = capabilitiesOfLevel(input);
  return input.tabLocked ? { ...can, ...HELD_BY_LOCK } : can;
}

function capabilitiesOfLevel(input: {
  // The effective level: a preview reads as view.
  level: AccessLevel;
  // This Participant's adder key, from its room ticket; null until one is held.
  adderKey: string | null;
  // The document's copy out setting (LiveDoc `viewersCopyOut`).
  viewersCopyOut: boolean;
}): EditorCapabilities {
  const { level, adderKey } = input;
  const copyOut = mayCopyOut(level, input.viewersCopyOut);
  if (level === 'edit') {
    return {
      level,
      tabLocked: false,
      shapesTab: true,
      takePart: true,
      addContent: true,
      writeText: always,
      move: always,
      resize: always,
      recolour: always,
      remove: always,
      planCards: true,
      sheetCells: true,
      textDocumentEdits: true,
      commentKey: adderKey,
      pdfReviews: true,
      pdfEdits: true,
      suggestions: true,
      contexts: true,
      structure: true,
      copyOut,
    };
  }
  if (level === 'view') {
    return {
      level,
      tabLocked: false,
      shapesTab: false,
      takePart: false,
      addContent: false,
      writeText: never,
      move: never,
      resize: never,
      recolour: never,
      remove: never,
      planCards: false,
      sheetCells: false,
      textDocumentEdits: false,
      commentKey: null,
      pdfReviews: false,
      pdfEdits: false,
      suggestions: false,
      contexts: false,
      structure: false,
      copyOut,
    };
  }
  const own = (el: Element) => addedByAdder(el, adderKey);
  return {
    level,
    tabLocked: false,
    shapesTab: false,
    takePart: true,
    // Nothing added without a key could be proven the Participant's later, so the room refuses it (SR5).
    addContent: adderKey !== null,
    writeText: (el) => !isLocked(el) && participantWritesOn(el),
    move: (el) => !isLocked(el) && (isParticipantPlaceable(el) || isMindNode(el) || own(el)),
    resize: (el) => !isLocked(el) && (isParticipantPlaceable(el) || own(el)),
    recolour: (el) => !isLocked(el) && (el.type === 'sticky' || own(el)),
    // Its own work, and any mind node (its connector goes with it; the room checks that part).
    remove: (el) => !isLocked(el) && (own(el) || isMindNode(el)),
    planCards: true,
    sheetCells: true,
    textDocumentEdits: false,
    commentKey: adderKey,
    pdfReviews: true,
    pdfEdits: false,
    suggestions: false,
    contexts: false,
    structure: false,
    copyOut,
  };
}

/**
 * The guard a content-adding hook takes (images, mind and flowchart growth, the placement helpers a dragged palette
 * tile lands through): a Participant that may add content is held only by the session's own guard (`blocked`: a
 * locked tab or layer, a tab still loading); every other read-only session stays shut (`structureBlocked`).
 */
export function contentAddBlocked(input: {
  participating: boolean;
  canAddContent: boolean;
  blocked: boolean;
  structureBlocked: boolean;
}): boolean {
  return input.participating ? input.blocked || !input.canAddContent : input.structureBlocked;
}
