# Share button

The control that opens a document's share dialog, in every document kind's chrome.
Who sees it is unchanged ([Live app](../007-editor/live-app.md)): the owner or a member of the document's team.

## The rule

- **Share is an icon button**, like Settings and Report a Bug in the same bar (Webber, 2026-11-29).
- It is one shared control (`ShareButton`), drawn in its bar's style: the same size as the icon buttons beside it.
- Its glyph is Lucide's `share-2`, at the bar's icon size ([Iconography](./iconography.md)).
- Its accessible name and hover card title are "Share"; a form tab's stand-in is "Share Form", the same button.
- The hover card's description says the state: "Shared. Manage its links."
  or "Private to you. Invite people with a link.".
- A form tab's says "Published. Copy its link, or close it." or "Publish the form and copy its link.".
- While the document is shared (a form published) the button is pressed: `aria-pressed`, filled with the bar's accent.
- Pressed or not, it opens the same dialog it always has; nothing else about sharing changes.

## Where it sits

| Bar                        | Look                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| The editor's actions group | The group's flat icon button; named beside its icon only when Button Labels is on            |
| The office title row       | A round icon button like Settings, 32 px, 44 px reach on touch; filled with the share colour |

- A visitor who may not share sees **Make a copy** in Share's place, unchanged.
- On a phone Share keeps its glyph in the row, as before.

## Accessibility

- Keyboard: a native button; Tab reaches it and Enter or Space opens the dialog.
- Focus: the bar's focus ring, visible on the filled state too.
- Contrast: the glyph meets 3:1 against its bar, filled or not (WCAG 2.2 AA, non-text contrast).

## Share roles

- Editor: sees Share only as the owner or a team member, as before.
- Participant and Viewer: never see Share; a Viewer may see Make a copy where it is offered.
