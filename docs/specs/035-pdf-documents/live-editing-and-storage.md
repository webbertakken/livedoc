# Live editing and storage

**Status: built, but for branches.** Built: the layout's `stored` and `marks` roots, a change and what takes
it back for marks, field values, a page's turn, a page's rank in the page order and what was deleted of the stored file,
the room storing a PDF's live changes as a live tab kind (`pdf`, `pdf-refused`), its two doors, the digest's pages and
marks, the stored file in the blob store, and the surface bound to the room: sending, reconnecting, the local copy of
unconfirmed changes, the save status, a refused change dropped, a Participant's changes judged by what they touch, the
stored file replaced in the room for the budget, with its previous versions held, the rows of "Concurrent changes" whose
roots are built (marks, field values, a page's turn and rank, a replacement), a change carried across a replacement, one
undo timeline a person, with the page and the selection it puts back and the line a dimmed Undo says, and of presence
the page a person is on: sent, said again to whoever joins, and reached by a press on their avatar in the title row,
which names their mode, a copy with its live changes (one's own and someone else's), a document passing to another
owner, a PDF tab never shared between documents, the Trash, and This Browser: a PDF kept and changed there, arriving
there, synced, taken offline, copied and purged, its stored file replaced for the budget there, and a cloud PDF's file
kept once read; the copy dialog; versions ([Version history](version-history.md)); of what the servers make, search
text, an agent's views and a browser's thumbnail; and of presence, a mark, an object, a text box or a field held.
Not built: branches, which no kind has yet ([Document branches](../006-document/document-branches.md)).
Left out (Webber, 2026-12-22): opening a cloud PDF without a connection, the servers' thumbnail and bake, and a
browser's upload of search text.

How a [PDF document](pdf-document.md) is changed by people and agents at once, stored, kept offline, branched,
copied, versioned, searched and listed, when the thing they share is a file of bytes only an engine reads. The
research is [The live model](../../research/pdf-documents/live-model.md),
[Bytes](../../research/pdf-documents/bytes.md) and [What the servers need](../../research/pdf-documents/servers.md).

## The live model

- A PDF document is its **stored file** and its **live changes** ([Saving](saving.md)). The stored file is bytes in
  the [blob store](../006-document/blob-store.md), never altered. The live changes are state in the document's room.
- **Each person's engine holds the stored file and applies the live changes** to show the pages; a bake applies them
  to write a file.
- **The live changes are a sequence CRDT**, Yjs, as a [text document](../034-text-documents/live-editing-and-storage.md)
  is: maps by id, a rank a page for the page order, text types for words people type. The room stores, chunks, compacts
  and catches up such a state for every **live tab kind**
  ([Live state](../006-document/kinds-outside-the-canvas.md#live-state)); a PDF document is one, declaring only what
  is its own.

### The layout

How the live changes lie in the state, so every reader (the surface, the room, the api, agents, the CLI) reads and
writes one shape `(default)`:

| Root          | Type | Holds                                                                                                                  |
| ------------- | ---- | ---------------------------------------------------------------------------------------------------------------------- |
| `stored`      | Map  | `blob`: the stored file these changes are on; `pages`: how many pages it has. Written once per stored file             |
| `pages`       | Map  | By page name: a page's own changes (rotation, crop, size, label, rank, deleted, content) and an inserted page's source |
| `marks`       | Map  | By mark id: the mark, each property a whole value; a Text's and a Callout's words a text type ([Marks](marks.md))      |
| `threads`     | Map  | By mark id: the comment thread on that mark, as LiveDoc's comments are ([Comments](comments.md))                       |
| `fieldValues` | Map  | By the field's full name: its value and who set it ([Fields](fields.md))                                               |
| `objects`     | Map  | By `<page name>/<object name>`: an edit to page content ([Editing text](editing-text.md), [Objects](objects.md))       |
| `boxes`       | Map  | By `<page name>/<object name>`: a text box grouped by hand ([Split and Join](editing-text.md#split-and-join))          |
| `fields`      | Map  | By field id: a field built or changed in Editing ([Building fields](building-fields.md))                               |
| `document`    | Map  | Whole values: properties, bookmarks, headers and footers, watermarks, backgrounds, embedded files added or removed     |
| `places`      | Map  | By place id: a named place added, or a place of the stored file renamed ([Objects](objects.md#named-places))           |
| `recognised`  | Map  | By page name: a scanned page's recognised words with their places and confidences, one whole entry ([Scans](scans.md)) |
| `removed`     | Map  | By id: a mark, field, object or link of the stored file that was deleted                                               |

- **A page name** is the page's object number in the stored file (`p:<n>`), which page operations never change, or a
  fresh id for an inserted page (`n:<id>`). A page number is where a name sits in the order, never an identity.
- **The page order** is a **rank a page** `(default)`: a page of the stored file stands at its own rank, the rank of
  its place in the stored file, until its `pages` entry holds a `rank`; an inserted page stands at its entry's `rank`.
  Pages show lowest rank first, at equal ranks by page name. A rank is a plan item's: a base-36 key compared as text,
  with a key between any two ([Items](../026-plan/items.md)). Moving a page sets its `rank`, one property of one
  entry, so two people moving one page land it once, the later wins, and nothing else renumbers.
- **A deleted page** holds `deleted` `true` in its `pages` entry, and `deletedBy`, the display name of who deleted
  it, and stands nowhere `(default)`; what is on it stays keyed by its page name and returns as the delete is undone.
  Where every page stands deleted, the first of them in the order stands as if not deleted
  ([Organising pages](organising-pages.md#together)). An entry with a `rank` that is no rank is read as standing at
  its own rank; a `deletedBy` that is no name, longer than a mark's author, is read as none.
- **An inserted page** is put under a fresh page name (`n:<id>`): `rank`; `from`, where it came from: `{ page }`, a
  copy of that page of this document by its page name, as that page's entry and the stored file have it;
  `{ size: [width, height] }`, a blank page of that size in points; or `{ file, index }`, the page at `index` (from 0)
  of another PDF, `file` its blob's key ([Organising pages](organising-pages.md#inserting)); and, for a copy or a page
  of another file, `copy`, the number its field copies take
  ([Organising pages](organising-pages.md#moving-and-duplicating)) `(default)`; and, for the first page of a file's
  pages inserted with Include bookmarks ticked, `bookmark`, the title of the bookmark the file's bookmarks are put
  under, 1 to `PDF_NAME_MAX_CHARS` characters, read as none otherwise ([Organising pages](organising-pages.md#inserting)).
  It stands where its `from`
  leads, through copies of copies, to a stored page, a size or a file; an entry without a rank, a `from` that leads
  nowhere or round to itself, a size outside `PDF_MIN_PAGE_POINTS` to `PDF_MAX_PAGE_POINTS`, a `file` that is no
  blob key, an `index` that is no whole number below `PDF_MAX_PAGES`, or a `copy` that is no whole number from 2 is
  read as no page. Deleting it sets `deleted` as for any page; it stays a source for its copies.
- **A replaced page** holds `content` in its entry, any page alike: `{ file, index, box, turn }`, the page at `index`
  (from 0) of another PDF, `file` its blob's key, or `{ picture, box, turn }`, a picture as an added picture names one
  ([Objects](objects.md#pictures)); `box` is the page's crop box as shown when it was replaced, `[left, bottom, right,
top]` in points in its own space, and `turn` its turn then, which the content is fitted to
  ([Organising pages](organising-pages.md#deleting-extracting-and-replacing)) `(default)`. A `content` that is none of
  these, a box as a page's box is read, or a turn that is no quarter is read as none: the page keeps its own content.
- **A page label range** set here is its first page's entry's `label`: `{ style, prefix, start }`, `style` one of
  `1`, `i`, `I`, `a`, `A` or `none`, `prefix` text of at most `PDF_PAGE_LABEL_MAX_PREFIX_CHARS`, `start` a whole number
  from 1 to `PDF_PAGE_LABEL_MAX_START`; or `false`, where a range of the stored file starting at that page is taken
  away ([Organising pages](organising-pages.md#page-labels)) `(default)`. A `label` that is neither is read as none.
- **A property set here** is the `document` root's: under `properties`, `title`, `author`, `subject` or `keywords`, text of at
  most `PDF_PROPERTY_MAX_CHARS`, empty where the property is taken away; under `custom:<name>`, `{ value }`, text of at
  most `PDF_PROPERTY_MAX_CHARS`, or `null` where a custom property of the file is removed
  ([Document tools](document-tools.md#description)) `(default)`. A value that is neither, or a name that is no custom
  property's, is read as none.
- **The initial view set here** is the `document` root's entry `initialView`, `page`, `zoom`, `display` and `panel`
  each where set ([Document tools](document-tools.md#initial-view)) `(default)`; a part that is none of its values is
  read as unset.
- **A header and footer set** is the `document` root's entry `headerFooter:<id>`, a set of the stored file by the id
  it was written under or one added by a fresh id ([Document tools](document-tools.md#a-set)) `(default)`: `boxes`,
  each of `headerLeft`, `headerCentre`, `headerRight`, `footerLeft`, `footerCentre` and `footerRight` its words where
  it has any; `font`, `size`, `colour` (`#rrggbb`) and `underline` (`true`, else absent); `margins`, `[top, bottom,
left, right]` in points; `pages`, `{ from?, to?, only?, notFirst? }`, `only` `odd` or `even`; `numbers`,
  `{ style, start }`, where not figures from 1; `evenBoxes`, the even pages' six, where Different on even pages is
  ticked; `date`, the day it was added or last updated as `yyyy-mm-dd`, and `dateFormat`; `name` and `title` as they
  stood then; and `added`, when it was first added in milliseconds, which orders the sets. A set of the stored file
  taken out is `{ removed: true }`, and so is the entry `headerFooter:*`, every header and footer another program
  added taken out ([Document tools](document-tools.md#another-programs-headers-and-footers)). An entry with words past `PDF_HEADER_MAX_CHARS`, no box with words, a look or margin
  outside its limits, or malformed is read as none.
- **A watermark** is the `document` root's entry `watermark:<id>`, as a header and footer set's is
  ([Document tools](document-tools.md#a-watermark)) `(default)`: its source, one of `text` with `font`, `size` and
  `colour`, and `scale` where relative to the page; `picture`, `{ key, type, width, height }` as an added picture names one; or `file`, a PDF's blob key,
  with `index`, its page from 0; a picture or a file with `name`, the file's name, and `scale`,
  `{ percent, relative }` (`relative` `true`, else absent); then `turn`, whole degrees; `opacity`, a whole percentage; `offset`, `[right, up]` in points; `behind` (`true`, else absent); `print` and `screen`
  (`false`, else absent: shown);
  `pages` as a set's; and `added`. One of the stored file taken out is `{ removed: true }`, and so is
  `watermark:*`, every watermark another program added taken out. An entry outside its limits is read as none.
- **A background** is the `document` root's entry `background:<id>`, as a watermark's is
  ([Document tools](document-tools.md#a-background)) `(default)`: its source, `colour` (`#rrggbb`), or a `picture` or
  `file` and `index` with `name` and `scale` as a watermark's; `turn`; `opacity`; `offset`; `pages`; and `added`. One of
  the stored file taken out is `{ removed: true }`, and so is `background:*`, another program's taken out. An entry
  outside its limits is read as none.
- **An embedded file** is the `document` root's entry `embeddedFile:<id>` ([Document tools](document-tools.md#changing-embedded-files))
  `(default)`: one added, by a fresh id (`n:<id>`), `{ file, name, size, type, description?, added }`, `file` its
  blob's key, `added` when it was added in milliseconds, which orders them; one of the stored file by its place
  (`f:<n>`), `{ name?, description? }` where renamed or described, `description` empty where taken away, or
  `{ removed: true }` where deleted. A name empty or past `PDF_NAME_MAX_CHARS`, a description past
  `PDF_PROPERTY_MAX_CHARS`, a size that is no whole number to `PDF_EMBEDDED_FILE_MAX_BYTES`, or malformed is read as
  none.
- **A field built here** is the `fields` root's entry by a fresh id (`n:<id>`)
  ([Building fields](building-fields.md#in-the-file)) `(default)`: `type`, one of `text`, `date`, `tick-box`, `radio`,
  `dropdown`, `list`, `picture`, `button` and `signature`; `name`, its full name, 1 to `PDF_FIELD_NAME_MAX_CHARS`
  characters, its parts between dots none empty; `page`, its page name; `rect`, `[left, bottom, right, top]` in page
  space; `added`, when it was built in milliseconds; and by type: a tick box's or a radio button's `option`, what it
  stands for when on; a dropdown's or a list's `options`, 1 to `PDF_FIELD_OPTIONS_MAX` texts, none empty; a button's
  `action`, `reset`, or `{ page }` by page name; and its General properties where set: `tooltip`, 1 to
  `PDF_NAME_MAX_CHARS` characters; `visibility`, `hidden`, `no-print` or `print-only`, visible where absent;
  `readOnly`, `required` and `locked`, `true` where on; and its Look where set: `border`, `#rrggbb` or `none`;
  `lineWidth`, `2` or `3`; `borderStyle`, `dashed`, `bevelled`, `inset` or `underline`; `fill`, `#rrggbb`; `font`,
  one of the standard faces offered by its standard name but Helvetica (`Times-Roman`, `Courier-Bold`, ...);
  `fontSize`, `0` for Auto or one of the sizes offered; `textColour`,
  `#rrggbb`; `rotation`, `90`, `180` or `270`; and its Options where set, a text field's: `alignment`, `centre` or
  `right`; `defaultValue`, 1 to `PDF_FIELD_VALUE_MAX_CHARS` characters; `multiLine`, `password` and `comb`, `true`
  where on; `scrolls`, `false` where off; `limit`, a whole number from 1 to `PDF_FIELD_VALUE_MAX_CHARS`; a date
  field's `alignment` and `defaultValue`; a tick box's and a radio button's `glyph`, `tick`, `cross`, `circle`,
  `square`, `diamond` or `star` but the type's own, and `ticked`, `true` where on by default; a dropdown's and a
  list's `optionValues`, beside `options`, each its stored value or empty for the shown name, `sorted`, `true`,
  `defaultOption`, the shown name of its default option, and a dropdown's `typing` and a list's `several`, `true`;
  a button's `label`, 1 to `PDF_FIELD_NAME_MAX_CHARS` characters; and its Format where set, a text field's `format`,
  one of `{ kind: 'number', decimals, separator, negatives, currency, currencyFirst }`,
  `{ kind: 'percent', decimals, separator }`, `{ kind: 'time', pattern }`, `{ kind: 'special', special }` (`zip`,
  `zip4`, `phone`, `ssn`) and `{ kind: 'mask', mask }`, each within the choices offered; a date field's
  `datePattern`, one of the patterns offered but `yyyy-mm-dd`; and a text field's Validate and Calculate where set,
  `range`, `{ least, most }`, each a finite number or `null`, not both `null`, `least` no more than `most`, and
  `calculation`, `{ kind: 'simple', fn, fields }` (`fn` one of `SUM`, `PRD`, `AVG`, `MIN`, `MAX`; `fields` 1 to
  `PDF_FIELD_OPTIONS_MAX` full names) or `{ kind: 'formula', formula }`, a formula that reads. Options that do not go
  together are read as the panel shows them ([Building fields](building-fields.md#properties)), never as malformed.
  A property changed is set or unset alone, so two people changing two properties keep both; a type changed puts the entry whole. A change to a locked entry's other
  properties is refused whole with `pdf_field_locked`. Deleting it removes its entry. A rectangle of no area or past
  `PDF_MAX_COORDINATE`, a name, page or option malformed, or a property of another type is read as none.
- **A field of the file changed here** is the `fields` root's entry by its place's widget, `o:<object number>` in
  the stored file ([Building fields](building-fields.md#a-field-of-the-file)) `(default)`: only what was changed,
  each a whole value, its default too: `tooltip`, up to `PDF_NAME_MAX_CHARS` characters, empty where taken away;
  `visibility`, `visible`, `hidden`, `no-print` or `print-only`; `readOnly`, `required` and `locked`,
  `true` or `false`; `rect`, its box moved or resized, `[left, bottom, right, top]` in page space, read as none
  where it has no area or passes `PDF_MAX_COORDINATE`; its Look, as a built field's entry holds it, `border`, `lineWidth`,
  `borderStyle`, `fill`, `font`, `fontSize`, `textColour` and `rotation`, and its Options by the same names,
  `choices` the options of a dropdown or a list whole, each `{ text, value }`; its Format, Validate and
  Calculate, `format`, `datePattern`, `range` and `calculation` as a built field's entry holds them, `null` for None, the
  file's scripts taken away; a new field's value too. A property malformed is read as none; a change to a locked entry's other properties is refused
  whole with `pdf_field_locked`.
- **The calculation order set** is the `document` root's entry `calculationOrder`, `order`, 1 to `PDF_MAX_FIELDS`
  full names, none twice ([Building fields](building-fields.md#tab-order-and-calculation-order)) `(default)`; an
  order malformed is read as none.
- **A bookmark changed here** is the `document` root's entry `bookmark:<id>`, a bookmark of the stored file by its object
  number or one added by a fresh id ([Document tools](document-tools.md#changing-bookmarks)) `(default)`.
- **An object name** is the object's index in the stored file's page (`o:<n>`), or a fresh id for a new one. A mark or
  field the file came with is named by its object number; a new one by a fresh id.
- **An object's edit is keyed by its page name and its object name together** (`p:4/o:0`), one entry each, so two
  people's first edits of one page never race to make one map for the page `(default)`.
- **An edited text box** is put whole under its first fragment's name: `kind` `text`; `lines`, each line's fragments
  by object name, as the box was grouped; `runs`, its words as runs `{ text, look, format? }`, `look` the object name
  of the fragment whose look a run takes, `format` what the run changes of it; and `format?`, the box's own
  ([Editing text](editing-text.md#formatting)).
- **An added text box** is put under a fresh object name (`n:<id>`): `kind` `added`; `at`, its first line's start on
  its baseline, `[x, y]` in page space; `width`; `size`; `font`, its family as the Default font was when it was
  added; `runs`, its words as runs `{ text, format? }`, each taking the box's own look; and `format?`, the box's own
  ([Editing text](editing-text.md#boxes-as-objects)) `(default)`. An entry naming an object or a page twice, passing
  `PDF_TEXT_BOX_MAX_CHARS` or `PDF_PAGE_FRAGMENTS_MAX`, holding a format outside its limits, or malformed is read as no
  edit `(default)`.
- **A placed picture or shape** is put under its object name: `kind` `object`; `moveX`, `moveY`, `scaleX`,
  `scaleY`, `turn`, `flipX`, `flipY` and its crop, `cropLeft`, `cropBottom`, `cropRight` and `cropTop`, each absent
  where it is the object's own, a crop's each a share below 1 leaving some of each side; a later change sets only
  what it changes ([Objects](objects.md#placing)) `(default)`. A picture's entry may hold `alt`, its description, and
  `picture`, the picture it was replaced by: `{ key, type, width, height }`, its blob, `png` or `jpeg`, and its size
  in pixels ([Objects](objects.md#pictures)) `(default)`. A path's entry may hold its restyle: `stroke`, `fill`,
  `lineWidth`, `lineStyle` and `opacity` ([Objects](objects.md#shapes)) `(default)`. Any object's entry, a file's or
  one added, may hold `order`, its rank in the page's draw order ([Objects](objects.md#arranging)) `(default)`.
- **An added shape** is put under a fresh object name (`n:<id>`): `kind` `shape`, its corners, its look and its
  place ([Objects](objects.md#shapes)) `(default)`. An entry with a property outside its limits or malformed is read as
  no edit.
- **An added picture** is put under a fresh object name (`n:<id>`): `kind` `picture`; `picture`, as a replacement's;
  `box`, its bounds as added, `[left, bottom, right, top]` in page space; `alt?`; and its place's properties, placed
  about `box` as a picture of the file is about its bounds `(default)`. Deleting it removes its entry. An entry with a
  property outside its limits, a box of no area or past `PDF_MAX_COORDINATE`, or malformed is read as no edit.
- **An added link** is put under a fresh object name (`n:<id>`): `kind` `link`; `rect`, its rectangle,
  `[left, bottom, right, top]` in page space; and `to`, where it goes: `{ page }`, a page by its page name, or
  `{ address }`, a web, email or LiveDoc document address ([Objects](objects.md#links)) `(default)`; its look, where
  visible: `line`, its colour as `#rrggbb`, `lineWidth`, `thin`, `medium` or `thick`, and `lineStyle`, `solid`,
  `dashed` or `underline`, each absent where invisible; and `locked`, `true` where locked, else absent. Changing where
  it goes sets `to`; a restyle sets or unsets only the look's keys; locking sets `locked`, unlocking unsets it;
  removing it removes its entry. It changes no page content: a bake holding only added links is an
  addition. An entry with a rectangle of no area or past `PDF_MAX_COORDINATE`, a page name malformed, an address
  [Security](security.md#links-and-actions) does not open, or malformed is read as no edit.
- **A text box grouped by hand** is put under its first fragment's name: `lines`, each line's fragments by object
  name. A split puts both boxes, a join puts the one box and removes the others' entries, as one changeset. A
  grouping changes no file: a state holding only groupings is unchanged ([Saving](saving.md#an-unchanged-file)), and
  across a replacement of the stored file it is lost as an object's edit is; a certification never refuses it
  ([Signing](signing.md#certified-files)) `(default)`.
- **The state names its stored file.** A client never applies live changes to a stored file other than `stored.blob`:
  it fetches that file first. A state without `stored` is read as changes on the tab's `blob`, empty.
- **Empty is the common case.** A PDF nobody changed has no state at all; nothing is written by reading
  ([Saving](saving.md#an-unchanged-file)).
- Words never ride a room op as plain text: every change is a Yjs update, as a text document's is.

### A change and what takes it back

- **Every change is a change to one entry** of a root that is a map by id: the entry is **put** (it becomes exactly
  what is given, new or not), some of its properties are **set** or unset, or it is **removed**. A mark made, a
  mark's look changed, a field filled, a page turned and a mark of the stored file deleted are each one such change.
- **Each change has the change that takes it back**, read from the state before it is made: a put is taken back by
  removing the entry or putting what it held; a set by setting what the properties held and unsetting those that were
  absent; a removal by putting the entry back. A change that changes nothing has none.
- **A Text's and a Callout's words are a text type**, never a whole value: words set are written as the characters
  that differ, from the first that differs to the last, into the text already there, so two people changing one
  mark's words keep each other's characters. Words held as a whole value, as a state from before held them, become a
  text type at their next change; every reader reads them as the words alone.
- **A changeset is several changes as one step**: all are made in one transaction, or none where one is refused, and
  what takes it back is the changes that take each back, last first. An agent's changeset is reverted so
  ([Agents](agents.md#changesets)); a person's Undo is their own timeline ([Undo](#undo)).
- A change is refused whole, writing nothing, by name: `pdf_change_target_missing` (properties set on an entry that
  is not there) and the limits' own names (`pdf_too_many_marks`).
- **A field value** is held by the field's full name: its value (text, or the options chosen of a list that takes
  several), the display name of who set it and when. It is checked and bounded as a mark is, since it arrives from
  other people's browsers.
- **A named place** is put under its id: an added one under a fresh id (`n:<id>`), `{ name, page, at }`, `page` its
  page name and `at` its point `[x, y]` in page space or null; a place of the stored file renamed under `f:<its name in
the file>`, `{ name }`. An added link to a place holds `to` `{ place: <id> }` `(default)`. A name empty, past
  `PDF_PLACE_NAME_MAX`, a page not named, a point out of range, or malformed is read as no edit; two entries giving
  one name are both listed, the one whose id sorts first keeping it in the file `(default)`.
- **A mark, field, object, link or place of the stored file that was deleted** is held in `removed` by its id, with
  what it was (`mark`, `field`, `object`, `link`, `place`); taking the deletion back removes that entry, and the stored
  file's own shows again. A link is named as a mark is: its `NM`, else `o:<object number>`
  ([Objects](objects.md#links)); a place by `f:<its name in the file>`.
- **A page's own changes** are held by its page name; a turn is `rotation`: how far the page is turned, in degrees
  (0, 90, 180 or 270), in place of the file's own; the engine shows every page at its turn, as it shows the order.
  A page's boxes are `media` (its sheet, set by a resize), `crop`, `trim`, `bleed` and `art`, each `[left, bottom, right, top]` in points in the page's own
  space, in place of the file's own; each absent where it is the file's, and read as absent where it is not four
  numbers within `PDF_MAX_COORDINATE` of the origin spanning `PDF_MIN_PAGE_POINTS` to `PDF_MAX_PAGE_POINTS` each
  way. The engine shows every page on its sheet, within its crop box cut to it; a copy takes its source's boxes with its
  turn ([Organising pages](organising-pages.md#rotating-cropping-and-resizing)).
- A page's tab order set while fields are built is `tabs`: `rows`, `columns` or `structure`, in place of the page's
  `Tabs`; read as absent where it is none of these ([Building fields](building-fields.md#tab-order-and-calculation-order)).

### Concurrent changes

| Two people at once                            | Result                                                                                                            |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Each adds a mark, on one page or two          | Both marks                                                                                                        |
| Both change one mark                          | Per property, the later write wins; both typing in one Text's words keep every character                          |
| Both reply in one thread                      | Both replies, in time order                                                                                       |
| Both fill different fields                    | Both values                                                                                                       |
| Both fill one field                           | The later write wins, as a spreadsheet's cell; the other person's Undo never puts theirs back over it `(default)` |
| One marks a page, another moves or rotates it | The mark stays on its page, wherever the page now is                                                              |
| One marks a page, another deletes it          | The page is deleted; the mark and its thread are kept with it and return if the delete is undone                  |
| Both move pages                               | Each move lands; two moves of one page, the later wins, the page shown once                                       |
| Both edit different objects of one page       | Both edits                                                                                                        |
| Both edit one picture or shape                | Per property, the later write wins                                                                                |
| One types in a text box, another wants to     | The box is the first person's while they type ([Editing text](editing-text.md#together))                          |
| A change lands as the stored file is replaced | Carried onto the new stored file by its anchor, or reported ([below](#a-change-carried-across-a-replacement))     |

- **Later** is the order the changes were made in, where one was made in sight of the other. Of two made at once,
  neither having seen the other, one wins, the same one for everyone `(default)`.
- **A removal wins over a change to what it removes**: one person changes a mark as another deletes it, and the mark
  is deleted for both `(default)`.
- **A stored file's replacement is one step for everyone**: the room swaps the tab's `blob` and the state in one
  transaction and tells every client with a `pdf-stored` op; a client finishes the frame it is drawing, fetches the
  new file (often already held: the client that baked it has it), and redraws in place
  ([Replacing the stored file](#replacing-the-stored-file)).
- A change that arrives for a stored file the room no longer holds is answered `pdf-refused` with `stored_file_changed`;
  the client re-reads the state and carries the change by its anchor.

### A change carried across a replacement

- **An unconfirmed change** is an entry this browser holds otherwise than the room is known to hold it: made,
  changed or removed here, and not yet confirmed by the room. It is read entry by entry: the root, the id, what the
  room held there and what stands here, so it can be made again on another state.
- **What the room is known to hold** is the state this browser read, every update the room relayed to it, and every
  update of its own the room confirmed
  ([Live state](../006-document/kinds-outside-the-canvas.md#live-state)).
- **When the stored file is replaced under an open surface**, however it learns of it, the surface reads its
  unconfirmed changes before it lets its live changes go, opens the new file, and makes each again on the new state.
  **A local copy made on an earlier stored file** (a tab closed offline, opened after a replacement) is carried the
  same way, and never merged as it is: its updates follow others the new state does not hold.
- A carried change is sent as any change is. It is no step of the person's Undo ([Undo](#undo)).
- A change the room refused for a limit or a level is never carried ([Limits](#limits)).
- **Each is carried by its anchor** `(default)`:

| Unconfirmed                                  | Carried as                                                                | Lost when                              |
| -------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------- |
| A mark made                                  | The mark; nothing where the new file already holds it under its id        | The new file has no page of its name   |
| A mark changed                               | The properties that differ, on the mark; nothing where the mark is gone   | The mark is now the file's own         |
| A mark removed                               | Its removal; a deletion of the file's mark where it is now the file's own | Never                                  |
| A field of the file changed                  | The properties that differ, by its place's object name                    | The new file has no such place         |
| A field filled                               | The value, by the field's full name                                       | Never                                  |
| A field's value cleared                      | Its removal, where the new state holds a value                            | The value is now in the file           |
| A page turned                                | The turn                                                                  | The new file has no page of its name   |
| A page's turn taken back                     | Its removal, where the new state holds a turn                             | The turn is now in the file            |
| Something of the stored file deleted         | The deletion, by its id                                                   | Never: an addition keeps every id      |
| A deletion taken back                        | Its removal, where the new state holds the deletion                       | The deletion is now in the file        |
| A comment added, edited or removed           | Comment by comment, on its mark's thread; a first comment begins it       | Its thread is gone from the new state  |
| A thread resolved, reopened or given a state | Each state given here, on its mark's thread                               | Its thread is gone from the new state  |
| A reaction added or taken back               | That reactor's emoji, on its comment                                      | Its comment is gone from the new state |
| A text box edited, or its edit taken back    | Nothing: an object's name is its place in the old file's page             | Always `(default)`                     |

- **A mark that is now the file's own** is one the replacement wrote into the new file under its id; a change to its
  look is lost until a file's own mark can be changed ([Marks](marks.md#changing-a-mark)).
- **A lost change is said, never dropped in silence**: "1 change couldn't be placed on the new file." (or
  "<n> changes couldn't be placed on the new file.") `(default)`, logged `[pdf] anchors-lost count=<n>`; what was
  carried is logged `[pdf] changes-carried count=<n> already=<n>`.
- A rewrite keeps the file's object numbers ([Saving](saving.md#what-is-kept-untouched)), so the names of its pages,
  marks and fields stand across one as across an addition; a page inserted before it is then the file's own, by a new
  name.

## Presence

- **On the wire**: `pdf-presence` with the tab, the page name in view, the person's
  [editing mode](editing-modes.md#what-the-others-see), and at most one of: a text selection (page name, first and
  last character), a selected mark or object (its name), a text box being typed in (its page name and its name on the
  page), a field being filled
  (its page name and its place in that page's tab order, since a field's full name may be any text) `(default)`. A
  person who leaves the tab says the tab with no page. Never stored or replayed.
- **Refused** by whoever receives it, drawing nothing, when a name is malformed or the op passes
  `PDF_PRESENCE_MAX_CHARS` as it was sent, logged `[pdf] presence-refused`. A name on the wire is 1 to
  `PDF_PRESENCE_NAME_MAX_CHARS` letters, digits, `.`, `:`, `_`, `{`, `}` and `-`, so a mark the file named itself
  (a GUID in braces, a dotted name) is held as well `(default)`; one the receiver's file does not hold
  places nobody.
- **The page in view** is the page under the middle of the view; between two pages, the one last under it
  `(default)`.
- **Drawn** as: the person's colour on their page's thumbnail; their text selection tinted in their colour with their
  name for `PDF_PRESENCE_FRESH_MS` after it moves and on hover; the mark or object they hold outlined in their colour,
  its name shown the same way (it moves when they hold another, or the mark moves or changes size); the field they
  are in outlined in their colour, their name its tooltip ([Fields](fields.md#together)), in every mode;
  the title row's avatars, each named with their mode ("Ada, editing") in its tooltip and to a screen reader, a press on
  one scrolling to that person's page.
- **Sent** at the cursor's rate, the last place always following: the page in view while the tab is the one the
  person is on, what is held while focus is within the surface (its pages, panels and toolbar) `(default)`.
- A field that has the keys is held before any mark selected `(default)`. Of several marks selected, the first is
  held: the one given the keys `(default)`.
- The other pane of a split says nothing: a person is on one tab. None go out while a hide-cursors vote is open, and a
  place already shown is taken back.
- **Whoever joins hears where everyone is.** The room keeps no presence, so each person says their place again when
  someone joins, and when their own connection returns `(default)`.
- **Every role is present**: an Editor's, a Participant's and a Viewer's page are each sent, and each may press an
  avatar to go to that person's page. A Viewer holds nothing.

### A mark as it is made

- **A Drawing's stroke is relayed as it is drawn** ([Marks](marks.md#together)), never stored nor replayed: the
  finished stroke is written once, as one change, when it ends ([Undo](#undo) is unchanged).
- **On the wire**: `pdf-draft` with the tab, the page's name, the stroke's own id (1 to 64 letters, digits, `_` and
  `-`), the look (colour `#rrggbb`, opacity, line width), `from` (how many of the stroke's points came before) and the
  new points since, as page-space `x, y` pairs; at the end, the tab and the stroke's id with no points.
- **Sent** at the cursor's rate (`BROADCAST_THROTTLE_MS`), the last points always following, at most
  `PDF_DRAFT_MAX_POINTS` points an op (a longer stretch goes as several). A stroke past `PDF_DRAWING_MAX_POINTS` sends
  no more of itself; its end still goes. None go out while a hide-cursors vote is open, as presence.
- **Drawn** by whoever receives it in the Drawing's look, under nothing it may cover, until its end arrives and the
  page's marks next change, or `PDF_DRAFT_LINGER_MS` after its end, whichever is first, so the finished mark takes
  its place without a gap; a stroke silent for `PDF_DRAFT_STALE_MS` (its drawer gone) is let go, as is every stroke
  of a person who leaves the tab or the room.
- **Joining late**: a person who joins mid-stroke sees that stroke as the finished mark, and each next stroke as it is
  drawn: a `pdf-draft` whose `from` is not the count of points already held is ignored until a stroke begins at 0.
- **Refused** by the room from a Viewer (they draw nothing), and by whoever receives it, drawing nothing, when it is
  malformed or passes `PDF_DRAFT_MAX_CHARS` as it was sent, logged `[pdf] draft-refused`.

- **A Text's and a Callout's words are relayed as they are typed** ([Marks](marks.md#together)): the mark is made at
  the first character other than a space, its words and box changed with each keystroke (each a Yjs update, as any
  change), taken away again if all but spaces are deleted while still typing, and kept when the typing ends. Typing a
  box, from its first character to its end, is one step of undo however long it took; ended with nothing but spaces,
  it leaves no step. The person typing sees the box they type in, never the mark beneath it.
- **Joining late**, a person sees the words as they stand, and each next keystroke.

## Undo

- Undo and redo take back **the person's own changes only**, newest first, on **one timeline across the editing
  modes**: a highlight made in Reviewing and a paragraph retyped in Editing undo in the order they were made.
- One step is one act as the person saw it: a mark drawn, a drag ended, a field left, typing within
  `PDF_UNDO_GROUP_MS` (500 ms), a page operation however many pages it moved, a find and replace across the document.
- Undoing puts the selection and the page back where the change was made.
  The selection is the one held as the step began, read by page name from every surface that selects: the marks, the
  pictures and shapes, the text box, and the organise view's pages while it is open.
  Taking the step back or making it again puts each back on its page where that page now stands, once the pages are
  drawn; what is gone since (a mark the step removed) is left out.
  The marks put back take the keys on the first of them, as a press leaves them.
  Logged `[pdf] undo-selection marks=<n> objects=<n> box=<bool> pages=<n>`.
- **Every root of the layout but `stored` is on the timeline** `(default)`: naming the stored file is nobody's act, and
  taking a first change back leaves it named.
- **Another person's change is never taken back or written over**: a step whose change someone else has since
  changed or removed is passed over, and the press takes back the step before it `(default)`.
- **A replacement of the stored file ends the steps before it**: Undo is dimmed with "Changes before this point are in
  version history." Version history still reaches them ([Saving](saving.md#previous-versions-and-version-history)).
  The line is the menu item's hint and the toolbar button's tooltip, said while Undo has no step left after one.
  So does a change the room refused ([Limits](#limits)), with no line: what came before it stands in the document
  `(default)`. A change carried across a replacement is on no timeline.
- An agent's changeset is reverted as a changeset, never by a person's Undo ([Agents](agents.md#changesets)).
- A page's recognised words are no step of Undo `(default)`: recognition changes nothing of the page
  ([Scans](scans.md#what-recognition-gives)).

## Storage

- The **room** is the **one writer** of the live changes: it applies every change (a person's, an agent's changeset, a
  sync), appends each update to the tab's log before it relays it, and compacts the log into chunks under the row
  cap, as it does for a text document, never through the editor's whole-tab save
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#the-room)).
- **What the kind declares** to the room's shared live state: its tab kind `pdf`, its frame's op kind `pdf` (its
  refusal `pdf-refused`), its log tag `[pdf]`, its tables (`pdf_updates`, `pdf_chunks`, `pdf_digest`, made by the
  shared schema step and appended to the room's schema), how its updates merge and decode, its sizes and limits, and
  its digest. Nothing of that storage is forked.
- The whole-tab save writes only the tab row: its name, kind, `blob` and `size`.
- **Reading it**: `GET /api/documents/:id/pdf-documents/:tabId/state` answers the whole state as one Yjs update, with
  the tab's `blob` in `X-Stored-File` and the tab's [revision](../006-document/kinds-outside-the-canvas.md#the-revision)
  as its `ETag`, read with the state; with `since` (a state vector) only what lies beyond it. `404 pdf_not_found`
  when the tab is absent or another kind; `400 state_vector_invalid`. An Editor alone reads it whole: a Participant's
  holds no deleted comment, a Viewer's nothing that was deleted
  ([What a reader receives of the past](../006-document/kinds-outside-the-canvas.md#what-a-reader-receives-of-the-past)).
- **Every change names the stored file it was made on**: a `pdf` op in `on`, a posted update in `X-Stored-File`.
- **Sending**: a change goes to the room as one `pdf` op while the room is open and it fits a frame; a larger one (a
  pasted picture's reference, a catch-up after a long time offline) goes by
  `POST /api/documents/:id/pdf-documents/:tabId/updates`, which reaches the room through the shared door for a live
  tab's posted update. `400 update_invalid`, `413 update_too_large`,
  `409 stored_file_changed` when the update names another stored file than the room holds.
- **Reconnecting** is a text document's: the surface reads what the state holds beyond its own, merges it, and sends
  what it holds that the state lacks.
- **The stored file's bytes** are in the [blob store](../006-document/blob-store.md), sent before the tab names them:
  the room refuses a `blob` the store does not hold (`409 blob_missing`).
- **Pictures and files a change brings** (a stamp's picture, a drawn signature, an inserted picture, an embedded
  file, the pages inserted from another PDF, a watermark's picture or PDF) are blobs too, named by SHA-256 in the change and fetched by it; the
  state holds keys, never bytes past `PDF_INLINE_MAX_BYTES`.
- **Revision and hash**: each persisted state has a revision, as every tab has; the tab's hash for a sync is the hash
  of its bake, computed where the bake is made.

### The room's op kinds

| Op kind        | Is                                                     | Declared in         | Who may send                                         |
| -------------- | ------------------------------------------------------ | ------------------- | ---------------------------------------------------- |
| `pdf`          | One Yjs update to the live changes                     | `MUTATION_OP_KINDS` | Editor; Participant for what Reviewing changes       |
| `pdf-stored`   | The stored file was replaced: the new `blob` and state | `MUTATION_OP_KINDS` | Editor; Participant only for a certificate signature |
| `pdf-refused`  | The room's answer to a refused change, with its name   | `MUTATION_OP_KINDS` | The room                                             |
| `pdf-presence` | Where a person is and what they hold                   | `PRESENCE_OP_KINDS` | Anyone on the document                               |
| `pdf-draft`    | A Drawing's stroke as it is drawn, never stored        | `PRESENCE_OP_KINDS` | Editor; Participant                                  |

- **The room checks what an update touches**, not only who sent it: a Participant's update may change `marks`,
  `threads`, `fieldValues`, `recognised` and `removed` entries for marks; one touching
  `pages`, `objects`, `boxes`, `fields` or `document` is refused whole with `level_too_low`. The check reads the
  update's changed roots, never trusting a client's claim ([Editing modes](editing-modes.md#share-roles)).
- **What an update touches** `(default)`: every root in which it adds, sets or removes anything, however deep. A
  root the layout does not name asks an Editor.
- **`removed`**: a Participant's update may add or take back no entry: one that is a `mark`'s is a file's own mark
  changed or deleted, refused with `not_your_mark`; any other with `level_too_low`.
- **`marks`**: a Participant's update may add, change and delete only their own marks, each carrying their key
  before and after; any other is refused whole with `not_your_mark` ([Marks](marks.md#share-roles)); one that adds,
  changes or deletes a redaction mark, theirs or not, asks an Editor
  ([Redaction](redaction-and-protection.md#a-redaction-mark)).
- **An entry is judged as the map it is**: one taken out and written again with the same values is another one, so it
  counts as changed; a change on its way to the old one is lost with it, and values that stand in no map are read by
  nobody.
- **An entry is judged by its reader**: what a Participant leaves in `marks`, `fieldValues` or `recognised` reads,
  under its own name, as a mark, a field's value or a page's words; anything else is refused whole with
  `level_too_low`. Every reader passes over an entry that is none, so one never keeps a document from being read.
- **`stored`**: a Participant's update may name the stored file once, where the state names none: its `blob` must
  be the tab's own and its `pages` a page count; after that, `stored` must read as it did.
- **An update that stands on changes the room lacks** (a change sent after one that was refused, before its sender
  heard of the refusal) cannot be judged and is refused untold, logged `[pdf] update-refused reason=unreadable`.
- A Participant's `pdf` op reaches the room as participation does, through the room's own check for a
  [live tab kind](../006-document/kinds-outside-the-canvas.md#live-state), never relayed as sent; a Viewer's is
  refused with `level_too_low`.
- **The door** judges a posted update the same way: `403 level_too_low` for a Viewer's, and for a Participant's
  that asks an Editor; `403 not_your_mark` for a Participant's that changes a mark not their own; `409
update_unreadable` `(default)` for a Participant's that cannot be judged.

### Replacing the stored file

When and why the stored file is replaced is [Saving](saving.md#when-the-stored-file-is-replaced)'s; this is how.

- **A client replaces it**: it bakes the stored file with the live changes it holds, stores the result in the
  [blob store](../006-document/blob-store.md), and sends the room
  `{ kind: 'pdf-stored', tabId, from, blob, size, pages, reason, at }`: the key it replaces, the new file's key,
  bytes and page count, why (`budget`, `flattened`, `scaled`, `reduced`, `protected`, `unprotected`, `hidden-removed`,
  `recognised`, `signed`, `sync`, `replaced`; the other triggers join with their phases), and the
  **fingerprint** of the live changes the new file holds.
- **The fingerprint** `(default)` is the SHA-256 of what every root of the layout holds, written with its keys in
  order: two states that show the same changes have the same fingerprint, whatever order their updates arrived in.
- **The room refuses**, writing nothing and telling the sender alone, by name:

| Name                      | When                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `level_too_low`           | The sender's level does not allow the reason ([Share roles](#share-roles))                                                                                   |
| `stored_file_changed`     | The tab's `blob` is no longer `from`: someone replaced it first                                                                                              |
| `live_changes_moved`      | The room holds changes the new file lacks: its fingerprint is not `at`. Bake again                                                                           |
| `blob_missing`            | The document's owner does not hold `blob` at `size`                                                                                                          |
| `not_an_addition`         | A Participant's `signed` file does not begin with the stored file byte for byte, where the live changes rewrite nothing (no page turned, no text box edited) |
| `not_the_bake`            | A Participant's `signed` file does not begin with the room's own bake                                                                                        |
| `not_a_signature`         | What follows the bake in a Participant's `signed` file is more than a signature                                                                              |
| `cannot_check_size`       | A Participant's `signed` file: the stored file is too large for the room to bake                                                                             |
| `cannot_check_protected`  | A Participant's `signed` file: the stored file is protected, so the room cannot bake                                                                         |
| `cannot_check_calculated` | A Participant's `signed` file: the form calculates or formats, so the room cannot bake                                                                       |
| `files_unavailable`       | The server has no file storage                                                                                                                               |

- **Each reason asks a least level** ([Share roles](#share-roles)): `budget`, `flattened`, `scaled`, `reduced`,
  `protected`, `unprotected`, `hidden-removed`, `recognised`, `sync` and `replaced` an Editor's, `signed` a
  Participant's. The level is judged first, so a Participant's `sync` is refused `level_too_low` before the room reads
  anything of its file; only a Participant's `signed` file is checked as an addition and a signature.
- **Without a socket** (the command line's [repository sync](files-print-and-sync.md#repository-sync)), the same
  asking goes by `POST /api/documents/:id/pdf-documents/:tabId/stored`, its body
  `{ from, blob, size, pages, reason, at }` with `blob` stored for the document first
  ([Blob store](../006-document/blob-store.md#getting-bytes-in)). It reaches the same judge on the room's write queue
  and answers `200 { stored: { blob, size, pages, reason } }` once written, or the refusal by name: `403`
  `level_too_low` (a Viewer's is refused at the door), `409` `stored_file_changed`, `live_changes_moved` or
  `blob_missing`, `422` for the checks of a Participant's signed file, `503` `files_unavailable` or
  `room_unavailable`; `400 replacement_invalid` for a body that is no asking, `404 pdf_not_found` for a tab that is
  absent or another kind. Logged `[pdf] stored-asked` and `[pdf] stored-refused name=<name>`.

- **Otherwise, in one transaction**: the tab's row names the new `blob` and `size`, the live changes are emptied but
  for `stored` naming the new file and its pages and the comment threads, kept whole by their marks' ids, which the
  new file names its marks by `(default)`; where there are threads, `stored` says the new file holds them, since its
  bake wrote them `(default)`, and the replaced file becomes a **previous version**: its key,
  size, when it was replaced and why, kept by the room beside the tab. Everyone, the sender too, then hears the
  row's change and `{ kind: 'pdf-stored', tabId, from, blob, size, pages, reason }`.
- **Because the room refuses a replacement that lacks anything it holds**, no stored change is ever lost to one: a
  change stored before it is in the new file, and a change sent after it names the old file and is refused
  `stored_file_changed`, to be carried by its sender.
- **Each client, hearing it**, keeps showing the pages it has, fetches the new file, opens it in a fresh engine,
  reads the live changes again and swaps both in at once, keeping its place; a reconnect that missed the op finds the
  state naming another file than its own and does the same.
- **A previous version's bytes stay readable** through the document for as long as they are held
  ([Blob store](../006-document/blob-store.md#holds-and-retention)).
- **A whole-tab save never changes a PDF tab's stored file** `(default)`: the save keeps the `blob` and `size` the
  room holds, whatever it was sent, so a browser that has not heard of a replacement cannot undo it. Logged
  `[pdf] save-kept-stored-file`.
- **For the budget**, an Editor's surface replaces the stored file once its live changes pass `PDF_REPLACE_AT_BYTES`
  and it has been idle for `PDF_REPLACE_IDLE_MS`: nothing changed here or arrived from the room in that time, and
  everything made here is saved. It does so only when the bake is an addition, which keeps every page name and makes
  each live mark the file's own under its id; a file that needs a rewrite waits for an Editor's own act. Refused
  `live_changes_moved`, it waits to be idle again.

### The digest

The room keeps a digest of each PDF tab, renewed when the state or the stored file changes, feeding the outline, the
Explorer and search through the room's outbox ([Document storage](../006-document/document-storage.md)):

- **Counts**: pages, marks, open threads, fields and fields filled, certificate signatures; whether the file is
  protected, and whether any page is a scanned page without recognised text.
- **Content summary**: a PDF document is never "empty": it has a stored file, so the
  [empty document clean-up](../013-workspace/empty-document-cleanup.md) never takes it, and its tab always counts
  as something to draw, so every list asks for its thumbnail. A tab is read so by the file it names, with or
  without live changes.
- **Tab stats**: a PDF tab's size is its stored file's bytes with its row's and its live changes' `(default)`, so
  the Explorer's Details view says what the file weighs
  ([Explorer details view](../013-workspace/explorer-details-view.md)).
- **Search text**: the file's text by page, extracted once per stored file and again only for pages the live changes
  touched, with the words of Text marks, comments and recognised text; capped at `PDF_SEARCH_TEXT_MAX_CHARS`, the
  first pages first. A protected file has none `(default)`.
- **Inbox**: threads and assigned actions, as every kind's ([Comments](comments.md)).

## What the servers make

The api's engine reads a PDF where no reader is; a picture for a list and a baked file are never the servers' to make
(Webber, 2026-12-22).

| Made                                              | By                                                                                          | Otherwise                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| The first page, for the thumbnail and share card  | An Editor's browser that has the file open ([A browser's thumbnail](#a-browsers-thumbnail)) | The document's glyph                                         |
| Search text                                       | The room, once a stored file (see below)                                                    | The words of its marks and comments alone                    |
| A page's picture and text for an agent            | The api                                                                                     | Refused by name: `pdf_too_large_for_server`, `pdf_protected` |
| A baked file for a download, a sync or the mirror | The person's browser, or the CLI                                                            | The stored file with a note of how many changes it lacks     |

- **What a browser uploads is for display, never the file**: its thumbnail alone, stored marked as a browser's and
  never read back into the document. A browser never uploads search text (Webber, 2026-12-22): the room reads the file.
- The engine in the Worker is a module of its own, loaded on first use, so it adds nothing to the api's start-up for
  any other request ([Web performance](../016-platform/web-performance.md)).
- The engine runs in the PDF reader's own Worker, and a room only waits for its words
  ([Performance](performance.md#where-the-engine-runs)).
- **Search text** is read when the outbox drains a PDF tab ([Content search](../013-workspace/content-search.md)): the
  stored file's text, page by page, read by the engine once and kept by the room in `pdf_file_readings` under the
  stored file's key, since a stored file never changes; with it, whether the file is signed or protected
  (`pdf-search-text.ts`).
  - **A drain reads a slice**: `PDF_SEARCH_READ_PAGES_BY_WORKER` pages (250 `(default)`) by the PDF reader, or
    `PDF_SEARCH_READ_PAGES_A_DRAIN` (50 `(default)`) on a host whose rooms run the engine, since a room answers one
    thing at a time and a 1,008-page file read whole held one 19 s. A file with more is kept as `reading`, its texts so far and the page to read next, and its tab stays owed, so the next
    drain reads on from there; its search text meanwhile holds the pages read.
  - Between two pages of a slice the room answers what waits, so an open of the document waits a page, never the
    slice.
  - The next drain comes at the room's own pace, at most once a minute
    ([Document storage](../006-document/document-storage.md#the-outbox)), so a 1,000-page file is searchable whole
    in about 4 minutes and its first 250 pages after the first drain `(default)`: draining it straight after would
    let each person's edit during a drain bring on another.
  - A file past `PDF_SERVER_READ_MAX_BYTES` is kept as `too-large`, one that needs a password as `protected`, one
    the engine cannot open as `unreadable`; none is read again. One that asks too much of the engine, or stopped
    it twice, is kept as `left-alone` until a new version of the engine
    ([Performance](performance.md#a-try-leaves-a-mark)).
  - One that cannot be reached now (no file storage, its bytes not found, the engine failing) is not kept, so the next
    drain tries again; each is logged `[pdf] file-read-failed blob=<8> reason=<missing|engine>`, and each reading
    kept `[pdf] file-read blob=<8> state=<state> pages=<n> ms=<n>`, `pages` the pages read so far.
- Thumbnails follow the snapshot rules that exist: drawn on read, cached, **always light paper**, marks included,
  Dark pages never ([Document snapshots](../006-document/document-snapshots.md)).

### A browser's thumbnail

The first page a list shows is the one a browser drew.

- **Who sends one**: an Editor's open surface `(default)`. A Participant's and a Viewer's never do, so nobody below
  an Editor decides what a document's preview shows; their marks reach it when an Editor next has the PDF open.
- **Of what**: the PDF tab that is its document's first tab, as every snapshot is of the first tab; the first page in
  the order, with its turn.
- **Never** of a file opened with a password (it has a lock, [Opening](opening.md#passwords)), nor of a
  [This Browser](#this-browser) document, which no server lists.
- **What is drawn**: the page as the engine draws it, on white, with the live marks over it as the surface draws
  them; `PDF_THUMBNAIL_WIDTH_PX` wide, smaller where a side would pass `PDF_THUMBNAIL_MAX_SIDE_PX`. Always light
  paper: Dark pages never reaches it, nor anything a person holds or has selected, nor anyone's presence.
- **As a JPEG** of at most `PDF_THUMBNAIL_MAX_BYTES`: drawn again once at a lower quality when it is more, then
  given up, which is logged.
- **When**: the surface asks whether one is wanted once it has drawn the first page, and sends one when it is; and
  it sends one `PDF_THUMBNAIL_IDLE_MS` after its own last change was confirmed, at most once every
  `PDF_THUMBNAIL_MIN_INTERVAL_MS`. Nothing waits on it and a failure changes nothing: it is logged.
- **Wanted** is: the server keeps snapshots, the tab is the document's first, and no picture is stored for it or the
  one stored was sent before the document was last saved.
- **Stored marked as a browser's** (`thumb/<documentId>/browser`, with the save it was sent at), apart from the
  snapshots drawn from it. An upload removes those, so the next read draws from the new picture; all of it goes
  with the document.
- **Shown** by every delivery path of [Document snapshots](../006-document/document-snapshots.md): a white page
  holding the picture. Until a first one is sent the PDF has none, and its row shows its glyph.
  - The save a picture was sent at may be older than a change the room had not written yet; the next Editor to open
    the PDF then sends another `(default)`.
  - A list that asked before the first picture was sent shows it at its next load `(default)`.
- **Never read back**: the picture is for display, checked as a JPEG of the sizes above, stripped of its metadata,
  and placed in a snapshot LiveDoc draws itself, so nothing in it reaches a page as markup.

| Door                                                      | Answers                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/documents/<id>/pdf-documents/<tabId>/thumbnail` | `{ wanted }`: read as the tab is; false for anyone but an Editor |
| `PUT /api/documents/<id>/pdf-documents/<tabId>/thumbnail` | `204`; the body is the JPEG                                      |

| Refusal                    | When                                                           |
| -------------------------- | -------------------------------------------------------------- |
| `403 level_too_low`        | A Participant or a Viewer sends one                            |
| `404 pdf_not_found`        | The tab is no PDF tab of the document                          |
| `409 thumbnail_not_wanted` | The tab is not the document's first                            |
| `400 thumbnail_invalid`    | Not a JPEG, or a side of 0 or past `PDF_THUMBNAIL_MAX_SIDE_PX` |
| `413 thumbnail_too_large`  | Past `PDF_THUMBNAIL_MAX_BYTES`                                 |
| `503 images_unavailable`   | The server keeps no snapshots (no image storage)               |

## Offline and This Browser

- <a id="this-browser"></a>**A PDF document in This Browser** keeps its stored file in this browser's own store
  under its key ([Blob store](../006-document/blob-store.md#this-browser)); the offline record holds the key and the
  size only, on its tab, so the Explorer's lists never read a PDF's bytes. Its live changes are in the offline
  record, as a text document's are, and it works fully, with no room
  ([Offline Mode](../006-document/offline-mode.md)):
  - The record's `pdfDocuments` holds, per PDF tab, its whole live changes and when they were saved; a tab with none
    reads as its stored file unchanged.
  - A change is saved `PDF_LOCAL_SAVE_MS` after it, and at once when the page is hidden or the tab closes; each save
    merges into what is stored in one transaction, so another browser tab's saves are never undone.
  - **A page's last moment**: a browser does not finish a save begun as its page
    goes. So when the page is hidden, left or the tab closed, what is not saved yet is first written to the browser's
    synchronous storage (`localStorage`), all at once: a **parting copy**, one a browser tab on the PDF. It is
    removed when its save lands.
    - One left behind joins the record when the PDF is next opened here, and before Sync Document or Duplicate reads
      the record; it goes with a record that is deleted.
    - One that cannot be read is removed and logged, never merged.
    - Past `LIVE_TAB_PARTING_MAX_CHARS`, or where the browser refuses it, none is written, which is logged
      `(default)`: a change that large made in a page's last half second is lost.
  - Browser tabs open on the same PDF pass each change to each other on the `livedoc-pdf-document` BroadcastChannel,
    so both stay live.
  - It has one person, its owner, who reviews and edits it as an Editor; no presence is said and nothing is refused
    for a level.
  - **Download** bakes in this browser from the bytes kept here, as any Download does.
  - In the Explorer's lists it always has content: a PDF tab holds a file `(default)`.
  - **A stored file this browser no longer holds** (its storage was cleared or taken back) is said as a file missing
    from storage is: "This PDF's file is missing from storage." Its live changes stay in the record.
  - **The stored file is replaced for the budget here too**: an idle Editor's surface bakes live changes past
    `PDF_REPLACE_AT_BYTES` into the file and replaces it in this browser's own store, as flattening here does, keeping
    the live changes a sync sends small.
  - <a id="replacing-here"></a>**Flattening here replaces the stored file in this browser's own store** `(default)`
    ([Flattening](document-tools.md#flattening)), and so does a kept
    [reduction](document-tools.md#reducing-file-size), as the room's replacement does, with no room:
    - The flattened bytes are kept in this browser under their key; then, in one transaction, the record's PDF tab
      names the new key and size, and its live changes start again on the new file holding only the comment threads.
    - That transaction refuses, changing nothing, when the record's tab no longer stands on the file flattened
      (`stored_file_changed`) or its live changes are not those the flattened file holds (`live_changes_moved`).
    - Every browser tab open on the PDF, this one too, hears of it on the `livedoc-pdf-document` BroadcastChannel and
      opens the new file in place, keeping its place; a change it had not saved yet is carried onto the new file, as
      across a replacement in the room `(default)`.
    - A save made on the old file is refused, never merged into the new file's changes, and its browser tab opens the
      new file `(default)`.
    - The tab's parting copies go with the old file `(default)`.
    - The old file is not kept as a previous version: This Browser keeps one stored file a tab, and its bytes are
      forgotten unless another This Browser document names them `(default)`. So the dialog's warning there is only
      "They become part of the pages and can't be changed after." `(default)`
- **A PDF that arrives** for someone whose new documents start in This Browser
  ([Opening](files-print-and-sync.md#opening)) is hashed, kept in this browser's store and named by a new offline
  record; no request carries its bytes or its name.
- **Sync Document** (signing up, the Share gate, the Explorer's menu) sends each stored file, and each picture its
  marks name (a [custom stamp](custom-stamps.md)'s), to the
  [blob store](../006-document/blob-store.md#getting-bytes-in) first, then the create with each PDF tab and its
  live changes (`pdfDocuments: [{ tabId, state }]`). Until the create is answered the document stays in This Browser.
  - A stored file this browser no longer holds, a server without file storage, an allowance that would be passed and
    live changes past `PDF_LIVE_CHANGES_MAX_BYTES` each stop the sync by name, with the document kept here
    ([Errors](#errors-in-this-browser)).
  - A change saved during the upload counts as a change, as a tab's does: the sync uploads again.
  - Once synced, the bytes stay in this browser as a cloud document's.
- **Take Offline** reads each PDF tab's live changes, which name its stored file, and that file's bytes and each picture
  its marks name, from this browser when it holds them and from LiveDoc when not; it keeps the bytes here and writes
  the record, all or nothing, before the server copy goes.
  - Previous versions and version history stay behind and go with the server copy `(default)`: This Browser keeps one
    stored file a tab.
  - A browser that refuses the bytes stops it by name and the document stays on LiveDoc.
- **Duplicate** of a This Browser PDF copies each tab's live changes under its new id; the copy names the same key,
  so no byte is copied.
- **The local Trash** keeps the record, its live changes and its bytes; a purge removes the record and forgets each
  key no other This Browser document names.
- **A cloud PDF document** keeps a local copy of its unconfirmed live changes, as a text document does, and its
  stored file in the same local store once read whole: the next open reads the file from this browser.
  - Opened offline it would show from those, and every change waits and merges on return. A cloud document does not
    open without a connection yet ([Offline Mode](../006-document/offline-mode.md#non-goals)), so only the kept
    bytes and the kept changes are built.
- A cloud PDF whose stored file was only read in part shows the pages it has offline, and "Go online to read the
  rest of this PDF." on the others.

### Errors in This Browser

A browser that will not keep a PDF's bytes is said, never hidden, and nothing is half made:

| Name                      | Said                                                                                  | Where                           |
| ------------------------- | ------------------------------------------------------------------------------------- | ------------------------------- |
| `local_store_full`        | "This browser has no room to keep this PDF."                                          | A PDF arriving; Take Offline    |
| `local_store_unavailable` | `(default)` "This browser can't keep files, so this PDF can't be kept here."          | A PDF arriving; Take Offline    |
| `blob_missing`            | "This PDF's file is missing from storage."                                            | The pages' place; Sync Document |
| `files_unavailable`       | "This server has no file storage."                                                    | Sync Document                   |
| `usage_exceeded`          | "This document doesn't fit in the file storage that is left."                         | Sync Document                   |
| `live_changes_too_large`  | `(default)` "This PDF has more changes than fit. Download it, then add the download." | Sync Document                   |

Each leaves the document where it was: a refused arrival makes nothing (the file is still on the person's computer),
a refused Take Offline leaves it on LiveDoc, where **Download** hands it out, and a refused sync keeps it here.

## Branches

A [document branch](../006-document/document-branches.md) of a PDF tab is a stored file's key and its own live
changes; a branch costs no second copy of the bytes.

| At the merge                                          | Result                                                                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Both sides are on the same stored file                | The live changes merge as [concurrent changes](#concurrent-changes) do                                           |
| One side replaced the stored file                     | That side's file stands; the other side's live changes are carried onto it by anchor                             |
| Both sides replaced it                                | Main's stands; the branch's becomes a previous version, with a note on the tab                                   |
| A change cannot be carried (its page or text is gone) | An unmerged change, listed beside the result ([Document branches](../006-document/document-branches.md#merging)) |

Comments on a branch are the branch's own, as for every kind. This Browser has no branches.

## Copies, the Trash and versions

- **Make a copy** makes a document whose PDF tab names the same `blob` (the bytes are stored once) with the live
  changes copied; the dialog offers "Copy comments" and, where the file has certificate signatures, says the copy
  keeps them and their validity.
  - **The dialog** is every kind's Copy document dialog ([Files and print](../034-text-documents/files-and-print.md#make-a-copy)):
    the name, the folder, Share it with the same people, then **Copy comments** and, under it, **Include resolved
    comments**, both off as Google's are `(default)`. A Viewer is offered neither, and their copy keeps every thread
    the room serves them `(default)`.
  - **What Copy comments keeps** `(default)`: off, the copy holds no thread of LiveDoc's; on without Include
    resolved, the open threads alone. The marks always come, and the file's own comments stay as its bytes have
    them. A thread left out, and anything deleted before, is gone from the copy's bytes, never only hidden
    (`PdfThreads.copied`).
  - **A signed file** (the document's facts say `signed`) adds "The copy keeps the file’s signatures, and they stay
    valid." under the choices `(default)`. Counted as `Document · Duplicated · PdfDocument`.
  - **A copy of one's own document** is made by the editor: the new document's PDF tab names the same `blob`, and
    the create carries each PDF tab's live changes (`pdfDocuments: [{ tabId, state }]`, a Yjs update as base64),
    stored as the tab's state before anyone opens it. A state that cannot be read fails the copy rather than leave
    it without its changes.
  - **The create refuses a seed** `400 pdf_seed_invalid` when it names no PDF tab of the request, names one twice, is
    no Yjs update, or names another stored file than its tab's; `413 live_changes_too_large` past
    `PDF_LIVE_CHANGES_MAX_BYTES`. Nothing is made.
  - **Someone else's copy** (a share link's reader, a teammate) is made by the api, room to room, and is theirs: they
    are given the stored file as [a row, never bytes](../006-document/blob-store.md#a-row-given), so the copy opens
    after the original is purged. It counts in their usage; one that would pass their allowance is refused
    `403 usage_exceeded`, said as "This document doesn't fit in the file storage that is left." `(default)`. Any
    other refusal is said too, never silent: "The copy couldn’t be made. Try again.", logged `[document] copy refused`.
  - **A copy has no previous versions**: it begins at the stored file the original is on, with the live changes on
    it. A tab-scoped reader's copy is their tab alone, as every kind's.
- **A document that passes to another owner** (a team's heir, a team document moved into someone's own library) takes
  its stored file and its previous versions with it, given the same way.
- **A PDF tab is never shared between documents** `(default)`: its live changes are one room's, so a tab held by two
  documents would show each its own. Linking one answers `409 tab_not_linkable`, as a spreadsheet's tabs do.
- **The Trash** keeps a deleted PDF document as any document; its blobs stay counted until the Trash lets go.
  - What a trashed document holds stays held, previous versions until their day, so a restore finds every byte.
  - Purging it lets go of them; the retention sweep then deletes what nothing else of that owner holds, after its
    grace ([Blob store](../006-document/blob-store.md#holds-and-retention)).
- **Versions** are a stored file's key and a point in its live changes
  ([Version history](version-history.md)); automatic versions are taken after every 30 minutes of changes or 1,000
  changes, whichever first (`PDF_VERSION_EVERY_MS`, `PDF_VERSION_EVERY_UPDATES`, `(default)`, a text document's
  rule), named ones kept for good. Each replacement ends a term and opens a version on the new file.

## Limits

| Constant                        | Value     | Why                                                                                        |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------ |
| `PDF_LIVE_CHANGES_MAX_BYTES`    | 4,194,304 | `(default)` Past it the stored file is replaced ([Saving](saving.md#limits))               |
| `PDF_REPLACE_AT_BYTES`          | 3,145,728 | `(default)` Three quarters of it, so ordinary use never meets the limit itself             |
| `PDF_REPLACE_IDLE_MS`           | 20,000    | `(default)` Long enough that nobody is mid-thought; safe range 5 to 120 s                  |
| `PDF_UPDATE_MAX_BYTES`          | 8,000,000 | `(default)` One posted update: the api's body cap, as a text document's                    |
| `PDF_INLINE_MAX_BYTES`          | 16,384    | `(default)` A picture past it is a blob; under it, it rides the change                     |
| `PDF_SEARCH_TEXT_MAX_CHARS`     | 2,000,000 | `(default)` About a 1,000-page book's text; more is searched in the open document only     |
| `PDF_PRESENCE_MAX_CHARS`        | 512       | `(default)` Three names and two numbers                                                    |
| `PDF_PRESENCE_NAME_MAX_CHARS`   | 80        | `(default)` An inserted page's name is 66 at most, a mark's id 36                          |
| `PDF_PRESENCE_FRESH_MS`         | 3,000     | `(default)` A text document's caret label                                                  |
| `PDF_DRAFT_MAX_POINTS`          | 512       | `(default)` About 15 s of a stroke at the cursor's rate in one op, if the relay stalled    |
| `PDF_DRAFT_MAX_CHARS`           | 16,384    | `(default)` 512 points at 30 characters each, with the op's names                          |
| `PDF_DRAFT_LINGER_MS`           | 1,000     | `(default)` The finished mark arrives in the room's round trip, well under it              |
| `PDF_DRAFT_STALE_MS`            | 5,000     | `(default)` A drawer gone mid-stroke; a pen held still sends nothing, so not shorter       |
| `PDF_UNDO_GROUP_MS`             | 500       | A text document's typing group                                                             |
| `PDF_LOCAL_SAVE_MS`             | 500       | `(default)` A change the room has not confirmed by then is kept in this browser            |
| `PDF_LOCAL_SAVE_RETRY_MS`       | 5,000     | `(default)` A failed save in This Browser is written again by itself, as a text document's |
| `LIVE_TAB_PARTING_MAX_CHARS`    | 1,000,000 | `(default)` A parting copy as base64: a fifth of the 5 MB a browser gives `localStorage`   |
| `PDF_THUMBNAIL_WIDTH_PX`        | 480       | `(default)` Twice the widest card a list draws; safe range 240 to 960                      |
| `PDF_THUMBNAIL_MAX_SIDE_PX`     | 1,024     | `(default)` A page four times as tall as wide still fits; the server refuses more          |
| `PDF_THUMBNAIL_MAX_BYTES`       | 200,000   | `(default)` A page of photographs at that size; a list of 50 rows stays under 14 MB        |
| `PDF_THUMBNAIL_IDLE_MS`         | 5,000     | `(default)` Past the room's own write of a change (2 s idle); safe range 2 to 60 s         |
| `PDF_THUMBNAIL_MIN_INTERVAL_MS` | 60,000    | `(default)` One upload a minute from a surface at most, as the room writes                 |

A change past a limit is refused whole and named: `pdf_too_many_marks`, `pdf_too_many_pages`, `update_too_large`,
`live_changes_too_large` (when a replacement cannot be made, with "This PDF has more unsaved changes than fit. Ask
someone who can edit it to open it." for a Participant on a file only an Editor's rewrite can replace).

The room's refusal of a frame reaches its sender alone, as `pdf-refused` with the limit passed or the refusal's
name. The surface then drops the change and reads the live changes again from the room, in place: the pages stay drawn,
and what it shows is what everyone holds `(default)`. Nothing of the refused change stays in this browser, so it is
never sent again; what was made after it is settled on the state as it is read
([A change the room refuses](../006-document/kinds-outside-the-canvas.md#a-change-the-room-refuses)). It says "This PDF has more unsaved changes than fit." `(default)` for a limit, the level's line
of [Editing modes](editing-modes.md#errors), or "You can change your own marks." for `not_your_mark`
([Marks](marks.md#errors)), logging `[pdf] change-dropped`. Undo's steps before it end
([Undo](#undo)).

## Share roles

| Role            | Live changes                                                    | Stored file                                             | Versions                 |
| --------------- | --------------------------------------------------------------- | ------------------------------------------------------- | ------------------------ |
| **Editor**      | All                                                             | Replaces it by any trigger                              | See, name, restore, copy |
| **Participant** | Marks, threads, field values, drawn signatures, recognised text | Replaces it only by a certificate signature (F7, ruled) | See                      |
| **Viewer**      | None; their presence is their page                              | Reads it                                                | None                     |

## Telemetry and observability

- `Pdf · Undone` and `Pdf · Redone` when a person takes a step back or makes it again, and
  `UI · Used · PdfDocumentFollow` when a press on a person goes to their page; nothing else of its own: each area's
  spec fires for what a person did.
- Fingerprints with the document and tab ids, never content: `[pdf] state-read bytes=<n>`,
  `[pdf] update-refused name=<name>` (the door's), `[pdf] caught-up`,
  `[pdf] stored-file-replaced` ([Saving](saving.md#telemetry-and-observability)),
  `[pdf] stored-file-replaced-here reason=<reason> from=<key prefix> to=<key prefix>`,
  `[pdf] stored-file-moved-here tab=<id>`, `[pdf] replacement-forget-failed tab=<id>` (in This Browser: replaced,
  heard by a browser tab, and the old bytes not forgotten),
  `[pdf] replacement-refused name=<name>`, `[pdf] save-kept-stored-file`,
  `[pdf] browser-upload what=<thumbnail> bytes=<n>`, `[pdf] browser-upload-refused name=<name>`,
  `[pdf] browser-thumbnail unreadable` (a stored picture that is no JPEG, never drawn),
  `[pdf] thumbnail-sent bytes=<n> quality=<q>`, `[pdf] thumbnail-skipped reason=<reason>`,
  `[pdf] changes-carried count=<n> already=<n>`, `[pdf] anchors-lost count=<n>`, `[pdf] local-copy on-another`,
  `[pdf] presence-refused`, `[pdf] draft-refused`.
- The room's shared live state logs its own under this kind's tag
  ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#live-state)): `[pdf] persisted bytes=<n>`
  (with `via=door` for a posted update), `[pdf] compacted`, `[pdf] update-refused reason=<reason>`,
  `[pdf] edit-refused limit=<limit>`, `[pdf] level-refused level=<level> asks=<level>` and
  `[pdf] digest pages=<n> marks=<n>`.
- A surface replacing the stored file for the budget: `[pdf] replace-asked reason=<reason> stored=<bool> bytes=<n>`,
  `[pdf] replace-skipped reason=<reason>`, `[pdf] replace-store-failed`, `[pdf] replace-refused name=<name>`.
- A copy's live changes: `[pdf] copied bytes=<n>` for each tab seeded, `[pdf] seed-refused name=<name>`.
- A browser that will not keep a PDF's bytes is logged where it is said: `[pdf] refused name=<name>` for a PDF
  arriving ([Opening](opening.md#telemetry-and-observability)), `[pdf] take-offline-refused name=<name>` below.
- In This Browser: `[pdf] saved in this browser bytes=<n>`, `[pdf] save in this browser failed`,
  `[pdf] arrived bytes=<n> where=this-browser`, `[pdf] sync-sent tabs=<n> bytes=<n> held=<n>`,
  `[pdf] sync-refused name=<name>`, `[pdf] taken-offline tabs=<n> bytes=<n> local=<n>`,
  `[pdf] take-offline-refused name=<name>`, `[pdf] kept-read bytes=<n>` (a cloud PDF's file read from this browser).
- A parting copy: `[pdf] parting-copy written chars=<n>`, `[pdf] parting-copy skipped reason=<too_large|refused>`,
  `[pdf] parting-copy joined count=<n>`, `[pdf] parting-copy unreadable`, `[pdf] parting-copy kept error=<error>`
  (one whose save failed, left for the next open).
