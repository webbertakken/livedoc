// What each telemetry event means, in plain words, for the public dashboard
// (docs/specs/017-telemetry/telemetry.md). Pure data behind `eventExplanation` (event-explanation.ts):
//
//  - EXACT: one sentence per `Category|Action|Type` (Type empty for an event
//    sent with no type). Checked first.
//  - BY_ACTION: one sentence per `Category|Action` that fits any type, for a
//    type with no exact entry and no pattern (a new one, or a computed one).
//  - API_OPERATIONS: the plain phrase for each operation an `Error·Api` type
//    names (`Http403.SaveTab` is "saving a tab's contents").
//
// Written for a curious reader, not an engineer: what the person did, in the
// words the product shows them, plus the counting rule when it is not simply
// once per action. `event-explanation.test.ts` checks every event the code
// can send gets a real sentence, free of code names and jargon.

export const EXACT: Readonly<Record<string, string>> = {
  'Editor|Changed|LeavePagesConfirmed':
    'Someone confirmed leaving Pages on a tab with pages, after the warning that its pages do not show in Structured or Sketch.',
  'Editor|Changed|ModeDiagram':
    'Someone switched a tab to Structured mode (once called Diagram), for shapes, arrows and the palette.',
  'Editor|Changed|ModeDraw':
    'Someone switched a tab to Sketch mode (once called Draw), to draw freehand with pens.',
  'Editor|Changed|ModePages':
    'Someone switched a tab to Pages mode, to lay out a page of icons, stickers, components and media.',
  'Editor|Changed|ModePlan':
    'Someone switched a tab to Plan mode, when Plan was a mode: Board, Sheet and Dashboard tabs are now added from +.',
  'Editor|Changed|ModeWorkshop':
    'Someone switched a tab to Workshop mode, when Workshop was a mode: it is now the Workshop control.',
  'Editor|Toggled|WorkshopOn':
    'Someone turned the Workshop control on for a tab, bringing the session kit: timers, votes, polls and the Collaborate tiles.',
  'Editor|Toggled|WorkshopOff':
    'Someone turned the Workshop control off for a tab, putting the session kit away.',
  'Draw|Created|Template':
    'Someone started a new document as a whiteboard, a plain board drawn on with pens, from the New Document wizard.',
  'Draw|Created|NewTab':
    'Someone added a whiteboard tab, a plain board drawn on with pens, to a document from Quick Start.',
  'Draw|Selected|Main':
    "Someone picked up a whiteboard's main pen, which draws in the board's own ink colour: dark on the light board, light on the dark one.",
  'Draw|Selected|Path':
    "Someone picked up a whiteboard's Path tool, a vector pen: each click places a point and a drag pulls out a curve.",
  'Draw|Selected|ShapeSearch':
    "Someone picked a shape they searched for in a whiteboard's Shapes flyout, which finds any of the palette's shapes by name.",
  'Draw|Selected|Second':
    "Someone picked up a whiteboard's second pen (blue unless they changed it).",
  'Draw|Selected|Third': "Someone picked up a whiteboard's third pen (red unless they changed it).",
  'Draw|Changed|PenColour': "Someone gave a whiteboard's second or third pen a new colour.",
  'Draw|Changed|PenWidth': "Someone changed the width of one of a whiteboard's pens.",
  'Draw|Changed|CursorDot': "Someone chose the dot as a whiteboard's pen cursor.",
  'Draw|Changed|CursorCrosshair':
    "Someone chose the crosshair with a nib as a whiteboard's pen cursor.",
  'Draw|Changed|PenReset':
    "Someone reset one of a whiteboard's pens to its starting colour and width.",
  'Draw|Changed|EraserStroke': "Someone set a whiteboard's eraser to remove whole strokes.",
  'Draw|Changed|EraserPartial':
    "Someone set a whiteboard's eraser to rub out only the part of a stroke under it.",
  'Draw|Changed|ShapePinned':
    'Someone pinned a shape to their whiteboard dock, so it stays there beside the shapes they use most.',
  'Draw|Changed|ShapeUnpinned': 'Someone unpinned a shape from their whiteboard dock.',
  'Draw|Changed|BackgroundPlain': 'Someone gave a whiteboard a plain background.',
  'Draw|Changed|BackgroundDots': 'Someone gave a whiteboard a dotted background.',
  'Draw|Changed|BackgroundGrid': 'Someone gave a whiteboard a grid background.',
  'Draw|Changed|SnapColours':
    "Someone snapped a whiteboard's custom colours to its stock colours, so they adapt to light and dark boards.",
  'Draw|Toggled|RecognitionOn':
    'Someone turned on shape recognition on a whiteboard, so a roughly drawn shape becomes a clean one.',
  'Draw|Toggled|RecognitionOff':
    'Someone turned off shape recognition on a whiteboard, so strokes stay as drawn.',
  'Draw|Toggled|RecogniseOnceKey':
    'Someone pressed Alt (Option) while drawing on a whiteboard to turn that one stroke into a clean shape at once.',
  'Draw|Toggled|RecogniseOnceChip':
    "Someone tapped a whiteboard's Make shape chip while drawing to turn that one stroke into a clean shape at once.",
  'Draw|Toggled|BreakShapeKey':
    'Someone pressed Alt (Option) while drawing on a whiteboard to turn a recognised shape back into the ink they drew.',
  'Draw|Toggled|BreakShapeChip':
    "Someone tapped a whiteboard's Keep drawing chip while drawing to turn a recognised shape back into the ink they drew.",
  'AI|Toggled|AiOff': 'Someone turned off the AI Assistant panel, in Settings under AI Tools.',
  'AI|Toggled|AiOn': 'Someone turned on the AI Assistant panel, in Settings under AI Tools.',
  'AI|Toggled|AiSuggestedPromptsOff': 'Someone turned off Suggested Prompts for the AI Assistant.',
  'AI|Toggled|AiSuggestedPromptsOn':
    "Someone turned on Suggested Prompts, the row of one-click starter prompts under the AI Assistant's mode buttons.",
  'AI|Used|Ask':
    'Someone asked the AI Assistant a question about the active tab and got an answer.',
  'AI|Used|Clean':
    "Someone used the AI Assistant's Clean mode to tidy up a tab's labels, sizes, and styles.",
  'AI|Used|InkToText':
    'Someone turned their handwriting, drawn with a pen, into typed text with Convert to Text.',
  'AI|Used|PhotoWall':
    'Someone imported a whole wall from several photos at once, stitched into one draft of notes on an event-storming board.',
  'AI|Used|PhotoNotes':
    'Someone imported the sticky notes from a photo of a real wall onto an event-storming board, a workshop-style tab built as a timeline of business events.',
  'Action|Changed|Edited':
    "Someone edited the details of an action assigned to an element, without changing who it's assigned to.",
  'Action|Changed|Reassigned':
    'Someone changed who an action assigned to an element is assigned to.',
  'Action|Created|EmailOff':
    'Someone assigned an action to a teammate, or to themselves, on an element, without sending an email.',
  'Action|Created|EmailOn':
    'Someone assigned an action to a teammate on an element and chose to email them about it.',
  'Action|Deleted|': 'Someone removed an assigned action from an element.',
  'Action|Moved|DocumentToTeam':
    "While assigning an action to someone, the document was moved into that person's team so they'd have access to it.",
  'Action|Linked|Board':
    "Someone added a document's first action, which made its Actions board: a board tab where every action in the document has a card, kept in step with the canvas.",
  'Action|Opened|': 'Someone opened the popover for an action already assigned to an element.',
  'Action|Opened|Board':
    "Someone went from an action on the canvas to the document's Actions board, from the action's popover or an Action panel's Board chip.",
  'Action|Opened|Canvas':
    "Someone went from a card on the Actions board to its action on the canvas, with the card's Show on Canvas.",
  'Action|Resolved|': 'Someone marked an assigned action as done.',
  'Action|Resolved|WontDo':
    "Someone closed an assigned action as Won't Do: decided against, closed without being done.",
  'Action|Unresolved|': 'Someone reopened an assigned action that had been marked done.',
  'Activity|Added|Reply':
    "Someone replied to a comment thread from the Explorer's Inbox reading pane, without opening the document.",
  'Activity|Changed|All': "Someone chose All in the Explorer's Inbox filter bar.",
  'Activity|Changed|AssignedByMe':
    "Someone chose Assigned by Me in the Explorer's Inbox filter bar: the actions they handed out.",
  'Activity|Changed|Comments':
    "Someone chose Comments in the Explorer's Inbox filter bar: the threads they're in.",
  'Activity|Changed|FormResponses':
    "Someone chose Form Responses in the Explorer's Inbox filter bar.",
  'Activity|Changed|MyActions':
    "Someone chose My Actions in the Explorer's Inbox filter bar: the work assigned to them.",
  'Activity|Loaded|Retry':
    'Someone clicked "Try again" after the Explorer\'s Inbox failed to load, retrying the read.',
  'Activity|Opened|':
    "Someone opened the Explorer's Inbox, which lists open actions and Plan cards assigned to them, actions they assigned to others, and comment threads they're in. Counted once per visit, not on every re-fetch.",
  'Activity|Resolved|Action':
    "Someone marked an action done from the Inbox in the editor's Explorer panel.",
  'Activity|Resolved|Thread':
    "Someone resolved a comment thread from the Explorer's Inbox reading pane.",
  'Activity|Selected|Action':
    "Someone clicked an action row in the Explorer's Inbox, jumping to the element it's assigned on.",
  'Activity|Selected|CardThread':
    "Someone opened a Plan card's comment thread from the Explorer's Inbox, jumping to the card.",
  'Activity|Selected|Card':
    "Someone clicked a Plan card row in the Explorer's Inbox, jumping to the card on its board.",
  'Activity|Selected|FormResponses':
    "Someone clicked a form's row in the Explorer's Inbox (its new responses), jumping to the board they land on.",
  'Activity|Selected|Thread':
    "Someone clicked a comment-thread row in the Explorer's Inbox, jumping to the element it's on.",
  'Canvas|Used|AddNextNote':
    'Someone clicked a next-note button beside a note on an event-storming board and got the note type that notation places there next.',
  'Canvas|Used|SuggestionApplied':
    "Someone applied an agent's suggested note on an event-storming board, turning it into an ordinary note.",
  'Canvas|Used|SuggestionDismissed':
    "Someone dismissed an agent's suggested note on an event-storming board.",
  'Canvas|Used|SuggestionsAppliedAll':
    'Someone applied every open suggestion on an event-storming board at once, from the suggestions panel.',
  'Canvas|Used|SuggestionsDismissedAll':
    'Someone dismissed every open suggestion on an event-storming board at once, from the suggestions panel.',
  'Canvas|Used|SuggestionsShown':
    'Someone switched on Show All Suggestions, drawing every suggested note where it would land on an event-storming board.',
  'Canvas|Used|ContextApplied':
    "Someone applied an agent's suggested candidate context on an event-storming board, keeping its dashed outline.",
  'Canvas|Used|ContextDismissed':
    "Someone dismissed an agent's suggested candidate context on an event-storming board.",
  'Canvas|Used|ContextRenamed':
    'Someone renamed a candidate context on an event-storming board. Never the name.',
  'Canvas|Used|ContextDeleted':
    'Someone deleted a candidate context on an event-storming board; its notes stayed.',
  'Canvas|Used|ContextNoteJoined':
    'A note joined a candidate context on an event-storming board, from its menu or by being dropped inside the outline.',
  'Canvas|Used|ContextNoteLeft':
    'A note left a candidate context on an event-storming board, from its menu or by being dragged clear of the outline.',
  'Canvas|Used|ContextsMerged':
    'Someone merged two or more selected candidate contexts on an event-storming board into one.',
  'Canvas|Used|ContextCreated':
    'Someone made a candidate context on an event-storming board from the notes they had selected (New Context).',
  'Canvas|Used|ContextDrawn':
    'Someone drew a loop round notes on an event-storming board with Draw Context, making a candidate context of them.',
  'Canvas|Used|NameSuggestionApplied':
    'Someone chose a name an agent suggested for a candidate context on an event-storming board, renaming it, or merging several under it. Never the name.',
  'Canvas|Used|NameSuggestionDismissed':
    'Someone dismissed the names an agent suggested for a candidate context on an event-storming board, one or all of those shown.',
  'Canvas|Used|NoteChangeApplied':
    'Someone accepted a change an agent suggested to a note on an event-storming board: other words, another kind, a split or its removal. Never the words.',
  'Canvas|Used|NoteChangeDismissed':
    'Someone dismissed a change an agent suggested to a note on an event-storming board.',
  'Canvas|Used|LanePlanApplied':
    'Someone applied a lane plan an agent suggested for an event-storming board: its notes moved onto fewer lanes and the lanes were named. Never the names.',
  'Canvas|Used|LanePlanDismissed':
    'Someone dismissed a lane plan an agent suggested for an event-storming board.',
  'Canvas|Used|BoardArranged':
    'Someone arranged an event-storming board along its timeline with Arrange and Reorder, and kept the result.',
  'Canvas|Used|PivotalMarked':
    'Someone marked a domain event on an event-storming board as pivotal: one of the few the whole flow turns on.',
  'Canvas|Used|PivotalUnmarked':
    'Someone took the pivotal mark off a domain event on an event-storming board.',
  'Canvas|Used|LaneNamed':
    'Someone named a lane of an event-storming board from a note’s menu, or opened the name it has. Never the name.',
  'Canvas|Used|HotspotAnswered':
    'Someone kept the answer to a hotspot on an event-storming board. Never the question or the answer.',
  'Canvas|Used|ReviewOpened':
    'Someone opened the Review panel of an event-storming board: its check, its language and its story.',
  'Canvas|Used|StoryWalked':
    'Someone took a step of the story in hand in the Review panel of an event-storming board. Once per opening of the Story tab; never the story.',
  'Canvas|Used|GapNoteAdded':
    'Someone pressed Add on a gap in the Review panel of an event-storming board: a blank note landed where the gap’s remedy says. Never the gap or the note.',
  'Canvas|Used|TermRenamed':
    'Someone renamed a term from the Review panel’s Language tab of an event-storming board, everywhere or within one context. Never the term.',
  'Canvas|Used|AskPromptCopied':
    'Someone copied the prompt of an ask on an event-storming board, to paste into their own agent. Never the prompt, its topic or the board.',
  'Canvas|Used|AskedBuiltIn':
    "Someone asked the deployment's built-in model for suggestions on an event-storming board. Never the topic or the board.",
  'Canvas|Used|LanesFolded':
    "An event-storming board's own fold into fewer lanes was offered as a lane plan: asked for outright, or after a model's plan was refused twice.",
  'Canvas|Used|AboutEdited':
    'Someone changed what an event-storming board says its domain is (About This Domain). Never the words.',
  'Canvas|Used|DeclinedForgotten':
    'Someone emptied the list of suggestions an event-storming board remembers as declined, so they may be suggested again.',
  'Canvas|Used|WaterCooler':
    'Someone walked their Avatar-mode character up to a water cooler and took a cup of water.',
  'Canvas|Used|CoffeeMachine':
    'Someone walked their Avatar-mode character up to a coffee machine and took a coffee.',
  'Canvas|Used|AvatarMessage':
    'Someone said something in Avatar mode, typing a message in the bubble above their character (Enter). Never the words.',
  'Canvas|Used|AvatarMessagePanel':
    "Someone said something in Avatar mode from the Avatar panel's Send a Message. Never the words.",
  'Canvas|Used|AvatarPadArrival':
    'Someone went into Avatar mode on a board with an Avatar Pad, so their character beamed in on the pad.',
  'Canvas|Used|AvatarMode':
    'Someone switched to Avatar mode, steering a small walking character around the canvas instead of the usual pointer.',
  'Canvas|Used|ChangeNoteKind':
    'Someone changed what kind of note a sticky is on an event-storming board, say from a domain event to a hotspot.',
  'Canvas|Used|Dock':
    'Someone dragged a note onto a compatible face on an event-storming board and it docked there. No longer recorded.',
  'Canvas|Used|DockAdd':
    "Someone clicked a note's anchor on an event-storming board and got the matching note already docked to it. No longer recorded.",
  'Canvas|Used|Eraser':
    "Someone picked up the Eraser tool, which deletes whatever it's dragged over.",
  'Canvas|Used|FollowMe':
    "Someone pinned their canvas to a peer's viewport, following their pan, zoom, and tab until they take it back.",
  'Canvas|Used|FormatPainter':
    "Someone picked up the Format tool, ready to copy one element's style onto others by tapping them.",
  'Canvas|Used|Highlighter':
    'Someone picked up the Highlighter mode, a see-through marker pen for annotating the canvas. No longer recorded: the Highlighter is a Draw tile now, counted when a stroke is added.',
  'Canvas|Used|InsertBetween':
    'Someone held Alt and dragged a note into the gap between two notes on an event-storming board (a workshop technique that maps a process as a timeline of sticky notes), and the board made room for it.',
  'Canvas|Used|Isometric':
    'Someone switched the canvas into Isometric view, which renders the canvas at an angle for a 3D-style look.',
  'Canvas|Used|LanesSettled':
    'An older event-storming board was opened by someone who can edit it, and its notes that sat between lanes were lined up on the lanes in one undoable step. Once per board.',
  'Canvas|Used|Laser':
    "Someone switched on the Laser pointer, a trail visible to everyone that shows where they're pointing without leaving a mark.",
  'Canvas|Used|Spotlight':
    "Someone switched on Spotlight, which dims the rest of the canvas around wherever they're pointing.",
  'Canvas|Used|TimelineLanesOff':
    'Someone turned timeline lanes off for an event-storming board. No longer recorded: lanes are always on now.',
  'Canvas|Used|TimelineLanesOn':
    'Someone turned timeline lanes on for an event-storming board. No longer recorded: lanes are always on now.',
  'Canvas|Used|Undock':
    'Someone pulled a docked note away from its host on an event-storming board. No longer recorded.',
  'Canvas|Zoomed|DoubleTap':
    'Someone double-tapped the canvas with a finger to zoom in on that spot.',
  'Canvas|Zoomed|Fit': 'Someone tapped "Fit to screen".',
  'Canvas|Zoomed|In': 'Someone tapped the zoom-in button.',
  'Canvas|Zoomed|Out': 'Someone tapped the zoom-out button.',
  'Canvas|Zoomed|Preset':
    'Someone jumped straight to a preset zoom level from the zoom-percentage popover.',
  'Comment|Added|': 'A comment was added to an element thread.',
  'Comment|Deleted|': 'A comment was removed from a thread.',
  'Comment|Opened|': 'Someone opened the comment popover on an element.',
  'Comment|Mentioned|': 'A comment was sent that @-mentioned at least one teammate.',
  'Comment|Resolved|': 'A comment thread was marked resolved.',
  'Comment|Unresolved|': 'A resolved comment thread was reopened.',
  'Document|Created|Cloud': 'A brand-new document was created.',
  'Document|Created|Offline': 'A brand-new document was created.',
  'Document|Created|TextDocumentCompare':
    'Someone compared two text documents from Tools > Compare documents, making a new document of suggestions.',
  'Document|Changed|TextDocumentConverted':
    'An Editor converted a text document to the other format from File > Convert, after the list of what it cannot hold.',
  'Document|Changed|TextDocumentSpellingAccepted':
    'Someone replaced a misspelt word in a text document with one of its suggestions, from the context menu (never the word).',
  'Document|Changed|TextDocumentSpellingCorrected':
    'A misspelt word in a text document was corrected automatically as it was typed (never the word).',
  'Document|Changed|TextDocumentAlwaysCorrect':
    'Someone chose Always correct to on a misspelt word in a text document, adding a substitution (never the word).',
  'Document|Changed|TextDocumentDictionaryAdded':
    'Someone added a word to their personal dictionary from a text document, so the spelling check takes it (never the word).',
  'Document|Changed|TextDocumentVersionNamed':
    'An Editor named a version of a text document, in its version history or from File > Version history > Name current version.',
  'Document|Changed|TextDocumentVersionRestored':
    'An Editor restored a text document to one of its versions from the version history.',
  'Document|Changed|TextDocumentNoticesAllAddedOrRemoved':
    'Someone set a text document to email them about every new comment and added or removed content, in Tools > Notification settings.',
  'Document|Changed|TextDocumentNoticesAllNone':
    'Someone set a text document to email them about every new comment and no edits, in Tools > Notification settings.',
  'Document|Changed|TextDocumentNoticesForYouAddedOrRemoved':
    'Someone set a text document to email them about comments for them and added or removed content, in Tools > Notification settings.',
  'Document|Changed|TextDocumentNoticesForYouNone':
    'Someone set a text document to email them about comments for them and no edits, in Tools > Notification settings.',
  'Document|Changed|TextDocumentNoticesNoneAddedOrRemoved':
    'Someone set a text document to email them about no comments and added or removed content, in Tools > Notification settings.',
  'Document|Changed|TextDocumentNoticesNoneNone':
    'Someone set a text document to email them about no comments and no edits, in Tools > Notification settings.',
  'Document|Deleted|': 'A document was deleted.',
  'Document|Duplicated|': 'A document was duplicated into a new one.',
  'Document|Duplicated|Copy': 'A document was duplicated into a new one.',
  'Document|Duplicated|TextDocument':
    'Someone made a copy of a text document from File > Make a copy, choosing its name, folder and review.',
  'Document|Duplicated|Spreadsheet':
    'Someone made a copy of a spreadsheet from File > Make a copy, choosing its name, folder and review.',
  'Document|Duplicated|PdfDocument':
    'Someone made a copy of a PDF document from File > Make a copy, choosing its name, folder and whether its comments come.',
  'Document|Duplicated|TextDocumentVersionCopy':
    'An Editor made a new text document from one of a text document’s versions, in its version history.',
  'Document|Opened|TextDocumentVersionHistory':
    'An Editor opened a text document’s version history (File > Version history > See version history, or its keys).',
  'Document|Joined|Edit':
    'Someone came into a document through an edit-role share link. Counted once per person per document, not on every revisit.',
  'Document|Joined|Participate':
    'Someone came into a document through a Participant share link. Counted once per person per document, not on every revisit.',
  'Document|Loaded|':
    'A document was opened, counted on every open (including a page refresh and the first open of a document just created).',
  'Document|Moved|': 'A document was moved into (or out of) a folder.',
  'Document|Moved|SavedToCloud':
    'Someone synced a document in This Browser to their account, turning it into a cloud document kept on the server.',
  'Document|Moved|TakenOffline':
    'Someone took a document offline, moving it out of their account into this browser only.',
  'Document|Redone|': 'Someone hit Redo on a document edit.',
  'Document|Removed|Publish':
    'Someone stopped publishing a spreadsheet to the web, turning off its view links.',
  'Document|Removed|ShareLink':
    "Someone revoked a share link from a document's Share dialog, so it stops working.",
  'Document|Renamed|': 'A document was renamed.',
  'Document|Reverted|':
    "Someone reverted a single change from a tab's activity log, in the since-removed Activity panel.",
  'Document|Shared|CopyOutOff':
    "Someone turned off download, print and copy for a document's Viewers and Participants.",
  'Document|Shared|CopyOutOn':
    "Someone turned download, print and copy back on for a document's Viewers and Participants.",
  'Document|Shared|Edit': 'Someone generated an edit-role share link for a document.',
  'Document|Shared|ExpiryWeek':
    'Someone set a share link to expire after a week, when creating it.',
  'Document|Shared|Extended':
    'Someone re-armed an expiring share link for another full round of its original lifetime.',
  'Document|Shared|Participate':
    'Someone generated a Participant share link: people take part and write without reshaping the board.',
  'Document|Shared|Publish':
    'Someone published a spreadsheet to the web from File › Share › Publish to Web.',
  'Document|Shared|PasswordCleared': "Someone removed the password from a document's share link.",
  'Document|Shared|PasswordSet': "Someone set a password on a document's share link.",
  'Document|Shared|View': 'Someone generated a view-role share link for a document.',
  'Document|Undone|': 'Someone hit Undo on a document edit.',
  'Document|Used|Multiplayer':
    'A document was open with at least one other person live in the room, counted once per document per visit. The one event that counts collaboration happening rather than being offered.',
  'Element|Changed|Agenda':
    'Someone pressed a segment on an Agenda element, starting its timer and marking it as the current item.',
  'Element|Changed|IconSwapped': 'Someone dropped an icon onto another icon, swapping its glyph.',
  'Element|Changed|Animation':
    'Someone gave a selected element a looping animation, or turned it off.',
  'Element|Changed|AnimationRepeat':
    "Someone turned a selected element's animation loop on or off, so it either repeats or plays once and holds.",
  'Element|Changed|AnimationSpeed':
    "Someone changed how fast a selected element's animation plays.",
  'Element|Changed|ArrowEnds': 'Someone changed which ends of a selected arrow carry an arrowhead.',
  'Element|Changed|ArrowFlow':
    'Someone gave a selected arrow a flowing animation, such as marching dashes or a travelling dot, or turned it off.',
  'Element|Changed|ArrowLineStyle':
    "Someone changed a selected arrow's line pattern: solid, dashed, or dotted.",
  'Element|Changed|ArrowPreset':
    'Someone applied a one-click arrow style, setting its line pattern, thickness, and flow together.',
  'Element|Changed|ArrowRouteBehind':
    'Someone toggled whether a selected arrow routes behind the boxes it passes.',
  'Element|Changed|ArrowExactStart':
    'Someone set an arrow to start exactly at the anchor it is connected to, or back to fanning out.',
  'Element|Changed|LaneUprightTitle':
    'Someone turned a lane title upright in its side strip, or back to reading across.',
  'Element|Changed|ArrowStyle':
    "Someone changed a selected arrow's shape, such as straight, curved, or elbowed.",
  'Element|Changed|ArrowThickness': "Someone changed a selected arrow's line thickness.",
  'Element|Changed|ArrowheadColor': "Someone changed a selected arrow's arrowhead colour.",
  'Element|Changed|ArrowheadShape': "Someone changed a selected arrow's arrowhead shape.",
  'Element|Changed|ArrowheadSize': "Someone changed a selected arrow's arrowhead size.",
  'Element|Changed|AspectRatioReset':
    'Someone reset a selected shape back to its default proportions.',
  'Element|Changed|AccentEdge':
    'Someone set, moved, recoloured or removed the coloured accent edge along one side of a selected shape.',
  'Element|Changed|CardSlots':
    "Someone switched a card's header band, title, meta line or icon on or off, or changed how its icon is shown.",
  'Element|Changed|Card':
    'Someone added, removed or reordered the tags along the bottom of a card.',
  'Element|Changed|ChipLook':
    'Someone changed how a badge or step number looks (solid, ink, outline, tinted or quiet).',
  'Element|Changed|ChipDetach':
    'Someone let a badge or step number go from the element it was attached to.',
  'Element|Changed|BoundaryStyle':
    "Someone changed where a boundary shows its title: in a tab on its edge, inside its corner, or C4's bottom-left.",
  'Element|Changed|TabWindowTab':
    'Someone chose which tab a Tab Window shows, so a slide or page shows that tab live.',
  'UI|Used|TabWindowOpen':
    'Someone opened the tab a Tab Window shows, from the window or its menu.',
  'Element|Changed|BoundaryMeta':
    "Someone added or removed the second line under a boundary's title, such as a network range.",
  'Element|Changed|ConceptRows':
    'Someone added, removed, reordered or renamed the layers, tiers or steps of a layer stack, pyramid or cycle.',
  'Element|Changed|PointerTip':
    'Someone moved the tip of a pointer note to a free spot on the board.',
  'Element|Changed|PointerAttach':
    'Someone pinned the tip of a pointer note to a corner or edge of a shape.',
  'Element|Changed|PointerDetach':
    'Someone let a pointer note go from the shape its tip was pinned to.',
  'Element|Changed|TagColour':
    'Someone gave a card tag a colour for the whole tab, so every card with that tag shows it.',
  'Element|Changed|TagColourCleared': 'Someone removed the colour a card tag had across the tab.',
  'Element|Changed|StackDirection':
    'Someone switched a stack between laying things out in a row, a column and a grid.',
  'Element|Changed|StackColumns': 'Someone changed how many columns a grid stack has.',
  'Element|Changed|StackGap': 'Someone changed the gap between the things in a stack.',
  'Element|Changed|StackPadding': 'Someone changed the space inside the edge of a stack.',
  'Element|Changed|StackAlign':
    'Someone changed whether the things in a stack line up at the start, the centre or the end.',
  'Element|Changed|SequenceParticipants':
    'Someone added, renamed, reordered or removed a participant in a sequence diagram.',
  'Element|Changed|SequenceMessages':
    'Someone added, edited, reordered or removed a message in a sequence diagram.',
  'Element|Changed|SequenceText':
    'Someone rewrote a sequence diagram as text in its dialog, one message per line.',
  'Element|Changed|SequenceNumbered':
    'Someone switched the message numbers of a sequence diagram on or off.',
  'Element|Changed|SequenceAnim':
    'Someone changed how a sequence diagram plays in, or its speed or repeat.',
  'Element|Changed|HubSpokes': 'Someone switched the spokes of a hub and spoke graphic on or off.',
  'Element|Changed|PyramidVariant':
    'Someone switched a pyramid between pointing up, pointing down and a funnel.',
  'Element|Changed|ConceptAnim':
    "Someone set or cleared a layer stack's, pyramid's or cycle's animation (Build, Pulse or Flow), or its speed or repeat.",
  'Element|Changed|RenumberSteps':
    'Someone renumbered every step number on a tab in reading order.',
  'Element|Changed|StepSequence':
    "Someone turned on or off playing the step numbers' animations one after another.",
  'Element|Changed|BorderRadius': "Someone changed a selected element's corner rounding.",
  'Element|Changed|BorderStroke': "Someone changed a selected element's border weight.",
  'Element|Changed|BorderStyle':
    "Someone changed a selected element's border pattern: solid, dashed, or dotted.",
  'Element|Changed|Chair':
    'Someone changed which way a Chair element faces, on a meeting-room layout board.',
  'Element|Changed|Room': "Someone moved a Room element's doorway to another wall, or closed it.",
  'Element|Changed|Desk':
    'Someone changed which way a Desk element faces, so whoever sits at it looks another way.',
  'Element|Changed|Sofa': 'Someone changed which way a Sofa element faces.',
  'Element|Changed|ChartAnim':
    'Someone gave a selected chart a looping reveal animation, changed its speed, or turned it off.',
  'Element|Changed|ChartData': "Someone edited a chart element's underlying data.",
  'Element|Changed|ChartLegend':
    "Someone turned a chart's legend on or off, or moved it to a different side.",
  'Element|Changed|ChartPalette': 'Someone applied a colour palette to a selected chart.',
  'Element|Changed|ChartType':
    'Someone changed how a selected chart draws its data: Column, Bar, Line, Area, Scatter, Pie or Doughnut.',
  'Element|Changed|Checklist': "Someone edited a checklist element's items.",
  'Element|Changed|CodeBlock':
    "Someone edited a code block element's snippet or its programming language.",
  'Element|Changed|CodeTheme': 'Someone applied a colour scheme to a selected code block.',
  'Element|Changed|CodeWrap': 'Someone toggled long-line wrapping on a selected code block.',
  'Element|Changed|Decision':
    'Someone edited a Decision element: its status, its date, or the factors driving it.',
  'Element|Changed|DoneCheck':
    'Someone pressed a done-check element to mark it done, or cleared it.',
  'Element|Changed|Entity':
    "Someone edited an Entity element's fields, on an entity-relationship diagram.",
  'Element|Changed|Estimate':
    'Someone submitted, revealed, or cleared a response on an Estimate card during a planning-poker round.',
  'Element|Changed|FillColor': "Someone changed a selected element's fill colour.",
  'Element|Changed|FlowRepeat': "Someone turned a selected arrow's flow animation loop on or off.",
  'Element|Changed|FlowSpeed': "Someone changed how fast a selected arrow's flow animation plays.",
  'Element|Changed|Font': "Someone changed the font used on a selected element's text.",
  'Element|Changed|FormatPainter':
    'Someone used the format painter to copy a style from one element onto another.',
  'Element|Changed|Header':
    "Someone edited a Header web component's lines, such as adding, removing, or retitling one.",
  'Element|Changed|HeaderFill':
    "Someone changed a table's header row colour, or a lane's title band colour.",
  'Element|Changed|Hero': "Someone turned a hero image's caption card on or off.",
  'Element|Changed|Icon': 'Someone placed or repositioned an inline icon on a selected element.',
  'Element|Changed|IconAnimation':
    'Someone gave a selected icon shape a looping animation, or turned it off.',
  'Element|Changed|TextAnimation':
    'Someone gave the words of a selected element a text animation, such as typewriter, or turned it off.',
  'Element|Changed|StickyAnimation':
    'Someone gave a selected sticky note an animation, such as flutter, or turned it off.',
  'Element|Changed|DrawingAnimation':
    'Someone gave a selected drawing or path an animation, such as draw, or turned it off.',
  'Element|Changed|MediaAnimation':
    'Someone gave a selected image or video an animation, such as Ken Burns, or turned it off.',
  'Element|Changed|TableAnimation':
    'Someone gave a selected table an animation, such as rows cascading in, or turned it off.',
  'Element|Changed|IconSize': "Someone changed a selected Technology icon's tile size.",
  'Element|Changed|Idea-box':
    'Someone added an idea to an Idea Box element, revealed its cards, or cleared it for the next round.',
  'Element|Changed|LabelFill': "Someone changed the background colour of an arrow's label.",
  'Element|Changed|Legend': "Someone edited a Legend element's items.",
  'Element|Changed|LineData': "Someone edited a line chart element's categories and series data.",
  'Element|Changed|LinkUnfurled':
    'A link-card element automatically fetched a preview (title, image, and favicon) after someone gave it a web address.',
  'Element|Changed|Marker': "Someone added or removed a status marker next to a shape's label.",
  'Element|Changed|MarkerSize': "Someone changed the size of a shape's status marker.",
  'Element|Changed|MindAutoPosition':
    "Someone put a mind map node they had placed by hand back into the map's automatic layout.",
  'Element|Changed|MindFlow': "Someone changed a mind map's flow direction.",
  'Element|Changed|MindGroup': 'Someone grouped mind map nodes together in a tinted box.',
  'Element|Changed|MindNumber':
    'Someone numbered or unnumbered mind map nodes, like a numbered list.',
  'Element|Changed|MindPlace':
    'Someone dragged a mind map node to a place of their own, out of the automatic layout.',
  'Element|Changed|MindReorder':
    'Someone dragged a mind map node to a new place among its siblings.',
  'Element|Changed|MindUngroup': 'Someone took mind map nodes out of their group.',
  'Element|Changed|MindOutline':
    'Someone saved an edited outline onto a mind map, re-shaping the map from its text.',
  'Element|Changed|MindSpacing':
    "Someone changed how far apart a mind map's nodes sit (Tight, Compact, Comfortable or Wide).",
  'Element|Changed|ModeButton':
    "Someone changed which selection mode a Mode Button element switches everyone into when it's pressed.",
  'Element|Changed|Nudge':
    'Someone nudged a selected element with the arrow keys. Counted once per burst of presses, not once per key press.',
  'Element|Changed|Padding': "Someone changed a selected element's internal padding.",
  'Element|Changed|PathEdit':
    'Someone reshaped a path in its edit mode: moved, added, removed or smoothed a point, or bent a curve. Counted once per change.',
  'Element|Changed|PathJoin':
    'Someone closed an open path in its edit mode by joining its two ends.',
  'Element|Changed|Picker':
    'Someone rolled a Picker element, landing on a participant or option from its list, shared with everyone in the room.',
  'Element|Changed|Portal':
    'Someone linked a Portal element to another portal, on this tab or another, so stepping into one jumps to the other.',
  'Element|Changed|ProcessSteps':
    "Someone edited a Process web component's steps, such as adding, removing, or retitling one.",
  'Element|Changed|Progress': "Someone changed a progress-bar element's percentage.",
  'Element|Changed|ProgressAnim':
    'Someone gave a progress-bar element a looping fill animation, changed its speed, or turned it off.',
  'Element|Changed|QuickBackground':
    'Someone picked a background colour for the selected shapes from the quick style panel beside the selection.',
  'Element|Changed|QuickClearStyles':
    'Someone pressed Clear Styles in the quick style panel, returning the selected shapes, arrows and text to the theme default and forgetting that style for the next ones drawn.',
  'Element|Changed|QuickIconAlign':
    'Someone moved the icon before, above, or after the label of the selected shapes from the quick style panel.',
  'Element|Changed|QuickCorners':
    'Someone changed the corners of the selected rectangles on a whiteboard from the quick style panel.',
  'Element|Changed|QuickStroke':
    'Someone picked a line colour for the selected shapes or arrows from the quick style panel beside the selection.',
  'Element|Changed|QuickStrokeStyle':
    'Someone made the lines of the selected shapes or arrows solid, dashed, dotted, or flowing from the quick style panel.',
  'Element|Changed|QuickStrokeWidth':
    'Someone made the lines of the selected shapes or arrows thin, medium, or thick from the quick style panel.',
  'Element|Changed|QuickTextColour':
    'Someone picked a colour for the selected text elements from the quick style panel beside the selection.',
  'Element|Changed|QuickTextSize':
    "Someone picked a text size (extra small to extra large) from the quick style panel for the selected elements' text.",
  'Element|Changed|QuickTextAlign':
    'Someone aligned the text of the selected shapes left, centre, or right from the quick style panel.',
  'Element|Changed|Quiz':
    'Someone ran a Quiz element: edited its question, started or locked a round, picked an answer, revealed the right one, or reset it.',
  'Element|Changed|Rating': "Someone changed a star-rating element's score.",
  'Element|Changed|RatingAnim':
    'Someone gave a star-rating element a looping animation, changed its speed, or turned it off.',
  'Element|Changed|ReactionPad':
    'Someone changed which reaction burst a Reaction Pad element throws.',
  'Element|Changed|Reveal':
    "Someone toggled a Reveal element's cover on or off for the whole room.",
  'Element|Changed|Roll-call':
    'Someone took a roll call on a Roll Call element, freezing the names of everyone currently in the room onto it.',
  'Element|Changed|Rotation': 'Someone rotated a selected element to a fixed angle.',
  'Element|Changed|SessionButton':
    'Someone configured what a Session Button element starts when pressed, such as a timer, a poll, or a vote.',
  'Element|Changed|Finish':
    "Someone set a selected element's own finish (Flexible, Professional, Sketch or Marker), or set it back to follow its tab.",
  'Element|Changed|SankeyAnim':
    'Someone set or cleared the animation on a selected Sankey diagram (Grow, Flow, Cascade, Pulse or Rise), or its speed or repeat.',
  'Element|Changed|SankeyFlows':
    "Someone edited a Sankey diagram's flows (what moves from where to where, and how much) or a node's leftover switch.",
  'Element|Changed|SankeyStyle':
    "Someone changed how a Sankey diagram draws: a node's colour, the band colouring, the column layout, the labels, the leftovers or the unit.",
  'Element|Changed|Shadow': 'Someone applied a drop shadow to a selected element, or removed it.',
  'Element|Changed|ShapeMorph':
    'Someone changed a selected shape into a different kind of shape, keeping its size, label, and colours.',
  'Element|Changed|Size': 'Someone typed an exact width or height for a selected element.',
  'Element|Changed|StackBack':
    'Someone sent a selection to the back of the stack within its own layer.',
  'Element|Changed|StackFront':
    'Someone brought a selection to the front of the stack within its own layer.',
  'Element|Changed|StatRow':
    "Someone edited a Stat Row web component's stats, such as adding, removing, or retitling one.",
  'Element|Changed|StrokeColor': "Someone changed a selected element's border colour.",
  'Element|Changed|StylePreset':
    'Someone applied a one-click colour and border style to a selected shape.',
  'Element|Changed|StyleReset':
    "Someone reset a selected element's colours and border back to the theme's defaults.",
  'Element|Changed|TableCell':
    'Someone styled one or more selected table cells, such as their fill colour, borders, or text alignment.',
  'Element|Changed|TablePreset':
    'Someone applied a one-click look to a table: its fill, borders, and row banding together.',
  'Element|Changed|Temperature':
    'Someone submitted, revealed, or cleared a response on a temperature-check element.',
  'Element|Changed|TextAlign': "Someone changed a selected element's text alignment.",
  'Element|Changed|TextColor': "Someone changed a selected element's text colour.",
  'Element|Changed|TextFormat':
    "Someone applied rich-text formatting, such as bold, a colour, a list, a heading, or a link, to part of an element's label.",
  'Element|Changed|TextSize': "Someone changed a selected element's text size.",
  'Tab|Changed|LogoPageAdded': 'Someone added a logo page to a Pages tab.',
  'Tab|Changed|PageKindLogo': "Someone chose Logo for a new Pages tab's first page.",
  'Tab|Changed|WireframePageAdded': 'Someone added a wireframe page to a Pages tab.',
  'Tab|Changed|PageAddedLikeLast':
    'Someone added another page like the last one, with the + after the pages.',
  'Tab|Changed|PageKindWireframe': "Someone chose Wireframe for a new Pages tab's first page.",
  'Tab|Changed|WireframeDeviceIphone': 'Someone framed a wireframe page as an iPhone.',
  'Tab|Changed|WireframeDeviceIphoneDuo': 'Someone framed a wireframe page as an iPhone Duo.',
  'Tab|Changed|WireframeDeviceAndroid': 'Someone framed a wireframe page as an Android phone.',
  'Tab|Changed|WireframeDeviceIpad': 'Someone framed a wireframe page as an iPad.',
  'Tab|Changed|WireframeDeviceAndroidTablet':
    'Someone framed a wireframe page as an Android tablet.',
  'Tab|Changed|WireframeDeviceLaptop': 'Someone framed a wireframe page as a laptop.',
  'Tab|Changed|WireframeDeviceDesktop': 'Someone framed a wireframe page as a desktop monitor.',
  'Tab|Changed|WireframeDeviceBrowser': 'Someone framed a wireframe page as a browser window.',
  'Tab|Changed|WireframeDeviceWatch': 'Someone framed a wireframe page as a watch.',
  'Tab|Changed|WireframeFrameTheme':
    "Someone drew a wireframe page's device in the tab theme's colours.",
  'Tab|Changed|WireframeFrameDark': "Someone drew a wireframe page's device in the Dark look.",
  'Tab|Changed|WireframeFrameLight': "Someone drew a wireframe page's device in the Light look.",
  'Tab|Changed|WireframeFrameOutline':
    "Someone drew a wireframe page's device in the Outline look.",
  'UI|Toggled|WireframeSystemBarsOn':
    "Someone turned a wireframe page's status bar and home indicator on.",
  'UI|Toggled|WireframeSystemBarsOff':
    "Someone turned a wireframe page's status bar and home indicator off.",
  'Element|Changed|ShapesUnited': 'Someone united shapes on a logo page into one.',
  'Element|Changed|StrokesTidiedUp':
    'Someone tidied up hand-drawn lines on a logo page, making them straight.',
  'Element|Changed|ShapesSubtracted':
    'Someone subtracted shapes from the bottom one on a logo page.',
  'Element|Changed|ShapesIntersected': 'Someone kept only where shapes overlap on a logo page.',
  'Element|Changed|ShapesExcluded':
    'Someone combined shapes on a logo page, leaving out where they overlap.',
  'Element|Changed|MirrorCopy':
    "Someone reflected the selection across a logo page's centre line (Mirror Copy).",
  'Element|Changed|TextTracking':
    'Someone changed the spacing between letters of a text on a logo page.',
  'Element|Changed|TextWeight': 'Someone set the weight of a text on a logo page.',
  'Element|Changed|TextCase':
    'Someone set a text on a logo page in capitals, lower case or as typed.',
  'Element|Changed|TextArc': 'Someone bent a text on a logo page along an arc.',
  'Element|Created|RelatedEntity':
    "Someone added an entity from another entity's ring, already joined to it by a foreign key.",
  'Element|Added|EntityField':
    "Someone started a new field on an entity from its ring's Add Field.",
  'Element|Changed|Cardinality': "Someone picked a relationship's cardinality from its toolbar.",
  'Element|Created|MirrorTwin':
    'Someone drew on a logo page with Mirror on, so it got a reflected twin.',
  'UI|Toggled|LogoGuidesOn': "Someone showed a logo page's construction guides.",
  'UI|Toggled|LogoGuidesOff': "Someone hid a logo page's construction guides.",
  'UI|Toggled|LogoMirrorOn': 'Someone turned on Mirror While Drawing on a logo page.',
  'UI|Toggled|LogoMirrorOff': 'Someone turned off Mirror While Drawing on a logo page.',
  'UI|Changed|LogoMirrorAxisVertical':
    'Someone set a logo page to mirror across its vertical centre line.',
  'UI|Changed|LogoMirrorAxisHorizontal':
    'Someone set a logo page to mirror across its horizontal centre line.',
  'UI|Changed|LogoMirrorAxisBoth':
    'Someone set a logo page to mirror across both centre lines (four ways).',
  'UI|Changed|LogoMirrorAxisRadial':
    'Someone set a logo page to mirror radially, turning each drawing round the centre.',
  'UI|Changed|LogoMirrorMergeOn':
    "Someone turned on Merge Into One for a logo page's mirror, joining each drawing and its copies.",
  'UI|Changed|LogoMirrorMergeOff':
    "Someone turned off Merge Into One for a logo page's mirror, keeping each copy its own element.",
  'UI|Changed|LogoMirrorCopies3': "Someone set a logo page's radial mirror to 3 copies.",
  'UI|Changed|LogoMirrorCopies4': "Someone set a logo page's radial mirror to 4 copies.",
  'UI|Changed|LogoMirrorCopies5': "Someone set a logo page's radial mirror to 5 copies.",
  'UI|Changed|LogoMirrorCopies6': "Someone set a logo page's radial mirror to 6 copies.",
  'UI|Changed|LogoMirrorCopies8': "Someone set a logo page's radial mirror to 8 copies.",
  'Document|Exported|TabPdfCopy':
    'Someone kept a PDF copy of a tab in LiveDoc from its export, as a PDF document beside it.',
  'Document|Exported|TextDocumentPdfCopy':
    'Someone kept a PDF copy of a text document in LiveDoc, as a PDF document beside it.',
  'Document|Exported|DomainModel':
    "Someone exported an Event Storming board as a domain model zip: a spec and types written by the deployment's model.",
  'Document|Exported|DomainModelBundle':
    "Someone exported an Event Storming board's reading and conversion brief as a zip, for a coding agent to write from.",
  'Document|Exported|LogoKit':
    'Someone downloaded a logo kit: an SVG, PNGs and a favicon of a logo page.',
  'UI|Toggled|LogoGuideCentreLinesOn': "Someone showed the logo guides' centre lines.",
  'UI|Toggled|LogoGuideCentreLinesOff': "Someone hid the logo guides' centre lines.",
  'UI|Toggled|LogoGuideDiagonalsOn': "Someone showed the logo guides' diagonals.",
  'UI|Toggled|LogoGuideDiagonalsOff': "Someone hid the logo guides' diagonals.",
  'UI|Toggled|LogoGuideSafeAreaOn': "Someone showed the logo guides' safe area.",
  'UI|Toggled|LogoGuideSafeAreaOff': "Someone hid the logo guides' safe area.",
  'UI|Toggled|LogoGuideCirclesOn': "Someone showed the logo guides' circles.",
  'UI|Toggled|LogoGuideCirclesOff': "Someone hid the logo guides' circles.",
  'UI|Toggled|LogoGuideSquareOn': "Someone showed the logo guides' square.",
  'UI|Toggled|LogoGuideSquareOff': "Someone hid the logo guides' square.",
  'UI|Toggled|LogoGuideGridOn': "Someone showed the logo guides' grid.",
  'UI|Toggled|LogoGuideGridOff': "Someone hid the logo guides' grid.",
  'UI|Changed|LogoGuideStrengthFaint': 'Someone set logo guides to Faint.',
  'UI|Changed|LogoGuideStrengthMedium': 'Someone set logo guides to Medium.',
  'UI|Changed|LogoGuideStrengthStrong': 'Someone set logo guides to Strong.',
  'Element|Changed|TimelineRail': "Someone changed a Timeline Rail element's number of points.",
  'Element|Copied|': 'Someone copied one or more selected elements to the clipboard.',
  'Element|Deleted|': 'An element was removed from the canvas.',
  'Element|Deleted|Eraser': 'An element was removed from the canvas.',
  'Element|Deleted|TableColumn': 'Someone removed a column from a table.',
  'Element|Deleted|TableRow': 'Someone removed a row from a table.',
  'Element|Duplicated|': 'An element was duplicated.',
  'Element|Grouped|': 'A multi-selection was grouped (before groups were removed).',
  'Element|Linked|ArrowPoint':
    "Someone dragged an arrow's end onto another element, pinning that end to it so the arrow follows if the element moves.",
  'Element|Linked|Document': 'Someone linked an element to another document.',
  'Element|Linked|Tab': 'Someone linked an element to another tab.',
  'Element|Linked|Url': 'Someone linked an element to a web address.',
  'Element|Locked|': "An element's lock was turned on (no edits allowed).",
  'Element|Removed|Vote':
    'Someone retracted one of their dots from a dot vote. Counted only when a dot actually came off.',
  'Element|Reordered|Back': 'Someone sent an element to the back of the stack.',
  'Element|Reordered|Front': 'Someone sent an element to the front of the stack.',
  'Element|Reordered|TableColumn': 'Someone dragged a table column to a new position.',
  'Element|Reordered|TableRow': 'Someone dragged a table row to a new position.',
  'Element|Selected|Filter':
    "Someone narrowed a multi-selection down to just one kind of element, from the right-click menu's Filter Selection.",
  'Element|Selected|Keyboard':
    'Someone moved the selection to the next element using the keyboard.',
  'Element|Selected|MindBranch':
    'Someone selected a mind map branch, or a whole map, from its menu.',
  'Element|Toggled|AspectLock':
    'Someone toggled a formatting option on an element or table: a text style (bold, italic, underline, or strikethrough), the aspect-ratio lock, or a table option (header row, header column, or zebra striping).',
  'Element|Toggled|Strikethrough':
    'An on/off property was flipped on an element: a text style (Bold, Italic, Underline, Strikethrough), the aspect-ratio lock, or a table option (header row, header column, zebra striping).',
  'Element|Toggled|TableHeaderColumn':
    'Someone toggled a formatting option on an element or table: a text style (bold, italic, underline, or strikethrough), the aspect-ratio lock, or a table option (header row, header column, or zebra striping).',
  'Element|Toggled|TableHeaderRow':
    'An on/off property was flipped on an element: a text style (Bold, Italic, Underline, Strikethrough), the aspect-ratio lock, or a table option (header row, header column, zebra striping).',
  'Element|Toggled|TableZebra':
    'Someone toggled a formatting option on an element or table: a text style (bold, italic, underline, or strikethrough), the aspect-ratio lock, or a table option (header row, header column, or zebra striping).',
  'Element|Ungrouped|':
    'A group was disbanded back into individual elements (before groups were removed).',
  'Element|Unlinked|': 'Someone cleared the link off an element.',
  'Element|Unlocked|': "An element's lock was turned off (edits resume).",
  'Element|Used|BringFocus':
    "Someone asked everyone else in the room to jump to this element's spot on the canvas.",
  'Element|Used|ReactionPad':
    'Someone pressed a Reaction Pad element and played its burst for everyone.',
  'Element|Searched|Image':
    "Someone searched for openly licensed pictures in the image picker's Search tab.",
  'Element|Used|ImagePlaceholder':
    "Someone pressed Select Image on an empty image's placeholder to open the image picker.",
  'Element|Used|ImageSearch': 'Someone attached a picture found with image search to an image.',
  'Element|Used|Video': 'Someone pressed play on a video element.',
  'Element|Voted|': 'Someone cast a dot in a dot vote.',
  'Email|Sent|DocumentJoined':
    "An email went out to a document's owner after someone opened it for the first time through a share link.",
  'Email|Sent|FirstShare': "An email went out marking someone's first time sharing a document.",
  'Email|Sent|Milestone':
    'An email went out congratulating someone on reaching a document-count milestone.',
  'Email|Sent|OperatorNotice':
    'The operator was emailed something about the host itself, such as its database being overloaded.',
  'Email|Sent|TeamInviteReminder1':
    'A reminder went out about a team invite nobody had answered, a day after it was sent.',
  'Email|Sent|TeamInviteReminder2':
    'A reminder went out about a team invite nobody had answered, a week after it was sent.',
  'Email|Sent|TeamInviteReminder3':
    'The last reminder went out about a team invite nobody had answered, three weeks after it was sent.',
  'Email|Sent|InviteeWaiting':
    'Someone who had not answered a team invite yet was emailed that something is waiting for them there.',
  'Email|Sent|Week1': 'The one-week onboarding email went out.',
  'Email|Sent|Week2': 'The two-week onboarding email went out.',
  'Email|Sent|Welcome': 'The welcome email went out just after someone signed up.',
  'Email|Sent|WorkerIssue':
    'The operator was emailed that a new kind of server error appeared, or came back after a quiet spell.',
  'Error|Api|Internal':
    'A LiveDoc server crashed while handling a request. No longer recorded in this bare form; a crash like this now also records which endpoint or tool broke.',
  'Error|Api|Network.SendEmail':
    "An email (a welcome message, an invite, a notification) couldn't be sent, because the email provider couldn't be reached at all.",
  'Error|Client|RealtimeResync':
    'The editor noticed it had missed updates during a live session and refetched the document to catch back up. This is the editor recovering on its own, not a crash.',
  'Error|Client|StaleChunkReload':
    'A tab still running an earlier build of the editor asked for a piece of code the last deploy removed, and loaded the page in full instead of crashing. The editor recovering on its own after a deploy, not a crash.',
  'Error|Client|Uncaught':
    'A part of the editor or help centre crashed with an error nothing in the code caught. No longer recorded in this bare form; a crash like this now also records which page it happened on and what kind of error it was.',
  'Error|Client|UnhandledRejection':
    'A background task failed and nothing in the code handled the failure. No longer recorded in this bare form; a failure like this now also records which page it happened on and what kind of error it was.',
  'Error|Warning|DocumentLoad.Slow':
    'A document took more than 10 seconds to load, so the opening screen offered Refresh.',
  'Error|Warning|DocumentLoad.AutoReload':
    'A document load hit its 30-second limit and the page reloaded itself once to try a fresh start.',
  'Error|Warning|DocumentLoad.Late':
    'A document finished loading after its 30-second limit had already shown the error screen; the editor replaced it.',
  'Error|Warning|OfflineStore.Unavailable':
    "The browser's local database did not open in time, so the load carried on without checking for Offline Mode documents.",
  'Error|Warning|SessionToken.TimedOut':
    "A signed-in browser's session did not hand out a token within 10 seconds, so the request gave up instead of waiting forever.",
  'Error|Warning|InkToText':
    'Someone used Convert to Text on their handwriting, and it could not be read: the reader found no words, failed, or the strokes changed while it read.',
  'Error|Warning|AiQuota.BrowserReader':
    "Someone imported sticky notes from a photo of a wall, and LiveDoc's free hosted quota for reading the handwriting had run out, so it fell back to the slower job of reading it in the visitor's own browser.",
  'Facilitator|Changed|Granted':
    'The facilitator of a live session handed the role to someone else.',
  'Facilitator|Changed|Unlocked':
    'The facilitator freed an element a peer had locked by selecting it, so someone else could work on it.',
  'Facilitator|Ended|Released':
    'The facilitator of a live session stepped down, leaving nobody in charge of its shared tools.',
  'Facilitator|Started|Claimed':
    'Someone took the facilitator role in a live session, becoming the one in charge of its shared tools: the timer, votes, and polls.',
  'Folder|Created|': 'A new folder was created in the document explorer.',
  'Folder|Created|Tab':
    'A new tab folder was created inside a document, by typing a name the document had not used before.',
  'Folder|Created|Team': 'A new folder was created in the document explorer.',
  'Folder|Deleted|': 'A folder was deleted (contained documents move to the top level).',
  'Folder|Deleted|Team': 'A folder was deleted (contained documents move to the top level).',
  'Folder|Moved|': 'A folder was re-parented under another folder (or the root).',
  'Folder|Moved|Team': 'A folder was re-parented under another folder (or the root).',
  'Folder|Renamed|': 'A folder was renamed.',
  'Folder|Renamed|Tab': 'A tab folder was renamed.',
  'Folder|Renamed|Team': 'A folder was renamed.',
  'Help|Searched|NoResults':
    'Someone searched the help centre and found no matching article: a direct list of articles worth writing. The search words are never recorded.',
  'Help|Searched|Results':
    'Someone searched the help centre and got at least one matching article. Counted once per finished search; the search words are never recorded.',
  'Home|Loaded|Retry': 'Someone pressed "Try again" after Home failed to load.',
  'Home|Opened|Group':
    "Someone expanded a summary of several people's work on one document in Home's Recent Activity, to see every action.",
  'Home|Opened|Landing':
    'Someone arrived at the Explorer with Home as the very section that loaded.',
  'Home|Opened|Nav': 'Someone went to Home from another section of the Explorer.',
  'UI|Selected|Sidebar.TrashDropDocument':
    "Someone dragged a document onto the Trash row in the Explorer's sidebar, moving it to the Trash.",
  'UI|Selected|Sidebar.TrashDropFolder':
    "Someone dragged one of their folders onto the Trash row in the Explorer's sidebar to delete it.",
  'Home|Opened|Welcome':
    'Someone with no documents yet saw the first-run Home, with its blanks and popular templates to start from.',
  'Home|Selected|Welcome.AllTemplates':
    'Someone with no documents yet followed Browse All Templates from the first-run Home.',
  'Home|Selected|Welcome.Blank':
    'Someone with no documents yet started a blank from the first-run Home.',
  'Home|Selected|Welcome.Search':
    'Someone with no documents yet searched the templates from the field at the top of the first-run Home. The banner was retired in October 2026; no longer recorded.',
  'Home|Selected|Welcome.SignIn':
    'Someone signed out with no documents followed Sign In from the first-run Home, to find their work.',
  'Home|Selected|Welcome.StartBlank':
    'Someone with no documents yet started a blank diagram from the field at the top of the first-run Home. The banner was retired in October 2026; no longer recorded.',
  'Home|Selected|Welcome.Template':
    'Someone with no documents yet started a popular template from the first-run Home.',
  'Home|Selected|Hero.Documents':
    'Someone followed the documents pill at the top of Home to Documents. The banner was retired in October 2026; no longer recorded.',
  'Home|Selected|Hero.Inbox':
    'Someone followed the Inbox pill at the top of Home to their Inbox. The banner was retired in October 2026; no longer recorded.',
  'Home|Selected|Hero.NewDocument':
    'Someone started a new document from the New document button in the search field at the top of Home. The banner was retired in October 2026; no longer recorded.',
  'Home|Selected|JumpBackIn.MostUsed':
    "Someone opened a document from Home's Jump Back In that was among the ones they used on the most days.",
  'Home|Selected|JumpBackIn.Recent':
    "Someone opened a document from Home's Jump Back In that was among the ones they used most recently.",
  'Home|Selected|JumpBackIn.SeeMore':
    "Someone followed See More from Home's Jump Back In to the Recent page.",
  'Home|Selected|WhatHappened':
    "Someone opened a document from Home's Recent Activity, which lists what everyone, themselves included, did to their documents.",
  'Layer|Added|': 'A new layer was added in the Layers panel.',
  'Layer|Changed|Opacity': "A layer's opacity was adjusted.",
  'Layer|Cleared|': 'A layer was emptied (its elements deleted, the layer kept).',
  'Layer|Deleted|': 'A layer (and everything on it) was deleted.',
  'Layer|Moved|': 'A selection was moved onto another layer.',
  'Layer|Opened|Panel': 'Someone opened the Layers panel.',
  'Layer|Removed|MergedDown': 'A layer was merged into the one below it.',
  'Layer|Removed|MergedUp': 'A layer was merged into the one above it.',
  'Layer|Renamed|Adopted': "A layer auto-named itself from an element's label (smart naming).",
  'Layer|Renamed|Manual': 'A layer was renamed by hand.',
  'Layer|Reordered|': 'Someone dragged a layer to restack it.',
  'Layer|Selected|': 'Someone switched which layer is active.',
  'Layer|Toggled|Hidden': 'A layer was hidden.',
  'Layer|Toggled|Locked': 'A layer was locked (its elements become read-only).',
  'Layer|Toggled|OthersHidden': 'Someone hid every layer except one.',
  'Layer|Toggled|Shown': 'A hidden layer was shown again.',
  'Layer|Toggled|Unlocked': 'A locked layer was unlocked.',
  'Agent|Viewed|Overview': 'An agent or a script read a document at a glance: one line per tab.',
  'Agent|Viewed|Outline': 'An agent or a script read a tab as an outline, one line per element.',
  'Agent|Viewed|Graph': 'An agent or a script read what connects to what on a tab.',
  'Agent|Viewed|Layout': 'An agent or a script read where things sit on a tab.',
  'Agent|Viewed|Comments': 'An agent or a script read the open comment threads on a tab.',
  'Agent|Viewed|Show': 'An agent or a script read one element in full.',
  'Agent|Viewed|Find': 'An agent or a script searched a tab for some text.',
  'Agent|Viewed|Text':
    'An agent or a script read a text document’s writing as Markdown, by paragraph number.',
  'Agent|Viewed|Structure':
    'An agent or a script read how a text document is built: its paragraphs, tables, comments and suggestions.',
  'Agent|Viewed|Lint':
    'An agent or a script checked how a tab is drawn: overlaps, crossings, hidden arrows.',
  'Agent|Opened|Toast':
    "Somebody pressed Show on the toast an agent's change raised, to see what it touched.",
  'Mcp|Used|AddTab': 'An AI tool connected over MCP added a new tab to a document.',
  'Mcp|Used|CreateDocument': 'An AI tool connected over MCP created a new document.',
  'Mcp|Used|FindDocuments':
    "An AI tool connected over MCP searched for one of the user's documents.",
  'Mcp|Used|ReadDocument': "An AI tool connected over MCP read a document's contents.",
  'Mcp|Used|RenameDocument': 'An AI tool connected over MCP renamed a document.',
  'Mcp|Used|ShareDocument': 'An AI tool connected over MCP generated a share link for a document.',
  'Mcp|Used|UpdateDocument': "An AI tool connected over MCP updated a tab's content in a document.",
  'Note|Added|': 'A note was added to an element (first non-empty save).',
  'Note|Changed|': "An existing note's text was edited.",
  'Note|Deleted|': 'A note was cleared from an element.',
  'Note|Opened|': 'Someone opened the note popover on an element.',
  'Page|View|/': 'Someone visited the marketing homepage.',
  'Page|View|/document':
    "Someone opened a document in the editor. Every document's page counts under this same path, with no document-specific detail recorded.",
  'Page|View|/explorer': 'Someone opened the Explorer, landing on its default section.',
  'Page|View|/explorer/home': "Someone opened the Explorer's Home, its landing section.",
  'Page|View|/explorer/activity':
    "Someone opened the Explorer's old Activity address, which now opens the Inbox. The Inbox was once called Activity; its visits count under /explorer/inbox.",
  'Page|View|/explorer/inbox': "Someone navigated to the Explorer's Inbox.",
  'Page|View|/explorer/shared': "Someone navigated to the Explorer's Shared with You section.",
  'Page|View|/explorer/timeline': "Someone navigated to the Explorer's Timeline.",
  'Page|View|/features/foundations':
    "Someone visited the marketing site's Foundations features page.",
  'Page|View|/features/simple': "Someone visited the marketing site's Simple features page.",
  'Page|View|/help/canvas/links': 'Someone opened the help centre\'s "Learn about links" article.',
  'Page|View|/new': 'Someone opened the New Document wizard.',
  'Page|View|/sign-in': 'Someone opened the sign-in page.',
  'Page|View|/telemetry': 'Someone opened the public telemetry dashboard.',
  'Participant|Created|':
    'Someone visited LiveDoc for the first time in this browser, and a new anonymous guest identity was created for them. Counted once per browser, ever.',
  'Participant|Returned|Anonymous':
    'A returning guest (not signed in) reopened the app on a later day, counted once per day.',
  'Participant|Returned|Authenticated':
    'A returning signed-in user reopened the app on a later day, counted once per day.',
  // Report a Bug (docs/specs/016-platform/bug-reports.md "Telemetry").
  'Feedback|Opened|Bug': 'Someone opened the Report a Bug form.',
  'Feedback|Completed|Bug':
    "Someone sent a bug report: filed on the team's private board, or kept to be filed shortly.",
  'Form|Created|Blank': 'Someone started a form from Start Planning: a blank one.',
  'Form|Created|BugReport': 'Someone started a form from the Bug Report starter.',
  'Form|Created|Feedback': 'Someone started a form from the Feedback starter.',
  'Form|Created|FeatureRequest': 'Someone started a form from the Feature Request starter.',
  'Form|Created|Rsvp': 'Someone started a form from the Event RSVP starter.',
  'Form|Created|JobApplication': 'Someone started a form from the Job Application starter.',
  'Form|Created|Contact': 'Someone started a form from the Contact starter.',
  'Form|Added|ShortAnswer': 'Someone added a Short Answer question to a form.',
  'Form|Added|Paragraph': 'Someone added a Paragraph question to a form.',
  'Form|Added|Number': 'Someone added a Number question to a form.',
  'Form|Added|Email': 'Someone added an Email question to a form.',
  'Form|Added|Link': 'Someone added a Link question to a form.',
  'Form|Added|Date': 'Someone added a Date question to a form.',
  'Form|Added|SingleChoice': 'Someone added a Single Choice question to a form.',
  'Form|Added|MultipleChoice': 'Someone added a Multiple Choice question to a form.',
  'Form|Added|Rating': 'Someone added a Rating question to a form.',
  'Form|Added|Checkbox': 'Someone added a Checkbox question to a form.',
  'Form|Linked|ConnectNewBoard':
    'Someone connected a form that sent its responses nowhere to a new board, from the box above its title.',
  'Form|Linked|ConnectNewSheet':
    'Someone connected a form that sent its responses nowhere to a new sheet, from the box above its title.',
  'Form|Linked|ConnectNewSpreadsheet':
    'Someone connected a form that sent its responses nowhere to a new spreadsheet, from the box above its title.',
  'Form|Linked|ChooseSpreadsheet':
    "Someone sent a form's responses to a sheet of a spreadsheet they picked, in Responses Go To.",
  'Form|Linked|NewSpreadsheet':
    "Someone sent a form's responses to a new spreadsheet made for them, in Responses Go To.",
  'Form|Linked|ConnectChoose':
    "Someone opened Responses Go To from the box above a form's title, to choose an existing board or sheet.",
  'Form|Shared|Link':
    'Someone published a form, making the public link anyone can fill it in from.',
  'Form|Toggled|Open': 'Someone switched Accepting Responses on for a published form.',
  'Form|Toggled|Closed':
    'Someone switched Accepting Responses off: the link stays, showing the closed message.',
  'Form|Opened|NotTakingSuspended':
    "Someone pressed a form's Not Taking Responses warning: its link was suspended after reports.",
  'Form|Opened|NotTakingPaused':
    "Someone pressed a form's Not Taking Responses warning: its responses had nowhere to go.",
  'Form|Opened|NotTakingSwitchedOff':
    "Someone pressed a form's Not Taking Responses warning: Accepting Responses was off.",
  'Form|Opened|NotTakingClosesAt':
    "Someone pressed a form's Not Taking Responses warning: its Close On time had passed.",
  'Form|Opened|NotTakingLimit':
    "Someone pressed a form's Not Taking Responses warning: it had reached its Response Limit.",
  'Form|Opened|NotTakingFull':
    "Someone pressed a form's Not Taking Responses warning: its document held as many cards as it can.",
  'Form|Moved|SyncedToShare':
    'Someone synced a document in This Browser from Share Form, so its form could be published.',
  'Form|Sent|Response':
    'Someone filled in a form through its link, and the response became a card on its board.',
  'Form|Sent|Dropped':
    "A response that filled a form's hidden field was dropped: a bot, answered as if it were kept.",
  'Form|Reported|Spam': 'Someone reported a form as spam.',
  'Form|Reported|Phishing': 'Someone reported a form as phishing or asking for passwords.',
  'Form|Reported|Offensive': 'Someone reported a form as offensive.',
  'Form|Reported|Other': 'Someone reported a form for another reason.',
  'Spreadsheet|Created|Blank': 'Someone made a blank spreadsheet.',
  'Spreadsheet|Created|Import': 'Someone made a spreadsheet by opening a file in LiveDoc.',
  'Spreadsheet|Opened|VersionHistory':
    'An editor opened a spreadsheet’s version history (File > Version History > See Version History, or its keys).',
  'Spreadsheet|Opened|EditHistory': 'An editor opened a cell’s edit history from its menu.',
  'Spreadsheet|Changed|VersionNamed':
    'An editor named a version of a spreadsheet, in its version history or from File > Version History > Name Current Version.',
  'Spreadsheet|Changed|VersionRestored':
    'An editor restored a spreadsheet to one of its versions from the version history, or undid or redid a restore.',
  'Spreadsheet|Changed|Theme': 'An editor picked or customised a spreadsheet’s theme.',
  'Spreadsheet|Changed|NotificationRulesNeverNever':
    'Someone set a spreadsheet to email them of its changes never and of its form responses never, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesNeverRightAway':
    'Someone set a spreadsheet to email them of its changes never and of its form responses right away, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesNeverDaily':
    'Someone set a spreadsheet to email them of its changes never and of its form responses in a daily digest, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesRightAwayNever':
    'Someone set a spreadsheet to email them of its changes right away and of its form responses never, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesRightAwayRightAway':
    'Someone set a spreadsheet to email them of its changes right away and of its form responses right away, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesRightAwayDaily':
    'Someone set a spreadsheet to email them of its changes right away and of its form responses in a daily digest, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesDailyNever':
    'Someone set a spreadsheet to email them of its changes in a daily digest and of its form responses never, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesDailyRightAway':
    'Someone set a spreadsheet to email them of its changes in a daily digest and of its form responses right away, in its Notification Rules.',
  'Spreadsheet|Changed|NotificationRulesDailyDaily':
    'Someone set a spreadsheet to email them of its changes in a daily digest and of its form responses in a daily digest, in its Notification Rules.',
  'Spreadsheet|Changed|Settings':
    'An editor saved a spreadsheet’s settings: locale, time zone, cards’ document or calculation.',
  'Spreadsheet|Added|FilterView':
    'An editor made a filter view of a spreadsheet, saved for everyone.',
  'Spreadsheet|Added|TemporaryFilterView':
    'A participant or viewer made a temporary filter view of a spreadsheet, their own alone.',
  'Spreadsheet|Added|GroupByView':
    'An editor made a group by view of a spreadsheet table, saved for everyone.',
  'Spreadsheet|Added|TemporaryGroupByView':
    'A participant or viewer made a temporary group by view of a spreadsheet table, their own alone.',
  'Spreadsheet|Changed|GroupAggregation':
    'Someone chose how a column totals each group of a group by view of a spreadsheet.',
  'Spreadsheet|Changed|GroupAggregationsHidden':
    'Someone hid or showed the group totals of a group by view of a spreadsheet.',
  'Spreadsheet|Toggled|GroupByViewGroup':
    'Someone collapsed or expanded a group in a group by view of a spreadsheet, for themselves alone.',
  'Spreadsheet|Converted|Xlsx': 'An editor converted a spreadsheet to an Excel file.',
  'Spreadsheet|Converted|Ods':
    'An editor converted a spreadsheet to an ODF file (the open standard).',
  'Spreadsheet|Exported|Ods':
    'Someone downloaded a spreadsheet as an ODF file (the open standard).',
  'Spreadsheet|Exported|Fods':
    'Someone downloaded a spreadsheet as a flat ODF file, all in one XML.',
  'Spreadsheet|Exported|Xlsx': 'Someone downloaded a spreadsheet as an Excel file.',
  'Spreadsheet|Exported|PdfCopy':
    'Someone kept a PDF copy of a spreadsheet in LiveDoc, as a PDF document beside it.',
  'Spreadsheet|Imported|Ods':
    'Someone opened an ODF file (the open standard) as a new spreadsheet.',
  'Spreadsheet|Imported|Fods':
    'Someone opened a flat ODF file, all in one XML, as a new spreadsheet.',
  'Spreadsheet|Imported|Xlsx': 'Someone opened an Excel file as a new spreadsheet.',
  'Spreadsheet|Unlocked|RangeAccess':
    'An editor connected the spreadsheets a spreadsheet’s IMPORTRANGE formulas read, for good.',
  'Spreadsheet|Changed|NamedFunction':
    'An editor made, changed or removed a named function in a spreadsheet’s Data › Named Functions panel.',
  'Spreadsheet|Changed|Replace':
    'Someone replaced every match of a search in a spreadsheet with Edit › Find and Replace’s Replace All.',
  'Spreadsheet|Changed|Cleanup':
    'An editor removed duplicate rows, trimmed whitespace or applied a clean-up suggestion in a spreadsheet.',
  'Spreadsheet|Changed|Randomise':
    'An editor shuffled the rows of a range with Data › Randomise Range.',
  'Spreadsheet|Changed|Split':
    'An editor split a column’s text into the columns beside it with Data › Split Text to Columns.',
  'Spreadsheet|Unlocked|ImportAccess':
    'An editor allowed a spreadsheet’s IMPORTDATA, IMPORTFEED, IMPORTHTML and IMPORTXML formulas to fetch from the web.',
  'Pdf|Imported|Explorer':
    'Someone dropped a PDF on the Explorer, which made it a new PDF document where it was dropped.',
  'Explorer|Imported|Pane':
    'Someone dropped files from their computer on the Explorer, landing in the folder in view or Documents.',
  'Explorer|Imported|Folder':
    'Someone dropped files from their computer on a folder in the Explorer, landing in that folder.',
  'Explorer|Imported|Paste':
    'Someone pasted files copied on their computer on the Explorer, landing in the folder in view or Documents.',
  'Explorer|Selected|Selection.Drop':
    'A drop of files on the Explorer made two or more documents, which became its selection together.',
  'Explorer|Selected|Selection.Pointer':
    'Someone selected two or more documents in the Explorer with the pointer: check boxes, Ctrl-click or Shift-click.',
  'Explorer|Selected|Selection.Keyboard':
    'Someone selected two or more documents in the Explorer from the keyboard: Space, Shift+arrows or Ctrl+A.',
  'Pdf|Imported|NewDocument':
    'Someone chose Open a PDF file in New Document, which opened the chosen PDF as a new PDF document.',
  'Pdf|Imported|Open':
    'Someone opened a PDF from the computer with File > Open in a PDF document or a spreadsheet, as a new PDF document.',
  'Pdf|Imported|PagesDrop':
    'Someone dropped a PDF on the pages of a PDF document and opened it as a new PDF document.',
  'Pdf|Imported|Drop':
    'Someone dropped a PDF from their computer on a canvas, which added it to the document as a PDF tab.',
  'Pdf|Imported|Paste':
    'Someone pasted a PDF on a canvas, which added it to the document as a PDF tab.',
  'Pdf|Imported|Tab':
    'Someone chose a PDF from their computer in the + menu, which added it to the document as a PDF tab.',
  'Pdf|Imported|Comments':
    'Someone imported an XFDF or FDF comments file onto a PDF document, its comments becoming marks and threads.',
  'Pdf|Imported|FieldData':
    'Someone imported an XFDF or FDF field data file onto a PDF document, filling the fields it names.',
  'Pdf|Exported|FieldData':
    'Someone exported a PDF document’s field values as an XFDF or FDF file.',
  'Pdf|Imported|EmbeddedFile':
    'Someone opened a PDF carried inside a PDF document as a new PDF document of its own.',
  'Pdf|Exported|EmbeddedFile':
    'Someone saved a file carried inside a PDF document to their computer.',
  'Pdf|Added|Mark.Highlight': 'Someone highlighted text on a PDF page.',
  'Pdf|Added|Mark.Underline': 'Someone underlined text on a PDF page.',
  'Pdf|Added|Mark.Strikethrough': 'Someone struck through text on a PDF page.',
  'Pdf|Added|Mark.SquigglyUnderline': 'Someone gave text on a PDF page a squiggly underline.',
  'Pdf|Added|Mark.Drawing': 'Someone drew on a PDF page with the Drawing tool.',
  'Pdf|Added|Mark.Line': 'Someone drew a line on a PDF page.',
  'Pdf|Added|Mark.Arrow': 'Someone drew an arrow on a PDF page.',
  'Pdf|Added|Mark.Rectangle': 'Someone drew a rectangle on a PDF page.',
  'Pdf|Added|Mark.Ellipse': 'Someone drew an ellipse on a PDF page.',
  'Pdf|Added|Mark.AreaHighlight':
    'Someone highlighted an area of a PDF page where there is no text, as on a scan.',
  'Pdf|Added|Mark.Polygon': 'Someone drew a polygon on a PDF page.',
  'Pdf|Added|Mark.Cloud': 'Someone drew a cloud on a PDF page.',
  'Pdf|Added|Mark.ConnectedLines': 'Someone drew connected lines on a PDF page.',
  'Pdf|Added|Mark.Text': 'Someone typed words straight onto a PDF page.',
  'Pdf|Added|Mark.Callout':
    'Someone added a callout to a PDF page: words with a line pointing at what they mean.',
  'Pdf|Added|Stamp.Standard':
    'Someone placed a standard stamp, such as Approved or Draft, on a PDF page.',
  'Pdf|Added|Stamp.Custom':
    'Someone placed one of their own custom stamps, a picture they made a stamp, on a PDF page.',
  'Pdf|Added|Signature.Drawn':
    'Someone placed a signature they had just drawn with a pointer or finger on a PDF page.',
  'Pdf|Added|Signature.Typed':
    'Someone placed a signature they had just typed in a script face on a PDF page.',
  'Pdf|Added|Signature.Uploaded':
    'Someone placed a signature from a picture they had just uploaded on a PDF page.',
  'Pdf|Added|Signature.Kept':
    'Someone placed one of their kept signatures or initials on a PDF page.',
  'UI|Opened|PdfDocumentSignatureDialog':
    'Someone opened Add signature or Add initials on a PDF document, to make a drawn signature.',
  'UI|Opened|PdfDocumentManageSignaturesDialog':
    'Someone opened Manage signatures on a PDF document, to remove a kept signature or initials.',
  'Pdf|Added|CertificateSignature.BB':
    'Someone signed a PDF with their own certificate, the time from their computer, and the signed file became the stored file.',
  'Pdf|Added|CertificateSignature.BT':
    'Someone signed a PDF with their own certificate and a time stamp from the host’s authority, and the signed file became the stored file.',
  'Pdf|Added|CertificateSignature.BLT':
    'Someone signed a PDF with their own certificate, a time stamp and the verification information its issuers publish, and the signed file became the stored file.',
  'Pdf|Selected|InvalidateSignatures.Edit':
    'Someone chose Edit anyway before a change that rewrites a signed PDF, knowing it invalidates its signatures.',
  'Pdf|Selected|InvalidateSignatures.Cancel':
    'Someone cancelled a change that would have rewritten a signed PDF and invalidated its signatures.',
  'Pdf|Added|Certification.NoChanges':
    'Someone certified a PDF as they signed it, allowing no changes afterwards.',
  'Pdf|Added|Certification.FillAndSign':
    'Someone certified a PDF as they signed it, allowing filling in fields and signing afterwards.',
  'Pdf|Added|Certification.FillSignAndMark':
    'Someone certified a PDF as they signed it, allowing filling in fields, signing and marks afterwards.',
  'Pdf|Added|VerificationInformation':
    'Someone added a signature’s verification information (its issuer’s revocation data) to a signed PDF, and the file became the stored file.',
  'Pdf|Added|TimeStamp':
    'Someone time-stamped a PDF with the host’s time stamp authority, no signer, and the time-stamped file became the stored file.',
  'UI|Opened|PdfDocumentTimeStampDialog':
    'Someone opened Add a time stamp on a PDF document, to time-stamp it with the host’s authority.',
  'UI|Opened|PdfDocumentCertificateSignatureDialog':
    'Someone opened Sign with a certificate on a PDF document, to sign it with their own certificate file.',
  'Pdf|Selected|Tool.Sign': 'Someone took the Sign tool in hand on a PDF document.',
  'Pdf|Created|CustomStamp':
    'Someone made a custom stamp of their own from a picture or a page of a PDF.',
  'Pdf|Created|Split':
    'Someone split a PDF document into several new PDF documents, by pages or by bookmarks.',
  'Pdf|Created|Extract':
    'Someone extracted pages of a PDF document as new PDF documents, as one or one a page.',
  'Pdf|Created|Combine':
    'Someone combined a PDF document with other PDF files into one new PDF document, bookmarked by file.',
  'Pdf|Changed|Text.Typed': 'Someone typed in a text box of a PDF page’s own text, in Editing.',
  'Pdf|Changed|Text.Formatted':
    'Someone changed the format of a text box of a PDF page’s own text (size, colour, a line, a script or alignment), in Editing.',
  'Pdf|Changed|Text.Moved': 'Someone moved a text box of a PDF page’s own text, in Editing.',
  'Pdf|Changed|Text.Resized':
    'Someone made a text box of a PDF page’s own text wider or narrower, its lines broken again, in Editing.',
  'Pdf|Changed|Text.Rotated': 'Someone turned a text box of a PDF page’s own text, in Editing.',
  'Pdf|Changed|Pages.Moved':
    'Someone moved pages of a PDF document to another place in it, in Editing.',
  'Pdf|Changed|Pages.Rotated':
    'Someone turned pages of a PDF document in the file, for everyone, in Editing.',
  'Pdf|Changed|Pages.Duplicated':
    'Someone duplicated pages of a PDF document, by Pages > Duplicate, a drag with Option held, or copy and paste, in Editing.',
  'Pdf|Changed|Pages.Labelled':
    'Someone set the labels of a range of pages of a PDF document, by Pages > Page labels, in Editing.',
  'Pdf|Changed|Pages.Reversed':
    'Someone put the pages of a PDF document in reverse order, in Editing.',
  'Pdf|Changed|Pages.Cropped':
    'Someone cropped pages of a PDF document by margins, hiding what lies outside, in Editing.',
  'Pdf|Changed|Pages.WhiteMarginsRemoved':
    'Someone cropped pages of a PDF document to what is drawn on them, by Remove white margins, in Editing.',
  'Pdf|Changed|Pages.Scaled':
    'Someone resized pages of a PDF document and scaled what is on them to fit, with Resize pages.',
  'Pdf|Changed|Pages.Resized':
    'Someone gave pages of a PDF document another size, the content kept at its size and centred, in Editing.',
  'Pdf|Changed|Pages.Replaced':
    'Someone replaced the content of pages of a PDF document by pages of a PDF or a picture, in Editing.',
  'Pdf|Changed|Pages.CropReset':
    'Someone gave pages of a PDF document their own crop box back, by Reset in Crop pages, in Editing.',
  'Pdf|Changed|Pages.BoxSet':
    'Someone set the trim, bleed or art box of pages of a PDF document, under Advanced in Crop pages, in Editing.',
  'Pdf|Added|Pages.Blank': 'Someone inserted a blank page into a PDF document, in Editing.',
  'Pdf|Added|Pages.Pdf':
    'Someone inserted pages of a PDF file into a PDF document, by Insert from a PDF, in Editing.',
  'Pdf|Added|Pages.LiveDoc':
    'Someone inserted pages of another LiveDoc document, written as PDF, into a PDF document, in Editing.',
  'Pdf|Added|Pages.Clipboard':
    'Someone inserted a copied picture or copied text as pages of a PDF document, by Insert from the clipboard, in Editing.',
  'Pdf|Changed|Text.Split':
    'Someone split a text box of a PDF page’s own text in two at the caret, in Editing.',
  'Pdf|Changed|Text.Joined':
    'Someone joined two or more text boxes of a PDF page’s own text into one, in Editing.',
  'Pdf|Changed|Text.Listed':
    'Someone made paragraphs of a PDF text box bulleted, numbered or plain with Format > List, in Editing.',
  'Pdf|Added|TextBox': 'Someone added a text box to a PDF page and typed in it, in Editing.',
  'Pdf|Deleted|TextBox': 'Someone deleted a text box of a PDF page’s own text, in Editing.',
  'Pdf|Changed|Object.Moved': 'Someone moved a picture or a shape of a PDF page, in Editing.',
  'Pdf|Changed|Object.Resized': 'Someone resized a picture or a shape of a PDF page, in Editing.',
  'Pdf|Changed|Object.Rotated': 'Someone turned a picture or a shape of a PDF page, in Editing.',
  'Pdf|Changed|Object.Flipped': 'Someone flipped a picture or a shape of a PDF page, in Editing.',
  'Pdf|Changed|Object.Restyled':
    'Someone changed the colours, line or opacity of a shape of a PDF page, in Editing.',
  'Pdf|Changed|Object.Arranged':
    'Someone brought a picture or a shape of a PDF page forward or sent it back, in Editing.',
  'Pdf|Changed|Object.Aligned':
    'Someone aligned pictures or shapes of a PDF page with Format > Align objects, in Editing.',
  'Pdf|Changed|Object.Distributed':
    'Someone spaced three or more pictures or shapes of a PDF page evenly with Format > Distribute, in Editing.',
  'Pdf|Changed|Object.Centred':
    'Someone centred pictures or shapes on a PDF page with Format > Centre on page.',
  'Pdf|Changed|Field.Aligned':
    'Someone aligned fields built on a PDF page with Format > Align objects or the align keys, in Editing.',
  'Pdf|Changed|Field.Distributed':
    'Someone spaced fields built on a PDF page evenly with Format > Distribute, in Editing.',
  'Pdf|Changed|Field.Matched':
    'Someone gave fields built on a PDF page the key field’s size with Format > Match size, in Editing.',
  'Pdf|Changed|Field.Centred':
    'Someone centred fields built on a PDF page with Format > Centre on page or ⇧H and ⇧V, in Editing.',
  'Pdf|Changed|Object.Matched':
    'Someone sized pictures or shapes of a PDF page alike with Format > Match size, in Editing.',
  'Pdf|Changed|Object.Cropped': 'Someone cropped a picture of a PDF page, in Editing.',
  'Pdf|Deleted|Pages': 'Someone deleted pages of a PDF document, in Editing.',
  'Pdf|Deleted|Picture': 'Someone deleted a picture from a PDF page, in Editing.',
  'Pdf|Deleted|Shape': 'Someone deleted a shape from a PDF page, in Editing.',
  'Pdf|Added|Picture': 'Someone added a picture to a PDF page with Insert > Picture, in Editing.',
  'Pdf|Added|Shape':
    'Someone drew a line, rectangle, ellipse or polygon into a PDF page, in Editing.',
  'Pdf|Added|PictureDropped': 'Someone dropped a picture file on a PDF page, in Editing.',
  'Pdf|Added|PicturePasted': 'Someone pasted a picture onto a PDF page, in Editing.',
  'Pdf|Added|ObjectsPasted':
    'Someone pasted copied pictures and shapes onto a PDF page, in Editing.',
  'Pdf|Copied|Objects': 'Someone copied, or cut, pictures and shapes of a PDF page, in Editing.',
  'Pdf|Duplicated|Objects': 'Someone duplicated pictures and shapes of a PDF page, in Editing.',
  'Pdf|Added|MarksPasted': 'Someone pasted copied marks onto a PDF page.',
  'Pdf|Copied|Marks': 'Someone copied, or cut, marks of a PDF page.',
  'Pdf|Duplicated|Marks': 'Someone duplicated marks of a PDF page.',
  'Pdf|Added|TextBoxesPasted': 'Someone pasted copied text boxes onto a PDF page, in Editing.',
  'Pdf|Copied|TextBoxes': 'Someone copied, or cut, a text box of a PDF page, in Editing.',
  'Pdf|Added|FieldsPasted': 'Someone pasted copied fields onto a PDF page, in Editing.',
  'Pdf|Copied|Fields': 'Someone copied, or cut, fields built on a PDF page, in Editing.',
  'Pdf|Duplicated|TextBoxes': 'Someone duplicated a text box of a PDF page, in Editing.',
  'Pdf|Duplicated|FieldGrid':
    'Someone made a grid of copies of fields built on a PDF page with Format > Create multiple copies, in Editing.',
  'Pdf|Duplicated|FieldsAcrossPages':
    'Someone copied fields built on a PDF page onto other pages with Format > Duplicate across pages, in Editing.',
  'Pdf|Reordered|TabOrder':
    'Someone set a PDF page’s tab order by rows, columns or structure while building fields, in Editing.',
  'Pdf|Used|DetectFields':
    'Someone ran Detect fields on a PDF while building fields, in Editing: its blanks proposed as fields.',
  'Pdf|Reordered|CalculationOrder':
    'Someone moved a field up or down a PDF form’s calculation order while building fields, in Editing.',
  'Pdf|Duplicated|Fields':
    'Someone duplicated fields built on a PDF page with Edit > Duplicate, in Editing.',
  'Pdf|Added|Link.Page': 'Someone added a link to another page of a PDF, in Editing.',
  'Pdf|Added|Link.Place': 'Someone added a link to a named place of a PDF, in Editing.',
  'Pdf|Changed|Link.Place':
    'Someone changed a link of a PDF page to go to a named place, in Editing.',
  'Pdf|Added|AddressLinks':
    'Someone linked the addresses written on a PDF’s pages with Create links from addresses, in Editing.',
  'Pdf|Added|Place': 'Someone added a named place to a PDF with Add place, in Editing.',
  'Pdf|Changed|Place.Renamed': 'Someone renamed a named place of a PDF, in Editing.',
  'Pdf|Deleted|Place': 'Someone deleted a named place of a PDF, in Editing.',
  'Pdf|Added|Link.Address':
    'Someone added a link to a web or email address on a PDF page, in Editing.',
  'Pdf|Added|Link.Document':
    'Someone added a link to another LiveDoc document on a PDF page, in Editing.',
  'Pdf|Changed|Link.Page':
    'Someone changed a link of a PDF page to go to another page, in Editing.',
  'Pdf|Changed|Link.Address':
    'Someone changed a link of a PDF page to go to a web or email address, in Editing.',
  'Pdf|Changed|Link.Document':
    'Someone changed a link of a PDF page to go to another LiveDoc document, in Editing.',
  'Pdf|Changed|Link.Moved': 'Someone moved a link of a PDF page with the Link tool, in Editing.',
  'Pdf|Changed|Link.Resized':
    'Someone resized a link of a PDF page with the Link tool, in Editing.',
  'Pdf|Changed|Link.Restyled':
    'Someone made a link of a PDF page visible or invisible, or changed its line, in Link properties.',
  'Pdf|Changed|Link.Locked': 'Someone locked a link of a PDF page, in Editing.',
  'Pdf|Changed|Link.Unlocked': 'Someone unlocked a link of a PDF page, in Editing.',
  'Pdf|Deleted|Link': 'Someone removed a link from a PDF page, in Editing.',
  'Pdf|Deleted|AllLinks':
    'Someone removed every link of a PDF with Edit > Remove all links, in Editing.',
  'Pdf|Changed|Object.Replaced':
    'Someone put another picture in the place of a picture of a PDF page, in Editing.',
  'Pdf|Changed|AltText': 'Someone described a picture of a PDF page with its alt text, in Editing.',
  'Pdf|Exported|Picture': 'Someone saved a picture of a PDF page, as the file holds it.',
  'Pdf|Changed|Text.Replaced':
    'Someone set a PDF text box drawn in a Type 3 font (letters as pictures) in a font of LiveDoc’s, to edit it.',
  'Pdf|Changed|Text.ReplacedOne':
    'Someone replaced one match of Find and replace in a PDF page’s text, in Editing.',
  'Pdf|Changed|ReplaceAll':
    'Someone replaced every match of Find and replace across a PDF’s pages at once, in Editing.',
  'Pdf|Changed|FontSubstituted':
    'Someone typed a character a PDF text box’s own font has no glyph for, and it was set in a font of LiveDoc’s.',
  'Pdf|Changed|Field.Text': 'Someone filled a text field of a PDF.',
  'Pdf|Changed|Field.MultiLine': 'Someone filled a multi-line text field of a PDF.',
  'Pdf|Changed|Field.Comb': 'Someone filled a comb field, one character a box of a PDF.',
  'Pdf|Changed|Field.TickBox': 'Someone filled a tick box of a PDF.',
  'Pdf|Changed|Field.Radio': 'Someone filled a radio group of a PDF.',
  'Pdf|Changed|Field.Dropdown': 'Someone filled a dropdown of a PDF.',
  'Pdf|Changed|Field.List': 'Someone filled a list of a PDF.',
  'Pdf|Changed|Field.Picture': 'Someone chose a picture for a picture field of a PDF.',
  'Pdf|Cleared|Fields':
    'Someone used Clear all fields in a PDF: every field they may fill emptied, as one step.',
  'Pdf|Changed|StampIdentity.Title':
    'Someone kept the title their dynamic stamps show, in Manage stamps.',
  'Pdf|Changed|StampIdentity.Organisation':
    'Someone kept the organisation their dynamic stamps show, in Manage stamps.',
  'Pdf|Changed|StampIdentity.Unit':
    'Someone kept the unit of their stamp identity, in Manage stamps.',
  'Pdf|Changed|StampIdentity.Email':
    'Someone kept the email of their stamp identity, in Manage stamps.',
  'Pdf|Changed|CustomStamp.Renamed':
    'Someone renamed one of their own custom stamps in Manage stamps.',
  'Pdf|Changed|CustomStamp.Moved':
    'Someone moved one of their own custom stamps to another category in Manage stamps.',
  'Pdf|Changed|CustomStamp.CategoryRenamed':
    'Someone renamed a category of their own custom stamps in Manage stamps.',
  'Pdf|Deleted|CustomStamp.Stamp':
    'Someone deleted one of their own custom stamps in Manage stamps.',
  'Pdf|Deleted|CustomStamp.Category':
    'Someone deleted a category of their own custom stamps, with every stamp in it, in Manage stamps.',
  'UI|Opened|PdfDocumentRedactionCodesDialog':
    "Someone opened Redaction codes from a redaction mark's Properties on a PDF document.",
  'UI|Opened|PdfDocumentManageStampsDialog':
    'Someone opened Manage stamps on a PDF document, to rename, move or delete their own stamps.',
  'UI|Opened|PdfDocumentCustomStampDialog':
    'Someone opened Create custom stamp on a PDF document, to make a stamp of their own.',
  'Pdf|Added|Stamp.Dynamic':
    'Someone placed a dynamic stamp on a PDF page: its name with who placed it and when.',
  'Pdf|Changed|ToolColour':
    'Someone chose a colour, or reset it, for the mark tool in hand on a PDF document.',
  'Pdf|Changed|ToolLine':
    'Someone chose a line width, line style, fill or line end for the mark tool in hand on a PDF document.',
  'Pdf|Changed|ToolLook':
    'Someone chose an opacity, a font or a size for the mark tool in hand on a PDF document.',
  'Pdf|Changed|LookDefault.Highlight':
    "Someone made a mark's look the Highlight tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Underline':
    "Someone made a mark's look the Underline tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Strikethrough':
    "Someone made a mark's look the Strikethrough tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.SquigglyUnderline':
    "Someone made a mark's look the Squiggly underline tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Drawing':
    "Someone made a mark's look the Drawing tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Line':
    "Someone made a mark's look the Line tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Arrow':
    "Someone made a mark's look the Arrow tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Rectangle':
    "Someone made a mark's look the Rectangle tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Ellipse':
    "Someone made a mark's look the Ellipse tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Polygon':
    "Someone made a mark's look the Polygon tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Cloud':
    "Someone made a mark's look the Cloud tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.ConnectedLines':
    "Someone made a mark's look the Connected lines tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Text':
    "Someone made a mark's look the Text tool's own from its Properties on a PDF document.",
  'Pdf|Changed|LookDefault.Callout':
    "Someone made a mark's look the Callout tool's own from its Properties on a PDF document.",
  'Pdf|Changed|Mark.Turned': 'Someone turned stamps on a PDF page a quarter with Format > Rotate.',
  'Pdf|Changed|RedactionMark.Codes':
    "Someone made redaction codes a redaction mark's overlay words in its Properties on a PDF document.",
  'Pdf|Changed|Mark.Subject': "Someone changed a mark's subject in its Properties on a PDF page.",
  'Pdf|Changed|Mark.Resized':
    'Someone resized a mark on a PDF page, by a handle or with ⌥ and the arrow keys.',
  'Pdf|Changed|Mark.Restyled':
    'Someone gave marks on a PDF page a new colour, opacity, line width, line style, fill or line end.',
  'Pdf|Changed|Mark.Moved':
    'Someone moved marks on a PDF page, by dragging them or with the arrow keys.',
  'Pdf|Changed|Mark.Grouped':
    'Someone grouped marks on a PDF page, so they move and are answered as one.',
  'Pdf|Changed|Mark.Ungrouped': 'Someone ungrouped marks on a PDF page.',
  'Pdf|Changed|Mark.Arranged':
    'Someone brought marks forward or sent them back among the marks of a PDF page.',
  'Pdf|Changed|Mark.Locked':
    'Someone locked marks on a PDF page, so they are not moved, changed or deleted.',
  'Pdf|Changed|Mark.Unlocked': 'Someone unlocked marks on a PDF page.',
  'Pdf|Changed|Mark.Erased': 'Someone rubbed out strokes of drawings on a PDF page with Erase.',
  'Pdf|Deleted|Mark.Highlight': 'Someone deleted a highlight from a PDF page.',
  'Pdf|Deleted|Mark.Underline': 'Someone deleted an underline from a PDF page.',
  'Pdf|Deleted|Mark.Strikethrough': 'Someone deleted a strikethrough from a PDF page.',
  'Pdf|Deleted|Mark.SquigglyUnderline': 'Someone deleted a squiggly underline from a PDF page.',
  'Pdf|Deleted|Mark.Drawing': 'Someone deleted a drawing from a PDF page.',
  'Pdf|Deleted|Mark.Line': 'Someone deleted a line from a PDF page.',
  'Pdf|Deleted|Mark.Arrow': 'Someone deleted an arrow from a PDF page.',
  'Pdf|Deleted|Mark.Rectangle': 'Someone deleted a rectangle from a PDF page.',
  'Pdf|Deleted|Mark.Ellipse': 'Someone deleted an ellipse from a PDF page.',
  'Pdf|Deleted|Mark.AreaHighlight': 'Someone deleted an area highlight from a PDF page.',
  'Pdf|Deleted|Mark.Polygon': 'Someone deleted a polygon from a PDF page.',
  'Pdf|Deleted|Mark.Cloud': 'Someone deleted a cloud from a PDF page.',
  'Pdf|Deleted|Mark.ConnectedLines': 'Someone deleted connected lines from a PDF page.',
  'Pdf|Deleted|Mark.Text': 'Someone deleted words typed onto the page from a PDF page.',
  'Pdf|Deleted|Mark.Callout': 'Someone deleted a callout from a PDF page.',
  'Pdf|Deleted|Mark.Stamp': 'Someone deleted a stamp from a PDF page.',
  'Pdf|Added|Mark.Insert':
    'Someone marked a place in a PDF page’s text where words should be inserted.',
  'Pdf|Added|Mark.Replace':
    'Someone struck through text on a PDF page and proposed words to replace it.',
  'Pdf|Deleted|Mark.Insert': 'Someone deleted an Insert text mark from a PDF page.',
  'Pdf|Added|Mark.PinnedFile': 'Someone pinned a file to a place on a PDF page.',
  'Pdf|Deleted|Mark.PinnedFile': 'Someone deleted a Pinned file from a PDF page.',
  'Pdf|Selected|Tool.PinnedFile': 'Someone took the Pinned file tool in hand on a PDF document.',
  'Pdf|Added|RedactionMark.Text': 'Someone marked text on a PDF page for redaction.',
  'Pdf|Added|RedactionMark.Area': 'Someone marked an area of a PDF page for redaction.',
  'Pdf|Added|RedactionMark.Page': 'Someone marked whole PDF pages for redaction with Mark pages.',
  'Pdf|Added|RedactionMark.Found':
    'Someone marked results of Find text to redact (words, a list or patterns) for redaction.',
  'Pdf|Deleted|Mark.Redaction': 'Someone deleted a redaction mark from a PDF page.',
  'Pdf|Selected|Tool.Redact': 'Someone took the Mark for redaction tool in hand on a PDF document.',
  'Pdf|Exported|PinnedFile': 'Someone saved the file a Pinned file holds from a PDF document.',
  'Pdf|Selected|Tool.Insert': 'Someone took the Insert text tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Select': 'Someone took the Select tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Zoom':
    'Someone took the Zoom tool on a PDF document, to zoom to an area they drag.',
  'Pdf|Selected|Tool.Hand': 'Someone took the Hand on a PDF document, to drag its pages.',
  'Pdf|Selected|Tool.Snapshot':
    'Someone took the snapshot tool on a PDF document, to copy an area they drag as a picture.',
  'Pdf|Selected|Tool.Highlight': 'Someone took the Highlight tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Underline': 'Someone took the Underline tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Strikethrough':
    'Someone took the Strikethrough tool in hand on a PDF document.',
  'Pdf|Selected|Tool.SquigglyUnderline':
    'Someone took the Squiggly underline tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Drawing': 'Someone took the Drawing tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Line': 'Someone took the Line tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Arrow': 'Someone took the Arrow tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Rectangle': 'Someone took the Rectangle tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Ellipse': 'Someone took the Ellipse tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Polygon': 'Someone took the Polygon tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Cloud': 'Someone took the Cloud tool in hand on a PDF document.',
  'Pdf|Selected|Tool.ConnectedLines':
    'Someone took the Connected lines tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Erase': 'Someone took the Erase tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Text': 'Someone took the Text tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Callout': 'Someone took the Callout tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Stamp': 'Someone took the Stamp tool in hand on a PDF document.',
  'Pdf|Selected|Tool.Tick':
    'Someone took the Tick tool in hand on a PDF document, to fill in a form with no fields.',
  'Pdf|Selected|Tool.Cross':
    'Someone took the Cross tool in hand on a PDF document, to fill in a form with no fields.',
  'Pdf|Selected|Tool.Dot':
    'Someone took the Dot tool in hand on a PDF document, to fill in a form with no fields.',
  'Pdf|Selected|Tool.Circle':
    'Someone took the Circle tool in hand on a PDF document, to fill in a form with no fields.',
  'Pdf|Selected|Tool.FillLine':
    'Someone took the fill marks’ Line tool in hand on a PDF document, to fill in a form with no fields.',
  'Pdf|Selected|Tool.FillText':
    'Someone took the fill marks’ Text tool in hand on a PDF document, to fill in a form with no fields.',
  'Pdf|Added|FillMark.Text':
    'Someone typed words onto a PDF page where its lines and boxes set them, to fill in a form with no fields.',
  'Pdf|Added|FillMark.Tick':
    'Someone placed a tick on a PDF page with a press, to fill in a form with no fields.',
  'Pdf|Added|FillMark.Cross':
    'Someone placed a cross on a PDF page with a press, to fill in a form with no fields.',
  'Pdf|Added|FillMark.Dot':
    'Someone placed a dot on a PDF page with a press, to fill in a form with no fields.',
  'Pdf|Added|FillMark.Circle':
    'Someone placed a circle on a PDF page with a press, to fill in a form with no fields.',
  'Pdf|Added|FillMark.Line':
    'Someone placed a line on a PDF page with a press, to fill in a form with no fields.',
  'Pdf|Exported|Print':
    'Someone printed a PDF document: LiveDoc made the pages they chose and handed them to the browser to print.',
  'Pdf|Exported|Comments':
    'Someone exported the comments of a PDF document as an XFDF or FDF file, for another PDF reader.',
  'Pdf|Exported|CommentsSummary':
    'Someone downloaded the comments summary of a PDF document: its threads by page, as a PDF or as text.',
  'Pdf|Exported|CompareReport':
    'Someone downloaded a compare report: what differs between two PDFs, listed and drawn on their pages, as a PDF.',
  'Pdf|Exported|Pdf':
    'Someone downloaded a PDF document as a PDF, with every change made in LiveDoc written into the file.',
  'Pdf|Exported|WithoutComments':
    'Someone downloaded a PDF document without its comments: notes, replies and comment words taken out of a copy.',
  'Pdf|Exported|Pages':
    'Someone downloaded some pages of a PDF document as a new PDF, with File > Download > PDF, pages.',
  'Pdf|Exported|Pictures':
    'Someone downloaded pages of a PDF document as PNG or JPEG pictures, zipped when more than one.',
  'Pdf|Exported|Text':
    'Someone downloaded the text of a PDF document, page by page, as a plain text file.',
  'Pdf|Exported|TextDocument':
    'Someone opened a PDF document as a text document, a copy made through the text document import.',
  'Pdf|Added|Bookmark':
    'Someone added a bookmark to a PDF document with Add bookmark or Insert > Bookmark, in Editing.',
  'Pdf|Changed|Bookmark.Renamed': 'Someone renamed a bookmark of a PDF document, in Editing.',
  'Pdf|Changed|Bookmark.Retargeted':
    'Someone led a bookmark of a PDF document to the view with Set destination, in Editing.',
  'Pdf|Added|HeaderFooter':
    'Someone added a set of headers and footers to a PDF document with Insert > Header and footer, in Editing.',
  'Pdf|Changed|HeaderFooter':
    'Someone updated a set of headers and footers of a PDF document, in Editing.',
  'Pdf|Changed|HeaderFooter.PresetSaved':
    'Someone kept the header and footer dialog’s settings as a named preset, with Save as preset….',
  'Pdf|Selected|HeaderFooter.Preset':
    'Someone chose a kept header and footer preset, filling the header and footer dialog with it.',
  'Pdf|Removed|HeaderFooter':
    'Someone took a set of headers and footers out of a PDF document, in Editing.',
  'Pdf|Added|Watermark':
    'Someone added a watermark to a PDF document with Insert > Watermark, in Editing.',
  'Pdf|Changed|Watermark': 'Someone updated a watermark of a PDF document, in Editing.',
  'Pdf|Removed|Watermark': 'Someone took a watermark out of a PDF document, in Editing.',
  'Pdf|Added|Background':
    'Someone added a background to a PDF document with Insert > Background, in Editing.',
  'Pdf|Changed|Background': 'Someone updated the background of a PDF document, in Editing.',
  'Pdf|Removed|Background': 'Someone took the background out of a PDF document, in Editing.',
  'Pdf|Added|EmbeddedFile':
    'Someone embedded files in a PDF document with Add file…, Insert > Embedded file or a drop, in Editing.',
  'Pdf|Changed|EmbeddedFile':
    'Someone renamed or described an embedded file of a PDF document, in Editing.',
  'Pdf|Added|Field.Text': 'Someone built a text field on a PDF page, in Editing.',
  'Pdf|Added|Field.Date': 'Someone built a date field on a PDF page, in Editing.',
  'Pdf|Added|Field.TickBox': 'Someone built a tick box on a PDF page, in Editing.',
  'Pdf|Added|Field.Radio': 'Someone built a radio button on a PDF page, in Editing.',
  'Pdf|Added|Field.Dropdown': 'Someone built a dropdown on a PDF page, in Editing.',
  'Pdf|Added|Field.List': 'Someone built a list on a PDF page, in Editing.',
  'Pdf|Added|Field.Picture': 'Someone built a picture field on a PDF page, in Editing.',
  'Pdf|Added|Field.Button': 'Someone built a button on a PDF page, in Editing.',
  'Pdf|Added|Field.Signature': 'Someone built a signature field on a PDF page, in Editing.',
  'Pdf|Deleted|Field': 'Someone deleted a field built on a PDF page, in Editing.',
  'Pdf|Removed|FieldScript':
    "Someone removed a field's custom script, which LiveDoc doesn't run, from a PDF's field, in Editing.",
  'Pdf|Changed|FieldProperty.Look':
    'Someone changed the look of a field built on a PDF page (its border, line width, border style, fill, font, font size, text colour or rotation), in Editing.',
  'Pdf|Changed|FieldProperty.Format':
    'Someone changed the Format of a field built on a PDF page (a number, percentage, time, special or input mask format, or a date pattern), in Editing.',
  'Pdf|Changed|FieldProperty.Validate':
    'Someone changed the range a field built on a PDF page takes (at least, at most), in Editing.',
  'Pdf|Changed|FieldProperty.Calculate':
    'Someone changed the calculation of a field built on a PDF page (a sum, product, average, minimum, maximum or simple formula), in Editing.',
  'Pdf|Changed|FieldProperty.Options':
    'Someone changed an Option of a field built on a PDF page (such as its alignment, default value, multi-line, character limit, password or comb), in Editing.',
  'Pdf|Changed|Field.Moved':
    'Someone moved a field built on a PDF page, by dragging it or with the arrow keys, in Editing.',
  'Pdf|Changed|Field.Resized':
    'Someone resized a field built on a PDF page, by a handle or with ⌥ and the arrow keys, in Editing.',
  'Pdf|Changed|FieldProperty.General':
    'Someone changed a General property of a field built on a PDF page (its name, type, lock, tooltip, visibility, read-only or required), in Editing.',
  'Pdf|Removed|EmbeddedFile': 'Someone deleted an embedded file of a PDF document, in Editing.',
  'Pdf|Changed|BookmarksFromHeadings':
    'Someone made bookmarks of a PDF document from its headings with Insert > Bookmarks from headings, in Editing.',
  'Pdf|Changed|Bookmark.Look':
    'Someone made a bookmark of a PDF document bold, italic or coloured with Look, in Editing.',
  'Pdf|Changed|Bookmark.Moved':
    'Someone moved a bookmark of a PDF document by dragging it, or with Move up, Move down, Indent or Outdent, in Editing.',
  'Pdf|Removed|Bookmark':
    'Someone deleted a bookmark of a PDF document, with the bookmarks under it, in Editing.',
  'Pdf|Changed|Properties':
    'Someone changed the title, author, subject, keywords or custom properties of a PDF document with File > Properties.',
  'Pdf|Changed|InitialView':
    'Someone changed the page, zoom, page display or bookmarks panel a PDF document opens with, in File > Properties.',
  'Pdf|Changed|Flattened.Marks':
    'Someone flattened the marks of a PDF document into its pages with Tools > Flatten, replacing its stored file.',
  'Pdf|Changed|Flattened.Fields':
    'Someone flattened the fields of a PDF document into its pages with Tools > Flatten, replacing its stored file.',
  'Pdf|Changed|Flattened.Both':
    'Someone flattened the marks and fields of a PDF document into its pages with Tools > Flatten.',
  'Pdf|Changed|Replaced.File':
    'Someone replaced a PDF document’s stored file with another PDF from their computer, with File > Replace file.',
  'Pdf|Changed|Reduced.Light':
    'Someone kept a PDF document rewritten smaller with Tools > Reduce file size, Light, replacing its stored file.',
  'Pdf|Changed|Reduced.Balanced':
    'Someone kept a PDF document rewritten smaller with Tools > Reduce file size, Balanced, its pictures downsampled.',
  'Pdf|Changed|Reduced.Smallest':
    'Someone kept a PDF document rewritten as small as Tools > Reduce file size makes it, with Smallest.',
  'Pdf|Changed|Reduced.Advanced':
    'Someone kept a PDF document rewritten smaller with Tools > Reduce file size, on choices of their own (Advanced).',
  'Pdf|Started|Recognition':
    'Someone started recognising the text of a PDF document’s scanned pages with Tools > Recognise text.',
  'Pdf|Ended|Recognition.Done':
    'A run of Tools > Recognise text read every page it was asked to read in a PDF document.',
  'Pdf|Ended|Recognition.Cancelled':
    'Someone cancelled a run of Tools > Recognise text; the pages already read kept their words.',
  'Pdf|Ended|Recognition.Failed':
    'A run of Tools > Recognise text stopped: its language data did not load, or the device ran out of memory.',
  'Pdf|Changed|RecognisedWordCorrected':
    'Someone corrected a low-confidence word of a scan in Tools > Review recognised text.',
  'Pdf|Changed|RecognisedTextIncluded':
    "Someone wrote a PDF document's recognised words into its file with Tools > Include recognised text, replacing its stored file.",
  'Pdf|Changed|Protection.Set':
    'Someone protected a PDF document with passwords and permissions (Tools > Protect), replacing its stored file.',
  'Pdf|Changed|Protection.Changed':
    'Someone changed the passwords or permissions of a protected PDF document with Tools > Protect.',
  'Pdf|Changed|Protection.Removed':
    'Someone removed the protection of a PDF document with Tools > Protect, rewriting it without passwords.',
  'Pdf|Changed|HiddenInformationRemoved':
    'Someone removed hidden information from a PDF document (Tools > Protect), its earlier files purged.',
  'Pdf|Changed|RedactionsApplied':
    'Someone applied the redactions of a PDF document (Tools > Redact), as a redacted copy or in place.',
  'Pdf|Exported|Flattened':
    'Someone downloaded a PDF document as a flattened copy: its marks and fields written into the page content.',
  'Pdf|Undone|': 'Someone took back their last change to a PDF document.',
  'Pdf|Redone|': 'Someone made again a change to a PDF document they had taken back.',
  'Pdf|Changed|PageDisplay.Single': 'Someone chose to read a PDF document one page at a time.',
  'Pdf|Changed|PageDisplay.Continuous':
    'Someone chose to read a PDF document with its pages down one column.',
  'Pdf|Changed|PageDisplay.Two': 'Someone chose to read a PDF document two pages at a time.',
  'Pdf|Changed|PageDisplay.TwoContinuous':
    'Someone chose to read a PDF document with its pages two across, down the view.',
  'Pdf|Changed|PageDisplay.CoverShown':
    'Someone showed a PDF document’s first page alone, as a book’s cover, beside the pairs.',
  'Pdf|Changed|PageDisplay.CoverHidden': 'Someone paired a PDF document’s first page again.',
  'Pdf|Changed|RotateView.Clockwise':
    'Someone turned every page of a PDF document a quarter clockwise, for their own view.',
  'Pdf|Changed|RotateView.Counterclockwise':
    'Someone turned every page of a PDF document a quarter counterclockwise, for their own view.',
  'Pdf|Zoomed|FitWidth': 'Someone zoomed a PDF document to fit the width of the view.',
  'Pdf|Zoomed|FitPage': 'Someone zoomed a PDF document so a whole page fits the view.',
  'Pdf|Zoomed|Actual': 'Someone zoomed a PDF document to its actual size.',
  'Pdf|Zoomed|In': 'Someone zoomed in on a PDF document by a step.',
  'Pdf|Zoomed|Out': 'Someone zoomed out of a PDF document by a step.',
  'Pdf|Toggled|Layer.Shown':
    'Someone showed a PDF layer for themselves, in a PDF document’s Layers panel.',
  'UI|Opened|TextDocumentWordCount':
    "Someone opened a text document's word count from Tools > Word count or its shortcut (never the counts).",
  'UI|Toggled|TextDocumentWordCountWhileTypingOn':
    "Someone turned on a text document's word count while typing, the small count at the writing's bottom left.",
  'UI|Toggled|TextDocumentWordCountWhileTypingOff':
    "Someone turned off a text document's word count while typing.",
  'UI|Opened|TextDocumentSpelling':
    "Someone opened a text document's Spelling and grammar card from Tools, the toolbar or its shortcut (never the words).",
  'UI|Toggled|TextDocumentSpellingSuggestionsOn':
    'Someone turned on Show spelling suggestions in a text document: misspelt words are underlined again.',
  'UI|Toggled|TextDocumentSpellingSuggestionsOff':
    'Someone turned off Show spelling suggestions in a text document: no misspelt word is underlined.',
  'UI|Toggled|TextDocumentScreenReaderOn':
    'Someone turned on screen reader support in a text document, from Tools > Accessibility or its shortcut: the Accessibility menu shows.',
  'UI|Toggled|TextDocumentScreenReaderOff':
    'Someone turned off screen reader support in a text document: the Accessibility menu goes.',
  'Pdf|Changed|DefaultFont':
    'Someone chose their Default font for PDF text boxes in Settings: the font for characters a PDF’s own font can’t draw.',
  'Pdf|Toggled|DarkPagesOn':
    'Someone turned on Dark pages: PDF pages shown dark for them alone, in the dark colour scheme.',
  'Pdf|Toggled|DarkPagesOff': 'Someone turned off Dark pages: PDF pages shown as the file says.',
  'Pdf|Toggled|FieldHighlightOn':
    'Someone turned on Highlight fields: a PDF’s fillable fields tinted for them, required ones outlined.',
  'Pdf|Toggled|FieldHighlightOff':
    'Someone turned off Highlight fields: a PDF’s fields shown as the file draws them.',
  'Pdf|Toggled|RememberEntriesOn':
    'Someone turned on Remember PDF Form Entries: what they type into text fields kept in this browser, offered again.',
  'Pdf|Toggled|RememberEntriesOff':
    'Someone turned off Remember PDF Form Entries: nothing kept or offered, what was kept left as it is.',
  'Pdf|Toggled|RememberNumbersOn':
    'Someone turned on Remember Numbers: PDF form entries made only of numbers remembered too.',
  'Pdf|Toggled|RememberNumbersOff':
    'Someone turned off Remember Numbers: PDF form entries made only of numbers no longer remembered.',
  'Pdf|Cleared|RememberedEntries':
    'Someone used Forget All Entries in Settings: the PDF form entries remembered in this browser emptied.',
  'Pdf|Toggled|ReadMode':
    'Someone turned on Read mode in a PDF document, hiding the menus, toolbar and panels for themselves.',
  'Pdf|Toggled|MarksHidden':
    'Someone hid every mark of a PDF document for themselves, from View > Marks.',
  'Pdf|Toggled|MarksShown': 'Someone showed a PDF document’s marks again, from View > Marks.',
  'Pdf|Toggled|FullScreen': 'Someone showed a PDF document’s pages full screen, one page a screen.',
  'Pdf|Searched|Find':
    'Someone searched a PDF document’s text from its find field (never what they searched for).',
  'Pdf|Copied|Text':
    'Someone copied text they selected on a PDF document’s pages, from Edit or by its key.',
  'Pdf|Copied|Snapshot':
    'Someone copied a dragged area of a PDF page as a picture, with Edit > Take a snapshot.',
  'Pdf|Toggled|Layer.Hidden':
    'Someone hid a PDF layer for themselves, in a PDF document’s Layers panel.',
  'Pdf|Opened|Read': 'A PDF document opened, its pages read as they came.',
  'Pdf|Opened|VersionHistory':
    'Someone opened a PDF document’s version history from File > Version history, its versions drawn read only.',
  'Pdf|Changed|VersionNamed': 'Someone named a version of a PDF document.',
  'Pdf|Changed|VersionRestored.Same':
    'Someone restored a version of a PDF document made on its current file, as one change.',
  'Pdf|Changed|VersionRestored.Earlier':
    'Someone restored a version of a PDF document made on an earlier file, bringing that file back.',
  'Pdf|Opened|SignedVersion':
    'Someone viewed a PDF’s signed version from its signature’s row: the file as it stood when it was signed, read only.',
  'Pdf|Opened|Compare.File':
    'Someone compared a PDF document now with a PDF file from their computer, with Tools > Compare, side by side.',
  'Pdf|Opened|Compare.Document':
    'Someone compared a PDF document now with another of their PDF documents, with Tools > Compare, side by side.',
  'Pdf|Opened|Compare.Signed':
    'Someone compared a signed PDF’s signed version with the PDF now, with Compare with now on its signature’s row.',
  'Pdf|Opened|Compare.Version':
    'Someone compared an earlier version of a PDF document with the PDF now, with Compare with now in version history.',
  'Pdf|Opened|OrganiseView':
    'Someone opened the organise view of a PDF document in Editing: its pages as a grid of thumbnails, to select and organise.',
  'Pdf|Opened|PasswordGiven': 'A protected PDF document opened with the password someone gave it.',
  'Pdf|Opened|Repaired':
    'A PDF document opened only by rebuilding its damaged file, found once its first page showed.',
  'Pdf|Opened|Refused.Damaged': 'A PDF document could not be opened because its file is damaged.',
  'Pdf|Opened|Refused.Newer':
    'A PDF document could not be opened because it uses a newer kind of PDF than LiveDoc reads.',
  'Pdf|Opened|Refused.CertificateProtected':
    'A PDF document was not opened because it is locked to specific people’s certificates.',
  'Pdf|Opened|Refused.RightsProtected':
    'A PDF document was not opened because it is protected by a rights service.',
  'Pdf|Opened|Refused.Stopped':
    'LiveDoc stopped reading a PDF document that asked for too much time or memory.',
  'Pdf|Opened|Refused.TooLarge':
    'A PDF document’s file was larger than LiveDoc holds for one file.',
  'Pdf|Opened|Refused.NoFileStorage':
    'A PDF document could not be opened because the server has no file storage.',
  'Pdf|Opened|Refused.BlobMissing':
    'A PDF document could not be opened because its file is missing from storage.',
  'Pdf|Opened|Fields.AcroForm': 'A PDF document opened whose form has fields of its own.',
  'Pdf|Opened|Fields.Xfa':
    'A PDF document opened whose form is an older XFA form, shown by the static pages it carries.',
  'Pdf|Opened|Fields.None': 'A PDF document opened with no form.',
  'Pdf|Zoomed|Area': 'Someone zoomed a PDF to an area they dragged with the Zoom tool.',
  'Pdf|Zoomed|Selection': 'Someone zoomed a PDF to the text they selected, from View > Zoom.',
  'Pdf|Zoomed|Custom':
    'Someone zoomed a PDF document to a percentage of their own: typed, chosen, or with the wheel or a pinch.',
  'Sheet|Opened|Find': 'Someone opened Find on a Sheet, to search its cells.',
  'Sheet|Searched|Function':
    'Someone searched the functions a Sheet formula can use, from the toolbar’s function picker.',
  'Plan|Created|BoardTab':
    'Someone started a Board tab from Start Planning: one board filling the tab.',
  'Plan|Created|SheetTab':
    'Someone started a Sheet tab from Start Planning: one Sheet filling the tab.',
  'Plan|Created|DashboardTab':
    'Someone started a Dashboard tab from Start Planning, from one of its layouts.',
  'Plan|Created|VisualisationTab':
    'Someone started a Visualisation tab from Start Planning: one chart of the cards filling the tab.',
  'Plan|Created|SuggestedDashboard':
    'Someone started a dashboard Start Planning suggested for their cards, under For You.',
  'Plan|Changed|DashboardRow': 'Someone added, removed or resized a row on a Dashboard tab.',
  'Plan|Changed|DashboardSlot':
    'Someone added, removed, moved or resized a slot on a Dashboard tab.',
  'Plan|Changed|DashboardContent': 'Someone put something in a Dashboard slot, or cleared one.',
  'Plan|Changed|DashboardLook':
    "Someone changed a Dashboard tab's background from its Dashboard Settings (plain or tinted).",
  'Plan|Changed|DashboardCardStyle':
    "Someone styled a card on a Dashboard tab (a Note, Title, Status, Checklist, Key Date or Links) from its Slot Options' Style: a preset, a colour, its border or its shadow.",
  'Plan|Opened|DashboardSettings':
    "Someone opened a Dashboard tab's settings from the cog at its top right.",
  'Plan|Changed|CalendarDue':
    "Someone moved a card's due date on a Due Calendar, by dragging it to another day or with Alt and the arrow keys.",
  'Plan|Changed|CalendarStart':
    "Someone moved a card's start date on a Start Calendar, by dragging it to another day or with Alt and the arrow keys.",
  'Sheet|Opened|Hyperlink':
    "Someone opened a HYPERLINK cell's link in a new tab, with Ctrl/⌘ and a click or the cell menu's Open Link.",
  'Sheet|Opened|Settings':
    "Someone opened a Sheet's settings cog (title, data, view, cell sizes, freeze and totals).",
  'Sheet|Created|Blank': 'Someone set up a new Sheet from Setup Sheet as a blank grid.',
  'Sheet|Created|Budget': 'Someone set up a new Sheet from the Budget template.',
  'Sheet|Created|Tracker': 'Someone set up a new Sheet from the Tracker template.',
  'Sheet|Created|Timesheet': 'Someone set up a new Sheet from the Timesheet template.',
  'Sheet|Created|Contacts': 'Someone set up a new Sheet from the Contacts template.',
  'Sheet|Created|Invoice': 'Someone set up a new Sheet from the Invoice template.',
  'Sheet|Created|ExpenseReport': 'Someone set up a new Sheet from the Expense Report template.',
  'Sheet|Created|SalesPipeline': 'Someone set up a new Sheet from the Sales Pipeline template.',
  'Sheet|Created|Inventory': 'Someone set up a new Sheet from the Inventory template.',
  'Sheet|Created|ThreatRegister': 'Someone set up a new Sheet from the Threat Register template.',
  'Sheet|Created|DriverModel': 'Someone set up a new Sheet from the Driver Model template.',
  'Sheet|Created|ValueStream': 'Someone set up a new Sheet from the Value Stream template.',
  'Sheet|Created|GuestList': 'Someone set up a new Sheet from the Guest List template.',
  'Sheet|Created|GradeBook': 'Someone set up a new Sheet from the Grade Book template.',
  'Sheet|Created|HabitTracker': 'Someone set up a new Sheet from the Habit Tracker template.',
  'Sheet|Created|LoanCalculator': 'Someone set up a new Sheet from the Loan Calculator template.',
  'Sheet|Created|Cards':
    'Someone set up a new Sheet with their Plan cards as rows, as a card table (until card tables went in November 2026).',
  'Sheet|Created|Csv':
    'Someone chose Import CSV in Setup Sheet (Imported · Csv counts the file actually read; the picker can be cancelled).',
  'Sheet|Created|Chart':
    "Someone made a chart from a Sheet's cells (a bar, line or pie chart, live from the range).",
  'Sheet|Imported|Csv':
    'Someone filled a Sheet from a CSV file: Import CSV, or a CSV file dropped on the canvas in Plan mode.',
  'Plan|Imported|Csv':
    "Someone read a CSV file into a board's cards from a Board tab's menu (each row a new card).",
  'Plan|Exported|Csv': "Someone downloaded a board's cards as a CSV file from a Board tab's menu.",
  'Plan|Changed|ViewStatuses':
    'Someone chose which statuses a chart of their Plan cards counts (Cards by Field or Priority by Status), from its settings cog.',
  'Sheet|Exported|Csv': "Someone downloaded a Sheet's cells as a CSV file.",
  'Sheet|Deleted|Confirmed':
    'Someone deleted a Sheet whose cells nothing else used, and confirmed deleting the cells with it.',
  'Sheet|Deleted|Cancelled':
    'Someone started deleting a Sheet whose cells nothing else used, then cancelled, keeping both.',
  'Plan|Toggled|SheetFillTabOn':
    'Someone set a Sheet to fill its tab for everyone, deleting the rest of that canvas (undo brings it back).',
  'Plan|Toggled|SheetFillTabOff': 'Someone put a Sheet that filled its tab back on the canvas.',
  'Plan|Toggled|SheetMaximised': 'Someone maximised a Sheet to fill the canvas.',
  'Plan|Toggled|BoardFocused':
    "Someone pressed a board's Focus, gliding the view to fit it (or out to the whole tab when already fitted).",
  'Plan|Toggled|SheetFocused':
    "Someone pressed a Sheet's Focus, gliding the view to fit it (or out to the whole tab when already fitted).",
  'Plan|Toggled|SheetRestored': 'Someone put a maximised Sheet back in its place on the canvas.',
  'Search|Opened|': 'The global search panel was opened.',
  'Search|Searched|':
    'A query was typed into search. Counted once per session, not on every keystroke.',
  'Search|Selected|Element': 'Someone picked an element match from the global search results.',
  'Search|Selected|Template':
    'Someone started a new document from a template found in the global search (Ctrl K).',
  'Session|Deleted|Account':
    'Someone permanently deleted their account and its data, after typing their email address to confirm.',
  'Session|Opened|Embed':
    'A read-only embedded copy of a document was loaded on an outside page (for example an iframe in a wiki or a doc). Counted once per rendered embed.',
  'Session|Opened|Workbench': 'A document opened inside a developer tool’s frame, signed in.',
  'Session|Opened|WorkbenchWorkspace':
    'The Explorer opened inside a developer tool’s frame, signed in.',
  'Session|SignedIn|': 'A visitor just signed in to their account.',
  'Session|SignedOut|': 'A visitor just signed out.',
  'Session|SignedUp|': 'A visitor just created an account.',
  'Tab|Aligned|': 'Someone tapped "Auto align" to snap a tab to the grid.',
  'Tab|Aligned|FlowchartDown': 'Someone tapped "Auto align" to snap a tab to the grid.',
  'Tab|Aligned|FlowchartRight': 'Someone tapped "Auto align" to snap a tab to the grid.',
  'Tab|Aligned|Mindmap': 'Someone tapped "Auto align" to snap a tab to the grid.',
  'Tab|Aligned|PageTidyUp':
    'Someone pressed Tidy on an infographic or slide page, lining up and spacing what is on it.',
  'Tab|Aligned|Tree': 'Someone tapped "Auto align" to snap a tab to the grid.',
  'Tab|Changed|OpensInDiagram':
    "Someone set a tab to open in Diagram mode for everyone, from the tab menu's former Opens in (retired: the tab menu's Mode now counts as a mode switch).",
  'Tab|Changed|OpensInDraw':
    "Someone set a tab to open in Draw mode for everyone, from the tab menu's former Opens in (retired: the tab menu's Mode now counts as a mode switch).",
  'Tab|Changed|PageAdded': 'Someone added an infographic page to a Pages tab.',
  'Tab|Changed|ArticleAdded': 'Someone added a new article to a Pages tab.',
  'Tab|Changed|SlidePageAdded': 'Someone added a slide page to a Pages tab.',
  'Tab|Changed|PageKindInfographic': "Someone chose Infographic for a new Pages tab's first page.",
  'Tab|Changed|PageKindArticle': "Someone chose Article for a new Pages tab's first page.",
  'Tab|Changed|PageKindSlide': "Someone chose Slide for a new Pages tab's first page.",
  'Tab|Changed|ArticlesToPages':
    "Someone left Pages mode and turned a tab's articles into Page elements.",
  'Tab|Changed|ArticleLookClean': 'Someone gave an article the Clean look.',
  'Tab|Changed|ArticleLookClassic': 'Someone gave an article the Classic look.',
  'Tab|Changed|ArticleLookReport': 'Someone gave an article the Report look.',
  'Tab|Changed|ArticleLookNotebook': 'Someone gave an article the Notebook look, on ruled pages.',
  'Tab|Changed|ArticleLookBold': 'Someone gave an article the Bold look.',
  'Tab|Changed|ArticleStyle':
    "Someone changed one part of an article's style: a font, the accent, spacing, rules, margins or page numbers.",
  'Element|Added|ArticleImage': "Someone inserted an image at the caret in an article's writing.",
  'Element|Added|ArticleTable': "Someone inserted a table at the caret in an article's writing.",
  'Element|Added|ArticleChart': "Someone inserted a chart at the caret in an article's writing.",
  'Element|Added|ArticleCallout':
    "Someone inserted a callout at the caret in an article's writing.",
  'Element|Added|ArticleSticky':
    "Someone inserted a sticky note at the caret in an article's writing.",
  'Element|Added|ArticleDrawing':
    "Someone started a drawing in an article's writing: from Insert, or by putting shapes onto the page.",
  'Element|Added|ArticleObject':
    'Someone put an object (a chart, an image, a component) onto an article page, and the writing took it in.',
  'Element|Added|ArticleDivider': "Someone inserted a divider into an article's writing.",
  'Element|Added|ArticlePageBreak': "Someone inserted a page break into an article's writing.",
  'Element|Added|ArticleQuote': "Someone inserted a quote into an article's writing.",
  'Element|Added|ArticleCode': "Someone inserted a code block into an article's writing.",
  'Element|Added|ArticleComment':
    "Someone commented on a stretch of an article's writing, a marker in the margin beside it.",
  'Element|Added|ArticleAction':
    "Someone assigned an action on a stretch of an article's writing, a marker in the margin beside it.",
  'Element|Changed|ArticleFormat':
    'Someone formatted text in an article from the page toolbar: bold, italic, underline, strikethrough, a colour or a highlight.',
  'Element|Changed|ArticleBlockStyle':
    "Someone changed a block of an article's writing to another style or a list, from the page toolbar.",
  'Element|Changed|ArticleLink': 'Someone added a link to text in an article.',
  'Element|Changed|ArticlePaste':
    'Someone pasted Markdown into an article, and it became headings, lists and formatting.',
  'Element|Changed|ArticleZoneWrap':
    "Someone changed how a picture or drawing sits in an article's writing: in line, or wrapped.",
  'Element|Changed|ArticleZoneResized':
    "Someone made a drawing in an article's writing bigger or smaller.",
  'Element|Changed|ArticleZoneFloat':
    'Someone set a picture or drawing in an article to float in front of the text.',
  'Element|Changed|ArticleZoneMoved':
    "Someone dragged a picture or drawing to a new place in an article's writing.",
  'Element|Changed|ArticleZoneRemoved':
    "Someone deleted a picture or drawing from an article's writing.",
  'Tab|Changed|PageRemoved': 'Someone deleted a page from a Pages tab.',
  'Tab|Changed|PagePortrait': 'Someone turned a page to portrait.',
  'Tab|Changed|PageLandscape': 'Someone turned a page to landscape.',
  'Tab|Changed|PageSize': 'Someone changed a page to another size.',
  'Tab|Changed|PageBackground': "Someone changed a page's background colour.",
  'Tab|Changed|PageBackgroundAnimated':
    'Someone gave a slide an animated background (aurora, starfield, waves and the like).',
  'Tab|Changed|PageBackgroundAnimatedSpeed':
    "Someone changed how fast a slide's animated background moves.",
  'Tab|Changed|PageBackgroundImage':
    'Someone put a picture behind a page, searched or uploaded, under an overlay.',
  'Tab|Changed|PagePattern': "Someone changed a page's background pattern.",
  'Tab|Changed|PageBackgroundAppliedToAll':
    "Someone gave every other page of a kind (every slide, say) one page's background at once.",
  'Tab|Changed|PageBackgroundPainted':
    "Someone painted one page's background onto another with the Format tool.",
  'Tab|Changed|PageLocked': 'Someone locked a page, so it and what is on it stay as they are.',
  'Tab|Changed|PageUnlocked': 'Someone unlocked a page.',
  'Tab|Changed|PageRenamed': 'Someone renamed a page.',
  'Tab|Changed|PageDuplicated': 'Someone duplicated a page with its content.',
  'Tab|Changed|PageMoved': 'Someone moved a page left or right in its row.',
  'Tab|Changed|PagesLaidOut':
    'Someone split a Fit to Content page into one page per group of its content.',
  'Tab|Changed|PageFitToContent':
    "A tab's board was put onto a page made around it, nothing moved, as it entered Pages mode.",
  'Tab|Changed|PageLayout': 'Someone put a ready-made layout onto a page.',
  'Tab|Changed|PageLayoutSurprise':
    "Someone pressed Surprise Me in a page's layout gallery, putting a random layout onto the page.",
  'Tab|Changed|OpensInPages':
    "Someone set a tab to open in Pages mode for everyone, from the tab menu's former Opens in (retired: the tab menu's Mode now counts as a mode switch).",
  'Tab|Changed|OpensInPlan':
    "Someone set a tab to open in Plan mode for everyone, from the tab menu's former Opens in (retired: the tab menu's Mode now counts as a mode switch).",
  'Tab|Changed|Look':
    "Someone picked a look in Tab Look & Feel, setting the tab's theme, finish, font and canvas pattern at once.",
  'Tab|Changed|SeasonalLook':
    "Someone picked a seasonal look (New Year, Easter, Halloween or Christmas) behind the Seasonal toggle in Tab Style, setting the tab's theme, finish, font and canvas pattern at once.",
  'Tab|Changed|Finish':
    "Someone changed a tab's finish (Flexible, Professional, Sketch or Marker) from Tab Look & Feel.",
  'Tab|Changed|DefaultTextSize':
    "Someone changed a tab's default text size, used for new elements added to it.",
  'Tab|Changed|Font':
    "Someone changed a tab's default font, or applied the tab's font and size to every element on it.",
  'Tab|Changed|TimerExtended':
    "Someone gave a tab's running or paused countdown timer more time, from the timer element's menu.",
  'Tab|Changed|TimerReset': "Someone reset a tab's timer back to its starting length.",
  'Tab|Cleared|': "A tab's content was wiped.",
  'Tab|Cleared|Vote': "A tab's content was wiped.",
  'Tab|Created|': 'A new tab was added to a document.',
  'Tab|Created|Board':
    'Someone added a Board tab from the + menu, opening Start Planning on its boards.',
  'Tab|Created|Sheet':
    'Someone added a Sheet tab from the + menu, opening Start Planning on its spreadsheets.',
  'Tab|Created|Dashboard':
    'Someone added a Dashboard tab from the + menu, opening Start Planning on its dashboards.',
  'Tab|Created|TextDocument': 'Someone added a text document tab from the + menu.',
  'Element|Added|TextDocumentSuggestion':
    'Someone began a suggestion in a text document while suggesting: an insertion, deletion or format change.',
  'Element|Changed|TextDocumentSuggestionAccepted':
    'Someone accepted a suggestion in a text document from its card: its change kept, its marks gone.',
  'Element|Changed|TextDocumentSuggestionRejected':
    'Someone rejected a suggestion in a text document from its card, or took back their own: the writing as before it.',
  'Element|Changed|TextDocumentSuggestionAcceptedAll':
    'An Editor accepted every suggestion of a text document at once from the Suggested edits panel, as one change.',
  'Element|Changed|TextDocumentSuggestionRejectedAll':
    'Someone rejected every suggestion of a text document at once (a Participant only their own), as one change.',
  'Element|Added|TextDocumentTab':
    'Someone added a tab inside a text document, from its outline or Insert > Tab.',
  'Element|Changed|TextDocumentTab':
    "Someone renamed, moved, nested or gave an emoji to a tab inside a text document, from the tab's menu or by dragging it.",
  'Element|Duplicated|TextDocumentTab':
    "Someone made a copy of a tab inside a text document, its writing with it, from the tab's menu.",
  'Element|Removed|TextDocumentTab':
    "Someone deleted a tab inside a text document, with its subtabs, from the tab's menu.",
  'UI|Used|TextDocumentTabLinkCopied':
    "Someone copied a link to a tab inside a text document from the tab's menu.",
  'UI|Used|TextDocumentSecurityLimitations':
    'Someone opened File > Security limitations in a text document, listing what opening its file left out and what converting it could not carry.',
  'UI|Used|TextDocumentPrint':
    'Someone printed a text document: its pages, written as a PDF, handed to the browser’s print dialog.',
  'UI|Used|TextDocumentPrintPreview':
    'Someone opened File > Print preview in a text document, showing its pages as they print.',
  'UI|Used|TextDocumentDetails':
    'Someone opened File > Details in a text document, saying its owner, place, dates, format, size and counts.',
  'UI|Used|SpreadsheetDetails':
    'Someone opened File › Details in a spreadsheet, saying its owner, place, dates, format and sheets.',
  'UI|Used|ManageFormEdit':
    "Someone chose Tools › Manage Form › Edit Form in a spreadsheet, opening the open sheet's form to edit.",
  'UI|Used|ManageFormLive':
    "Someone chose Tools › Manage Form › Go to Live Form in a spreadsheet, opening the form's public link.",
  'UI|Used|ManageFormSend':
    "Someone chose Tools › Manage Form › Send Form in a spreadsheet, copying the form's public link.",
  'UI|Used|TextDocumentTabShown':
    "Someone showed another of a text document's tabs, from its outline or the keyboard.",
  'Tab|Created|Pdf': 'Someone added a PDF tab from the + menu, from a file on their computer.',
  'Tab|Deleted|': 'A tab was removed from a document.',
  'Tab|Duplicated|': 'A tab was duplicated.',
  'Tab|Ended|CountdownTimer':
    "Someone cleared a tab's countdown timer, whether it had run out or was dismissed early.",
  'Tab|Ended|Poll': 'Someone ended a live poll on a tab.',
  'Tab|Ended|StopwatchTimer': 'Someone cleared a running stopwatch on a tab.',
  'Tab|Ended|Vote': 'Someone ended a dot vote on a tab.',
  'Tab|Ended|VoteReview':
    "Someone finished reviewing a dot vote's ranked results, closing out the vote for everyone.",
  'Tab|Imported|Drawio':
    'Someone imported a draw.io file: its first page into a tab, any further pages as new tabs.',
  'Tab|Imported|Excalidraw': 'Someone imported a tab from an Excalidraw file.',
  'Element|Imported|Excalidraw':
    'Someone pasted or dropped a drawing copied from Excalidraw onto the canvas.',
  'Tab|Imported|ExcalidrawPng':
    'Someone imported a tab from a PNG exported by Excalidraw with its scene embedded.',
  'Tab|Imported|ExcalidrawSvg':
    'Someone imported a tab from an SVG exported by Excalidraw with its scene embedded.',
  'Tab|Imported|MicrosoftWhiteboard':
    'Someone imported a Microsoft Whiteboard board as a new whiteboard tab (once per board).',
  'Tab|Imported|Remarkable':
    'Someone imported a reMarkable notebook as a new document, a tab per page (once per notebook).',
  'Tab|Linked|': 'A tab was linked into another document.',
  'Tab|Loaded|':
    "A tab's content was fetched for viewing (the first tab when a document opens, then each tab switched to).",
  'Tab|Locked|': 'A tab was locked (read-only).',
  'Tab|Moved|Folder': 'A tab was filed into a tab folder.',
  'Tab|Removed|Folder':
    "Someone took a tab out of its tab folder, making it a loose tab again, whether by dragging it out or from the tab's menu.",
  'Tab|Renamed|': 'A tab was renamed.',
  'Tab|Reordered|': 'Someone dragged a tab to a new position.',
  'Tab|Selected|TabList': 'Someone switched to a tab from its row in the tab list.',
  'Tab|Opened|SideBySideDrag':
    'Someone dragged a tab to the right edge of the screen to open it beside the tab they were editing.',
  'Tab|Opened|SideBySideMenu': "Someone opened a tab side by side from the tab's menu.",
  'Tab|Selected|SideBySideClick':
    'Someone clicked into the other side by side pane, moving the editor (its toolbars and panels) there.',
  'Tab|Selected|SideBySideHover':
    'Someone rested the pointer on the other side by side pane, and the editor followed it there.',
  'Tab|Closed|SideBySide': 'Someone closed the side by side pane, going back to one tab.',
  'Tab|Revealed|Vote': "Someone revealed a dot vote's results to everyone in the room.",
  'Tab|Started|CountdownTimer': 'Someone started a countdown timer on a tab.',
  'Tab|Started|Poll': 'Someone started a live poll on a tab.',
  'Tab|Started|PrivateVote':
    'Someone started a dot vote with cursors or counts hidden from other participants.',
  'Tab|Started|StopwatchTimer': 'Someone started a stopwatch on a tab.',
  'Tab|Started|Vote': 'Someone started a dot vote on a tab.',
  'Tab|Toggled|TimerPaused': 'Someone paused a running timer on a tab.',
  'Tab|Toggled|TimerResumed': 'Someone resumed a paused timer on a tab.',
  'Tab|Unlocked|': 'A tab was unlocked (edits resume).',
  'Tab|Voted|Poll':
    'Someone answered a live poll. Counted once per person per poll, even if they change their answer.',
  'Team|Added|Document': "A document was added to a team's shared library.",
  'Team|Added|Member':
    'An admin invited someone to a team by email. This counts invitations sent, not accepted: that is Joined.',
  'Team|Changed|': "Someone updated a team's name or organisation in its settings.",
  'Team|Changed|Role': "An admin changed a team member's role between Admin and Member.",
  'Team|Created|': 'Someone created a new team.',
  'Team|Declined|Invite':
    'Someone turned down a team invite. Read against Joined: the two are the accept rate on an invitation.',
  'Team|Declined|Email':
    "Someone turned down a team invite from the email's Decline link, without signing in.",
  'Team|Deleted|': 'An admin deleted a team.',
  'Team|Joined|': 'Someone accepted a team invite, by email or by invite link.',
  'Team|Moved|Document':
    "A document already in a team's shared library was moved: re-foldered within the team, moved to a different team, or taken back to the owner's personal space.",
  'Team|Removed|Document': 'An admin removed a member who had joined the team.',
  'Team|Removed|Link': "A team's shareable invite link was turned off.",
  'Team|Removed|Rejected':
    'An admin cleared a declined or expired team invite from the member list.',
  'Team|Removed|Self': 'Someone left a team they had joined.',
  'Team|Shared|Link':
    "An admin turned on a team's shareable invite link, so anyone who has it can ask to join.",
  'Theme|Created|Custom': 'Someone created a custom theme with their own colours.',
  'Theme|Deleted|Custom': 'Someone deleted a custom theme they had created.',
  'Timeline|Changed|Calendar':
    "Someone switched the Explorer's Timeline from list view to calendar view.",
  'Timeline|Changed|List':
    "Someone switched the Explorer's Timeline from calendar view to list view.",
  'Timeline|Loaded|More':
    'Someone clicked "Show More" at the bottom of the Timeline, loading the next page of history.',
  'Timeline|Loaded|Retry':
    'Someone clicked "Try again" after the Timeline failed to load, retrying the read.',
  'Timeline|Opened|Landing':
    'Someone arrived at the Explorer with the Timeline as the very section that loaded.',
  'Timeline|Opened|Menu':
    'Someone opened the ⋯ menu on a Timeline card or on a collapsed run of cards.',
  'Timeline|Opened|Nav':
    "Someone went to the Timeline from elsewhere in the Explorer: its sidebar row, or Home's See Timeline link.",
  'Timeline|Opened|Stack':
    'Someone expanded a collapsed run of similar Timeline entries (like "12 documents renamed") into its individual cards.',
  'Timeline|Removed|Entry': 'Someone removed a single entry from their Timeline feed.',
  'Timeline|Removed|Stack':
    'Someone removed every entry in a collapsed run from their Timeline feed at once, from its ⋯ menu.',
  'Timeline|Selected|Everyone':
    "Someone switched the Timeline's filter to show everyone's activity, not just their own.",
  'Timeline|Selected|Others':
    "Someone switched the Timeline's filter to show only other people's activity, hiding their own.",
  'Trash|Opened|Settings': 'Someone opened the Trash from Settings, under Account.',
  'Explorer|Selected|Text':
    'Someone typed words into the Explorer search to narrow a list of documents.',
  'Explorer|Selected|OpensIn':
    'Someone filtered an Explorer list by the editor mode documents open in (Diagram or Draw).',
  'Explorer|Selected|Kind':
    'Someone filtered an Explorer list by tab kind (Event Storming boards).',
  'Explorer|Selected|Template':
    'Someone filtered an Explorer list by the template family documents were made from (Retrospective, Kanban).',
  'Explorer|Selected|MadeBy':
    'Someone filtered an Explorer list by whose hand made the documents (You or Generated).',
  'Explorer|Selected|Edited':
    'Someone filtered an Explorer list by when documents were last edited.',
  'Explorer|Selected|People':
    'Someone filtered an Explorer list by who owns the documents (Me or Others).',
  'Explorer|Opened|FindShortcut':
    "Someone pressed Ctrl F (Cmd F) on an Explorer page, which put the caret in the Explorer's search.",
  'Explorer|Opened|PanelFind':
    "Someone pressed Ctrl F (Cmd F) in the editor's Explorer panel, which opened a find field over the open folder.",
  'Explorer|Opened|Peek':
    'Someone opened a large picture of a document over an Explorer list, without leaving the list.',
  'Explorer|Selected|Design.Classic': 'Someone went back to the Classic design of the Explorer.',
  'Explorer|Selected|Design.Daybook':
    'Someone chose the Daybook design of the Explorer, which lists documents by day.',
  'Explorer|Selected|Design.Split':
    'Someone chose the Split design of the Explorer, which shows one list with the chosen document large beside it.',
  'Explorer|Selected|Design.Index':
    'Someone chose the Index design of the Explorer, a search field over one table.',
  'Explorer|Selected|Design.Lightbox':
    'Someone chose the Lightbox design of the Explorer, a wall of document pictures.',
  'Explorer|Selected|Origin.All': 'Someone set an Explorer list back to documents by everyone.',
  'Explorer|Selected|Origin.ByYou':
    'Someone narrowed an Explorer list to the documents they made by hand.',
  'Explorer|Selected|Origin.Generated':
    'Someone narrowed an Explorer list to the documents a tool made for them.',
  'Explorer|Selected|Origin.Others':
    'Someone narrowed an Explorer list to the documents other people own.',
  'Explorer|Selected|RibbonWeek':
    "Someone pressed a week on the Daybook's year ribbon to go to the documents of that time.",
  'Explorer|Changed|WallSize':
    "Someone made the pictures on the Lightbox's wall larger or smaller.",
  'Explorer|Used|DropShelf':
    'Someone picked up a document in an Explorer design with no folders on screen, which raised the shelf to drop it on.',
  'Explorer|Used|PlaceMenuNewFolder':
    'Someone right-clicked beside the documents in a folder, or on the column headers, and made a new folder there.',
  'Explorer|Created|Tag':
    'Someone made a tag, a coloured label for grouping their documents, from the tag picker or the Tags page.',
  'Explorer|Added|Tag': 'Someone put one of their tags on a document.',
  'Explorer|Removed|Tag': 'Someone took one of their tags off a document.',
  'Explorer|Renamed|Tag': 'Someone renamed one of their tags.',
  'Explorer|Changed|TagColour': 'Someone changed the colour of one of their tags.',
  'Explorer|Deleted|Tag':
    'Someone deleted one of their tags, which takes it off every document it was on.',
  'Explorer|Selected|Space':
    'Someone filtered an aggregate Explorer list by where documents live (Documents, Shared With Me, a team).',
  'Token|Created|MCP':
    'An AI tool was connected to the account over MCP, which creates an API token for it to use.',
  'Token|Created|Runa':
    'Runa, the personal assistant, was connected to the account to work its boards, which creates an API token for her.',
  'Token|Created|Manual':
    'Someone created a new personal API token by hand, from the API Tokens category in Settings.',
  'Token|Linked|Workbench': 'A token’s owner allowed a developer tool to open their documents.',
  'Token|Removed|': 'Someone revoked an API token.',
  'UI|Added|PaletteFavourite':
    'Someone added a tile to their Favourites in the shape palette. No longer recorded: the palette opens on Popular, a fixed pick.',
  'UI|Added|Slide':
    'Someone added a slide to the Slide Deck: either a fresh slide built from the current selection, or a duplicate of an existing one.',
  'UI|Changed|AvatarClothing':
    "Someone changed the Avatar-mode character's clothing, in the Avatar panel.",
  'UI|Changed|AvatarFigure':
    "Someone changed the Avatar-mode character's figure (broad or slender), in the Avatar panel.",
  'UI|Changed|AvatarHair': "Someone changed the Avatar-mode character's hair, in the Avatar panel.",
  'UI|Changed|AvatarStatus':
    'Someone set or cleared their status in Avatar mode (Available, Focusing, In a Meeting or Away). Never which.',
  'UI|Changed|AvatarRandomised':
    'Someone clicked the dice button in the Avatar panel to roll a new random character, keeping their chosen size.',
  'UI|Changed|AvatarSize': "Someone changed the Avatar-mode character's size, in the Avatar panel.",
  'UI|Changed|EraserMode': "Someone changed the eraser's mode, in the Eraser panel.",
  'UI|Changed|EraserSize': "Someone changed the eraser's size, in the Eraser panel.",
  'UI|Changed|EraserTarget':
    'Someone changed what the eraser is allowed to erase, in the Eraser panel.',
  'UI|Changed|FormatCopies':
    'Someone toggled which style properties the format painter copies (fill, border, text, effects, or size), in the Format panel.',
  'UI|Changed|FormatMode':
    'Someone changed whether the format painter keeps applying after each use or turns off after one copy, in the Format panel.',
  'UI|Changed|HighlighterColour':
    "Someone changed the Highlighter's colour for their next stroke, in the Quick style panel.",
  'UI|Changed|HighlighterWidth':
    "Someone changed the Highlighter's width for their next stroke, in the Quick style panel.",
  'UI|Changed|LaserColour': "Someone changed the laser pointer's colour, in the Laser panel.",
  'UI|Changed|LaserEffect': "Someone changed the laser pointer's trail effect, in the Laser panel.",
  'UI|Changed|LaserTrail':
    "Someone changed how long the laser pointer's trail lingers, in the Laser panel.",
  'UI|Changed|LaserWidth': "Someone changed the laser pointer's width, in the Laser panel.",
  'UI|Changed|ElementIndicatorsTop':
    'Someone set element indicators (link, note, action, comments) to quiet icons along the top of each element, in Settings > Editor.',
  'UI|Changed|ElementIndicatorsOff':
    'Someone turned element indicators (link, note, action, comments) off, in Settings > Editor.',
  'UI|Changed|ElementIndicatorsFooter':
    'Someone set element indicators (link, note, action, comments) to a labelled row along the bottom of each element, in Settings > Editor.',
  'UI|Changed|MapSize':
    'Someone resized the minimap, in Settings > Editor. An earlier version of this event, before it recorded which size was chosen. No longer recorded.',
  'UI|Changed|MapSizeMedium': 'Someone set the minimap to its medium size, in Settings > Editor.',
  'UI|Changed|MapSizeShort': 'Someone set the minimap to its short size, in Settings > Editor.',
  'UI|Changed|MapSizeTall': 'Someone set the minimap to its tall size, in Settings > Editor.',
  'UI|Changed|PaletteFavourite':
    'Someone reordered their palette Favourites by dragging, or reset the list back to its default tiles. No longer recorded: Favourites is gone.',
  'UI|Changed|PanelLayout':
    "Someone changed the editor's panel layout, in Settings > Editor. An earlier version of this event, before it recorded which layout was chosen. No longer recorded.",
  'UI|Changed|PanelLayoutFloating':
    "Someone switched the editor's panel layout to Floating, in Settings > Editor. No longer recorded: Toolbar became the only layout.",
  'UI|Changed|PanelLayoutMinimal':
    "Someone switched the editor's panel layout to Minimal, in Settings > Editor. No longer recorded: the Minimal layout was removed.",
  'UI|Changed|PanelLayoutToolbar':
    "Someone switched the editor's panel layout to Toolbar, in Settings > Editor. No longer recorded: Toolbar became the only layout.",
  'UI|Changed|PanelOpacity':
    'Someone adjusted how see-through the panels are, on the Panel Opacity slider in Settings > Editor.',
  'UI|Changed|PresenceColour':
    'Someone picked the colour collaborators see on their cursor, avatar and name tag, in Settings > Account.',
  'UI|Changed|UiScale':
    'Someone made the panels, the toolbar and the bottom-right buttons bigger or smaller together, on the UI Scale slider in Settings > Appearance.',
  'UI|Changed|UiScalePanels':
    'Someone made just the panels bigger or smaller, on the Panel Scale slider under UI Scale in Settings > Appearance.',
  'UI|Changed|UiScaleToolbar':
    'Someone made just the toolbar bigger or smaller, on the Toolbar Scale slider under UI Scale in Settings > Appearance.',
  'UI|Changed|UiScaleCornerButtons':
    'Someone made just the bottom-right buttons (undo, layers, theme, zoom) bigger or smaller, on the Corner Buttons Scale slider under UI Scale in Settings > Appearance.',
  'UI|Changed|QuickSwatchCustom':
    "Someone replaced one of the quick style panel's theme colours with a colour of their own, by right-clicking the swatch.",
  'UI|Changed|QuickSwatchReset':
    'Someone put a quick style panel swatch back to its theme colour, with Clear override.',
  'UI|Changed|LooksFinishFilter':
    "Someone narrowed the Tab Style popover's Looks to one finish with its Finish filter.",
  'UI|Changed|LooksSeasonal':
    "Someone switched the Tab Style popover's Looks to the seasonal looks, with the Seasonal toggle beside the Finish filter.",
  'UI|Changed|SlideNotes':
    'Someone typed presenter notes for a slide, in the Slide Deck panel. Counted once per slide edited, not per keystroke.',
  'UI|Changed|SpotlightDim':
    'Someone changed how dark the area outside the Spotlight is, in the Spotlight panel.',
  'UI|Changed|SpotlightEdge':
    "Someone changed the Spotlight's edge softness, in the Spotlight panel.",
  'UI|Changed|SpotlightShape': "Someone changed the Spotlight's shape, in the Spotlight panel.",
  'UI|Changed|SpotlightSize': "Someone changed the Spotlight's size, in the Spotlight panel.",
  'UI|Changed|ToolbarCategory':
    "Someone opened a category in the palette strip across the top of the canvas: a category on the category bar (Diagram, Workshop, Pages), or a switch in Plan's category picker.",
  'UI|Changed|ContentsPlacementButton':
    "Someone minimised Pages mode's Contents sidebar to its button, from the sidebar or in Settings > Editor.",
  'UI|Changed|ContentsSideLeft':
    "Someone dragged Pages mode's Contents sidebar to the canvas's left edge.",
  'UI|Changed|ContentsSideRight':
    "Someone dragged Pages mode's Contents sidebar to the canvas's right edge.",
  'UI|Changed|ContentsPlacementSidebar':
    "Someone docked Pages mode's Contents as a sidebar down the canvas's left, from its popover or in Settings > Editor.",
  'UI|Changed|WhiteboardDockPositionBottom':
    'Someone put their whiteboard dock at the bottom of the canvas, in Settings > Editor.',
  'UI|Changed|WhiteboardDockPositionTop':
    'Someone put their whiteboard dock at the top of the canvas, in Settings > Editor.',
  'UI|Opened|EmptyPageInvite':
    'Someone pressed Choose a Layout on an empty page too small on screen for its layout card (a phone, or zoomed out).',
  'UI|Closed|EmptyPageLayouts': 'Someone hid the Start From a Layout card on an empty page.',
  'UI|Closed|EmptyPageLayoutsBlank':
    'Someone chose Start From Scratch on an empty logo page, so its Start From a Layout card stays away on that page.',
  'UI|Closed|NewDocument':
    'Someone pressed Escape or the X in the New Document wizard and went back to where they came from, creating nothing.',
  'UI|Closed|Presentation': 'Someone exited presentation mode.',
  'UI|Closed|SignInBanner':
    'Someone dismissed the guest sign-in banner. An earlier version of this event, before it recorded which surface (the editor or the Explorer) showed the banner. No longer recorded.',
  'UI|Closed|SignInBannerEditor':
    'Someone dismissed the guest sign-in banner shown in the editor. No longer recorded: the banner was removed.',
  'UI|Closed|SignInBannerExplorer':
    'Someone dismissed the guest sign-in banner shown in the Explorer. No longer recorded: the banner was removed.',
  'UI|Closed|TourOffer':
    "Someone dismissed the Diagram tour's offer card (the welcome tour's, until October 2026) without starting it.",
  'UI|Closed|PagesTourOffer': 'Someone turned the Pages tour down with No on its own card.',
  'UI|Closed|AvatarTourOffer': 'Someone turned the Avatar tour down with No on its own card.',
  'UI|Closed|DrawTourOffer': 'Someone turned the Draw tour down with No on its own card.',
  'UI|Closed|WorkshopTourOffer':
    'Someone turned the Workshop tour down with No thanks on its own card (until October 2026, also by finishing the welcome tour without pressing Show me Workshop).',
  'UI|Closed|FormTourOffer': 'Someone turned the Forms tour down with No on its own card.',
  'UI|Closed|PlanTourOffer': "Someone dismissed the Plan tour's offer card without starting it.",
  'UI|Closed|Welcome': 'Someone dismissed the first-run welcome modal.',
  'UI|Cleared|BrowserRepair':
    "Someone used Repair This Browser on a failed document load: LiveDoc's settings and caches in that browser were cleared and the page reloaded.",
  'UI|Cleared|BrowserRepair.Help':
    "Someone used Repair This Browser from the help centre's Repair page, clearing LiveDoc's settings and caches in that browser.",
  'UI|Copied|Diagnostics':
    'Someone copied the diagnostics report from a failed document load, to send to support.',
  'UI|Copied|Diagnostics.Help':
    "Someone copied the browser diagnostics report from the help centre's Repair page.",
  'UI|Copied|EmbedCode':
    "Someone copied an embed URL or an iframe snippet from the Share dialog's Embed menu.",
  'UI|Copied|LiveImage':
    "Someone copied a live-updating image URL from the Share dialog's Live Image menu.",
  'UI|Copied|ShareLink': 'Someone copied a share link to the clipboard.',
  'UI|Copied|DocumentLink':
    'Someone copied a document’s own address from File > Share > Copy link.',
  'UI|Copied|TeamInviteLink': "Someone copied a team's shareable invite link to their clipboard.",
  'UI|Ended|TourCompleted':
    "Someone reached the end of the Diagram tour (the welcome tour until October 2026), or a step's target never appeared on screen and the tour finished early.",
  'UI|Ended|TourDeclined':
    'This exact combination is never actually sent: declining the welcome tour on its very first card is recorded as the tour offer closing, not as an ended tour.',
  'UI|Ended|TourSkipped':
    'Someone skipped out of the Diagram tour (the welcome tour until October 2026) after it had already started (not on the very first card), or it ended because the tab left Diagram mode.',
  'UI|Ended|CardTypeTourCompleted':
    "Someone reached the end of the card type editor's Show Me tour.",
  'UI|Ended|CardTypeTourSkipped':
    "Someone left the card type editor's Show Me tour before its end.",
  'UI|Ended|ShareTourCompleted': "Someone reached the end of the Share dialog's Show Me tour.",
  'UI|Ended|ShareTourSkipped': "Someone left the Share dialog's Show Me tour before its end.",
  'UI|Ended|DashboardTourCompleted':
    "Someone reached the end of the dashboard's tour: Dashboard Settings' Show Me, or the Dashboards tour it offers.",
  'UI|Ended|DashboardTourSkipped': "Someone left Dashboard Settings' Show Me tour before its end.",
  'UI|Ended|LogoTourCompleted': "Someone reached the end of a logo page's Show Me tour.",
  'UI|Ended|LogoTourSkipped': "Someone left a logo page's Show Me tour before its end.",
  'UI|Ended|SlideTourCompleted': "Someone reached the end of a slide page's Show Me tour.",
  'UI|Ended|SlideTourSkipped': "Someone left a slide page's Show Me tour before its end.",
  'UI|Ended|InfographicTourCompleted':
    "Someone reached the end of an infographic page's Show Me tour.",
  'UI|Ended|InfographicTourSkipped':
    "Someone left an infographic page's Show Me tour before its end.",
  'UI|Ended|ArticleTourCompleted': "Someone reached the end of an article page's Show Me tour.",
  'UI|Ended|ArticleTourSkipped': "Someone left an article page's Show Me tour before its end.",
  'UI|Ended|TabStyleTourCompleted':
    "Someone reached the end of the Tab Style dialog's Show Me tour.",
  'UI|Ended|TabStyleTourSkipped':
    "Someone left the Tab Style dialog's Show Me tour before its end.",
  'UI|Ended|LayerStackTourCompleted':
    'Someone reached the end of the Layer Stack tour, offered beside a selected layer stack.',
  'UI|Ended|LayerStackTourSkipped':
    'Someone left the Layer Stack tour before its end, or the stack it was on went away.',
  'UI|Ended|PyramidTourCompleted':
    'Someone reached the end of the Pyramid tour, offered beside a selected pyramid.',
  'UI|Ended|PyramidTourSkipped':
    'Someone left the Pyramid tour before its end, or the pyramid it was on went away.',
  'UI|Ended|FunnelTourCompleted':
    'Someone reached the end of the Funnel tour, offered beside a selected funnel.',
  'UI|Ended|FunnelTourSkipped':
    'Someone left the Funnel tour before its end, or the funnel it was on went away.',
  'UI|Ended|CycleTourCompleted':
    'Someone reached the end of the Cycle tour, offered beside a selected cycle.',
  'UI|Ended|CycleTourSkipped':
    'Someone left the Cycle tour before its end, or the cycle it was on went away.',
  'UI|Ended|HubTourCompleted':
    'Someone reached the end of the Hub and Spoke tour, offered beside a selected hub and spoke.',
  'UI|Ended|HubTourSkipped':
    'Someone left the Hub and Spoke tour before its end, or the hub and spoke it was on went away.',
  'UI|Ended|OnionTourCompleted':
    'Someone reached the end of the Onion tour, offered beside a selected onion.',
  'UI|Ended|OnionTourSkipped':
    'Someone left the Onion tour before its end, or the onion it was on went away.',
  'UI|Ended|TimelineTourCompleted':
    'Someone reached the end of the Timeline tour, offered beside a selected timeline.',
  'UI|Ended|TimelineTourSkipped':
    'Someone left the Timeline tour before its end, or the timeline it was on went away.',
  'UI|Ended|ChevronsTourCompleted':
    'Someone reached the end of the Chevrons tour, offered beside a selected chevron process.',
  'UI|Ended|ChevronsTourSkipped':
    'Someone left the Chevrons tour before its end, or the chevron process it was on went away.',
  'UI|Ended|MindMapTourCompleted':
    'Someone reached the end of the Mind Map tour, offered beside a selected mind map node.',
  'UI|Ended|MindMapTourSkipped':
    'Someone left the Mind Map tour before its end, or the mind map node it was on went away.',
  'UI|Ended|FlowchartTourCompleted':
    'Someone reached the end of the Flowchart tour, offered beside a selected flowchart step.',
  'UI|Ended|FlowchartTourSkipped':
    'Someone left the Flowchart tour before its end, or the flowchart step it was on went away.',
  'UI|Ended|OrgChartTourCompleted':
    'Someone reached the end of the Org Chart tour, offered beside a selected person in an org chart.',
  'UI|Ended|OrgChartTourSkipped':
    'Someone left the Org Chart tour before its end, or the person in an org chart it was on went away.',
  'UI|Ended|SequenceTourCompleted':
    'Someone reached the end of the Sequence tour, offered beside a selected sequence diagram.',
  'UI|Ended|SequenceTourSkipped':
    'Someone left the Sequence tour before its end, or the sequence diagram it was on went away.',
  'UI|Ended|ChartTourCompleted':
    'Someone reached the end of the Chart tour, offered beside a selected chart.',
  'UI|Ended|ChartTourSkipped':
    'Someone left the Chart tour before its end, or the chart it was on went away.',
  'UI|Ended|StackTourCompleted':
    'Someone reached the end of the Stack tour, offered beside a selected stack.',
  'UI|Ended|StackTourSkipped':
    'Someone left the Stack tour before its end, or the stack it was on went away.',
  'UI|Ended|EntityTourCompleted':
    'Someone reached the end of the Entity tour, offered beside a selected entity.',
  'UI|Ended|EntityTourSkipped':
    'Someone left the Entity tour before its end, or the entity it was on went away.',
  'UI|Ended|TabWindowTourCompleted':
    'Someone reached the end of the Tab Window tour, offered beside a selected tab window.',
  'UI|Ended|TabWindowTourSkipped':
    'Someone left the Tab Window tour before its end, or the tab window it was on went away.',
  'UI|Ended|LaneTourCompleted':
    'Someone reached the end of the Lane tour, offered beside a selected lane.',
  'UI|Ended|LaneTourSkipped':
    'Someone left the Lane tour before its end, or the lane it was on went away.',
  'UI|Ended|BoundaryTourCompleted':
    'Someone reached the end of the Boundary tour, offered beside a selected boundary.',
  'UI|Ended|BoundaryTourSkipped':
    'Someone left the Boundary tour before its end, or the boundary it was on went away.',
  'UI|Ended|DiagramKeyTourCompleted':
    'Someone reached the end of the Diagram Key tour, offered beside a selected diagram key.',
  'UI|Ended|DiagramKeyTourSkipped':
    'Someone left the Diagram Key tour before its end, or the diagram key it was on went away.',
  'UI|Ended|PortalTourCompleted':
    'Someone reached the end of the Portal tour, offered beside a selected portal.',
  'UI|Ended|PortalTourSkipped':
    'Someone left the Portal tour before its end, or the portal it was on went away.',
  'UI|Ended|SankeyTourCompleted':
    'Someone reached the end of the Sankey tour, offered beside a selected Sankey diagram.',
  'UI|Ended|SankeyTourSkipped':
    'Someone left the Sankey tour before its end, or the diagram it was on went away.',
  'UI|Ended|SankeyFlowsTourCompleted':
    "Someone reached the end of a Sankey Flows dialog's Show Me tour.",
  'UI|Ended|SankeyFlowsTourSkipped':
    "Someone left a Sankey Flows dialog's Show Me tour before its end.",
  'UI|Ended|PhotoReviewTourCompleted':
    "Someone reached the end of the photo import review's Show Me tour.",
  'UI|Ended|PhotoReviewTourSkipped':
    "Someone left the photo import review's Show Me tour before its end.",
  'UI|Ended|PagesTourCompleted':
    "Someone reached the end of the Pages tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|PagesTourSkipped': 'Someone closed the Pages tour before its end.',
  'UI|Ended|AvatarTourCompleted':
    "Someone reached the end of the Avatar tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|AvatarTourSkipped': 'Someone closed the Avatar tour before its end.',
  'UI|Ended|DrawTourCompleted':
    "Someone reached the end of the Draw tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|DrawTourSkipped': 'Someone closed the Draw tour before its end.',
  'UI|Ended|FormTourCompleted':
    "Someone reached the end of the Forms tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|FormTourSkipped':
    'Someone closed the Forms tour before its end, or left the form for a tab other than where its responses go.',
  'UI|Ended|SpreadsheetTourCompleted':
    "Someone reached the end of the Spreadsheet tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|SpreadsheetTourSkipped':
    'Someone closed the Spreadsheet tour before its end, lost the right to edit, or left the spreadsheet.',
  'UI|Ended|WorkshopTourCompleted':
    "Someone reached the end of the Workshop tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|WorkshopTourSkipped': 'Someone closed the Workshop tour before its end.',
  'UI|Ended|PlanTourCompleted':
    "Someone reached the end of the Plan tour, or a step's target never appeared and the tour finished early.",
  'UI|Ended|PlanTourSkipped':
    'Someone left the Plan tour after it had started, or it ended because they left Plan mode, the tab or their edit rights, or the board or sheet it was showing was deleted.',
  'UI|Moved|PanelDock':
    'Someone dragged a panel, such as the Map or the AI panel, to a different corner of the screen, or let it go free.',
  'UI|Moved|Slide':
    'Someone dragged a slide to a new position in the Slide Deck. Counted once per completed drag, not per position crossed.',
  'UI|Opened|ActionSignInNudge':
    'A signed-out visitor opened the "Assign action" dialog and saw the sign-in nudge, since a guest can only assign work to themself. Counted once per dialog open.',
  'UI|Opened|Activity': 'Someone expanded the since-removed Activity panel.',
  'UI|Opened|Collaborate': 'Someone opened the Collaborate panel from its bottom-bar button.',
  'UI|Opened|SessionTimer':
    'Someone opened the Timer button in the bottom bar: the set-up while no timer runs, the live timer while one does. A timer shared by countdowns and stopwatches, so it appears under both.',
  'UI|Opened|SessionVote':
    'Someone opened the Vote button in the bottom bar: the vote set-up while none runs, the Vote panel while one does.',
  'UI|Opened|SessionPoll':
    'Someone opened the Poll button in the bottom bar: the poll composer while none runs, the answers while one does.',
  'UI|Opened|TidyUp':
    "Someone opened Diagram mode's Tidy Up button in the bottom bar, the panel of layout styles and Auto-align. No longer recorded: the button is gone, and the tidiers run from the command palette, counted as a tab being auto-arranged.",
  'UI|Opened|BehaviourGroup':
    "Someone opened one of Session's groups (Tools, Record, React, Selection Mode or Navigate) on Workshop mode's palette strip. Earlier, a category inside the palette's Collaborate tab (formerly Behaviours), before Workshop offered those categories one by one and then gathered them into Session.",
  'UI|Opened|CanvasStyle':
    "Someone opened the tab's look-and-feel dialog on its Canvas tab, to change the background.",
  'UI|Opened|CollabGroup':
    "Someone opened a category inside the palette's old Collaborate tab (session tools like polls and votes). That tab was merged into Behaviours (since renamed Collaborate). No longer recorded.",
  'UI|Opened|Collaborators':
    "Someone opened the Collaborators dialog, either from a tab's presence stack or from a command.",
  'UI|Opened|IconGroup': "Someone opened a category inside the palette's Icons tab.",
  'UI|Opened|MindOutline': "Someone opened a mind map's outline to edit it as text.",
  'UI|Opened|PresentationSettings':
    "Someone opened the settings popover on the presentation's on-screen controls, while presenting.",
  'UI|Opened|PresenterNotes': 'Someone opened the speaker-notes card while presenting.',
  'UI|Opened|Settings': 'Someone opened the Settings dialog.',
  'UI|Opened|SettingsAccessibility':
    'Someone opened the Accessibility category in the Settings dialog.',
  'UI|Opened|SettingsAccount': 'Someone opened the Account category in the Settings dialog.',
  'UI|Opened|SettingsAi': 'Someone opened the AI Tools category in the Settings dialog.',
  'UI|Opened|SettingsAppearance': 'Someone opened the Appearance category in the Settings dialog.',
  'UI|Opened|SettingsControls': 'Someone opened the Controls category in the Settings dialog.',
  'UI|Opened|SettingsEditor': 'Someone opened the Editor category in the Settings dialog.',
  'UI|Opened|SettingsExperimental':
    'Someone opened the Experimental category in the Settings dialog. No longer recorded: the category is gone.',
  'UI|Opened|SettingsKeyboard': 'Someone opened the Keyboard category in the Settings dialog.',
  'UI|Opened|SettingsNotifications':
    'Someone opened the Notifications category in the Settings dialog.',
  'UI|Opened|SettingsPanels': 'Someone opened the Panels category in the Settings dialog.',
  'UI|Opened|SettingsPrivacy': 'Someone opened the Privacy category in the Settings dialog.',
  'UI|Opened|SettingsTours': 'Someone opened the Tours category in the Settings dialog.',
  'UI|Opened|SettingsTokens': 'Someone opened the API Tokens category in the Settings dialog.',
  'UI|Opened|Share': 'Someone opened the Share dialog.',
  'UI|Opened|Shortcuts': 'Someone opened the keyboard-shortcuts dialog.',
  'UI|Opened|SignInReasons':
    'Someone clicked "Learn more" on the guest sign-in banner to read why they should sign in. An earlier version of this event, before it recorded which surface (the editor or the Explorer) showed the banner. No longer recorded.',
  'UI|Opened|SignInReasonsEditor':
    'Someone clicked "Learn more" on the guest sign-in banner shown in the editor, opening the reasons-to-sign-in card. No longer recorded: the banner was removed.',
  'UI|Opened|SignInReasonsExplorer':
    'Someone clicked "Learn more" on the guest sign-in banner shown in the Explorer, opening the reasons-to-sign-in card. No longer recorded: the banner was removed.',
  'UI|Opened|NewDocumentMenu':
    "Someone opened the Explorer's New Document menu to choose what to start.",
  'UI|Opened|PageContents':
    "Someone opened Pages mode's Contents: every page of the tab in a list.",
  'UI|Used|PageContentsJump': "Someone went to a page from Pages mode's Contents list.",
  'UI|Used|PageSwipe':
    'Someone turned to the next or previous page in Pages mode with a short pan or a flick, the view gliding onto it.',
  'UI|Used|PageContentsReorder':
    "Someone dragged a page to a new place in Pages mode's Contents list.",
  'UI|Added|AllPageSlides':
    "Someone added every slide page of a tab to the deck at once, from the Slide Deck's Add All Slide Pages.",
  'UI|Opened|SlideDeck':
    "Someone opened the deck-building panel: the Slide Deck tool, or a Pages tab's Slides button.",
  'UI|Opened|SlideElementDetail':
    'While presenting, someone clicked an element on the slide to read its detail, such as a note or comment, without leaving presentation mode.',
  'UI|Opened|TechGroup': "Someone opened a category inside the palette's Technology tab.",
  'UI|Opened|ThemePicker': "Someone opened the tab's look-and-feel dialog on its Theme tab.",
  'UI|Opened|ToolbarExplorer':
    'In the Toolbar panel layout, someone clicked the top-left menu button to open the Explorer as a popover.',
  'UI|Opened|ToolbarMore':
    'In the Toolbar panel layout, someone clicked "More" to see every tile in the current palette category.',
  'UI|Opened|ToolbarSearch':
    'In the Toolbar panel layout, someone opened the Search at the far right of the palette strip to find an element by name.',
  'UI|Opened|ToolbarSearchOtherModes':
    "In the Toolbar strip's Search, someone expanded the elements that other editor modes offer.",
  'UI|Opened|ToolbarSearchUnavailable':
    "In the Toolbar strip's Search, someone expanded the elements bound to another mode's own tools, which this mode cannot add.",
  'UI|Opened|PowerUserOffer':
    'The one-time offer of power user mode appeared, after 20 editing days or 50 keyboard shortcuts on one device.',
  'UI|Used|PowerUserOffer': 'Someone accepted the power user mode offer, switching the mode on.',
  'UI|Declined|PowerUserOffer':
    'Someone said no thanks to the power user mode offer, or closed it.',
  'UI|Opened|NewVersionPrompt':
    'An open editor learned the server now serves a newer document format and offered "A new version of LiveDoc is ready".',
  'UI|Used|NewVersionPrompt':
    'Someone pressed Reload on the new version prompt; the editor reloads once their changes are saved.',
  'UI|Opened|AddTabMenu':
    'Someone opened the + menu to add a tab, a board, a sheet or a dashboard.',
  'UI|Opened|TourOffer':
    'The Diagram tour\'s offer card was shown on a Diagram tab, either automatically on a first document or replayed from Settings\' Tours › "Diagram Tour" ("Welcome", when it was the welcome tour, until October 2026). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|PagesTourOffer':
    'The Pages tour was offered: as its own card the first time someone worked in Pages mode, or replayed from Settings\' Tours › "Pages Tour". Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|AvatarTourOffer':
    'The Avatar tour was offered: as its own card the first time someone walked as an avatar, or replayed from Settings\' Tours › "Avatar Tour". Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|AvatarPanel':
    'Someone opened the Avatar panel from its button beside Undo and Redo, in Avatar mode.',
  'UI|Opened|LayerStackTourOffer':
    'The Layer Stack tour was offered, as a small Tour toolbar beside a selected layer stack (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|PyramidTourOffer':
    'The Pyramid tour was offered, as a small Tour toolbar beside a selected pyramid (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|FunnelTourOffer':
    'The Funnel tour was offered, as a small Tour toolbar beside a selected funnel (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|CycleTourOffer':
    'The Cycle tour was offered, as a small Tour toolbar beside a selected cycle (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|HubTourOffer':
    'The Hub and Spoke tour was offered, as a small Tour toolbar beside a selected hub and spoke (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|OnionTourOffer':
    'The Onion tour was offered, as a small Tour toolbar beside a selected onion (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|TimelineTourOffer':
    'The Timeline tour was offered, as a small Tour toolbar beside a selected timeline (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|ChevronsTourOffer':
    'The Chevrons tour was offered, as a small Tour toolbar beside a selected chevron process (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|MindMapTourOffer':
    'The Mind Map tour was offered, as a small Tour toolbar beside a selected mind map node (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|FlowchartTourOffer':
    'The Flowchart tour was offered, as a small Tour toolbar beside a selected flowchart step (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|OrgChartTourOffer':
    'The Org Chart tour was offered, as a small Tour toolbar beside a selected person in an org chart (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|SequenceTourOffer':
    'The Sequence tour was offered, as a small Tour toolbar beside a selected sequence diagram (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|ChartTourOffer':
    'The Chart tour was offered, as a small Tour toolbar beside a selected chart (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|StackTourOffer':
    'The Stack tour was offered, as a small Tour toolbar beside a selected stack (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|EntityTourOffer':
    'The Entity tour was offered, as a small Tour toolbar beside a selected entity (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|TabWindowTourOffer':
    'The Tab Window tour was offered, as a small Tour toolbar beside a selected tab window (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|LaneTourOffer':
    'The Lane tour was offered, as a small Tour toolbar beside a selected lane (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|BoundaryTourOffer':
    'The Boundary tour was offered, as a small Tour toolbar beside a selected boundary (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|DiagramKeyTourOffer':
    'The Diagram Key tour was offered, as a small Tour toolbar beside a selected diagram key (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|PortalTourOffer':
    'The Portal tour was offered, as a small Tour toolbar beside a selected portal (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|SankeyTourOffer':
    'The Sankey tour was offered, as a small Tour toolbar beside a selected Sankey diagram (counted once per visit). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|DrawTourOffer':
    'The Draw tour was offered: as its own card the first time someone worked in Draw mode, or replayed from Settings\' Tours › "Draw Tour". Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|FormTourOffer':
    'The Forms tour was offered: as its own card the first time an Editor opened a Form tab, or replayed from Show Me Around in the form cog or Settings\' Tours › "Forms Tour". Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|SpreadsheetTourOffer':
    "The Start Tour button in a spreadsheet's title row showed the Spreadsheet tour, once per page load.",
  'UI|Opened|WorkshopTourOffer':
    'The Workshop tour was offered: as its own card the first time someone worked in Workshop mode, or replayed from Settings\' Tours › "Workshop Tour". Until October 2026 it was also offered on the welcome tour\'s closing card ("Show me Workshop"). Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|PlanTourOffer':
    'The Plan tour\'s offer card was shown, the first time someone worked in Plan mode with a board or sheet open, or replayed from Settings\' Tours › "Plan Tour". Since 28 October 2026 this counts the Start Tour button in the bottom bar showing it, once per page load: tours no longer offer themselves.',
  'UI|Opened|activity':
    "Someone opened the help article about the Explorer's Inbox, from a help link or a search result.",
  'UI|Opened|api-tokens':
    'Someone opened the help article about API tokens, from a help link or a search result.',
  'UI|Opened|changing-theme':
    "Someone opened the help article about changing a tab's theme, from the Theme tab of the look-and-feel dialog or a search result.",
  'UI|Opened|choosing-fonts':
    'Someone opened the help article about choosing fonts, from the Font tab of the look-and-feel dialog or a search result.',
  'UI|Opened|connect-ai-mcp':
    'Someone opened the help article about connecting AI tools to the editor, from the AI panel or a search result.',
  'UI|Opened|image-gallery':
    'Someone opened the help article about the Image Gallery, from a help link or a search result.',
  'UI|Opened|import-tabs':
    'Someone opened the help article about importing tabs, from the Import Tab dialog or a search result.',
  'UI|Opened|minimap':
    'Someone opened the help article about the minimap, from a help link or a search result.',
  'UI|Opened|palette':
    'Someone opened the help article about the Palette, from a help link or a search result.',
  'UI|Opened|recent':
    "Someone opened the help article about the Explorer's Recent section, from a help link or a search result.",
  'UI|Opened|what-it-is':
    "Someone opened the help article explaining the editor's since-removed Activity panel (the change-log panel, not the Explorer section), from a help link or a search result.",
  'UI|Opened|your-first-diagram':
    'Someone opened the help article about building their first diagram, from the empty-canvas banner or a search result.',
  'UI|Removed|PaletteFavourite':
    'Someone removed a tile from their Favourites in the shape palette. No longer recorded: Favourites is gone.',
  'UI|Removed|Slide': 'Someone deleted a slide from the Slide Deck.',
  'UI|Searched|BehaviourSearch':
    "Someone searched within Session on Workshop mode's palette strip, across its groups of session tools. Earlier, a search within the palette's Collaborate tab (formerly Behaviours).",
  'UI|Searched|IconSearch': "Someone searched within the palette's Icons tab.",
  'UI|Searched|PaletteSearch':
    'Someone searched within their Favourites in the palette. No longer recorded: Favourites is gone.',
  'UI|Selected|WorkshopTourFromWelcome':
    "Someone pressed Show me Workshop on the welcome tour's closing card, going straight into the Workshop tour. Retired in October 2026, when the welcome tour became the Diagram tour and stopped running in Workshop.",
  'UI|Selected|PlanTourBoards':
    "Someone picked Boards on the Plan tour's first card, on a tab with both a board and a sheet (until October 2026, on every offer, touring an example board). Nothing sends this since 28 October 2026: the Start Tour button names one track and runs it.",
  'UI|Selected|PlanTourSheets':
    "Someone picked Spreadsheets on the Plan tour's first card, on a tab with both a board and a sheet (until October 2026, on every offer, touring an example sheet). Nothing sends this since 28 October 2026: the Start Tour button names one track and runs it.",
  // The Inbox was once the Activity row (docs/specs/013-workspace/explorer-structure.md#telemetry).
  'UI|Selected|Sidebar.Activity':
    "Someone picked the Activity row in the Explorer's sidebar, the row since renamed Inbox. No longer recorded: the row now counts as Inbox.",
  'UI|Selected|ExplorerPanel.Activity':
    "Someone picked the Activity row in the editor's Explorer panel, the row since renamed Inbox. No longer recorded: the row now counts as Inbox.",
  'UI|Selected|LiveImageTab':
    "Someone picked a specific tab from the dropdown in the Share dialog's Live Image menu, pointing the live-updating image at that tab instead of the default.",
  'UI|Selected|SignInBanner':
    'Someone clicked "Sign in" on the guest sign-in banner. An earlier version of this event, before it recorded which surface (the editor or the Explorer) showed the banner. No longer recorded.',
  'UI|Selected|SignInBannerEditor':
    'Someone clicked "Sign in" on the guest sign-in banner shown in the editor. No longer recorded: the banner was removed.',
  'UI|Selected|SignInBannerExplorer':
    'Someone clicked "Sign in" on the guest sign-in banner shown in the Explorer. No longer recorded: the banner was removed.',
  'UI|Started|Presentation': 'Someone started presenting: entering full-screen slideshow mode.',
  'UI|Started|Tour':
    "Someone clicked past the Diagram tour's first card (the welcome tour's, until October 2026), beginning the step-by-step walkthrough.",
  'UI|Started|CardTypeTour':
    'Someone pressed Show Me in the card type editor, starting its tour of making a card type.',
  'UI|Started|DashboardTour':
    'Someone pressed Show Me in Dashboard Settings, starting its tour of arranging and filling a dashboard.',
  'UI|Started|SlideTour':
    "Someone pressed Show Me in a slide page's panel, starting its tour of layouts, backgrounds, the deck and presenting.",
  'UI|Started|InfographicTour':
    "Someone pressed Show Me in an infographic page's panel, starting its tour of layouts, backgrounds and page size.",
  'UI|Started|ArticleTour':
    "Someone pressed Show Me in an article page's panel, starting its tour of writing and article style.",
  'UI|Started|LogoTour':
    "Someone pressed Show Me in a logo page's panel, starting its tour of the logo tools.",
  'UI|Started|PhotoReviewTour':
    'Someone pressed Show Me in the photo import review, starting its tour of checking the notes found on the wall.',
  'UI|Started|TabStyleTour':
    'Someone pressed Show Me in the Tab Style dialog, starting its tour of looks and fine-tuning.',
  'UI|Started|LayerStackTour':
    'Someone pressed Play on the Tour toolbar beside a selected layer stack, starting its tour.',
  'UI|Started|PyramidTour':
    'Someone pressed Play on the Tour toolbar beside a selected pyramid, starting its tour.',
  'UI|Started|FunnelTour':
    'Someone pressed Play on the Tour toolbar beside a selected funnel, starting its tour.',
  'UI|Started|CycleTour':
    'Someone pressed Play on the Tour toolbar beside a selected cycle, starting its tour.',
  'UI|Started|HubTour':
    'Someone pressed Play on the Tour toolbar beside a selected hub and spoke, starting its tour.',
  'UI|Started|OnionTour':
    'Someone pressed Play on the Tour toolbar beside a selected onion, starting its tour.',
  'UI|Started|TimelineTour':
    'Someone pressed Play on the Tour toolbar beside a selected timeline, starting its tour.',
  'UI|Started|ChevronsTour':
    'Someone pressed Play on the Tour toolbar beside a selected chevron process, starting its tour.',
  'UI|Started|MindMapTour':
    'Someone pressed Play on the Tour toolbar beside a selected mind map node, starting its tour.',
  'UI|Started|FlowchartTour':
    'Someone pressed Play on the Tour toolbar beside a selected flowchart step, starting its tour.',
  'UI|Started|OrgChartTour':
    'Someone pressed Play on the Tour toolbar beside a selected person in an org chart, starting its tour.',
  'UI|Started|SequenceTour':
    'Someone pressed Play on the Tour toolbar beside a selected sequence diagram, starting its tour.',
  'UI|Started|ChartTour':
    'Someone pressed Play on the Tour toolbar beside a selected chart, starting its tour.',
  'UI|Started|StackTour':
    'Someone pressed Play on the Tour toolbar beside a selected stack, starting its tour.',
  'UI|Started|EntityTour':
    'Someone pressed Play on the Tour toolbar beside a selected entity, starting its tour.',
  'UI|Started|TabWindowTour':
    'Someone pressed Play on the Tour toolbar beside a selected tab window, starting its tour.',
  'UI|Started|LaneTour':
    'Someone pressed Play on the Tour toolbar beside a selected lane, starting its tour.',
  'UI|Started|BoundaryTour':
    'Someone pressed Play on the Tour toolbar beside a selected boundary, starting its tour.',
  'UI|Started|DiagramKeyTour':
    'Someone pressed Play on the Tour toolbar beside a selected diagram key, starting its tour.',
  'UI|Started|PortalTour':
    'Someone pressed Play on the Tour toolbar beside a selected portal, starting its tour.',
  'UI|Started|SankeyTour':
    'Someone pressed Play on the Tour toolbar beside a selected Sankey diagram, starting its tour.',
  'UI|Started|SankeyFlowsTour':
    "Someone pressed Show Me in a Sankey's Flows dialog, starting its tour of writing flows.",
  'UI|Started|ShareTour':
    'Someone pressed Show Me in the Share dialog, starting its tour of issuing and managing passes.',
  'UI|Started|PagesTour':
    "Someone pressed Yes on the Pages tour's first card, beginning its walkthrough of the pages.",
  'UI|Started|AvatarTour':
    "Someone pressed Yes on the Avatar tour's first card, beginning its walkthrough of Avatar mode.",
  'UI|Started|DrawTour':
    "Someone pressed Yes on the Draw tour's first card, beginning its walkthrough of the dock.",
  'UI|Started|FormTour':
    "Someone pressed Yes on the Forms tour's first card, beginning its walkthrough of the form builder.",
  'UI|Started|SpreadsheetTour':
    'Someone pressed Start Spreadsheets Tour, or turned its Settings row back on, beginning its walk round a spreadsheet.',
  'UI|Started|WorkshopTour':
    "Someone pressed Show me around on the Workshop tour's first card, beginning its walkthrough of the session kit.",
  'UI|Started|PlanTour':
    'Someone started the Plan tour from its first card, beginning its walkthrough of their own board or sheet (an example one until October 2026).',
  'UI|Toggled|ActivityRevertPreviewOff':
    'Someone turned off the hover preview that showed what a change would look like before reverting it, in the since-removed Activity panel settings.',
  'UI|Toggled|ActivityRevertPreviewOn':
    'Someone turned on the hover preview that showed what a change would look like before reverting it, in the since-removed Activity panel settings.',
  'UI|Toggled|AlignmentGuidesOff':
    'Someone turned off the alignment guides that appear while dragging elements, in Settings > Editor.',
  'UI|Toggled|AlignmentGuidesOn':
    'Someone turned on the alignment guides that appear while dragging elements, in Settings > Editor.',
  'UI|Toggled|AutoRebindOff': 'Someone turned off auto-attach for arrows, in Settings > Editor.',
  'UI|Toggled|AutoRebindOn': 'Someone turned on auto-attach for arrows, in Settings > Editor.',
  'UI|Toggled|Dark': "Someone set the editor's appearance to Dark.",
  'UI|Toggled|ExplorerViewCard':
    'Someone switched the Explorer to Card view, showing a large preview of each document.',
  'UI|Toggled|ExplorerViewDetails':
    'Someone switched the Explorer to Details view, a sortable table of type, comments, access, size and dates.',
  'UI|Toggled|ExplorerViewList':
    'Someone switched the Explorer to List view, showing documents as compact rows.',
  'UI|Toggled|HiddenLayersExport':
    'Someone turned on including hidden layers when exporting an image.',
  'UI|Toggled|IsometricExport':
    'Someone turned on tilting an exported image into the isometric projection.',
  'UI|Toggled|LayerCountOff':
    'Someone turned off the element-count badge on each layer, in Settings > Panels.',
  'UI|Toggled|LayerCountOn':
    'Someone turned on the element-count badge on each layer, in Settings > Panels.',
  'UI|Toggled|LayerHoverPreviewOff':
    "Someone turned off previewing a layer's contents on hover, in Settings > Panels.",
  'UI|Toggled|LayerHoverPreviewOn':
    "Someone turned on previewing a layer's contents on hover, in Settings > Panels.",
  'UI|Toggled|LayerPreviewOff':
    'Someone turned off layer thumbnails in the Layers panel, in Settings > Panels.',
  'UI|Toggled|LayerPreviewOn':
    'Someone turned on layer thumbnails in the Layers panel, in Settings > Panels.',
  'UI|Toggled|Light': "Someone set the editor's appearance to Light.",
  'UI|Toggled|MapDimOff':
    'Someone turned off dimming the part of the minimap outside the current view.',
  'UI|Toggled|MapDimOn':
    'Someone turned on dimming the part of the minimap outside the current view.',
  'UI|Toggled|MiddleMousePanOff':
    'Someone turned off panning the canvas by holding the middle mouse button, in Settings > Controls.',
  'UI|Toggled|MiddleMousePanOn':
    'Someone turned on panning the canvas by holding the middle mouse button, in Settings > Controls.',
  'UI|Toggled|MinimalPanelsOff':
    'Someone switched the panel layout back to Floating, from the quick toggle rather than the Settings dialog. No longer recorded: the Minimal layout was removed.',
  'UI|Toggled|MinimalPanelsOn':
    'Someone switched the panel layout to Minimal, from the quick toggle rather than the Settings dialog. No longer recorded: the Minimal layout was removed.',
  'UI|Toggled|MinimapOff': 'Someone turned off the minimap, in Settings > Editor.',
  'UI|Toggled|DockButtonNamesOff':
    'Someone turned off Button Labels in Settings > Appearance, so the bottom-right buttons show icons alone on a wide desktop.',
  'UI|Toggled|DockButtonNamesOn':
    'Someone turned Button Labels back on in Settings > Appearance, naming the bottom-right buttons beside their icons on a wide desktop.',
  'UI|Toggled|MinimapOn': 'Someone turned on the minimap, in Settings > Editor.',
  'UI|Toggled|HomeBannerOff':
    "Someone hid Explorer Home's banner, from its close button or Settings > Documents. The banner was retired in October 2026; no longer recorded.",
  'UI|Toggled|HomeBannerOn':
    "Someone turned Explorer Home's banner back on, in Settings > Documents. The banner was retired in October 2026; no longer recorded.",
  'UI|Toggled|NotificationsOff':
    'Someone turned off in-editor toast notifications, in Settings > Notifications.',
  'UI|Toggled|NotificationsOn':
    'Someone turned on in-editor toast notifications, in Settings > Notifications.',
  'UI|Toggled|NotifyActionAssignedOff':
    'Someone turned off the email that arrives when a teammate assigns them an action, in Settings > Notifications.',
  'UI|Toggled|NotifyActionAssignedOn':
    'Someone turned on the email that arrives when a teammate assigns them an action, in Settings > Notifications.',
  'UI|Toggled|ShowProfilePictureOff':
    'Someone stopped showing their profile picture to collaborators, in Settings > Account.',
  'UI|Toggled|ShowProfilePictureOn':
    'Someone started showing their profile picture to collaborators again, in Settings > Account.',
  'UI|Toggled|NotifyFormResponsesOff':
    'Someone turned off the email they get when somebody fills in one of their forms.',
  'UI|Toggled|NotifyFormResponsesOn':
    'Someone turned back on the email they get when somebody fills in one of their forms.',
  'UI|Toggled|NotifyTextDocumentsOff':
    'Someone turned off every email about comments and changes in text documents, in Settings > Notifications.',
  'UI|Toggled|NotifyTextDocumentsOn':
    'Someone turned back on the emails about comments and changes in text documents, in Settings > Notifications.',
  'UI|Toggled|NotifyMentionsOff':
    'Someone turned off the email that arrives when a teammate @-mentions them in a comment, in Settings > Notifications.',
  'UI|Toggled|NotifyMentionsOn':
    'Someone turned on the email that arrives when a teammate @-mentions them in a comment, in Settings > Notifications.',
  'UI|Toggled|NotifyCommentsOff':
    'Someone turned off the email that arrives when someone comments on a document they own, in Settings > Notifications.',
  'UI|Toggled|NotifyCommentsOn':
    'Someone turned on the email that arrives when someone comments on a document they own, in Settings > Notifications.',
  'UI|Toggled|NotifyDocumentJoinOff':
    'Someone turned off the email that arrives when a new person opens one of their shared documents, in Settings > Notifications.',
  'UI|Toggled|NotifyDocumentJoinOn':
    'Someone turned on the email that arrives when a new person opens one of their shared documents, in Settings > Notifications.',
  'UI|Toggled|NotifyInviteResponseOff':
    'Someone turned off the email that arrives when a team invite they sent is accepted or declined, in Settings > Notifications.',
  'UI|Toggled|NotifyInviteResponseOn':
    'Someone turned on the email that arrives when a team invite they sent is accepted or declined, in Settings > Notifications.',
  'UI|Toggled|NotifyMilestonesOff':
    'Someone turned off milestone emails, in Settings > Notifications.',
  'UI|Toggled|NotifyMilestonesOn':
    'Someone turned on milestone emails, in Settings > Notifications.',
  'UI|Toggled|NotifyTipsOff':
    'Someone turned off the occasional tips-and-check-in emails, in Settings > Notifications.',
  'UI|Toggled|NotifyTipsOn':
    'Someone turned on the occasional tips-and-check-in emails, in Settings > Notifications.',
  'UI|Toggled|PaletteFavouritesEdit':
    'Someone entered reordering or editing mode for their palette Favourites. No longer recorded: Favourites is gone.',
  'UI|Toggled|PatternExport':
    "Someone turned on painting the tab's background pattern into an exported image.",
  'UI|Toggled|QuickAddHoverOff':
    'Someone turned off quick-add on hover in the palette, in Settings > Editor.',
  'UI|Toggled|QuickAddHoverOn':
    'Someone turned on quick-add on hover in the palette, in Settings > Editor.',
  'UI|Toggled|PagesModeOff':
    'Someone turned off Pages mode, in Settings > Experimental. No longer recorded: Pages mode is always offered.',
  'UI|Toggled|PagesModeOn':
    'Someone turned on Pages mode, in Settings > Experimental. No longer recorded: Pages mode is always offered.',
  'UI|Toggled|PlanModeOff':
    'Someone turned off Plan mode, in Settings > Experimental. No longer recorded: Plan mode is always offered.',
  'UI|Toggled|PlanModeOn':
    'Someone turned on Plan mode, in Settings > Experimental. No longer recorded: Plan mode is always offered.',
  'UI|Toggled|HideCursorsOff':
    'Someone showed other people\u2019s cursors again on their screen, in Settings > Collaborate or the Collaborators window.',
  'UI|Toggled|HideCursorsOn':
    'Someone hid other people\u2019s cursors and names on their screen, in Settings > Collaborate or the Collaborators window.',
  'UI|Toggled|ReduceMotionOff': 'Someone turned off reduced motion, in Settings > Accessibility.',
  'UI|Toggled|ReduceMotionOn': 'Someone turned on reduced motion, in Settings > Accessibility.',
  'UI|Toggled|ShortcutsOff': 'Someone turned off keyboard shortcuts, in Settings > Keyboard.',
  'UI|Toggled|ShortcutsOn': 'Someone turned on keyboard shortcuts, in Settings > Keyboard.',
  'UI|Toggled|SkipLocationStepOff':
    'Someone turned off skipping the Location step, in Settings > Documents, so the New Document wizard asks where each document goes again.',
  'UI|Toggled|SkipLocationStepOn':
    'Someone ticked "Always save new documents in <place> and skip this step" on the New Document wizard\'s Location step.',
  'UI|Toggled|SlideHidden':
    'Someone hid a slide from the presentation run, without deleting it, in the Slide Deck panel.',
  'UI|Toggled|SlideShown':
    'Someone unhid a slide, putting it back into the presentation run, in the Slide Deck panel.',
  'UI|Toggled|System': "Someone set the editor's appearance to follow the system.",
  'UI|Toggled|TemplateModeAll':
    'Someone set the New Document template filter back to Everything, showing templates for every mode.',
  'UI|Toggled|TemplateModeDiagram':
    'Someone narrowed the New Document templates to the ones that open in Diagram mode.',
  'UI|Toggled|TemplateModeDraw':
    'Someone narrowed the New Document templates to the ones that open in Draw mode.',
  'UI|Toggled|TemplateModePages':
    'Someone narrowed the New Document templates to the ones that open in Pages mode.',
  'UI|Toggled|TemplateModePlan':
    'Someone narrowed the New Document templates to the ones that open in Plan mode.',
  'UI|Toggled|TemplateModeWorkshop':
    'Someone narrowed the New Document templates to the ones that open in Workshop mode.',
  'UI|Toggled|TemplateShelfCollapsed':
    'Someone put the New Document template shelf back to a carousel, with the other categories as a grid.',
  'UI|Toggled|TemplateShelfExpanded':
    'Someone expanded the New Document template shelf to show every template in the category, with the other categories as a carousel.',
  'UI|Toggled|TelemetryOff':
    'Someone opted out of sending anonymous usage events, in Settings > Privacy.',
  'UI|Toggled|TelemetryOn':
    'Someone opted in to sending anonymous usage events, in Settings > Privacy.',
  'UI|Toggled|TourSeenOff':
    'Someone switched on Tours › "Diagram Tour" ("Welcome" until October 2026) in Settings, marking the Diagram tour as not yet seen and relaunching it on a Diagram tab.',
  'UI|Toggled|TourSeenOn':
    'Someone switched off Tours › "Diagram Tour" ("Welcome" until October 2026) in Settings, or the tour resolved on its own, marking it as seen so it won\'t be offered again.',
  'UI|Toggled|PagesTourSeenOff':
    'Someone switched on Tours › "Pages Tours" in Settings (the switch over every kind of page; "Pages Tour" until October 2026), so every kind\'s Pages tour is offered again.',
  'UI|Toggled|PagesTourSeenOn':
    'Someone switched off Tours › "Pages Tours" in Settings (the switch over every kind of page; "Pages Tour" until October 2026), answering every kind\'s Pages tour.',
  'UI|Toggled|SlidesTourSeenOff':
    'Someone switched on Tours › "Slides Tour" in Settings, so the Pages tour\'s slides track is offered again.',
  'UI|Toggled|SlidesTourSeenOn':
    'Someone switched off Tours › "Slides Tour" in Settings, marking the Pages tour\'s slides track as answered.',
  'UI|Toggled|InfographicTourSeenOff':
    'Someone switched on Tours › "Infographic Tour" in Settings, so the Pages tour\'s infographic track is offered again.',
  'UI|Toggled|InfographicTourSeenOn':
    'Someone switched off Tours › "Infographic Tour" in Settings, marking the Pages tour\'s infographic track as answered.',
  'UI|Toggled|ArticleTourSeenOff':
    'Someone switched on Tours › "Article Tour" in Settings, so the Pages tour\'s article track is offered again.',
  'UI|Toggled|ArticleTourSeenOn':
    'Someone switched off Tours › "Article Tour" in Settings, marking the Pages tour\'s article track as answered.',
  'UI|Toggled|LogoTourSeenOff':
    'Someone switched on Tours › "Logo Tour" in Settings, so the Pages tour\'s logo track is offered again.',
  'UI|Toggled|LogoTourSeenOn':
    'Someone switched off Tours › "Logo Tour" in Settings, marking the Pages tour\'s logo track as answered.',
  'UI|Toggled|AvatarTourSeenOff':
    'Someone switched on Tours › "Avatar Tour" in Settings, marking the Avatar tour as not yet seen.',
  'UI|Toggled|AvatarTourSeenOn':
    'Someone switched off Tours › "Avatar Tour" in Settings, marking the Avatar tour as seen.',
  'UI|Toggled|ElementToursSeenOff':
    'Someone switched on Tours › Element Tours in Settings, so every element tour is offered again.',
  'UI|Toggled|ElementToursSeenOn':
    'Someone switched off Tours › Element Tours in Settings, so no element tour is offered.',
  'UI|Toggled|LayerStackTourSeenOff':
    'Someone switched on Tours › Element Tours › "Layer Stack Tour" in Settings, so it is offered again.',
  'UI|Toggled|LayerStackTourSeenOn':
    'Someone switched off Tours › Element Tours › "Layer Stack Tour" in Settings, so it is not offered.',
  'UI|Toggled|PyramidTourSeenOff':
    'Someone switched on Tours › Element Tours › "Pyramid Tour" in Settings, so it is offered again.',
  'UI|Toggled|PyramidTourSeenOn':
    'Someone switched off Tours › Element Tours › "Pyramid Tour" in Settings, so it is not offered.',
  'UI|Toggled|FunnelTourSeenOff':
    'Someone switched on Tours › Element Tours › "Funnel Tour" in Settings, so it is offered again.',
  'UI|Toggled|FunnelTourSeenOn':
    'Someone switched off Tours › Element Tours › "Funnel Tour" in Settings, so it is not offered.',
  'UI|Toggled|CycleTourSeenOff':
    'Someone switched on Tours › Element Tours › "Cycle Tour" in Settings, so it is offered again.',
  'UI|Toggled|CycleTourSeenOn':
    'Someone switched off Tours › Element Tours › "Cycle Tour" in Settings, so it is not offered.',
  'UI|Toggled|HubTourSeenOff':
    'Someone switched on Tours › Element Tours › "Hub and Spoke Tour" in Settings, so it is offered again.',
  'UI|Toggled|HubTourSeenOn':
    'Someone switched off Tours › Element Tours › "Hub and Spoke Tour" in Settings, so it is not offered.',
  'UI|Toggled|OnionTourSeenOff':
    'Someone switched on Tours › Element Tours › "Onion Tour" in Settings, so it is offered again.',
  'UI|Toggled|OnionTourSeenOn':
    'Someone switched off Tours › Element Tours › "Onion Tour" in Settings, so it is not offered.',
  'UI|Toggled|TimelineTourSeenOff':
    'Someone switched on Tours › Element Tours › "Timeline Tour" in Settings, so it is offered again.',
  'UI|Toggled|TimelineTourSeenOn':
    'Someone switched off Tours › Element Tours › "Timeline Tour" in Settings, so it is not offered.',
  'UI|Toggled|ChevronsTourSeenOff':
    'Someone switched on Tours › Element Tours › "Chevrons Tour" in Settings, so it is offered again.',
  'UI|Toggled|ChevronsTourSeenOn':
    'Someone switched off Tours › Element Tours › "Chevrons Tour" in Settings, so it is not offered.',
  'UI|Toggled|MindMapTourSeenOff':
    'Someone switched on Tours › Element Tours › "Mind Map Tour" in Settings, so it is offered again.',
  'UI|Toggled|MindMapTourSeenOn':
    'Someone switched off Tours › Element Tours › "Mind Map Tour" in Settings, so it is not offered.',
  'UI|Toggled|FlowchartTourSeenOff':
    'Someone switched on Tours › Element Tours › "Flowchart Tour" in Settings, so it is offered again.',
  'UI|Toggled|FlowchartTourSeenOn':
    'Someone switched off Tours › Element Tours › "Flowchart Tour" in Settings, so it is not offered.',
  'UI|Toggled|OrgChartTourSeenOff':
    'Someone switched on Tours › Element Tours › "Org Chart Tour" in Settings, so it is offered again.',
  'UI|Toggled|OrgChartTourSeenOn':
    'Someone switched off Tours › Element Tours › "Org Chart Tour" in Settings, so it is not offered.',
  'UI|Toggled|SequenceTourSeenOff':
    'Someone switched on Tours › Element Tours › "Sequence Tour" in Settings, so it is offered again.',
  'UI|Toggled|SequenceTourSeenOn':
    'Someone switched off Tours › Element Tours › "Sequence Tour" in Settings, so it is not offered.',
  'UI|Toggled|ChartTourSeenOff':
    'Someone switched on Tours › Element Tours › "Chart Tour" in Settings, so it is offered again.',
  'UI|Toggled|ChartTourSeenOn':
    'Someone switched off Tours › Element Tours › "Chart Tour" in Settings, so it is not offered.',
  'UI|Toggled|StackTourSeenOff':
    'Someone switched on Tours › Element Tours › "Stack Tour" in Settings, so it is offered again.',
  'UI|Toggled|StackTourSeenOn':
    'Someone switched off Tours › Element Tours › "Stack Tour" in Settings, so it is not offered.',
  'UI|Toggled|EntityTourSeenOff':
    'Someone switched on Tours › Element Tours › "Entity Tour" in Settings, so it is offered again.',
  'UI|Toggled|EntityTourSeenOn':
    'Someone switched off Tours › Element Tours › "Entity Tour" in Settings, so it is not offered.',
  'UI|Toggled|TabWindowTourSeenOff':
    'Someone switched on Tours › Element Tours › "Tab Window Tour" in Settings, so it is offered again.',
  'UI|Toggled|TabWindowTourSeenOn':
    'Someone switched off Tours › Element Tours › "Tab Window Tour" in Settings, so it is not offered.',
  'UI|Toggled|LaneTourSeenOff':
    'Someone switched on Tours › Element Tours › "Lane Tour" in Settings, so it is offered again.',
  'UI|Toggled|LaneTourSeenOn':
    'Someone switched off Tours › Element Tours › "Lane Tour" in Settings, so it is not offered.',
  'UI|Toggled|BoundaryTourSeenOff':
    'Someone switched on Tours › Element Tours › "Boundary Tour" in Settings, so it is offered again.',
  'UI|Toggled|BoundaryTourSeenOn':
    'Someone switched off Tours › Element Tours › "Boundary Tour" in Settings, so it is not offered.',
  'UI|Toggled|DiagramKeyTourSeenOff':
    'Someone switched on Tours › Element Tours › "Diagram Key Tour" in Settings, so it is offered again.',
  'UI|Toggled|DiagramKeyTourSeenOn':
    'Someone switched off Tours › Element Tours › "Diagram Key Tour" in Settings, so it is not offered.',
  'UI|Toggled|PortalTourSeenOff':
    'Someone switched on Tours › Element Tours › "Portal Tour" in Settings, so it is offered again.',
  'UI|Toggled|PortalTourSeenOn':
    'Someone switched off Tours › Element Tours › "Portal Tour" in Settings, so it is not offered.',
  'UI|Toggled|SankeyTourSeenOff':
    'Someone switched on Tours › Element Tours › "Sankey Diagram Tour" in Settings, so it is offered again.',
  'UI|Toggled|SankeyTourSeenOn':
    'Someone switched off Tours › Element Tours › "Sankey Diagram Tour" in Settings, so it is not offered.',
  'UI|Toggled|DrawTourSeenOff':
    'Someone switched on Tours › "Draw Tour" in Settings, marking the Draw tour as not yet seen.',
  'UI|Toggled|DrawTourSeenOn':
    'Someone switched off Tours › "Draw Tour" in Settings, marking the Draw tour as seen.',
  'UI|Toggled|FormTourSeenOff':
    'Someone switched on Tours › "Forms Tour" in Settings, marking the Forms tour as not yet seen.',
  'UI|Toggled|FormTourSeenOn':
    'Someone switched off Tours › "Forms Tour" in Settings, marking the Forms tour as seen.',
  'UI|Toggled|SpreadsheetTourSeenOff':
    'Someone switched on Tours › "Spreadsheets Tour" in Settings, marking the Spreadsheet tour as not yet seen.',
  'UI|Toggled|SpreadsheetTourSeenOn':
    'Someone switched off Tours › "Spreadsheets Tour" in Settings, marking the Spreadsheet tour as seen.',
  'UI|Toggled|WorkshopTourSeenOff':
    'Someone switched on Tours › "Workshop Tour" in Settings, marking the Workshop tour as not yet seen.',
  'UI|Toggled|WorkshopTourSeenOn':
    'Someone switched off Tours › "Workshop Tour" in Settings, marking the Workshop tour as seen.',
  'UI|Toggled|PlanTourSeenOff':
    'Someone switched on Tours › "Plan Tours" in Settings (the switch over Boards Tour, Sheets Tour and Dashboards Tour; "Plan Tour" until October 2026), so each is offered again.',
  'UI|Toggled|PlanTourSeenOn':
    'Someone switched off Tours › "Plan Tours" in Settings (the switch over Boards Tour, Sheets Tour and Dashboards Tour; "Plan Tour" until October 2026), answering each.',
  'UI|Toggled|BoardsTourSeenOff':
    'Someone switched on Tours › "Boards Tour" in Settings, so the Plan tour\'s boards track is offered again.',
  'UI|Toggled|BoardsTourSeenOn':
    'Someone switched off Tours › "Boards Tour" in Settings, marking the Plan tour\'s boards track as answered.',
  'UI|Toggled|SheetsTourSeenOff':
    'Someone switched on Tours › "Sheets Tour" in Settings, so the Plan tour\'s sheets track is offered again.',
  'UI|Toggled|SheetsTourSeenOn':
    'Someone switched off Tours › "Sheets Tour" in Settings, marking the Plan tour\'s sheets track as answered.',
  'UI|Toggled|DashboardsTourSeenOff':
    'Someone switched on Tours › "Dashboards Tour" in Settings, so the Dashboards tour is offered again on a dashboard.',
  'UI|Toggled|DashboardsTourSeenOn':
    'Someone switched off Tours › "Dashboards Tour" in Settings, marking the Dashboards tour as answered.',
  'UI|Opened|DashboardTourOffer':
    'The Dashboards tour offered itself, the first time an Editor had a dashboard open in Plan.',
  'UI|Closed|DashboardTourOffer': 'Someone declined the Dashboards tour from its welcome card.',
  'UI|Toggled|LandscapeBarsOff':
    'Someone folded the header and the tab bar away again from the handle on a phone held sideways, giving the canvas the whole screen.',
  'UI|Toggled|LandscapeBarsOn':
    'Someone showed the header and the tab bar from the handle on a phone held sideways, where they fold away so the canvas fills the screen.',
  'UI|Toggled|ZenModeOff': "Someone turned off zen mode, restoring the editor's chrome.",
  'UI|Toggled|ZenModeOn':
    "Someone turned on zen mode, hiding the editor's chrome for a distraction-free canvas.",
  'UI|Used|JustDraw':
    'Someone landed on the New Document page through a link that skips the wizard and goes straight into a blank document.',
  'UI|Used|NewDocumentBlank':
    "Someone made a blank document from the Explorer's New Document menu or its button, opening empty with no template picker.",
  'UI|Used|NewDocumentFile': "Someone chose Open a PDF file in the Explorer's New Document menu.",
  'UI|Used|NewDocumentTemplate':
    "Someone made a document from one of the templates in the Explorer's New Document menu.",
  'UI|Used|StartOtherMode':
    "Someone searching an empty tab's start chose a template the search found in another mode, which switched the tab to that mode.",
  'UI|Used|TemplateLink':
    'Someone landed on the New Document page through a link that skips the wizard and goes straight into a specific template.',
  'UI|View|PagesTourStepPageName':
    'The Pages tour reached its "Your Pages" step, on the first page\'s name.',
  'UI|View|PagesTourStepPageSettings':
    'The Pages tour reached its "Page Settings" step, on the first page\'s cog.',
  'UI|View|PagesTourStepAddPage':
    'The Pages tour reached its "Add a Page" step, on the + after the last page.',
  'UI|View|PagesTourStepSlides':
    'The Pages tour reached its "Slides" step, on the Slides button in the bottom-right cluster.',
  'UI|View|PagesTourStepOutro':
    'The Pages tour reached its closing "You\'re ready to make pages" card.',
  'UI|View|PagesTourStepSlideLayouts':
    'The Pages tour\'s slides track reached its "Choose a Layout" step, with the slide\'s Layout popover open.',
  'UI|View|PagesTourStepSlideBackground':
    'The Pages tour\'s slides track reached its "Change the Background" step, with the slide\'s Background popover open.',
  'UI|View|PagesTourStepSlideDeck':
    'The Pages tour\'s slides track reached its "Add It to the Deck" step, on the slide\'s deck button (retired in October 2026 for the speaker notes step: every slide of a deck is in it already).',
  'UI|View|PagesTourStepSlideNotes':
    'The Pages tour\'s slides track reached its "Write Your Speaker Notes" step, with the slide\'s notes popover open.',
  'UI|View|PagesTourStepSlideAddPage':
    'The Pages tour\'s slides track reached its "Add Another Slide" step, on the + after the last page.',
  'UI|View|PagesTourStepSlidePresent':
    'The Pages tour\'s slides track reached its "Present" step, with the Slide Deck open.',
  'UI|View|PagesTourStepSlideOutro':
    'The Pages tour\'s slides track reached its closing "You\'re ready to present" card.',
  'UI|View|PagesTourStepInfographicPageName':
    'The Pages tour\'s infographic track reached its "Your Page" step, on the page\'s name.',
  'UI|View|PagesTourStepInfographicLayouts':
    'The Pages tour\'s infographic track reached its "Start From a Layout" step, with the page\'s Layout popover open.',
  'UI|View|PagesTourStepInfographicBackground':
    'The Pages tour\'s infographic track reached its "Change the Background" step, with the page\'s Background popover open.',
  'UI|View|PagesTourStepInfographicPageSize':
    'The Pages tour\'s infographic track reached its "Page Size" step, with the page\'s settings open.',
  'UI|View|PagesTourStepInfographicAddPage':
    'The Pages tour\'s infographic track reached its "Add a Page" step, on the + after the last page.',
  'UI|View|PagesTourStepInfographicPresent':
    'The Pages tour\'s infographic track reached its "Present It" step, with the Slide Deck open.',
  'UI|View|PagesTourStepInfographicOutro':
    'The Pages tour\'s infographic track reached its closing "You\'re ready to make pages" card.',
  'UI|View|PagesTourStepArticleWrite':
    'The Pages tour\'s article track reached its "Write on the Page" step, on the article page.',
  'UI|View|PagesTourStepArticleToolbar':
    'The Pages tour\'s article track reached its "The Page Toolbar" step.',
  'UI|View|PagesTourStepArticleStyle':
    'The Pages tour\'s article track reached its "Article Style" step, with the page\'s Style settings open.',
  'UI|View|PagesTourStepArticleText':
    'The Pages tour\'s article track reached its "Fonts and Spacing" step, with the page\'s Text settings open.',
  'UI|View|PagesTourStepArticleOutro':
    'The Pages tour\'s article track reached its closing "You\'re ready to write" card.',
  'UI|View|PagesTourStepLogoLayouts':
    'The Pages tour\'s logo track reached its "Start From a Logo Layout" step, with the page\'s Layouts open.',
  'UI|View|PagesTourStepLogoGuides':
    'The Pages tour\'s logo track reached its "Draw on Guides" step, on the Guides button.',
  'UI|View|PagesTourStepLogoMirror':
    'The Pages tour\'s logo track reached its "Mirror As You Draw" step, on the Mirror button.',
  'UI|View|PagesTourStepLogoCombine':
    'The Pages tour\'s logo track reached its "Combine Shapes" step.',
  'UI|View|PagesTourStepLogoOutro':
    'The Pages tour\'s logo track reached its closing "That Is a Logo Page" card.',
  'UI|View|AvatarTourStepAvatarButton':
    'The Avatar tour reached its "Your Avatar" step, on the Avatar button.',
  'UI|View|AvatarTourStepCharacter':
    'The Avatar tour reached its "Make It Yours" step, on the character sheet.',
  'UI|View|AvatarTourStepActions': 'The Avatar tour reached its "Behaviour and Reactions" step.',
  'UI|View|AvatarTourStepMessage':
    'The Avatar tour reached its "Say Something" step, on Send a Message.',
  'UI|View|AvatarTourStepPush':
    'The Avatar tour reached its "Give Someone a Push" step, on the person\'s own character.',
  'UI|View|AvatarTourStepOutro':
    'The Avatar tour reached its closing "You\'re Ready to Roam" card.',
  'UI|View|LayerStackTourStepLayers':
    'The Layer Stack tour reached its "One Element, Many Layers" step, on the whole stack.',
  'UI|View|LayerStackTourStepEdit':
    'The Layer Stack tour reached its "Type Over a Layer" step, on the top layer\'s name.',
  'UI|View|LayerStackTourStepNotes':
    'The Layer Stack tour reached its "Side Notes" step, on a layer\'s side note.',
  'UI|View|LayerStackTourStepAdd':
    'The Layer Stack tour reached its "Add a Layer" step, with the "+" ring open on Add Layer.',
  'UI|View|LayerStackTourStepRows':
    'The Layer Stack tour reached its "Reorder in the Menu" step, on the selection toolbar\'s More button.',
  'UI|View|LayerStackTourStepColours':
    'The Layer Stack tour reached its "One Colour, a Whole Ramp" step, on the bottom layer.',
  'UI|View|LayerStackTourStepAnimate':
    'The Layer Stack tour reached its "Build It Up" step, playing the Build animation on the stack.',
  'UI|View|LayerStackTourStepOutro':
    'The Layer Stack tour reached its closing "That Is a Layer Stack" card.',
  'UI|View|PyramidTourStepTiers':
    'The Pyramid tour reached its "Tiers Cut From One Triangle" step, on the whole pyramid.',
  'UI|View|PyramidTourStepEdit':
    'The Pyramid tour reached its "Type Over a Tier" step, on the first tier\'s name.',
  'UI|View|PyramidTourStepAdd':
    'The Pyramid tour reached its "Add a Tier" step, with the "+" ring open on Add Tier.',
  'UI|View|PyramidTourStepShape':
    'The Pyramid tour reached its "Pyramid, Inverted or Funnel" step, on the selection toolbar\'s More button.',
  'UI|View|PyramidTourStepColours':
    'The Pyramid tour reached its "From the Accent Down" step, on the last tier.',
  'UI|View|PyramidTourStepAnimate':
    'The Pyramid tour reached its Build step, playing the Build animation on the pyramid.',
  'UI|View|PyramidTourStepOutro': 'The Pyramid tour reached its closing card.',
  'UI|View|FunnelTourStepStages':
    'The Funnel tour reached its "Narrowing Stage by Stage" step, on the whole funnel.',
  'UI|View|FunnelTourStepEdit':
    'The Funnel tour reached its "Type Over a Stage" step, on the first band\'s name.',
  'UI|View|FunnelTourStepValues':
    'The Funnel tour reached its "A Number on Each Band" step, on a band\'s value.',
  'UI|View|FunnelTourStepAdd':
    'The Funnel tour reached its "Add a Stage" step, with the "+" ring open on Add Tier.',
  'UI|View|FunnelTourStepShape':
    'The Funnel tour reached its "Funnel, Pyramid or Inverted" step, on the selection toolbar\'s More button.',
  'UI|View|FunnelTourStepColours':
    'The Funnel tour reached its "From the Accent Down" step, on the last band.',
  'UI|View|FunnelTourStepAnimate':
    'The Funnel tour reached its "Pour It In" step, playing the Build animation on the funnel.',
  'UI|View|FunnelTourStepOutro': 'The Funnel tour reached its closing "That Is a Funnel" card.',
  'UI|View|CycleTourStepLoop':
    'The Cycle tour reached its "A Loop, Clockwise" step, on the whole cycle.',
  'UI|View|CycleTourStepFirst':
    'The Cycle tour reached its "Where It Starts" step, on the first step.',
  'UI|View|CycleTourStepCentre':
    'The Cycle tour reached its "Name the Loop" step, on the words in the middle.',
  'UI|View|CycleTourStepAdd':
    'The Cycle tour reached its "Add a Step" step, with the "+" ring open on Add Step.',
  'UI|View|CycleTourStepRows':
    'The Cycle tour reached its "Reorder in the Menu" step, on the selection toolbar\'s More button.',
  'UI|View|CycleTourStepAnimate':
    'The Cycle tour reached its "Set It Turning" step, playing the Flow animation on the cycle.',
  'UI|View|CycleTourStepOutro': 'The Cycle tour reached its closing "That Is a Cycle" card.',
  'UI|View|HubTourStepHub':
    'The Hub and Spoke tour reached its "One Thing in the Middle" step, on the hub.',
  'UI|View|HubTourStepSatellites':
    'The Hub and Spoke tour reached its "Round It, Clockwise" step, on the whole hub and spoke.',
  'UI|View|HubTourStepEdit':
    'The Hub and Spoke tour reached its "Type Over a Satellite" step, on the first satellite.',
  'UI|View|HubTourStepAdd':
    'The Hub and Spoke tour reached its "Add a Satellite" step, with the "+" ring open on Add Satellite.',
  'UI|View|HubTourStepSpokes':
    'The Hub and Spoke tour reached its "Spokes or None" step, on the selection toolbar\'s More button.',
  'UI|View|HubTourStepAnimate':
    'The Hub and Spoke tour reached its "Light Them Up" step, playing the Pulse animation on the hub.',
  'UI|View|HubTourStepOutro':
    'The Hub and Spoke tour reached its closing "That Is a Hub and Spoke" card.',
  'UI|View|OnionTourStepRings':
    'The Onion tour reached its "Nested, Not Overlapping" step, on the whole onion.',
  'UI|View|OnionTourStepCore': 'The Onion tour reached its "The Core" step, on the core\'s name.',
  'UI|View|OnionTourStepOuter':
    'The Onion tour reached its "Outward From There" step, on the outermost ring\'s name.',
  'UI|View|OnionTourStepAdd':
    'The Onion tour reached its "Add a Ring" step, with the "+" ring open on Add Ring.',
  'UI|View|OnionTourStepRows':
    'The Onion tour reached its "Reorder in the Menu" step, on the selection toolbar\'s More button.',
  'UI|View|OnionTourStepAnimate':
    'The Onion tour reached its "Ripple Outward" step, playing the Pulse animation on the onion.',
  'UI|View|OnionTourStepOutro': 'The Onion tour reached its closing "That Is an Onion" card.',
  'UI|View|TimelineTourStepLine':
    'The Timeline tour reached its "Along One Line" step, on the whole timeline.',
  'UI|View|TimelineTourStepName':
    'The Timeline tour reached its "What Happens" step, on the first milestone\'s name.',
  'UI|View|TimelineTourStepWhen':
    'The Timeline tour reached its "And When" step, on the first milestone\'s when.',
  'UI|View|TimelineTourStepAdd':
    'The Timeline tour reached its "Add a Milestone" step, the "+" ring open on Add Milestone.',
  'UI|View|TimelineTourStepRows':
    'The Timeline tour reached its "Reorder in the Menu" step, on More.',
  'UI|View|TimelineTourStepAnimate':
    'The Timeline tour reached its "Play It in Order" step, previewing Build.',
  'UI|View|TimelineTourStepOutro':
    'The Timeline tour reached its closing "That Is a Timeline" card.',
  'UI|View|ChevronsTourStepStages':
    'The Chevrons tour reached its "Stages, Left to Right" step, on the whole process.',
  'UI|View|ChevronsTourStepEdit':
    'The Chevrons tour reached its "Type Over a Stage" step, on the first stage\'s name.',
  'UI|View|ChevronsTourStepBar':
    'The Chevrons tour reached its "Each Stage\'s Own Bar" step, with a stage\'s bar held open.',
  'UI|View|ChevronsTourStepNotes':
    'The Chevrons tour reached its "A Note Under Each" step, on a stage\'s note.',
  'UI|View|ChevronsTourStepAdd':
    'The Chevrons tour reached its "Add a Stage" step, with the "+" ring open on Add Stage.',
  'UI|View|ChevronsTourStepAnimate':
    'The Chevrons tour reached its "Run the Pipeline" step, playing the Pulse animation on the process.',
  'UI|View|ChevronsTourStepOutro':
    'The Chevrons tour reached its closing "That Is a Chevron Process" card.',
  'UI|View|MindMapTourStepNode':
    'The Mind Map tour reached its "A Node That Knows Its Parent" step, on the selected node.',
  'UI|View|MindMapTourStepChild':
    'The Mind Map tour reached its "Grow a Child" step, on the toolbar\'s Add Child.',
  'UI|View|MindMapTourStepSibling':
    'The Mind Map tour reached its "Add a Sibling" step, on the toolbar\'s Add Sibling.',
  'UI|View|MindMapTourStepBranch':
    'The Mind Map tour reached its branch-moving step, on the selected node.',
  'UI|View|MindMapTourStepMenu':
    'The Mind Map tour reached its "The Mind Map Menu" step, on the selection toolbar\'s More button.',
  'UI|View|MindMapTourStepOutro':
    'The Mind Map tour reached its closing "That Is a Mind Map" card.',
  'UI|View|FlowchartTourStepStep':
    'The Flowchart tour reached its "A Step in a Flowchart" step, on the selected step.',
  'UI|View|FlowchartTourStepNext':
    'The Flowchart tour reached its "The Next Step" step, on the toolbar\'s Add Step.',
  'UI|View|FlowchartTourStepBranch':
    'The Flowchart tour reached its "Add a Branch" step, on the toolbar\'s Add Branch.',
  'UI|View|FlowchartTourStepType':
    'The Flowchart tour reached its "Change Its Type" step, on the toolbar\'s Step Type.',
  'UI|View|FlowchartTourStepLane':
    'The Flowchart tour reached its "Its Lane" step, on the toolbar\'s Lane.',
  'UI|View|FlowchartTourStepMenu':
    'The Flowchart tour reached its "The Flowchart Menu" step, on the selection toolbar\'s More button.',
  'UI|View|FlowchartTourStepOutro':
    'The Flowchart tour reached its closing "That Is a Flowchart" card.',
  'UI|View|OrgChartTourStepPerson':
    'The Org Chart tour reached its "A Person in the Chart" step, on the selected person.',
  'UI|View|OrgChartTourStepRole':
    'The Org Chart tour reached its "Their Role" step, on the role line.',
  'UI|View|OrgChartTourStepInitials':
    'The Org Chart tour reached its "Initials, Made for You" step, on the initials disc.',
  'UI|View|OrgChartTourStepReport':
    'The Org Chart tour reached its "Add a Report" step, on the toolbar\'s Add Child.',
  'UI|View|OrgChartTourStepPeer':
    'The Org Chart tour reached its "Add a Peer" step, on the toolbar\'s Add Sibling.',
  'UI|View|OrgChartTourStepTeam':
    'The Org Chart tour reached its team-moving step, on the selected person.',
  'UI|View|OrgChartTourStepMenu':
    'The Org Chart tour reached its "The Mind Map Menu" step, on the selection toolbar\'s More button.',
  'UI|View|OrgChartTourStepOutro':
    'The Org Chart tour reached its closing "That Is an Org Chart" card.',
  'UI|View|SequenceTourStepDiagram':
    'The Sequence tour reached its "Who Calls Whom" step, on the whole diagram.',
  'UI|View|SequenceTourStepMenu':
    'The Sequence tour reached its "The Sequence Menu" step, on the selection toolbar\'s More button.',
  'UI|View|SequenceTourStepWrite':
    'The Sequence tour reached its "Write It as a List" step, on the whole diagram.',
  'UI|View|SequenceTourStepParticipants':
    'The Sequence tour reached its "The Participants" step, inside the Sequence dialog it opened.',
  'UI|View|SequenceTourStepMessages':
    'The Sequence tour reached its "A Row a Message" step, inside the Sequence dialog.',
  'UI|View|SequenceTourStepKind':
    'The Sequence tour reached its "Call, Async or Reply" step, on a message\'s kind.',
  'UI|View|SequenceTourStepAdd':
    'The Sequence tour reached its "Add a Message" step, inside the Sequence dialog.',
  'UI|View|SequenceTourStepText':
    'The Sequence tour reached its "Or Type It" step, on the Sequence dialog\'s Text tab.',
  'UI|View|SequenceTourStepPreview':
    'The Sequence tour reached its "Live Preview" step, inside the Sequence dialog.',
  'UI|View|SequenceTourStepNumbered':
    'The Sequence tour reached its "Number Them" step, on Numbered.',
  'UI|View|SequenceTourStepOutro':
    'The Sequence tour reached its closing "That Is a Sequence Diagram" card.',
  'UI|View|ChartTourStepChart':
    'The Chart tour reached its first step, how a chart is sized by value.',
  'UI|View|ChartTourStepReadout':
    "The Chart tour reached its step on reading a mark's label and value.",
  'UI|View|ChartTourStepAnimate': 'The Chart tour reached its step previewing Grow on the chart.',
  'UI|View|ChartTourStepMenu':
    "The Chart tour reached its step on the chart's menu (Chart Type, Data, Chart).",
  'UI|View|ChartTourStepData': 'The Chart tour reached its step on the Chart Data grid.',
  'UI|View|ChartTourStepSeries':
    'The Chart tour reached its step on the series across the top of Chart Data.',
  'UI|View|ChartTourStepAddRow': 'The Chart tour reached its step on Add Row in Chart Data.',
  'UI|View|ChartTourStepImport': 'The Chart tour reached its step on Import CSV in Chart Data.',
  'UI|View|ChartTourStepOutro': 'The Chart tour reached its closing card.',
  'UI|View|StackTourStepStack':
    'The Stack tour reached its first step, how a stack lays itself out.',
  'UI|View|StackTourStepChild':
    'The Stack tour reached its step on dragging a child to a new slot.',
  'UI|View|StackTourStepDrop':
    'The Stack tour reached its step on dropping things into an empty stack.',
  'UI|View|StackTourStepCarry':
    'The Stack tour reached its step on a stack carrying what it holds.',
  'UI|View|StackTourStepMenu': 'The Stack tour reached its step on the Stack menu.',
  'UI|View|StackTourStepOutro': 'The Stack tour reached its closing card.',
  'UI|View|EntityTourStepEntity':
    'The Entity tour reached its first step, a title over its fields.',
  'UI|View|EntityTourStepTitle': 'The Entity tour reached its step on renaming it.',
  'UI|View|EntityTourStepRows': 'The Entity tour reached its step on its name and type rows.',
  'UI|View|EntityTourStepMenu': 'The Entity tour reached its step on the Fields menu.',
  'UI|View|EntityTourStepRelate':
    'The Entity tour reached its step on joining entities with ER ends.',
  'UI|View|EntityTourStepOutro': 'The Entity tour reached its closing card.',
  'UI|View|TabWindowTourStepWindow':
    'The Tab Window tour reached its first step, another tab drawn live.',
  'UI|View|TabWindowTourStepOpen': 'The Tab Window tour reached its step on its Open button.',
  'UI|View|TabWindowTourStepChoose':
    'The Tab Window tour reached its step on its Choose a Tab button.',
  'UI|View|TabWindowTourStepMenu': 'The Tab Window tour reached its step on the Tab Window menu.',
  'UI|View|TabWindowTourStepSize': 'The Tab Window tour reached its step on resizing it.',
  'UI|View|TabWindowTourStepOutro': 'The Tab Window tour reached its closing card.',
  'UI|View|LaneTourStepLane': 'The Lane tour reached its first step, a band for each role.',
  'UI|View|LaneTourStepGutter': 'The Lane tour reached its step on its title gutter.',
  'UI|View|LaneTourStepSeam': 'The Lane tour reached its step on dragging its seam.',
  'UI|View|LaneTourStepCarry': 'The Lane tour reached its step on a lane carrying its steps.',
  'UI|View|LaneTourStepMenu': 'The Lane tour reached its step on turning it into a column.',
  'UI|View|LaneTourStepOutro': 'The Lane tour reached its closing card.',
  'UI|View|BoundaryTourStepZone':
    'The Boundary tour reached its first step, a zone that holds things.',
  'UI|View|BoundaryTourStepTitle': 'The Boundary tour reached its step on its title and icon.',
  'UI|View|BoundaryTourStepMeta': 'The Boundary tour reached its step on its meta line.',
  'UI|View|BoundaryTourStepMenu': 'The Boundary tour reached its step on its three styles.',
  'UI|View|BoundaryTourStepOutro': 'The Boundary tour reached its closing card.',
  'UI|View|DiagramKeyTourStepKey':
    'The Diagram Key tour reached its first step, a key that builds itself.',
  'UI|View|DiagramKeyTourStepMeaning':
    "The Diagram Key tour reached its step on writing a row's meaning.",
  'UI|View|DiagramKeyTourStepEmpty':
    'The Diagram Key tour reached its step on a key with nothing to list yet.',
  'UI|View|DiagramKeyTourStepTitle': 'The Diagram Key tour reached its step on its title.',
  'UI|View|DiagramKeyTourStepOutro': 'The Diagram Key tour reached its closing card.',
  'UI|View|PortalTourStepPortal': 'The Portal tour reached its first step, a way through.',
  'UI|View|PortalTourStepTravel': 'The Portal tour reached its step on stepping through it.',
  'UI|View|PortalTourStepUnlinked': 'The Portal tour reached its step on an unlinked portal.',
  'UI|View|PortalTourStepMenu': 'The Portal tour reached its step on linking it from its menu.',
  'UI|View|PortalTourStepWalk':
    'The Portal tour reached its step on walking an Avatar-mode character in.',
  'UI|View|PortalTourStepOutro': 'The Portal tour reached its closing card.',
  'UI|View|SankeyTourStepBands':
    'The Sankey tour reached its "Bands Carry Amounts" step, lifting the widest band of the diagram.',
  'UI|View|SankeyTourStepLeftover':
    'The Sankey tour reached its "What Is Left Over" step, lifting a leftover band.',
  'UI|View|SankeyTourStepStyle':
    'The Sankey tour reached its "Style It" step, on the selection toolbar\'s More button.',
  'UI|View|SankeyTourStepFlows':
    'The Sankey tour reached its "Write the Flows" step, on the whole diagram.',
  'UI|View|SankeyTourStepFlowsNodes':
    'The Sankey tour reached its "Your Nodes" step, inside the Flows dialog it opened.',
  'UI|View|SankeyTourStepFlowsRows':
    'The Sankey tour reached its "Flows, Step by Step" step, inside the Flows dialog.',
  'UI|View|SankeyTourStepFlowsAdd':
    'The Sankey tour reached its "Add a Flow" step, inside the Flows dialog.',
  'UI|View|SankeyTourStepFlowsBalance':
    'The Sankey tour reached its "In and Out Differ" step, inside the Flows dialog.',
  'UI|View|SankeyTourStepFlowsText':
    'The Sankey tour reached its "Or Type Them" step, on the Flows dialog\'s Text tab.',
  'UI|View|SankeyTourStepFlowsImport':
    'The Sankey tour reached its "Import a File" step, inside the Flows dialog.',
  'UI|View|SankeyTourStepFlowsPreview':
    'The Sankey tour reached its "Live Preview" step, inside the Flows dialog.',
  'UI|View|SankeyTourStepOutro': 'The Sankey tour reached its closing "That Is a Sankey" card.',
  'UI|View|DrawTourStepDrawingTools':
    'The Draw tour reached its "Pens and Tools" step, on the dock\'s Drawing tools group.',
  'UI|View|DrawTourStepQuickStyle':
    'The Draw tour reached its "Quick Style" step, on the Quick style panel.',
  'UI|View|DrawTourStepShapes':
    'The Draw tour reached its "Shapes" step, on the dock\'s Shapes group.',
  'UI|View|DrawTourStepSettings':
    'The Draw tour reached its "Board Settings" step, on the dock\'s Settings cog.',
  'UI|View|DrawTourStepOutro': 'The Draw tour reached its closing "You\'re ready to draw" card.',
  'UI|View|WorkshopTourStepCollaborate':
    'The Workshop tour reached its "Collaborate" step, ringing the Collaborate band of the palette\'s category picker.',
  'UI|View|FormTourStepAdd':
    'The Forms tour reached its "Add Questions" step, ringing the add bar.',
  'UI|View|FormTourStepDestination':
    'The Forms tour reached its "Responses Arrive Here" step, opening the board or sheet the form sends its responses to.',
  'UI|View|FormTourStepForm':
    'The Forms tour reached its "Build It Here" step, ringing the questions in the form builder.',
  'UI|View|FormTourStepOutro': 'The Forms tour reached its closing "That Is a Form" card.',
  'UI|View|FormTourStepSettings':
    'The Forms tour reached its "Where Responses Go" step, ringing the form cog.',
  'UI|View|FormTourStepShare':
    'The Forms tour reached its "Share Form" step, ringing Share Form in the header.',
  'UI|View|FormTourStepStatus':
    'The Forms tour reached its "Responses and Preview" step, ringing the form status bar.',
  'UI|View|SpreadsheetTourStepSpreadsheet':
    'The Spreadsheet tour reached its "Your Spreadsheet" card.',
  'UI|View|SpreadsheetTourStepCells':
    'The Spreadsheet tour reached its "Type Into Cells" step, ringing cell A1.',
  'UI|View|SpreadsheetTourStepFormulaBar':
    'The Spreadsheet tour reached its "Formulas and the Name Box" step, ringing the formula bar.',
  'UI|View|SpreadsheetTourStepMenus':
    'The Spreadsheet tour reached its "Every Command" step, ringing the menu bar.',
  'UI|View|SpreadsheetTourStepToolbar':
    'The Spreadsheet tour reached its "The Toolbar" step, ringing the toolbar.',
  'UI|View|SpreadsheetTourStepAddSheet':
    'The Spreadsheet tour reached its "More Sheets" step, ringing the sheet bar\'s Add Sheet.',
  'UI|View|SpreadsheetTourStepOutro':
    'The Spreadsheet tour reached its closing "That Is Your Spreadsheet" card.',
  'UI|View|WorkshopTourStepSessionStrip':
    'The Workshop tour reached its "Run the Room" step, on the Session strip.',
  'UI|View|WorkshopTourStepShare':
    'The Workshop tour reached its "Bring People In" step, on Share.',
  'UI|View|WorkshopTourStepOutro':
    'The Workshop tour reached its closing "You\'re ready to run a workshop" card.',
  'UI|View|PlanTourStepBoard':
    'The Plan tour reached its "Your Board" step, highlighting the person\'s board (placing an example board until October 2026).',
  'UI|View|PlanTourStepAddCards':
    'The Plan tour reached its "Add Cards" step, pointing at a column\'s Add card (adding example cards until October 2026).',
  'UI|View|PlanTourStepMoveCard':
    'The Plan tour reached its "Move Work Along" step, pointing at a card on the board (moving an example card until October 2026).',
  'UI|View|PlanTourStepCardPanel':
    'The Plan tour reached its "The Card Panel" step, opening a card\'s panel.',
  'UI|View|PlanTourStepBoardHeader': 'The Plan tour reached its "The Board Header" step.',
  'UI|View|PlanTourStepCardTypes': 'The Plan tour reached its "Card Types" step.',
  'UI|View|PlanTourStepPalette':
    'The Plan tour reached its "The Plan palette" step, opening the palette\'s categories.',
  'UI|View|PlanTourStepOutro': 'The Plan tour reached its closing "You\'re ready to plan" card.',
  'UI|View|PlanTourStepSheet':
    'The Plan tour\'s Spreadsheets track reached its "Your Sheet" step, highlighting the person\'s sheet (placing an example sheet until October 2026).',
  'UI|View|PlanTourStepCells':
    'The Plan tour\'s Spreadsheets track reached its "Type Into Cells" step.',
  'UI|View|PlanTourStepFormulas':
    'The Plan tour\'s Spreadsheets track reached its "Formulas" step, pointing at the formula bar (selecting an example sheet\'s total until October 2026).',
  'UI|View|PlanTourStepSheetToolbar':
    'The Plan tour\'s Spreadsheets track reached its "The Toolbar" step.',
  'UI|View|PlanTourStepSheetSettings':
    'The Plan tour\'s Spreadsheets track reached its "Sheet Settings" step.',
  'UI|View|PlanTourStepSheetPalette':
    'The Plan tour\'s Spreadsheets track reached its "The Plan palette" step, opening the palette\'s categories.',
  'UI|View|TourStepCategories':
    'The Diagram tour (the welcome tour until October 2026) reached its "Palette Categories" step, pointing out the palette\'s category tabs.',
  'UI|View|TourStepContextMenu':
    'The Diagram tour (the welcome tour until October 2026) reached its "The Element Menu" step, showing the right-click menu on an element.',
  'UI|View|TourStepEditorMode':
    'The Diagram tour (the welcome tour until October 2026) reached its "Tab Mode" step ("Change Tab Mode" before), pointing out the switch for the tab\'s editor mode (step removed October 2026).',
  'UI|View|TourStepExplorer':
    'The welcome tour reached its "The Explorer" step (retired in October 2026, when the welcome tour became the Diagram tour).',
  'UI|View|TourStepOutro':
    'The Diagram tour reached its closing "You\'re ready to diagram" card ("You\'re ready to go" when it was the welcome tour).',
  'UI|View|TourStepPalette':
    'The Diagram tour (the welcome tour until October 2026) reached its "The Palette" step.',
  'UI|View|TourStepSearch':
    'The welcome tour reached its "Search everything" step, showing the search panel.',
  'UI|View|TourStepSelectionModes':
    'The Diagram tour (the welcome tour until October 2026) reached its "Selection Modes" step, showing the pointer-tool dropdown.',
  'UI|View|TourStepTabs':
    'The Diagram tour (the welcome tour until October 2026) reached its "Tabs" step.',
  'UI|View|TourStepThemeCanvas':
    'The Diagram tour (the welcome tour until October 2026) reached its "Theme & Canvas" step, showing the paintbrush that restyles a tab.',
};

export const BY_ACTION: Readonly<Record<string, string>> = {
  'Feedback|Opened': 'Someone opened the Report a Bug form.',
  'Feedback|Completed': 'Someone sent a bug report.',
  'Timing|Measured':
    'A key moment was timed: a document opening, a tab switch, a save, the live room connecting, or a page loading. Only the range it fell in is recorded, never the exact time.',
  'Editor|Changed': 'Someone switched a tab between Sketch, Structured and Pages.',
  'Editor|Toggled': 'Someone turned the Workshop control on or off for a tab.',
  'Element|Created': 'Someone made an element in a way other than placing it from the palette.',
  'Draw|Created': 'Someone made a whiteboard tab, a plain board drawn on with pens.',
  'Draw|Selected':
    'Someone picked up one of the pens or the Path tool on a whiteboard, or a shape from its search.',
  'Draw|Changed':
    "Someone changed a whiteboard pen's colour or width, the eraser mode, the board background or its pinned shapes.",
  'Draw|Toggled':
    'Someone switched shape recognition on a whiteboard on or off, or flipped the stroke they were drawing between ink and a shape.',
  'Cta|Opened':
    'Someone followed a call to action on a public page (the landing page, a feature or comparison page, the help centre) and reached the New Document page.',
  'Cta|Created':
    'Someone who arrived from a call to action on a public page went on to create a document. Counted once per arrival.',
  'AI|Toggled': 'Someone turned an AI setting on or off in Settings under AI Tools.',
  'AI|Used':
    'Someone used a feature of the AI Assistant panel, or another AI-powered tool in the editor.',
  'Action|Changed': 'Someone changed something about an action assigned to an element.',
  'Action|Created': 'Someone assigned an action to a teammate, or to themselves, on an element.',
  'Action|Deleted': 'Someone removed an assigned action from an element.',
  'Action|Linked': "Someone added a document's first action, which made its Actions board.",
  'Action|Moved': "A document was moved into a teammate's team while assigning them an action.",
  'Action|Opened': 'Someone opened the popover for an action already assigned to an element.',
  'Action|Resolved': 'Someone marked an assigned action as done.',
  'Action|Unresolved': 'Someone reopened an assigned action that had been marked done.',
  'Activity|Added': "Someone replied to a comment thread from the Explorer's Inbox.",
  'Activity|Changed': "Someone chose a filter over the Explorer's Inbox.",
  'Activity|Loaded':
    "Something happened while loading the Explorer's Inbox (the list of outstanding actions and comment threads).",
  'Activity|Opened': "Someone opened or interacted with the Explorer's Inbox.",
  'Activity|Resolved':
    "Someone resolved a thread or marked an action done from the Explorer's Inbox.",
  'Form|Created': 'Someone started a form from Start Planning.',
  'Form|Added': 'Someone added a question to a form.',
  'Form|Linked':
    'Someone connected a form to where its responses go, from the box above its title.',
  'Form|Shared': 'Someone published a form, making its public link.',
  'Form|Toggled': 'Someone switched Accepting Responses on or off for a published form.',
  'Form|Opened': "Someone pressed a form's Not Taking Responses warning, to see why and fix it.",
  'Form|Moved':
    'Someone synced a document in This Browser from Share Form, so its form could be published.',
  'Form|Sent': 'A response came in through a form link.',
  'Form|Reported': 'Someone reported a form they were sent.',
  'Activity|Selected': "Someone clicked a row in the Explorer's Inbox, jumping to what it's about.",
  'Canvas|Used': 'Someone picked up one of the canvas tools or modes, or used a canvas feature.',
  'Canvas|Zoomed': 'Someone changed the zoom from the zoom controls.',
  'Comment|Added': 'A comment was added to an element thread.',
  'Comment|Deleted': 'A comment was removed from a thread.',
  'Comment|Opened': 'Someone opened the comment popover on an element.',
  'Comment|Mentioned': 'A comment was sent that @-mentioned at least one teammate.',
  'Comment|Searched': "Someone began a search in a PDF's comments panel.",
  'Comment|Changed':
    "Someone narrowed a PDF's comments panel by a filter, or sorted it another way.",
  'Comment|Toggled': "Someone ticked a PDF's thread for themselves, or took the tick back.",
  'Comment|Cleared': "Someone cleared every filter and the search in a PDF's comments panel.",
  'Comment|Notified':
    'A text document emailed someone its new comments, as their Notification settings ask. The type says whether it held one comment, two to five, or six or more; it never says who or which document.',
  'Comment|Resolved': 'A comment thread was marked resolved.',
  'Comment|Unresolved': 'A resolved comment thread was reopened.',
  'Document|Changed':
    'Someone changed something about a document as a whole, such as its versions.',
  'Document|Created': 'A brand-new document was created.',
  'Document|Deleted': 'A document was deleted.',
  'Document|Exported': 'Someone exported a tab, a selection or a page to a file or the clipboard.',
  'Document|Duplicated': 'A document was duplicated into a new one.',
  'Document|Joined':
    'Someone came into a document through a share link. Counted once per person per document, not on every revisit.',
  'Document|Loaded':
    'A document was opened, counted on every open (including a page refresh and the first open of a document just created).',
  'Document|Moved': 'A document was moved into (or out of) a folder.',
  'Document|Opened': 'Someone opened a part of a document, such as its version history.',
  'Document|Redone': 'Someone hit Redo on a document edit.',
  'Document|Removed':
    "Someone removed something from a document's sharing, such as revoking a share link.",
  'Document|Renamed': 'A document was renamed.',
  'Document|Reverted':
    "Someone reverted a single change from a tab's activity log, in the since-removed Activity panel.",
  'Document|Shared':
    "Someone created or changed a document's share link: its role, how long it lasts, or its password.",
  'Document|Undone': 'Someone hit Undo on a document edit.',
  'Document|Used': 'A document was used in a particular way, such as with other people live in it.',
  'Element|Changed':
    "Someone changed a property of one or more selected elements, from a style panel, the right-click menu, or an element's own controls.",
  'Element|Copied': 'Someone copied one or more selected elements to the clipboard.',
  'Element|Deleted': 'An element was removed from the canvas.',
  'Element|Duplicated': 'Someone duplicated one or more elements on the canvas.',
  'Element|Imported': 'Someone pasted or dropped a drawing from another tool onto the canvas.',
  'Element|Grouped': 'A multi-selection was grouped (before groups were removed).',
  'Element|Linked':
    'Someone linked an element to something: another element, a web address, a document or a tab.',
  'Element|Locked': "An element's lock was turned on (no edits allowed).",
  'Element|Removed':
    'Someone took something off an element, such as one of their dots in a dot vote.',
  'Element|Reordered':
    'Someone changed the order of something on the canvas, such as the stacking of elements or a table row or column.',
  'Element|Selected':
    'Someone changed what is selected on the canvas in a particular way, such as with the keyboard or a filter.',
  'Element|Toggled':
    'Someone toggled a formatting option on an element or table: a text style (bold, italic, underline, or strikethrough), the aspect-ratio lock, or a table option (header row, header column, or zebra striping).',
  'Element|Ungrouped':
    'A group was disbanded back into individual elements (before groups were removed).',
  'Element|Unlinked': 'Someone cleared the link off an element.',
  'Element|Unlocked': "An element's lock was turned off (edits resume).",
  'Element|Searched': 'Someone searched for something to put in an element, such as a picture.',
  'Element|Used': 'Someone used an interactive element on the canvas, such as a Reaction Pad.',
  'Element|Added': 'Someone added an element to a canvas, or put something into a document.',
  'Element|Voted': 'Someone cast a dot in a dot vote.',
  'Email|Sent':
    'An automatic email went out: a welcome message, an onboarding nudge, a team invite, or a notification about activity on a document. The type names which one; it never says who received it.',
  'Error|Api':
    "A request to LiveDoc's servers failed, or a server itself hit an error while handling one. The type says what kind of failure it was and which operation was being attempted; see the accompanying pattern for how to read it.",
  'Error|Client':
    "Something failed in a visitor's browser: a part of the editor or help centre crashed, or recovered on its own from a hiccup in live sync. The type says what happened and where; see the accompanying pattern for how to read it.",
  'Error|Warning':
    'A feature hit a soft limit and quietly fell back to a slower or more limited way of working, rather than failing outright.',
  'Facilitator|Changed':
    'Something changed about who is facilitating a live session, or an element lock the facilitator freed.',
  'Facilitator|Ended': 'The facilitator role in a live session ended.',
  'Facilitator|Started': 'Someone became the facilitator of a live session.',
  'Folder|Created': 'A new folder was created in the document explorer.',
  'Folder|Deleted': 'A folder was deleted (contained documents move to the top level).',
  'Folder|Moved': 'A folder was re-parented under another folder (or the root).',
  'Folder|Renamed': 'A folder was renamed.',
  'Help|Helpful':
    'Someone said a help-centre article was helpful, using the "Was this helpful?" control at the end of the article. The type is the article. Counted once per article per visit, using whichever answer the reader leaves the page on.',
  'Help|Searched':
    'Someone searched the help centre. Counted once per finished search; the search words are never recorded.',
  'Help|Unhelpful':
    'Someone said a help-centre article was not helpful, using the "Was this helpful?" control at the end of the article. Counted once per article per visit, using whichever answer the reader leaves the page on.',
  'Layer|Added': 'A new layer was added in the Layers panel.',
  'Layer|Changed': 'Someone adjusted a setting on a layer, such as its opacity.',
  'Layer|Cleared': 'A layer was emptied (its elements deleted, the layer kept).',
  'Layer|Deleted': 'A layer (and everything on it) was deleted.',
  'Layer|Moved': 'A selection was moved onto another layer.',
  'Layer|Opened': 'Someone opened the Layers panel.',
  'Layer|Removed': 'A layer was merged into a neighbouring layer.',
  'Layer|Renamed': 'A layer was renamed.',
  'Layer|Reordered': 'Someone dragged a layer to restack it.',
  'Layer|Selected': 'Someone switched which layer is active.',
  'Layer|Toggled': 'Someone switched something on a layer on or off, such as hiding or locking it.',
  'Agent|Opened': "Somebody opened something an agent's change pointed them to.",
  'Agent|Viewed': 'An agent or a script read a document as text.',
  'Agent|Applied':
    'An agent changed a tab with a changeset: through the MCP server, the CLI or the API.',
  'Agent|Conflicted':
    "An agent's changeset was refused because something it touched changed since the agent read it.",
  'Agent|Held':
    "An agent's changeset was refused because a person had one of its elements selected.",
  'Agent|Present':
    'An agent showed itself on a tab, with what it is doing, through the MCP server, the CLI or the API.',
  'Agent|Reverted':
    "An agent's changeset was undone, from the editor's toast or another front door.",
  'Mcp|Used': 'An AI tool connected to LiveDoc over MCP used one of its actions on a document.',
  'Note|Added': 'A note was added to an element (first non-empty save).',
  'Cli|Used': 'Someone ran a LiveDoc command from the command line, and it succeeded.',
  'Note|Changed': "An existing note's text was edited.",
  'Note|Deleted': 'A note was cleared from an element.',
  'Note|Opened': 'Someone opened the note popover on an element.',
  'Note|Used':
    "Someone applied rich-text formatting, such as bold, a colour, a bullet or numbered list, a heading, or a link, to part of a note's text.",
  'Page|View':
    'Someone loaded or navigated to a page on the site. Counted once per distinct page, not on every scroll or in-page action.',
  'Participant|Created':
    'Someone visited LiveDoc for the first time in this browser, and a new anonymous guest identity was created for them. Counted once per browser, ever.',
  'Participant|Returned':
    'A returning visitor reopened the app on a later day than their first visit, counted once per day.',
  'Search|Opened': 'The global search panel was opened.',
  'Search|Searched':
    'A query was typed into search. Counted once per session, not on every keystroke.',
  'Search|Selected': "Someone picked a result from the editor's search.",
  'Session|Deleted': "Someone permanently deleted part of their account's data.",
  'Session|Opened': 'Someone opened a session-related surface in LiveDoc.',
  'Session|SignedIn': 'A visitor just signed in to their account.',
  'Session|SignedOut': 'A visitor just signed out.',
  'Session|SignedUp': 'A visitor just created an account.',
  'Tab|Aligned':
    "Someone tidied a tab's layout with Auto Layout, arranging its elements automatically.",
  'Tab|Changed': "Someone changed a tab-wide setting, such as the tab's default font or text size.",
  'Tab|Cleared': "A tab's content was wiped.",
  'Tab|Created': 'A new tab was added to a document.',
  'Tab|Deleted': 'A tab was removed from a document.',
  'Tab|Duplicated': 'A tab was duplicated.',
  'Tab|Ended': 'Someone ended a live activity on a tab, such as a poll or a timer.',
  'Tab|Imported': 'Someone imported a tab from a file.',
  'Tab|Linked': 'A tab was linked into another document.',
  'Tab|Loaded':
    "A tab's content was fetched for viewing (the first tab when a document opens, then each tab switched to).",
  'Tab|Locked': 'A tab was locked (read-only).',
  'Tab|Moved': 'A tab was filed into a tab folder.',
  'Tab|Removed': 'Someone took a tab out of its tab folder, making it a loose tab again.',
  'Tab|Renamed': 'A tab was renamed.',
  'Tab|Reordered': 'Someone dragged a tab to a new position.',
  'Tab|Opened': 'Someone opened a tab beside the one they were editing (side by side).',
  'Tab|Selected':
    'Someone moved the editor to the other side by side pane, by a click or by resting the pointer there.',
  'Tab|Closed': 'Someone closed the side by side pane.',
  'Tab|Revealed':
    "Someone revealed a tab's hidden results to everyone in the room, such as a dot vote's.",
  'Tab|Started': 'Someone started a live activity on a tab, such as a poll or a timer.',
  'Tab|Toggled':
    'Someone switched something on a tab on or off, such as pausing or resuming its timer.',
  'Tab|Unlocked': 'A tab was unlocked (edits resume).',
  'Tab|Voted': 'Someone answered a live vote or poll on a tab. Counted once per person per poll.',
  'Team|Added':
    'Something was added to a team: an invitation sent, or a document added to its shared library.',
  'Team|Changed': "Something about a team's settings, or a member's role, was changed.",
  'Team|Created': 'Someone created a new team.',
  'Team|Declined': 'Someone turned down a team invite.',
  'Team|Deleted': 'An admin deleted a team.',
  'Team|Joined': 'Someone accepted a team invite, by email or by invite link.',
  'Team|Moved': "A document already in a team's shared library was moved somewhere else.",
  'Team|Removed':
    'Someone was taken off a team, left one, or had a pending invite or the invite link withdrawn.',
  'Team|Shared': 'A team turned on a way for people to ask to join it.',
  'Theme|Created': 'Someone created a custom theme with their own colours.',
  'Theme|Deleted': 'Someone deleted a custom theme they had created.',
  'Home|Loaded': "More of Home's Timeline column loaded, or Home was read again after failing.",
  'Home|Opened': "Someone opened the Explorer's Home, or expanded a summary within it.",
  'Home|Selected': "Someone opened a document from one part of the Explorer's Home.",
  'Timeline|Changed': "Someone switched how the Explorer's Timeline displays its history.",
  'Timeline|Loaded':
    'The Timeline loaded more of its history, either the next page or a retry after a failed read.',
  'Timeline|Opened': 'Someone opened the Timeline, or a menu or collapsed group within it.',
  'Timeline|Removed': 'Someone removed one or more entries from their Timeline feed.',
  'Timeline|Selected':
    "Someone changed a Timeline filter: turned a category chip (such as Comments, Renames, or Sharing) off, or switched between seeing everyone's activity and just their own.",
  'Drive|Linked':
    'Someone connected Google Drive, so Documents is mirrored to their own Drive. The type says how: through the server (Broker) or with browser-only access (Browser).',
  'Drive|Unlinked':
    'Someone disconnected Google Drive. LiveDoc stops updating it, and the files stay in their Drive.',
  'Drive|Changed':
    "Google stopped accepting a mirror's access (revoked, or unused for six months), so the mirror asks to be reconnected. Nothing is deleted.",
  'Drive|Created':
    'A newly connected mirror finished copying every document in Documents into Google Drive for the first time.',
  'Drive|Applied':
    'A change someone made in Google Drive reached LiveDoc: a rename, a move (or a move into a folder LiveDoc cannot see), a bin, a restore, or a permanent delete.',
  'Drive|Opened':
    'Someone opened a LiveDoc file from Google Drive with Open with. The type is what happened: it opened, a copy was offered, or it could not be read.',
  'Folder|Changed':
    'Someone chose a default folder: where new documents of one kind (diagrams, whiteboards, Event Storming boards, retrospectives or Kanban boards) land when they pick no place.',
  'Folder|Cleared':
    'Someone cleared a default folder, so new documents of that kind land in Documents again.',
  'Folder|Changed|RemarkableSync':
    'Someone set a folder to sync its documents to a reMarkable tablet, from its menu in the Explorer.',
  'Folder|Cleared|RemarkableSync':
    'Someone set a folder not to sync to a reMarkable tablet any more.',
  'Trash|Opened': 'Someone opened the Trash, where deleted documents wait for 30 days.',
  'Explorer|Opened': "Someone opened one of the Explorer's own tools, such as its find.",
  'Explorer|Created': 'Someone made something in the Explorer (a tag).',
  'Explorer|Added': 'Someone put one of their tags on a document.',
  'Explorer|Removed': 'Someone took one of their tags off a document.',
  'Explorer|Renamed': 'Someone renamed one of their tags.',
  'Explorer|Changed':
    'Someone changed one of their tags (its colour), or the size of the pictures in the Explorer.',
  'Explorer|Used':
    'Someone used a part of the Explorer, such as the shelf a document is dropped on.',
  'Explorer|Deleted': 'Someone deleted one of their tags.',
  'Explorer|Imported': 'Someone dropped files from their computer on the Explorer.',
  'Explorer|Selected':
    'Someone narrowed an Explorer list with a filter: a chip, a suggestion or a typed token. The type names which kind of filter, never what was picked.',
  'Plan|Added':
    'Someone made an item on a Plan board (its type is the value), or placed a Plan card (Card).',
  'Plan|Moved':
    'Someone moved a card on a Plan board to another column, row or place, or archived it (Archive).',
  'Plan|Restored': 'Someone brought an archived card back onto the boards.',
  'Plan|Removed': 'Someone took a filter off a Card Search view.',
  'Plan|Toggled':
    'Someone flagged a card for attention or took its flag off, or maximised a board, view or sheet or restored it (the value says which).',
  'Sheet|Changed':
    'Someone changed a Sheet (a spreadsheet tab on a Plan tab): the value says what kind of change (a cell, a formula, formatting, rows, a sort, a paste, ...), never what was typed.',
  'Sheet|Opened': 'Someone opened a panel on a Sheet (the value says which: Find or Settings).',
  'Sheet|Created':
    'Someone set up a new Sheet (the value says how it started) or made a chart from its cells (Chart).',
  'Sheet|Imported': 'Someone filled a Sheet from a file (the value says which kind: Csv).',
  'Sheet|Exported':
    "Someone downloaded a Sheet's cells as a file (the value says which kind: Csv).",
  'Sheet|Deleted':
    'Someone was asked before deleting a Sheet with its cells (the value says Confirmed or Cancelled).',
  'Sheet|Used':
    'Someone saved a Sheet formula using a function for the first time in that formula (the value is the function name, from the fixed list).',
  'Plan|Created':
    'Someone started a Plan tab from Start Planning (the value says which: a Board, Sheet, Dashboard or Visualisation tab, or a suggested dashboard).',
  'Spreadsheet|Created':
    'Someone made a spreadsheet (the value says how: blank, a template or a file).',
  'Spreadsheet|Exported': 'Someone downloaded a spreadsheet (the value says which file format).',
  'Spreadsheet|Added':
    'An editor inserted a chart into a spreadsheet (the value says which chart type).',
  'Spreadsheet|Changed':
    'An editor changed a spreadsheet’s look, settings or versions (the value says what).',
  'Spreadsheet|Opened': 'An editor opened one of a spreadsheet’s histories (the value says which).',
  'Spreadsheet|Toggled':
    'Someone opened or closed part of a spreadsheet for themselves (the value says what).',
  'Spreadsheet|Converted':
    'An editor converted a spreadsheet to the other file format (the value says which format it went to).',
  'Spreadsheet|Imported':
    'Someone opened a file as a new spreadsheet (the value says which file format).',
  'Spreadsheet|Unlocked':
    'An editor allowed something on a spreadsheet for good (the value says what).',
  'Pdf|Imported':
    'Someone opened a PDF from their computer as a new PDF document (the value says the way it arrived).',
  'Pdf|Created': 'Someone made something of their own for PDF documents (the value says what).',
  'Pdf|Added': 'Someone made a mark on a PDF page (the value says which kind).',
  'Pdf|Deleted': 'Someone deleted a mark from a PDF page (the value says which kind).',
  'Pdf|Removed': 'Someone took something out of a PDF document in Editing (the value says what).',
  'Pdf|Selected': 'Someone took a tool in hand on a PDF document (the value says which).',
  'Pdf|Exported': 'Someone downloaded a PDF document (the value says as what).',
  'Pdf|Undone': 'Someone took back their last change to a PDF document.',
  'Pdf|Cleared': 'Someone emptied things of a PDF document at once (the value says what).',
  'Pdf|Redone': 'Someone made again a change to a PDF document they had taken back.',
  'Pdf|Changed':
    'Someone changed how a PDF document’s pages are laid out for them (the value says how).',
  'Pdf|Zoomed': 'Someone zoomed a PDF document (the value says how).',
  'Pdf|Started': 'Someone started a long task on a PDF document (the value says which).',
  'Pdf|Ended': 'A long task on a PDF document ended (the value says which, and how).',
  'Pdf|Opened': 'A PDF document was opened or refused (the value says how it came out).',
  'Pdf|Copied': 'Someone copied something from a PDF document (the value says what).',
  'Pdf|Duplicated': 'Someone duplicated something on a PDF page (the value says what).',
  'Pdf|Reordered': 'Someone reordered something on a PDF page (the value says what).',
  'Pdf|Used': 'Someone used a tool on a PDF document in Editing (the value says which).',
  'Pdf|Searched': 'Someone searched a PDF document (the value says how).',
  'Pdf|Toggled':
    'Someone turned something of their own view of a PDF document on or off (the value says what).',
  'Sheet|Searched': 'Someone searched a list on a Sheet (the value says which: the functions).',
  'Plan|Imported': "Someone read a file into a board's cards (the value says which kind: Csv).",
  'Plan|Exported': "Someone downloaded a board's cards as a file (the value says which kind: Csv).",
  'Plan|Duplicated': 'Someone made a new card type by duplicating an existing one.',
  'Plan|Opened':
    'Someone opened an item in the item panel, or a Plan panel (Card Types, the Trash, Cards).',
  'Plan|Deleted': 'Someone deleted an item (its type is the value).',
  'Plan|Changed':
    "Someone changed a Plan board's set-up, a card type, a project's colour or a timeline view: the value names the part (columns, WIP limits, rows, scope, card fields, voting, hide writing, or a timeline's dates, scale, rows or types).",
  'Plan|Revealed': 'Someone pressed Reveal on a board hiding writing, turning every card face up.',
  'Trash|Cleared':
    'Someone emptied one group of their Trash (their own documents, a team, or this browser), deleting everything in it for good.',
  'Trash|Deleted': 'Someone deleted a document in the Trash for good, before its 30 days were up.',
  'Trash|Restored':
    'Someone brought a deleted document back from the Trash, putting it back where it was.',
  'Token|Created':
    'A new API token was created, either by hand or for an AI tool connected over MCP.',
  'Token|Linked': 'A token’s owner allowed a developer tool to open their documents.',
  'Token|Removed': 'Someone revoked an API token.',
  'UI|Added': 'Someone added something in the editor, such as a slide.',
  'UI|Changed':
    "Someone changed a setting or a control's value somewhere in the editor: a tool panel's option (Avatar, Eraser, Laser, Spotlight, Format Painter), a Settings dialog row, or a palette/toolbar choice.",
  'UI|Cleared':
    "Someone cleared LiveDoc's saved settings and caches in their browser (Repair This Browser); the value says where from.",
  'UI|Closed':
    'Someone closed or dismissed a banner, card, or presentation somewhere in the editor.',
  'UI|Copied':
    'Someone copied something to their clipboard from a Share or invite control, such as a share link, an embed snippet, a live image URL, or a team invite link.',
  'UI|Ended': 'The welcome tour finished, either completed in full or skipped partway through.',
  'UI|Moved': "Someone dragged something to a new position in the editor's interface.",
  'UI|Opened':
    "Someone opened a dialog, panel, popover, or menu somewhere in the editor. A lowercase, hyphenated type is a help-centre article's address: someone clicked a help link, or a Help result in search, to read it.",
  'UI|Removed': 'Someone removed something in the editor, such as a slide.',
  'UI|Searched':
    'Someone typed into a search box inside a palette tab (Collaborate, Icons, or Technology), narrowing it to matching tiles. Counted once per tab visit, on the first keystroke.',
  'UI|Selected':
    'Someone picked an option from a dropdown, or clicked through on a banner, somewhere in the editor.',
  'UI|Started': 'Someone started a presentation or the welcome tour.',
  'UI|Toggled': 'Someone turned an editor setting on or off.',
  'UI|Used':
    'Someone used a wizard-skipping entry point into a new document, or accepted an offer.',
  'UI|Declined': 'Someone turned down an offer the editor made them.',
  'UI|View': 'The welcome tour advanced to (or back to) a particular stage.',
};

export const API_OPERATIONS: Readonly<Record<string, string>> = {
  AcceptTeamInvite: 'accepting a team invite',
  AddTab: 'adding a tab to a document, from an AI tool connected over MCP',
  AppendChangeLog: "recording an entry in a document's since-removed change history",
  CopyDocument: 'duplicating a document',
  CreateCustomTheme: 'saving a new custom theme',
  CreateDocument: 'creating a new document',
  CreateFolder: 'creating a folder',
  CreateShareLink: 'generating a share link',
  CreateTeam: 'creating a team',
  CreateToken: 'creating an API token',
  DeclineTeamInvite: "declining a team invite from the email's Decline link",
  DeleteChangeLog: "clearing a document's since-removed change history",
  DeleteChangeLogEntry: "removing one entry from a document's since-removed change history",
  DeleteComment: 'deleting a comment',
  DeleteCustomTheme: 'deleting a saved custom theme',
  DeleteDocument: 'deleting a document',
  DeleteFolder: 'deleting a folder',
  DeleteImage: 'deleting a saved image',
  DeleteShareLink: 'deleting a share link',
  DeleteTab: 'deleting a tab',
  DeleteTeam: 'deleting a team',
  DismissShared: "removing a shared document from a visitor's shared list",
  DismissTimelineEvent: 'clearing one entry from the activity timeline',
  DismissTimelineEvents: 'clearing entries from the activity timeline',
  ExtendShareLink: "extending a share link's expiry",
  FindDocuments: 'searching for a document, from an AI tool connected over MCP',
  InviteTeamMember: 'inviting someone to a team',
  JoinTeamByInviteLink: 'joining a team through its invite link',
  LinkTab: 'linking a tab into another document',
  List: "listing a visitor's documents",
  ListChangeLog: "listing a document's since-removed change history",
  ListCustomThemes: "listing an account's saved custom themes",
  ListFolders: "listing an account's folders",
  ListImages: 'listing the images saved to an account',
  ListShareLinks: "listing a document's share links",
  ListShared: 'listing documents shared with a visitor',
  ListTeamInvites: "listing an account's pending team invites",
  ListTeams: "listing an account's teams",
  ListTemplates: 'listing available templates, from an AI tool connected over MCP',
  ListTokens: "listing an account's API tokens",
  LoadSelf: "loading a visitor's own profile details",
  LoadShared: 'opening a document through a share link',
  LoadTab: "loading a tab's contents",
  LoadTeam: "loading a team's details",
  LoadTeamLibrary: "loading a team's shared document library",
  NotifyAssignedAction: 'emailing someone about an action assigned to them',
  OauthExchange: 'connecting an AI tool over MCP',
  ReadDocument: 'reading a document, from an AI tool connected over MCP',
  ReadTeamInviteDecline: "opening a team invite email's Decline link",
  RenameDocument: 'renaming a document, from an AI tool connected over MCP',
  ResolveTeamInviteLink: "opening a team's invite link",
  RevokeTeamInviteLink: "turning off a team's invite link",
  RevokeToken: 'revoking an API token',
  SaveDocumentMeta: "saving a document's name or other details",
  SaveSelf: "saving a visitor's own profile details",
  SaveTab: "saving a tab's contents",
  SearchIcons: 'searching the icon catalogue by name, from an AI tool connected over MCP',
  SendEmail: 'sending a transactional or lifecycle email',
  SetFolder: 'moving a document into, or out of, a folder',
  SetSharePassword: 'setting a password on a share link',
  ShareDocument: 'generating a share link, from an AI tool connected over MCP',
  UpdateCustomTheme: 'updating a saved custom theme',
  UpdateDocument: 'updating a document, from an AI tool connected over MCP',
  UpdateFolder: 'renaming or updating a folder',
  UpdateTeam: "updating a team's name or organisation",
  UploadImage: 'uploading an image',
};
