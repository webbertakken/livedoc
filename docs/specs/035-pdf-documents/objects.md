# Objects

**Status: built.** Moving, resizing, turning, flipping and deleting pictures and shapes; adding, replacing, describing,
cropping and saving a picture; restyling and adding a shape; copying objects, the file's own pictures and shapes too;
selecting several, ordering, aligning, distributing and matching their sizes; adding a link to a page, a web address or
a LiveDoc document with the Link tool; changing where a link goes, the file's own or one added, moving, resizing or
removing it, Remove all links, a link's look and lock, named places, linking the text selected, and creating links from
addresses.

The pieces of a PDF page's content other than its text: **pictures**, **shapes** and **links**, changed in Editing
([Editing modes](editing-modes.md)). An **object** here is page content, what the author drew; a
[mark](marks.md) sits on top of the page and is Reviewing's. Text is [Editing text](editing-text.md). The research is
[Editing text in place](../../research/pdf-documents/editing-text.md) and
[The engine](../../research/pdf-documents/engine.md).

## Selecting

- The **Object tool** (O) selects pictures and shapes. The toolbar's Object tool and View > Edit objects take it in
  hand, checked while it is; Escape or taking it again puts it down. The Select tool keeps a press for text
  `(default)`.
- With the Object tool in hand, a page's pictures and shapes are outlined as the pointer passes over them and a
  press selects the topmost under the pointer; ⌥ with a press cycles to the ones beneath; a drag from empty space
  selects every object it touches; ⇧ adds.
- A selected object shows its bounds, eight handles and a rotate handle; its size and place show in the side panel in
  the page's own units.
- **Several selected** `(default)`: ⇧ with a press adds the object under it, or takes it out where it is selected. A
  drag from where no object is draws a rectangle, and every object it touches is selected; with ⇧, added. What is
  selected is on one page: a press or a rectangle on another page selects there alone. The object selected first is
  the **key object**. With several selected, each shows its outline and none its handles.
- **With several selected** `(default)`: a drag of any of them moves them all, the arrow keys move them all and
  Delete deletes them all, each one step of undo. Format > Flip, Rotate, Crop, Replace picture, Alt text and Save
  picture and the Shape group act on one object: with several selected they are not offered, as with none.
- **What is one object** `(default)`: each of the page's own content objects that is not text, as the page's content
  lists it: an image is a **picture**; a path, a form object or a shading is a **shape**. A form object, a group of
  paths the file drew together, is one shape, never entered. An object is named by its index in the stored file's
  page (`o:<n>`), as a text fragment is ([Live editing and storage](live-editing-and-storage.md#the-layout)).
- **Its bounds** are the box around what it draws, as the engine reads it, cut by its clip.
- Objects the engine reads and LiveDoc does not change (shadings, patterns as fills, clipping paths, inline
  pictures) are selected and moved as wholes, never taken apart.

## Placing

- **An object's place** `(default)`: how far it is moved across and up the page (`moveX`, `moveY`, points), its
  width and height as shares of its own (`scaleX`, `scaleY`), how far it is turned anticlockwise (`turn`, degrees)
  and whether it is flipped (`flipX`, `flipY`), each absent where it is the object's own. About its middle as read,
  it is sized and flipped along the page's axes, then turned, then moved: a moved object turns about its own middle
  wherever it went.
- **A drag** of a selected object moves it, shown as an outline as it goes, the pointer held on the page, and written
  once let go as one step of undo. A pointer moved less than `PDF_DRAG_SLOP_PX` is a press.
- **The handles** `(default)`: four corner handles and four side handles on its outline, and a rotate handle
  `PDF_ROTATE_HANDLE_GAP_PX` above its top, as a mark's ([Marks](marks.md)). A handle moves its side or corner, the
  opposite one staying; a corner keeps the proportions, ⇧ frees them. A side never comes nearer the opposite one than
  `PDF_OBJECT_MIN_SIZE_PT`. The rotate handle turns it about its middle, snapped to `PDF_ROTATE_SNAP_DEGREES`.
- **Selected** `(default)`: arrow keys move it `PDF_MARK_NUDGE_PT` the way they point on screen, ⇧
  `PDF_MARK_NUDGE_FAR_PT`; ⌥ with an arrow resizes it by as much, the right side and the top moving; **Delete** or
  **Backspace** deletes it. Each press is one step of undo.
- **Format > Flip** flips the selected object horizontally or vertically about its middle; **Format > Rotate** turns
  it a quarter, clockwise or counterclockwise.
- **Escape** while a drag lasts puts the object back.
- **Deleting** an object names it in `removed` as an `object` under its key (`p:4/o:7`): the page draws without it,
  and Undo brings it back.

## Pictures

| Action               | Does                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Add**              | Insert > Picture, a drop or a paste, in Editing: PNG, JPEG, GIF (first frame), WebP, AVIF, SVG (drawn as a picture); placed at its natural size, at most the page's margins                              |
| **Replace**          | Another picture in the same place and bounds                                                                                                                                                             |
| **Move, resize**     | By dragging and by handles; ⇧ frees the proportions, kept by default                                                                                                                                     |
| **Rotate**           | By the handle, snapping at 15°; 90° steps from the menu                                                                                                                                                  |
| **Flip**             | Horizontally, vertically                                                                                                                                                                                 |
| **Crop**             | Handles that cut the picture's visible area; the hidden part stays in the file until **Remove hidden information** ([Redaction and protection](redaction-and-protection.md#removing-hidden-information)) |
| **Alternative text** | A description, asked when a picture is added and editable after; written as the figure's alternative text in a tagged file                                                                               |
| **Save picture**     | Saves the picture as the file holds it                                                                                                                                                                   |
| **Delete**           | Removes it from the page                                                                                                                                                                                 |

- **A picture is kept as it came**: a JPEG stays a JPEG, never re-encoded by moving, resizing, rotating or cropping,
  which change only how it is placed. A picture added is stored in its own encoding where the format allows one: a JPEG
  or a PNG with its picture alone, its colours within it
  ([What a stored picture holds](../009-elements/images.md#what-a-stored-picture-holds)), so a photo's place and camera
  never go into the file, and the writer strips a JPEG again as it writes it, whatever door it came in by. A photo that
  only its camera's note turns upright is drawn upright by the browser, as a PDF draws the pixels as they lie. A GIF (its first frame), a WebP, an AVIF and an SVG are
  drawn by the browser into a PNG, losslessly from what it decoded `(default)`. An SVG is drawn as a picture: none of
  its scripts run and nothing it names is fetched.
- A picture added is a blob named in the change ([Live editing and storage](live-editing-and-storage.md#storage)),
  capped at `PDF_PICTURE_MAX_BYTES` and at `PDF_PICTURE_MAX_SIDE_PX` on its longer side `(default)`; a larger one is
  scaled down on request, never silently: drawn smaller, as a PNG for a PNG and a JPEG for a JPEG, until it fits. A
  picture drawn into a PNG is held to `PDF_PICTURE_MAX_SIDE_PX` without asking `(default)`.
- **Where it lands** `(default)`: its natural size is its pixels at 96 to the inch, three quarters of a point each.
  Held within the page less `PDF_PICTURE_PAGE_MARGIN_PT` each side, its proportions kept, it is centred on the page
  in view (Insert > Picture, a paste), or where it was dropped, on the page dropped on, moved only as far as keeps it
  within those margins. It draws above the page's own content; added pictures draw in the order of their names.
- **Insert > Picture** opens the computer's file chooser for one picture; a **drop** of a picture file or a **paste**
  of one puts it in `(default)`. A drop or paste of anything else is left to the page. The picture added is selected,
  the Object tool in hand.
- **Alternative text** is asked as soon as a picture is added, in the office's Alt text dialog (its Description,
  **Cancel** and **OK**, as a text document's); cancelling leaves it with none. **Format > Alt text** asks again for
  the selected picture, its description filled in `(default)`. Each description set or changed is one step of undo;
  an empty one takes the description away. A description is at most `PDF_PROPERTY_MAX_CHARS` characters `(default)`.
- **In the file**, a description is written on the picture's own marked content as its alternative text (`Alt`, ISO
  32000 §14.9.3): a picture drawn in none is wrapped in a `Span`; one already in marked content (a tagged file's
  `Figure`) has `Alt` set on its innermost. A tagged file's structure element keeps its own `Alt` `(default)`.
- **Read back**, a picture's description is its marked content's `Alt`, else its tagged `Figure`'s; an edit's
  description stands over both.
- **Format > Replace picture** asks for one picture file, kept as an added one is, and draws it in the selected
  picture's place and bounds, stretched to them: its place, its crop, its description and its order stay. One step of undo.
- **Format > Save picture** saves the selected picture: one the file holds as a JPEG as its own bytes
  (`<document name> picture.jpg`), any other as a PNG of its pixels (`<document name> picture.png`) `(default)`. It
  is an Editor's, with the Object tool.
- **Save picture in the context menu** `(default)`: a right-click or a long press on a picture, in any mode, offers
  **Save picture** in the pages' context menu, saving the topmost picture under the pointer as Format > Save picture
  does: as it stands now, with the edits drawn into the page. Everyone who may download the document has it; a Viewer
  with downloading off has not. The picture is the one under the pointer as it last moved or pressed on the pages, so
  the menu opened from the keyboard offers it too while the pointer rests on a picture; off the pages, on its way to
  the menu, the pointer keeps it. A page's pictures are read once the pointer first passes over it, so the item is known as the menu
  opens.
- **Crop** `(default)`: **Format > Crop** puts the selected picture into cropping, checked while it is: its eight
  handles cut its sides, its rotate handle hides and its outline as uncut shows dashed. A handle moves its side or
  corner in or back out, never past the picture as read nor nearer the opposite side than `PDF_OBJECT_MIN_SIZE_PT`;
  what is left stays where it stood on the page. An arrow key cuts the side it points to by `PDF_MARK_NUDGE_PT`, ⇧
  `PDF_MARK_NUDGE_FAR_PT`, and ⌥ with it gives that side back. Each drag or key is one step of undo. Format > Crop
  again, Escape, or selecting another object ends cropping.
- **A crop** is held with the place, as the share of the bounds as read cut from each side (`cropLeft`,
  `cropBottom`, `cropRight`, `cropTop`), each absent where nothing is cut. An object's bounds are then what is left,
  and its place is about them: a crop changed moves the place so nothing left moves. Crop is offered for pictures; an
  entry holding a crop cuts whatever it names `(default)`.
- **In the file**, a crop is a clip around the picture, its rectangle where what is left stood as read, carried with
  the picture by its place; the picture's bytes are untouched and its own clip stays. Read back, an object's bounds
  are cut by its clip, so a crop written is the picture's own from then on: cut further, never given back `(default)`.
- Editing a picture in another program is left out; **Replace** takes the result.
- A scanned page's one picture is the page: it is not offered as an object while [Scans](scans.md) names the page a
  scanned page, so it is not dragged away by mistake; **Edit as a picture** on the page's menu offers it.

## Shapes

- **Move, resize, rotate, flip, delete**, as pictures.
- **Restyle**: stroke colour and fill colour from the one
  [colour picker](../004-interface-design/colour-picker.md), stroke width, dash, opacity.
- **What restyles it** `(default)`: with the Object tool and a path selected, the Editing toolbar's Shape group:
  **Colour** sets its outline's colour, led by None, which takes the outline away; **Fill** its inside's colour, led
  by None; **Line width** Format > Line width's steps. Format > Opacity and Line style set their steps, and Format >
  Colour and Fill colour open the toolbar's, as for a mark ([Marks](marks.md#changing-a-mark)). Each is checked where
  the shape holds it, and each set is one step of undo.
- An outline given a colour, a width or a style is drawn where the path had none, 1 pt wide unless a width is given;
  an inside given a colour is filled where it was not, by the nonzero rule `(default)`.
- **Read** `(default)`: a path's outline colour and inside colour as `#rrggbb` (a colour of another space as the
  engine reads it in RGB), none where it is not drawn; its width; its line style where its dashes are one of the
  marks' patterns at its width, solid where it has none; its opacity, its inside's where filled, else its outline's.
- A path filled with a pattern or a shading reads its Fill blank, as several differing do; a colour picked replaces
  the pattern with that plain colour, which Undo takes back `(default)`. A form object or a shading is not restyled:
  the Shape group and Format's look items are dimmed for it.
- **A restyle** is held in the object's entry beside its place: `stroke` and `fill`, each `#rrggbb` or `none`;
  `lineWidth`, `PDF_MARK_WIDTH_MIN_PT` to `PDF_MARK_WIDTH_MAX_PT`; `lineStyle`, one of the marks' styles; `opacity`,
  0.1 to 1; each absent where the file's own stands. A later change sets only what it changes.
- **In the file**, a restyle is written as the path's own colours, width, dashes and opacity; its guard reaches past
  its bounds by half its new width, so a wider outline is not taken for a change elsewhere.
- **Add**: Insert > Shape in Editing draws a line, rectangle, ellipse or polygon into the page content (not a mark):
  it is the page's from then on.
- **How it is drawn** `(default)`: in Editing, the Shape tools Line, Rectangle, Ellipse and Polygon draw as they do
  in Reviewing, in their kind's look, and what is drawn is page content; Arrow, Cloud and Connected lines still make
  marks. The shape added is selected, the Object tool in hand, and is one step of undo.
- **An added shape** is put under a fresh object name (`n:<id>`): `kind` `shape`; `shape`, which tool drew it;
  `points`, its outline's corners in page space as `[x, y, …]`, a rectangle's four, an ellipse's as the marks draw
  it, at most `PDF_SHAPE_MAX_POINTS`; `closed`, whether its outline returns to its first corner; its look as a
  restyle's keys, `stroke`, `fill`, `lineWidth`, `lineStyle` and `opacity`; and its place's properties, about the box
  around its corners. Restyling it sets its look's keys; deleting it removes its entry.
- **In the file**, an added shape is a path above the page's own content, drawn after the pictures added, in the
  order of their names.

### A copied shape

A shape the file came with is any path a page may draw, where a Shape tool draws an outline of corners. Its copy is an
added shape whose `shape` is `path` (Webber, 2026-12-22).

- **It keeps** its outline, of as many runs as it has, straight and curved; its fill rule; its outline's and inside's
  colours, width, dash, line ends and corners; its opacity; and the box its clip cuts it to, where that cuts it. A
  person's changes to its look and place travel with it.
- **It does not keep** `(default)`: a clip that is no rectangle, which becomes the box around it; a soft mask; a blend
  mode; or an outline and an inside of two opacities, which take the inside's.
- **How it is held** `(default)`: `points`, every point of its path in page space, to a thousandth of a point, at most
  `PDF_SHAPE_PATH_MAX_POINTS`; and `path`: `segments`, a letter a segment over those points (`M` a move, `L` a line,
  `C` a curve with its two handles, `Z` a close); `evenOdd` where it is filled so; `dash` and `phase`, where its dash is
  none of the line styles'; `cap` `round` or `square` and `join` `round` or `bevel`, where they are not flat and pointed;
  `clip`. Its line may be 0 to `PDF_SHAPE_PATH_WIDTH_MAX_PT` wide. An entry of any other form is no shape.
- **Its box** is around what it outlines, a curve as far as it reaches; its place is about that box, so a copy lands and
  is sized as the shape stood.
- **A line style given to it** takes the place of its dash `(default)`.
- **Left out of a copy** `(default)`: a shape coloured by a pattern or a shading, one a form object draws, a shading, and
  one past `PDF_SHAPE_PATH_MAX_POINTS`. Copy, Cut and Duplicate are dimmed where only such shapes are selected; a shape
  too detailed is known as it is copied, and says "That couldn't be copied. Try again." where it is all there was.
  A Cut deletes only what it copied: a shape left out stays on its page, selected.
- Editing a path's own points is not offered `(default)`: a shape is changed as a whole.

## Arranging

For any selection of text boxes, pictures and shapes on one page:

- **Order**: bring to front, bring forward, send backward, send to back, within the page's content. Marks always
  draw above page content, as the format has it.
- **What is ordered** `(default)`: what the Object tool selects, pictures and shapes. The page's text and its text
  boxes keep their places in the order; an edited text box draws just above the page's own content, as it does.
- **A rank** `(default)`: every object of the page stands at a number. The file's own stand at their index in the
  page's content; an edited text box's lines stand at half a step below the page's object count; the pictures added
  stand from the page's object count on, in the order they draw, then the shapes added. An object given an order is
  held at it in its entry as `order`, any finite number; one with none stands at its own rank. The page draws its
  objects from the lowest rank up; at equal ranks, as they stand without orders.
- **The steps** `(default)`: with the Object tool and an object selected, **Format > Arrange**: **Bring to front**
  ranks it one above every object of the page, **Send to back** one below every one. **Bring forward** ranks it just
  above the next picture or shape above it, halfway to the next whole rank or the next one above that, whichever is
  lower; **Send backward** just below the next beneath it, likewise. Several selected move as one, their own order
  kept: to front one rank apart above every object, to back below every one, forward evenly between the next one
  above the topmost of them and that bound, backward likewise beneath the lowest. Bring to front and Bring forward
  are dimmed for the topmost picture or shape, Bring to front only once it ranks above the page's own content too;
  Send to back and Send backward for the lowest, Send to back only once it ranks below the page's own content too.
  Each is one step of undo. Order counts only the pictures and shapes the page lists (`PDF_PAGE_MAX_OBJECTS_SHOWN`).
- **In the file**, an order is the object's place in the page's content: it is written where its rank puts it.
- In Reviewing, Arrange orders the selected marks among the page's marks ([Marks](marks.md#changing-a-mark)).
  In Editing, with the Object tool in hand, it orders the selected objects.
- **Align**: left, centre, right, top, middle, bottom, to the selection or to the page.
- **Distribute**: horizontally, vertically, when three or more are selected.
- **Match size**: width, height, both.
- **An object's box** `(default)`: the box around its outline as it stands, turned, sized and cropped; aligning,
  distributing and matching move and size objects by their boxes. Each is one step of undo, dimmed where nothing would
  change, and reaches pictures and shapes as Order does.
- **Align** `(default)`: with several selected, to the box around theirs; with one, to the page's box as it is
  drawn. **Left** moves each so its box's left side meets that box's, **Centre** so its middle across meets that
  box's, **Right**, **Top**, **Middle** and **Bottom** likewise.
- **Centre on page** `(default)`: Format > Centre on page ▸ **Across**, **Up** or **Both** moves what is selected as
  one, so the box around their boxes stands at the middle of the page's box as it is drawn; one step of undo, dimmed
  where nothing would change.
- **Distribute** `(default)`: with three or more selected, the two outermost stay and the others move so the gaps
  between neighbouring boxes are equal: **Horizontally** in the order of their left sides, **Vertically** of their
  bottoms. Dimmed with fewer than three.
- **Match size** `(default)`: with two or more selected, every other object's **Width**, **Height** or **Both** is
  made the key object's, each about its own middle; as it stands unturned, its sides are sized, so a turned object
  keeps its turn. Dimmed with one.
- **Group** is not offered for page content `(default)`: a form object the file made is the only group.
- Smart guides show alignment with other objects and the page's centre and margins while dragging; ⌘ held turns them
  off.
- **Smart guides** `(default)`: while pictures and shapes are moved by a drag, the box around those moved snaps its
  left side, middle and right side, and its bottom, middle and top, to the same lines of the page's other pictures
  and shapes, of the page's box and of its margins (`PDF_PICTURE_PAGE_MARGIN_PT` in from each side), when within
  `PDF_GUIDE_SNAP_PX` on screen; across and up are snapped apart, each to its nearest line. Every line the box then
  meets is drawn across the page as a thin line in the focus colour, gone once let go. ⌘, or Ctrl, held turns
  snapping and the guides off for as long as it is held. A handle's drag, and the arrow keys, never snap.
- **Copy, cut, paste, duplicate** within and across pages and PDF documents.
- **Copy** `(default)`: with the Object tool in hand and pictures or shapes selected, Edit > Copy and ⌘C put them on
  the clipboard as they stand: their place, crop, turn and flip, a shape's look, a picture's description, and their
  order among themselves. Text selected on the pages is copied only while no object is selected.
- **Cut** `(default)`: Edit > Cut and ⌘X copy them, then delete them, one step of undo.
- **Paste** `(default)`: in Editing, Edit > Paste and ⌘V put what the clipboard holds on the page in view, selected,
  with the Object tool in hand, one step of undo. What is pasted stands above every object of the page, in its own
  order, one rank apart, as Bring to front puts it.
- **Duplicate** `(default)`: Edit > Duplicate makes a copy of what is selected on its own page, offset, selected in
  its place, one step of undo; the clipboard keeps what it held. It has no key: ⌘D is Properties.
- **Where a paste lands** `(default)`: on the page it was copied from, in the same document, a copy lands
  `PDF_PASTE_OFFSET_PT` right of its source and as far down, as the page reads upright; anywhere else, and after a
  Cut, at the same place on the page. Each further paste of the same copy on that page lands a step further. What is
  pasted moves only as far as keeps the box around it on the page, and is never sized.
- **What travels** `(default)`: the clipboard holds a LiveDoc text, `livedoc.pdf-content`, version 1: each object
  as an added picture or shape holds it, and each picture's bytes. A picture of the file's own travels as an added
  picture: its pixels as the file holds them, a JPEG as a JPEG and any other as a PNG, held within
  `PDF_PICTURE_MAX_BYTES` and `PDF_PICTURE_MAX_SIDE_PX` as Scale down holds it, in the box around it as read, with
  its place and description; one the file draws turned or slanted travels upright in that box. Marks travel under
  `marks` ([Marks](marks.md#changing-a-mark)), fields built under `fields`
  ([Building fields](building-fields.md#arranging-fields)) and text boxes under `boxes`
  ([Editing text](editing-text.md#boxes-as-objects)).
- **A copy too large to leave its window** `(default)`: past `PDF_CLIPBOARD_MAX_CHARS`, the clipboard holds a
  marker naming the copy, and only the window that made it pastes it, as the canvas does
  ([Clipboard](../008-canvas/canvas-and-palette.md#clipboard)).
- **A shape of the file's own** is copied as an added shape of the path and look the page draws it with (Webber,
  2026-12-22): [A copied shape](#a-copied-shape).
- **What a paste refuses** `(default)`: a text that is no `livedoc.pdf-content` of a version this reads, or holds
  no object, is no object paste: a picture on the clipboard is pasted as one, and anything else does nothing. A
  picture whose bytes are not its key's, or that is no PNG or JPEG within the limits, is left out. A paste whose
  pictures cannot be kept for the document is refused whole, nothing written, in the words of a picture added.
- **Copying out of a file that asks not**: a picture or a shape of the file's own is copied only where the file allows
  copying,
  as its text is ([Security](security.md)); where it asks not, Copy, Cut and Duplicate leave it out.

## Links

A link is a rectangle on a page that goes somewhere. The file holds it among its annotations; LiveDoc treats it as
page furniture: followed in every mode, changed in Editing.

- **Add** (the Link tool, L, or Insert > Link): drag a rectangle, or select text first to link its lines. Then choose
  where it goes:

| Goes to                      | Set by                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| **A page**                   | Choosing it under **Pages**: its top, at the reader's zoom `(default)`                                |
| **A named place**            | Choosing one of the file's named destinations                                                         |
| **A web address**            | Typing it; only `http`, `https` and `mailto` are accepted ([Security](security.md#links-and-actions)) |
| **Another LiveDoc document** | Choosing it under **LiveDoc documents**; written as its document address                              |

- **The Link tool** `(default)`: the toolbar's Link and Insert > Link take it in hand, checked while it is; Escape,
  taking it again or leaving Editing puts it down. While it is in hand, every link of the pages shows its rectangle,
  dashed, and a press on a link is no longer a follow.
  - A drag from where no link is draws a rectangle; let go, the **link editor** opens beside it. A press that never
    moves past `PDF_DRAG_SLOP_PX` draws one `PDF_LINK_NEW_WIDTH_PT` by `PDF_LINK_NEW_HEIGHT_PT` from the press. A
    rectangle is held on its page, and one with a side under `PDF_OBJECT_MIN_SIZE_PT` makes nothing.
  - The link editor is the shell's, as a text document's
    ([Links and navigation](../034-text-documents/links-and-navigation.md#links)): **Link** alone, its placeholder
    "Search or paste a link", and **Apply**. As Link is typed in it offers **Pages**, each "Page <label>", those whose
    number or label starts with what is typed, at most 8, each Link `#page=<n>`; and **LiveDoc documents**, the person's
    documents as the text document offers them.
  - Applying makes the link, one step of undo. A bare domain becomes `https://`, a bare email address `mailto:`, as
    the text document's editor does; any other address is refused under Link with the error below. Escape, or a
    press outside, closes it and makes nothing.
  - A press on a link LiveDoc added opens the link editor on it, Link holding where it goes; applying changes where
    it goes, and applying an empty Link removes it, each one step of undo.
  - A press on a link of the file opens the link editor on it as on one LiveDoc added, Link holding its page or
    address (empty for a link to a file or an action). Changing it makes it one LiveDoc added `(default)`: the file's
    link is deleted (`removed`, kind `link`) and a link with its rectangle and the new target is added in its place,
    as one step of undo; applying an empty Link deletes it. Its look and its lock are carried over, its pressed look
    is not `(default)`.
  - **Moving and resizing** `(default)`: the link last pressed is the **selected link**, showing four corner and four
    side handles, as an object's ([Placing](#placing)). A drag of any link past `PDF_DRAG_SLOP_PX` moves it and
    selects it, opening no editor; a handle's drag moves its side or corner, the opposite one staying. Each is shown as
    an outline as it goes and written once let go, one step of undo, the rectangle held on its page and never narrower
    than `PDF_OBJECT_MIN_SIZE_PT`. Escape during a drag puts it back. A link of the file moved or resized becomes
    one LiveDoc added, as when changed; one to a file, an action or an address never opened is not moved or resized,
    only retargeted or deleted `(default)`; one to a point on a page, moved, goes to the page's top as every link LiveDoc
    adds does `(default)`. Arrow keys on a focused link move it `PDF_MARK_NUDGE_PT`, ⇧
    `PDF_MARK_NUDGE_FAR_PT`; Delete or Backspace deletes it.
- **Linking text** `(default)`: with text selected in Editing, in a text box or on the page, taking the Link tool up
  opens the link editor beside the selection at once, Link empty; a selection in the caret's box is the one linked.
  On a phone, the selection's bar offers **Link** beside Comment.
  - Applying links each line of the selection: one link a line, its rectangle the upright box around the line as the
    selection draws it, held on its page and grown about its middle to `PDF_OBJECT_MIN_SIZE_PT` where narrower; all
    one step of undo.
  - Each link made is one of its own from then on: changed, moved, restyled and removed alone, as one drawn.
  - Once applied the first line's link is selected; a selection of the page's text is let go, one in a text box
    kept. Escape, or a press outside, closes the editor and makes nothing: the selection stays and the Link tool
    stays in hand.
  - With Link empty, applying makes nothing; an address refused is refused as for a rectangle drawn.
- **A link LiveDoc added** is followed as one of the file's, in every mode, and named for where it goes
  ([Reading surface](reading-surface.md#following-a-link)).
- **Locked**: a locked link is not moved, resized, retargeted or restyled until unlocked.
  - **Format > Lock**, the marks' check, locks the selected link, or unlocks it where it is locked; one step of undo,
    checked where it is locked `(default)`. Link properties' **Locked** does the same.
  - A locked link is still selected and followed, and its properties read; it shows its outline, no handles
    `(default)`. A press opens no link editor, a drag moves nothing, the arrow keys and Delete do nothing
    `(default)`; Remove all links still deletes it, as it deletes every link `(default)`.
  - A link of the file is locked where the file sets its Locked flag (`F` bit 8). Locking or unlocking it makes it
    one LiveDoc added, as changing where it goes does.
- **Look**: invisible (default) or a visible rectangle, with line colour, width (thin, medium, thick) and style
  (solid, dashed, underline); the highlight shown when pressed (none, invert, outline, inset) is kept as the file has
  it.
  - **Link properties** `(default)`: in Editing, with the Link tool in hand, **Format > Link properties** opens the
    side panel **Link** on the right, as Properties does for a mark. It follows the selected link; with none it reads
    "Select a link to see its properties." It reads **Goes to**, where the link goes ("Page 3", the address, a
    LiveDoc document's among them, or "This link can't be followed here."), then its look and Locked.
  - **Rectangle**: **Invisible** or **Visible**, a choice of two. Visible shows **Colour**, from the one
    [colour picker](../004-interface-design/colour-picker.md) as a field, its standard colours, black until chosen;
    **Line width**, **Thin**, **Medium** or **Thick** (`PDF_LINK_LINE_WIDTHS_PT`, 1, 2 and 3 points, Acrobat's),
    thin until chosen; and **Line style**, **Solid**, **Dashed** or **Underline**, solid until chosen `(default)`.
  - Each choice is one step of undo, and a link of the file restyled becomes one LiveDoc added, as when changed. A
    locked link's look rows are dimmed. A link of the file to a file, an action or an address never opened is
    neither restyled nor locked: its look rows and Locked are dimmed, and Format > Lock stays the marks' `(default)`.
  - **Its look as read** `(default)`: a link of the file is visible where its border's width is more than 0; one
    naming no border reads invisible, as web readers show it; its width the nearest of thin, medium and thick;
    its style dashed where its border is dashed, underline where it is underlined, else solid; its colour its `C`
    as `#rrggbb`, black where it has none.
  - **Drawn** `(default)`: a visible link is drawn over its page, its rectangle's line inside its rectangle, an
    underline along its bottom, dashes of `PDF_LINK_DASH_PT` on and off, in every mode; a link of the file whose
    appearance the file holds is drawn by the page as the file has it, never twice.
- **Edit**: in Editing a link shows its rectangle; it is moved and resized by its handles, and its target changed
  from its menu. **Remove link** deletes it. **Remove all links** is in the Edit menu, asked first: "Remove all <n>
  links from this PDF?" with **Remove all** and **Cancel** `(default)`; it deletes the file's links and those added,
  one step of undo; where the pages hold none it says "This PDF has no links." `(default)`.
- **Create links from addresses**: finds text on the pages that reads as a web address and offers to link each,
  listed before any is made.
  - **Where** `(default)`: in Editing, **Edit > Create links from addresses…**, beside Remove all links, opens the
    dialog **Create links from addresses**. It reads every page's text as the file holds it, saying "Reading page <n>
    of <m>…" as it goes; **Cancel** stops it and makes nothing.
  - **What reads as an address** `(default)`: a run of text with no space or line break in it that starts `http://`,
    `https://` or `www.` and names a domain, or an email address (`name@domain.tld`). Punctuation ending it
    (`. , ; : ! ? ' "`) is not part of it, nor a closing bracket it does not open. A `www.` address is linked as
    `https://`, an email address as `mailto:`; one a reader would not open, or longer than `PDF_LINK_MAX_CHARS`, is
    not listed. An address broken across lines is found as far as the line's end.
  - **Already linked** `(default)`: an address whose middle lies inside a link, the file's or one added, is not
    listed.
  - **The list** `(default)`: each address as written over "Page <label>", in reading order, each with a checkbox,
    checked; **Select all** and **Select none** above it. Past `PDF_ADDRESS_LINKS_MAX` it lists that many and says
    "This PDF has more addresses than LiveDoc lists (1,000)." With none: "No addresses were found that aren't
    linked already." and **OK**.
  - **Create links** (its label "Create <n> links", "Create 1 link" for one, dimmed with none checked) links each
    address checked as Linking text does: one link a line, around its characters; all one step of undo. A page whose
    text cannot be read is passed over, with the notice "Page <label> couldn't be read." under the list.
- A link to a file on a disk, or one that runs an action, is kept untouched and never followed; in Editing it reads
  "This link can't be followed here." and can be removed or retargeted.
- **Named places** (the file's named destinations) are listed, added, renamed and deleted in the Outline panel's
  **Places** tab; see [Named places](#named-places).

### Named places

A named place is a spot in the document under a name, which a link, a bookmark or another reader's address
(`#nameddest=<name>`) goes to. The file holds them in its catalogue's `Names` `Dests` tree, or in an older file
its catalogue's `Dests`; LiveDoc reads both, the tree winning where a name is in both.

- **The Places tab** `(default)`: the Outline panel has two tabs, **Bookmarks** (the outline as it is) and
  **Places**, a tab list as the shell's panels have; Bookmarks is chosen first. Places lists every named place, its
  name over "Page <label>", sorted by page, then by name, as the reader compares text; a place on a page the PDF no
  longer holds is not listed. Past `PDF_PLACES_MAX` it lists that many and says "This PDF has more places than
  LiveDoc lists (10,000)." under them. With none it reads "This PDF has no named places.", while they are read "Reading
  places…", and where they cannot be read "The places couldn't be read." with `[pdf] places-failed`.
- **A press on a place goes to it**, in every mode: its page, its point at the view's top left where it names one,
  else the page's top, as a link to it is followed ([Reading surface](reading-surface.md#following-a-link)).
- **Keys**: the list takes one Tab stop; ↓ and ↑ move, Home and End go to the first and the last, Enter goes; in
  Editing F2 renames and Delete deletes the place focused.
- **Add place** `(default)`, in Editing, a button above the list: adds a place at the view in front, the place at the
  view's top left ([Reading surface](reading-surface.md#the-pages)), named "Place <n>", the lowest `n` no place has,
  and puts its name in a field to rename at once, selected. One step of undo.
- **The row's menu** `(default)`: in Editing, a row shows a More actions button (⋮) on hover or focus, and a right-click
  on the row opens the same menu: **Rename**, **Delete**.
- **Rename** (F2, or the row's menu): the name becomes a field; Enter or leaving it applies, Escape puts it back. A name
  is trimmed; one that is empty, longer than `PDF_PLACE_NAME_MAX`, or another place's already is refused under the
  field, the field kept open. One step of undo.
- **Delete** (Delete, or the row's menu) deletes it at once, one step of undo, asking nothing `(default)`.
- **A place of the file renamed** keeps its old name in the file beside its new one, so the file's own links and
  bookmarks naming it still reach it; only the new name is listed `(default)`. Once the stored file is replaced, the
  file holds both names and both are listed `(default)`. **A place of the file deleted** leaves the file's links and
  bookmarks naming it going nowhere, as Acrobat does, here at once as in the file.
- **A link to a named place**: the link editor's Link offers **Places** after Pages, the places whose name starts with
  what is typed, at most 8, each "<name>", Link `#nameddest=<name>`; typing `#nameddest=<name>` names one too, the name
  as typed or percent-encoded, and one no place has is refused under Link. An added
  link holds the place, never its name, so renaming a place keeps every link to it. A link whose place was deleted
  reads "This place is no longer in this PDF." under Goes to, and a press on it says so and goes nowhere `(default)`.
  A link to a place reads the place's name under Goes to `(default)`. A link or a bookmark of the file naming a place
  is read as going to that place: Link holds `#nameddest=<name>`. The reader answers a named destination with the
  very object the place names, so a link is known to name a place where its destination is that object.
- **Together**: a place added, renamed or deleted shows for everyone at once; two people renaming one place, the later
  write wins; a name another person took meanwhile is still refused when applied.

## Together

- An object someone has selected is outlined in their colour with their name; two people may change one object at
  once, the later write winning per property (its place, its size, its style).
- An object's change is a live change naming the page and the object
  ([Live editing and storage](live-editing-and-storage.md#the-layout)); a new object has an id of its own.
- **A placed object** is put under its key with `kind` `object` and its place's properties; a later change sets only
  the properties it changes, so one person's move and another's turn both stand `(default)`. An entry with a
  property outside its limits, or malformed, is read as no edit.
- Deleting an object another person is moving ends their drag with "Ada deleted this."

## In the file

- Every change here but a link's is a **rewrite** of the page's content, guarded as text edits are: the page is drawn
  before and after, and pixels changed outside the object's old and new bounds undo the change
  ([Editing text](editing-text.md#guards)). A placed object is written as its own matrix followed by its place; a
  deleted one is left out of the page's content `(default)`.
- A link is an annotation, and adding or changing one is written as an **addition**
  ([Saving](saving.md#addition-or-rewrite)); it is still an Editor's change, since it alters where the author's page
  leads.
- **A link LiveDoc added** is written on its page as a `Link` annotation `(default)`: `NM` its name, `Rect` its
  rectangle; invisible, no border (`Border [0 0 0]`); visible, `Border [0 0 <width>]` (with `[3 3]` where dashed),
  `BS << /W <width> /S /S|/D|/U >>` (with `/D [3 3]` where dashed) and `C` its colour as RGB, and no appearance, as
  Acrobat writes a link; locked, `F` with bit 8 set; a page as `Dest [<page> /XYZ <left> <top> null]`, the page's
  top left corner of its crop box; a named place as `Dest (<name>)`, its name as written; an address as a `URI`
  action. One whose page the file does not hold, or whose place was deleted, is not written, and counted as lost.
- **Named places** are written as an addition: the catalogue's `Names` `Dests` tree written anew, one leaf of
  every place sorted by name, each `[<page> /XYZ <left> <top> null]` (its point, else the page's top left corner of
  its crop box), with the old names of renamed places of the file; the catalogue's older `Dests` left out, its
  places carried into the tree `(default)`. A place whose page the file does not hold is not written, and counted.
- A file with certificate signatures is changed only after the warning of
  [Signing](signing.md#changes-after-a-signature).

## Limits

| Constant                      | Value      | Why                                                                                        |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------ |
| `PDF_PICTURE_MAX_BYTES`       | 10,485,760 | `(default)` One added picture, the gallery's own cap                                       |
| `PDF_PICTURE_MAX_SIDE_PX`     | 4,096      | `(default)` An added picture's longer side, in pixels: 64 MB of pixels decoded             |
| `PDF_PICTURE_PAGE_MARGIN_PT`  | 36         | `(default)` Half an inch: the margin an added picture is held within                       |
| `PDF_SHAPE_PATH_MAX_POINTS`   | 5,000      | `(default)` A copied path's points: a detailed drawing's, under 100 KB in the live changes |
| `PDF_SHAPE_PATH_MAX_DASHES`   | 16         | `(default)` Lengths in a copied path's dash                                                |
| `PDF_SHAPE_PATH_WIDTH_MAX_PT` | 1,000      | `(default)` A copied path's widest line, past any page's                                   |
| `PDF_SHAPE_MAX_POINTS`        | 1,000      | `(default)` An added shape's corners: an ellipse drawn as the marks draw it fits           |
| `PDF_PAGE_MAX_OBJECTS_SHOWN`  | 5,000      | `(default)` Past it, only the first that many of a page's objects are offered              |
| `PDF_LINK_MAX_CHARS`          | 2,048      | An address ([Security](security.md#limits))                                                |
| `PDF_LINK_NEW_WIDTH_PT`       | 144        | `(default)` Two inches: a link drawn with a press alone, across                            |
| `PDF_LINK_NEW_HEIGHT_PT`      | 18         | `(default)` A line of 12-point text and its leading: a press's link, up                    |
| `PDF_LINK_LINE_WIDTHS_PT`     | 1, 2, 3    | `(default)` A visible link's Thin, Medium and Thick: Acrobat's own                         |
| `PDF_LINK_DASH_PT`            | 3          | `(default)` A dashed link's dash and gap, Acrobat's own                                    |
| `PDF_ADDRESS_LINKS_MAX`       | 1,000      | `(default)` Addresses Create links from addresses lists: past it, the first that many      |
| `PDF_PLACE_NAME_MAX`          | 127        | `(default)` A place's name: a PDF name's implementation limit (ISO 32000, Annex C)         |
| `PDF_PLACES_MAX`              | 10,000     | `(default)` Places listed; past it the first that many, and the tab says so                |
| `PDF_GUIDE_SNAP_PX`           | 6          | `(default)` How near a moved box snaps to a guide, on screen: the canvas's own             |
| `PDF_OBJECT_MIN_SIZE_PT`      | 4          | `(default)` An object's narrowest side after a resize                                      |
| `PDF_OBJECT_SCALE_MAX`        | 100        | `(default)` The most an object is sized up, each way                                       |
| `PDF_OBJECT_MOVE_MAX_PT`      | 14,400     | `(default)` How far an object is moved, each way: a page's largest side                    |
| `PDF_PASTE_OFFSET_PT`         | 10         | `(default)` How far a paste on its source page lands from it, each way                     |
| `PDF_CLIPBOARD_MAX_CHARS`     | 16,777,216 | `(default)` A copy's text on the clipboard: past it, the copy stays in its window          |

## Share roles

| Role            | Objects and links                                                        |
| --------------- | ------------------------------------------------------------------------ |
| **Editor**      | Everything here                                                          |
| **Participant** | Follows links; goes to places; saves a picture; changes nothing          |
| **Viewer**      | Follows links; goes to places; saves a picture unless downloading is off |

## Keyboard and accessibility

- ⇥ reaches every object in reading order; arrow keys move one (⇧ by 10 points), ⌥ with arrows resizes, Delete
  removes; every arrange action is a menu item.
- A picture is announced with its alternative text, or "Picture, no description" with the action to add one; a link
  with its target.
- Handles are 24 px targets (44 on touch).

## Telemetry and observability

- `Pdf · Added · <Picture|Shape|Link>`, `Pdf · Changed · Object.<Moved|Resized|Rotated|Flipped|Cropped|Restyled|
  Replaced|Arranged|Aligned|Distributed|Matched>`, `Pdf · Deleted · <Picture|Shape|Link>`, `Pdf · Changed · AltText`,
  `Pdf · Exported · Picture`. Never an address or a description.
- A link is counted by where it goes `(default)`: `Pdf · Added · Link.<Page|Address|Document>`, and
  `Pdf · Changed · Link.<Page|Address|Document>` when where it goes is changed,
  `Pdf · Changed · Link.<Moved|Resized|Restyled|Locked|Unlocked>`;
  `Pdf · Deleted · Link`;
  `Pdf · Deleted · AllLinks` for Remove all links. Linking text is counted once, as one link added `(default)`.
  Create links from addresses is counted once, `Pdf · Added · AddressLinks` `(default)`.
- A named place `(default)`: `Pdf · Added · Place`, `Pdf · Changed · Place.Renamed`, `Pdf · Deleted · Place`, and
  `Pdf · Added · Link.Place`, `Pdf · Changed · Link.Place` for a link to one. Never a place's name.
- A picture added is counted by how it came `(default)`: `Pdf · Added · Picture` from Insert > Picture,
  `Pdf · Added · PictureDropped`, `Pdf · Added · PicturePasted`.
- Copying objects `(default)`: `Pdf · Copied · Objects`, `Pdf · Added · ObjectsPasted`, `Pdf · Duplicated · Objects`;
  a Cut is counted as a copy and as each object deleted.
- Fingerprints: `[pdf] object-place page=<n> kind=<picture|shape> change=<moved|resized|rotated|flipped|cropped|restyled|arranged|aligned|distributed|matched|deleted>`,
  `[pdf] objects page=<n> count=<n> cut=<bool>`, `[pdf] objects-failed page=<n>`,
  `[pdf] object-edits count=<n> removed=<n>`, `[pdf] object-edit-failed page=<n> reason=<engine|refusal>`,
  `[pdf] object-edit count=<n> lost=<n>`, `[pdf] edit-guard failed reason=<pixels|colours|readback>`, `[pdf] picture-added bytes=<n>
  type=<type>`, `[pdf] picture-refused reason=<unreadable|too_large|files_full|failed>`,
  `[pdf] picture-saved type=<jpeg|png>`, `[pdf] shape-added kind=<line|rectangle|ellipse|polygon>`,
  `[pdf] picture-save-failed`, `[pdf] object-pictures-missing count=<n>`,
  `[pdf] link-address-refused reason=<scheme|length|place>`, `[pdf] link-added page=<n> to=<page|place|address|document>`,
  `[pdf] text-linked page=<n> lines=<n> to=<page|place|address|document>`,
  `[pdf] addresses-found count=<n> pages=<n> unread=<n> cut=<bool>`, `[pdf] address-links-added count=<n> links=<n>`,
  `[pdf] addresses-failed`, `[pdf] address-links-failed`,
  `[pdf] link-changed page=<n> to=<page|place|address|document>`, `[pdf] link-removed page=<n>`,
  `[pdf] links-written count=<n> lost=<n>`, `[pdf] links-removed count=<n>`, `[pdf] links-removed-failed`,
  `[pdf] link-placed page=<n> change=<moved|resized>`,
  `[pdf] link-restyled page=<n> look=<visible|invisible|colour|width|style>`,
  `[pdf] link-locked page=<n> locked=<bool>`,
  `[pdf] link-locked-refused page=<n> change=<moved|resized|retargeted|restyled|deleted>`,
  `[pdf] places-read count=<n> skipped=<n> cut=<bool>` (skipped: a name read before, one no place id holds, or one
  naming no destination on a page of the file), `[pdf] places-failed`,
  `[pdf] place-changed change=<added|renamed|deleted>`, `[pdf] place-refused reason=<empty|long|taken>`,
  `[pdf] place-change-failed reason=<refusal>`,
  `[pdf] places-written count=<n> lost=<n>`,
  `[pdf] objects-copied count=<n> pictures=<n> left=<n> window=<bool>`, `[pdf] objects-copy-failed`,
  `[pdf] objects-pasted page=<n> count=<n> from=<same|other>`,
  `[pdf] objects-paste-refused reason=<elsewhere|pictures|files_full|too_large|failed>`,
  `[pdf] objects-duplicated page=<n> count=<n>`.

## Errors

| When                       | A person sees                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| A picture cannot be read   | "That picture couldn't be read. Choose a PNG, JPEG, GIF, WebP, AVIF or SVG."             |
| A picture is too large     | "This picture is too large to add as it is. Add it smaller?" **Scale down**              |
| No smaller drawing fits    | "That picture is too large. Choose a smaller one."                                       |
| The files are full         | "Your files are full. Free some space, then try again."                                  |
| A picture is not sent      | "That picture couldn't be added. Try again."                                             |
| A picture is not saved     | "That picture couldn't be saved. Try again."                                             |
| A copy stays in its window | "That copy was too big to leave its window. Paste it there, or copy less." `(default)`   |
| A copy is not made         | "That couldn't be copied. Try again." `(default)`                                        |
| Objects pasted elsewhere   | "Switch to Editing to paste pictures and shapes." `(default)`                            |
| An address is not accepted | "Links can go to web addresses (http, https) and email addresses."                       |
| An address is too long     | "Use a shorter address" `(default)`, as the text document's link editor says             |
| A place's name is empty    | "Give the place a name." `(default)`                                                     |
| A place's name is too long | "Use a shorter name (127 characters at most)." `(default)`                               |
| A place's name is taken    | "Another place has this name." `(default)`                                               |
| A link's place is deleted  | "This place is no longer in this PDF." `(default)`                                       |
| A link names no place      | "No place in this PDF has this name." `(default)`                                        |
| A page's text is not read  | "Page <label> couldn't be read.", under the addresses found `(default)`                  |
| The addresses are not read | "The addresses couldn't be read. Try again." `(default)`                                 |
| The links are not made     | "The links couldn't be made. Try again." `(default)`                                     |
| The guard fails            | "This page couldn't be changed without changing other parts of it." The change is undone |
