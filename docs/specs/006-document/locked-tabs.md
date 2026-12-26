# Locked tabs

**Lock Tab** freezes a tab: what it holds stays as it is, for everyone, until somebody unlocks it.
It is for a signed-off agreement, a finished template, a board that was presented.
The lock is `Tab.locked`, part of the document, so it is the same for everyone who opens it.

## Who locks

An Editor of the document locks and unlocks a tab, from the tab's menu.
For an Editor the lock is a reminder: they may take it off, which is a change of its own that everyone sees.
For a [Participant](../013-workspace/share-roles.md) and for a visitor of
[one tab](../013-workspace/tab-scoped-share-links.md) it is a right: neither can take it off, by any door.

## What a lock holds, kind by kind

Every kind that the tab menu locks holds its lock; a kind that could not would have no Lock Tab.

| Kind                    | Held                                                                  | Still works                              |
| ----------------------- | --------------------------------------------------------------------- | ---------------------------------------- |
| Diagram, Event Storming | Every element, layer and connector; theme, background and mode        | Comments, answers, votes, session tools  |
| Text document           | The writing, suggestions, its format, its document tabs, its versions | Comments: new ones, replies, resolving   |
| PDF document            | Pages, marks, field values, signatures, the stored file, its versions | Replies and new threads on marks it has  |
| Board                   | Its set-up, and its cards as they are changed on this tab             | Opening a card, comments on it, votes    |
| Sheet                   | Every cell, row, column and look                                      | Comments; its title, which names the tab |
| Dashboard               | Its rows, slots, content and card style                               | Opening what it shows                    |
| Form                    | Its questions, settings and theme                                     | Taking responses                         |

- **Drawings**: a [drawing tab](../034-text-documents/objects.md#a-drawing-tab) is part of its text document, so it
  is locked with it.
- **Spreadsheets**: a spreadsheet has no tab menu, so no Lock Tab; its own protected ranges and sheets do this.
- **Always allowed**: renaming, duplicating (the copy is unlocked), exporting, moving to a folder, reordering, reading,
  following and presenting, and unlocking.
- **Form responses** go on arriving in a locked Board or Sheet: a lock keeps people from changing the tab, and closing
  the form is what stops responses. So do the changes the room makes itself, as a formula following another sheet.

## Cards

A card is the document's, not the tab's: other boards show it too.

- **On a locked Board, Dashboard or plan view** no card is added, changed, moved or deleted, by anyone.
- **On another tab that is unlocked** the same card changes as ever, and the locked tab shows it as it is now.
- **An Editor's change through the api** is taken: it names a card, not a tab.
- **A Participant**, for whom the lock is a right, changes a card only while an unlocked tab shows it, or no locked one
  does. The api refuses the rest, and a new card where every tab that would show it is locked.
- **A visitor of one tab** changes no card while that tab is locked.

## A right, not a reminder

While a tab is locked, a visitor of that one tab changes nothing on it, and never its lock
([Structure](../013-workspace/tab-scoped-share-links.md#structure)):

- their whole-tab save keeps the stored tab, and takes only what taking part left on its elements: comments, answers,
  dots in the running vote;
- the room drops their every op that changes content;
- their changesets, card writes, cells and live updates are refused as everyone's are.

## The server's answer

- **One refusal**: `422 element_locked`, "the tab is locked", as a [changeset](../024-agents/edit-operations.md) says it.
  A deletion, a revert, a text or PDF changeset (a dry run too), a Sheet's write or changeset, and a card's change answer
  with it.
- **Live tabs** (text documents, PDFs): the room takes an update only when it lands in comment threads alone, whoever
  sends it, judged by what it touches. Anything else is refused whole and told to its sender as `tab_locked` (the door:
  `409`), as is a PDF's replaced file and a restored version.
- **A whole-tab save** by an Editor of the document is taken as sent. The editor sends the lock, the name, comments and a
  last change made as the lock arrived in the same save, which cannot be told from a change made in spite of it; and that
  Editor may unlock the tab anyway.
- Logged `[tabs] tab.locked.refused` with what was asked, and a live tab's `update-refused reason=locked`.

## Deleting

A locked tab is not deleted, by the menu or by any caller of the api: no Trash holds a tab, so it would be gone for good.
Unlocking it comes first, as a change of its own.
An editor that deletes a tab at the moment somebody locks it gets the tab back, and is told why.
Deleting the whole document stays possible: it goes to the [Trash](../013-workspace/trash.md) with everything in it.

## In the editor

One question decides what a session may do on the open tab: the session's `can`
(`apps/live/lib/editor-capabilities.ts`), which knows its level and the tab's lock.
Every kind's surface reads it; none asks for the lock itself.

- **A text document and a PDF** are drawn as a Viewer sees them, with their comments.
  The mode control says **Locked** in place of the person's mode, with a padlock.
  Its menu says "Nothing here changes until the tab is unlocked. Comments still work.", offers Viewing, and ends with
  **Unlock Tab** for whoever may unlock.
  Their own mode comes back with the unlock.
- **A Board, Sheet, Dashboard and Form** are drawn as a Viewer sees them: nothing offers a change that would be refused.
- **Both panes** of [Side by side](../007-editor/split-view.md) hold it: the other pane never edits, and the pane that
  is pressed asks the same question.
- An unlock made here opens the tab once it is saved, a moment later: until then the server still refuses.

### Somebody who is typing

- Their page stops taking changes as the lock reaches it, and says for `LOCK_ARRIVED_MS` (default): "This tab is locked
  now. Nothing on it changes until it is unlocked."
- **Their last words arrive**: the room takes what was on its way for `LOCK_SETTLES_MS` after the save that locks the tab
  (default).
- **What comes later**, from a page that was offline, is refused. A text document keeps it in that browser, says so, and
  sends it once the tab is unlocked. A PDF drops it and says so, as it does with every refused change.

## Share roles

- **Editor**: locks, unlocks; changes nothing on a locked tab.
- **Participant**: comments and takes part; sees Locked without the button.
- **Viewer**: sees the padlock; nothing else differs.
