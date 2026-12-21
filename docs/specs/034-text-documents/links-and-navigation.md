# Links and navigation

**Status: built.** Links, bookmarks, heading links, the table of contents, the outline with its summary, and document
tabs with their menus are built; smart chips are left out (C3), and each keyboard navigation chord is a row of the
keyboard layer with its own status.

Links, bookmarks, heading links, the table of contents, the outline and document tabs' navigation in a
[text document](text-document.md). Smart chips are left out (fork C3, ruled): a chip in an arriving file is kept as
its shown text, with its data kept ([Standard mapping](standard-mapping.md#kept-content)).

## Links

- ⌘K, Insert > Link, the toolbar's **Insert link** and the context menu open the **link editor** under the selection,
  in whichever writing has the caret (the body, a header, a footer, a footnote).
- The editor holds **Text** (the selection's text; the whole link's when the caret is in one; empty at a bare caret),
  **Link** (placeholder "Search or paste a link", the link's address when there is one) and **Apply**.
  Enter in either field applies, Escape closes; the writing has the focus back either way.
- As Link is typed in, a list under it offers the person's LiveDoc documents whose names hold every typed word, at
  most 8, newest first `(default)`, and this document's headings and bookmarks; Up and Down move, Enter takes one.
  A document taken fills Link with its address and an empty Text with its name.
- Applying is one undo step. In a link, its text and address change; over a selection, the selection becomes Text
  (when changed) and links to the address; at a bare caret, Text (Link as typed when empty) is put in, linked.
  An empty Link removes the link.
- Addresses kept: `http`, `https`, `mailto`, LiveDoc document addresses, and in-document targets (a heading, a
  bookmark); a bare domain becomes `https://`, a bare email address `mailto:` `(default)`. Others are refused under
  the field: "Use a web, email or LiveDoc address"; past 2,048 characters `(default)`: "Use a shorter address".
- A LiveDoc document address is the document's own address in full (on docs.nu `https://docs.nu/document/<id>`), so it
  opens from Word or LibreOffice too.
- **Automatically detect links** (Preferences) turns a typed address into a link.
- A new link (applied, detected or typed as Markdown) takes the link look as its own formatting, so every program
  draws it alike: colour `#1155cc`, underlined `(default)`. What is typed after it takes neither; an edited link keeps
  its own formatting; Remove link takes the look off where the text still has it exactly.
- **Link details** (while Preferences > **Show link details** is on, as it is by default): the caret, with nothing
  selected, in a link shows a card under it: its title (a LiveDoc document's name when it is one of the person's;
  else its address), a press on which opens it, then **Copy link**, **Edit link** and **Remove link**.
  Escape hides it until the caret moves; it takes the focus from the writing only by Move focus to popup, as the
  bookmark's card does ([Office shell](../004-interface-design/office-shell.md#shortcut-layer)).
- **Remove link** takes the address off the link's whole stretch; its text stays. **Copy link** copies the address.
- Alt+Enter (⌥Enter) opens the link at the caret, whether the card shows or not.
- Opening: a web, email or LiveDoc address opens in a new browser tab with no opener and no referrer; a heading or
  bookmark link scrolls to its target. An address of any other scheme, from a file, never opens.
- The context menu on a link `(default)`: **Edit link** in place of Insert link, then **Copy link** and **Remove link**.

## Bookmarks

- A **bookmark** is a named place in the writing, a point between two characters. Insert > Bookmark puts one at the
  caret, at the start of a selection `(default)`, in the body only.
- Its name is made once: 12 lowercase letters and digits, the first a letter, a name both formats accept. A file's
  bookmarks keep the names they arrive with.
- It takes no room in the text; a small blue ribbon in the left margin beside its line shows it, never printed.
  The caret beside it, with nothing selected, shows its card: **Bookmark**, **Copy link** and **Remove**
  (Remove for whoever may edit) `(default)`.
- **Copy link** copies the document's address with `#bookmark=<name>`; opening that address scrolls the bookmark
  into view once the document is drawn, the caret at it.
- The link editor's list offers this document's bookmarks under the documents, each named by the text after it (its
  first 40 characters, "Bookmark" when none), those holding every typed word, at most 8. A link to one is `#<name>`;
  opening it scrolls the bookmark into view, the caret at it. A link to a bookmark that is gone opens nothing.
- Remove on its card takes it away; so does deleting the text around it, as one character would.
- A hidden bookmark (its name starting with `_`, as Word and Google hide theirs, headings' among them) is a bookmark
  of the writing with no ribbon, no card and no place in the link editor's Bookmarks; a bookmark that spans text (a
  start and an end apart) is kept as the file has it, never drawn `(default)`.
- Navigating with ⌘⌥ N then B / P then B.

## Heading links

- A heading's **id** is the first hidden bookmark at its start, before its text, as Google writes one per heading
  (ODF `_heading=h.<id>`, OOXML `_<id>`). A heading without one gains one when a link first needs it: `_` and 12
  lowercase letters and digits, as Google names them in Word files, never one the writing holds `(default)`.
  Gaining one is no step of its own to undo.
- The context menu on a heading (the caret in it, nothing selected) offers **Copy heading link** `(default)`: it
  copies the document's address with `#heading=<id>`; a session that may not edit offers it only for a heading that
  has an id. Opening that address scrolls the heading into view once the document is drawn, the caret at its start.
- The link editor's list offers this document's headings under **Headings**, after the documents and before the
  bookmarks `(default)`, each by its text (its first 40 characters, **Untitled heading** when empty), those holding
  every typed word, at most 8, in the order they are written. Taking one links to `#<id>`, the heading gaining its id
  as the link is applied.
- A link to a heading reads and opens as a bookmark link does: the card's title is the heading's text, and opening it
  scrolls the heading into view. A link to `#heading=h.<id>`, as Google writes one in an ODF file, leads to the
  bookmark `_heading=h.<id>` `(default)`.
- The outline's entries go to their headings ([The outline](#the-outline)).
- Spanning heading bookmarks (Word's `_Toc` ones around a heading's text) stay kept; a link to one opens nothing.

## Table of contents

- A **table of contents** is one block of the body: its **look**, the heading **levels** it lists (1 up to a level
  from 1 to 6, 6 by default) and its **entries**, one paragraph per heading, in the order written.
- Looks: **Plain text** (each entry its heading's text, its page number at the right margin), **Dotted** (the same,
  dots leading to the page number) and **With blue links** (no page numbers, each entry in the link look).
  Every entry links to its heading (`#<id>`, the heading gaining its id as in [Heading links](#heading-links)).
- Entry paragraphs take the paragraph styles **Contents 1** to **Contents 6** (ODF `Contents_20_N`, OOXML `TOCN`),
  each indented 0.5 cm a level `(default)`, made when a table of contents first needs them, a file's own kept.
- It is read only: the caret steps over it, a press selects it whole; Backspace after it or Delete before it takes it
  whole.
  Copied and pasted, it stays one.
- Selected, a press on one of its entries goes to that entry's heading, the caret at the heading's start, scrolled
  into view `(default)`; where the writing is read only, one press goes there `(default)`.
- Insert > Table of contents offers the three looks, each a small picture of it with its name; one goes in at the
  caret, in the body, splitting the caret's paragraph, built from the headings as Update builds it, as one undo
  step, and is selected.
  The submenu is dimmed while the caret is in a table, a header or footer, or a note `(default)`.
- Selected, it shows above its top-left corner **Update table of contents** (a refresh button) and **Table of contents
  options** `(default)`. Update rebuilds the entries from the headings and the pages as drawn, as one undo step; it
  never updates by itself. A heading with no text is left out `(default)`.
- Its headings are [the outline's](#the-outline) whose level is within its levels, a table's left out `(default)`;
  each gains an id as Copy heading link gives one, in the same undo step.
- An entry is its heading's text, then for Plain text and Dotted a tab and the number of the page the heading
  starts on as the page shows it; With blue links, its text alone, in the link look.
- The two buttons are a toolbar named **Table of contents**, reached from the selected block with **Alt+F10** and left
  back to it with Escape `(default)`, as a header's bar; each says its name as a tooltip.
- Options open the right side panel **Table of contents**: the three looks as a choice, and **Levels** (1 to N, a
  choice from 1 to 6); a change rebuilds it at once, as one undo step.
  The looks show their pictures, as Insert does. The panel changes the table of contents selected; with none it reads
  **Select a table of contents to change its options.** `(default)`
- Pageless, no page has a number: Update writes Plain text and Dotted entries with no tab or page number, and the
  file holds none until it is updated with pages `(default)`.
- On a screen that draws no pages (a phone), an entry keeps the page number its heading had, a new one has none
  `(default)`.
- A file's table of contents is read as one: ODF `text:table-of-content`, OOXML a `TOC` field in a `w:sdt` of the
  `Table of Contents` gallery ([Standard mapping](standard-mapping.md#tables-of-contents)). Its look reads as With
  blue links without page numbers, Dotted when a dot leads to them, Plain text otherwise; its entries as written.
- Editors insert, update and change one; everyone may follow its links.

## The outline

- View > Show outline (⌘⌥A then H, holding the modifiers), View > Show tabs & outlines (the same panel, both items
  checked while it is open `(default)`) or the outline button at the top left opens the outline,
  the shell's [left panel](../004-interface-design/office-shell.md#side-panels), titled **Outline**: the document tabs,
  and under the current tab, its headings, indented by level. A press on a heading puts the caret at its start and
  scrolls it into view.
- A **heading** is a paragraph with an outline level from 1 to 6, its own or its paragraph style's (through the
  style's parents); it shows its text, or **Untitled heading** while it has none `(default)`. The list follows the
  writing as it changes, everyone's edits included.
- With no heading it reads: **Headings you add to the document will appear here.**
- The panel shows **Summary** above the document tabs ([The summary](#the-summary)).
- Document tabs are listed above the headings ([Document tabs in the outline](#document-tabs-in-the-outline)).
- Hidden by a press on its close; personal and remembered. Opened from its menu item or shortcut, it starts at the
  shown tab's first heading, else at the shown tab `(default)`.
- **Its first state**: with nothing remembered in this browser, a text document opens with the outline open on a
  window wider than a tablet (more than 1024 px), as Google's opens on a new document on a wide window, and closed on
  a narrower one `(default)`; from the first time a person opens or closes a panel, what they chose is remembered.

### The summary

The look below is LiveDoc's reading of Google's outline until a capture confirms it `(default)`.

- **What it is**: a free text about the whole text document, written by its Editors; one for the text document, not
  one per document tab `(default)`.
- **In the file** it is the document's description: ODF `dc:description` in `office:meta`, OOXML `dc:description`
  in `docProps/core.xml`. A file's description arrives as its summary, and the summary leaves as its description.
- **The look**: the outline titles it **Summary**, its text under the title, line breaks kept. With none, an Editor
  sees **Summary** with **+** (**Add summary**) beside it, and anyone else sees no Summary at all.
- **Writing it**: + or **Edit summary** (beside the title while it has text) makes it a text field in place, labelled
  **Summary**, its text kept and the caret at its end. Leaving the field or Ctrl+Enter keeps what was typed, Escape
  gives the old text back, Enter starts a new line. The text is trimmed; an empty summary removes it.
  At most `TEXT_DOCUMENT_SUMMARY_MAX` characters.
- **Writes**: one write when the field is kept, never undone with the writing; another person's write shows at once
  unless the field is open, and the last write is kept `(default)`.
- **Who may**: Editors write it; everyone else reads it; a Participant's suggestions never reach it `(default)`.

### Document tabs in the outline

The look and order below are LiveDoc's reading of Google's outline with tabs until a capture confirms them
`(default)`.

- **The current tab**: the editor shows one [document tab](text-document.md#tabs-inside-one-text-document)'s body at a
  time, each person their own. A text document opens on the tab its link names (`?doctab=<id>`), else on the first.
  Showing another tab puts the caret at its start and scrolls to its top; its undo history starts afresh `(default)`.
  The address names the tab shown (`?doctab=<id>`, beside the hash the editor keeps) while the text document has
  more than one.
- **The list**: the outline titles its tabs **Document tabs**, with **+** (**Add tab**) beside the title; then every
  tab in order, indented by depth, its emoji before its name, the current one marked (`aria-current`) and its
  headings listed under it. A press on a tab shows it. With one tab the list still shows it, so + has its place.
- **Adding**: + and Insert > Tab add a tab at the end of the top level, named Tab N, its body one empty Normal text
  paragraph, and show it. Past `TEXT_DOCUMENT_MAX_TABS` they are dimmed.
- **Moving between tabs**: Ctrl⇧Page Down shows the next tab in the outline's order, Ctrl⇧Page Up the previous one;
  at either end nothing happens.
- **Its menu**: each tab's **Tab options** button (shown on hover and focus, and always on the shown tab) opens the
  tab's menu ([A tab's menu](#a-tabs-menu)). A tab is dragged to reorder it or nest it, to the depth of 3; Move up,
  Move down, Indent and Outdent in its menu do the same with a single pointer or the keys (WCAG 2.2 2.5.7)
  `(default)`.
- **Who may**: everyone shows tabs and moves between them; only Editors add, rename, reorder, nest, duplicate or delete
  them or choose their emoji; a Participant's suggestions never reach the tabs `(default)`. A session that may not
  edit sees no + and a dimmed Insert > Tab, and only Copy link in a tab's menu.
- **Others' carets**: someone writing in another tab has no caret drawn here; theirs is in the tab they show.
- **Pages**: each tab is laid out on pages of its own, numbered from 1, under the first section's headers and footers.
  A table of contents lists the current tab's headings.

### A tab's menu

In this order, with separators between the groups `(default)`; an item that cannot apply is dimmed:

- **Rename**: the tab's name becomes a text field in place, its text selected; Enter or leaving it keeps the name,
  Escape gives the old one back; an empty name keeps the old one; at most `TEXT_DOCUMENT_TAB_NAME_MAX` characters.
- **Choose emoji** opens the emoji dialog; the one picked shows before the name. **Remove emoji** while it has one.
- **Add subtab**: a tab right after this tab's subtabs, one deeper, named Tab N, shown. Dimmed at depth 2.
- **Duplicate**: a copy of this tab alone, its body and emoji, named **Copy of** and its name, right after this tab's
  subtabs at its depth, shown `(default)`.
- **Copy link**: the text document's address naming the tab (`?doctab=<id>`), copied; **Link copied** is said.
- **Move up**, **Move down**: the tab and its subtabs swap with the tab before or after it at its depth, with that
  one's subtabs; dimmed with none there.
- **Indent**: the tab and its subtabs one deeper, the tab before it at its depth becoming its parent; dimmed with
  none there or past the depth of 3. **Outdent**: one shallower; the tabs after it that were its siblings stay where
  they are; dimmed at the top level.
- **Delete**: asks **Delete "<name>"?**, saying how many subtabs go with it, with **Delete** and **Cancel**; the tab
  and its subtabs and their writing go. Dimmed when they are every tab. The shown tab deleted, the tab before them
  is shown, else the one after.
- **Dragging**: a tab dragged by its row drops before, after or into another tab (the drop line indented for into);
  a drop that would pass the depth of 3, or into its own subtabs, is refused, nothing shown for it.
  Before takes the other tab's place and depth; after goes right after its subtabs, at its depth; into makes it the
  other tab's first subtab. The row's top quarter is before, its bottom quarter after (into, when it has subtabs),
  the rest into; the subtabs move with the tab, keeping their depths under it; a drop where it is changes nothing
  `(default)`.
- Each change is one write of the tab list, and none is undone with the writing `(default)`.

## Keyboard navigation

Google's chords under ⌘⌥ (Ctrl+Alt on PC) N or P then: H (heading), 1 to 6 (heading of that level), G (graphic),
O (list), I (list item), L (link), B (bookmark), W (formatting change), C (comment), U (suggestion), F (footnote), R
(edit, in version history); and table navigation under ⌘⌥⇧T then S, D, I, K, B, V, J, L, M, G, E. Every one is a row of
the keyboard layer ([Editing surface](editing-surface.md#keyboard-shortcuts)).

## Share roles

Editors add and change links, bookmarks, the table of contents, document tabs and the summary; a Participant the
first three only as suggestions (D7), and document tabs and the summary not at all `(default)`; everyone may follow
links and use the outline. The link card, and a tab's menu, of a session that may not edit offer only Copy link.

## Telemetry

`Element · Added · TextDocumentLink`, `TextDocumentBookmark`, `TextDocumentTableOfContents`;
`Element · Changed · TextDocumentTableOfContents` (Update, or a look or levels chosen in its panel);
`UI · Used · TextDocumentTableOfContentsFollowed` (a press on an entry);
`Element · Removed · TextDocumentBookmark` (Remove on its card);
`Element · Changed · TextDocumentLink` (an edited link), `Element · Removed · TextDocumentLink` (Remove link);
`UI · Used · TextDocumentLinkOpened` (Alt+Enter or the card's title);
`UI · Used · TextDocumentHeadingLinkCopied` (Copy heading link);
`Element · Added · TextDocumentTab` (+ or Insert > Tab: a document tab is content, no tab of the document's);
`UI · Used · TextDocumentTabShown` (a tab shown from the outline or the keys);
`Element · Changed · TextDocumentTab` (renamed, given or cleared an emoji, moved, indented, outdented or dragged);
`Element · Duplicated · TextDocumentTab`; `Element · Removed · TextDocumentTab`;
`UI · Used · TextDocumentTabLinkCopied`;
`Tab · Changed · TextDocumentSummary` (the summary written, changed or removed: the text document's, as its watermark);
`UI · Opened · TextDocumentPanelOutline` (the shell's panel telemetry). Never content.
