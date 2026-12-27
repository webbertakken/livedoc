# Standard mapping

**Status: in progress.** The model's paragraphs, runs, links, styles, lists, tab stops and sections, kept content,
conversion and the documented losses are built in both formats; every other construct of the table below is kept
content until the phase that builds it.

How a [text document](text-document.md) maps onto its two native formats (fork C1, ruled: both native): **ODF** 1.4
part 3's text document (`office:text`) and **OOXML**, ISO/IEC 29500 WordprocessingML (`w:document`). It says which
constructs the one model holds and where each sits in either format, how what the model does not hold survives a round
trip, the conformance LiveDoc claims, ODF's flat form, conversion between the two, and the limits. The containers
around them (zip, manifests and relationships, metadata, pictures) are the shared
[Office packages](../020-import-export/office-packages.md). The research is
[Standard](../../research/docs-open-standard/standard.md).
The code is one DOM-free package, `@livedoc/text-documents`, on the office packages' `@livedoc/office-packages`.

## The rule

**A file opened and saved with no edit in between gives the same document, in the same format**: every construct the
model holds comes back equal, every construct it keeps comes back byte-equal, and nothing else is dropped silently.
Each difference a round trip makes is a row of [Documented losses](#documented-losses); the corpus tests prove there
are no others. A text document only changes format when a person converts it ([Conversion](#conversion)).

## What the model holds

| Construct            | ODF                                                                                                                                                                                                                                                            | OOXML                                                                                                                                                | In the model                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Paragraphs, headings | `text:p`, `text:h` (`text:outline-level` 1 to 10)                                                                                                                                                                                                              | `w:p` with `w:pStyle`; heading level from the style's `w:outlineLvl` 0 to 8                                                                          | Paragraph with a style; Heading 1 to 6; deeper levels kept as Heading 6 with the level kept                               |
| Runs                 | `text:span`; `text:s`, `text:tab`, `text:line-break`                                                                                                                                                                                                           | `w:r` with `w:rPr`; `w:t`, `w:tab`, `w:br`                                                                                                           | Runs with formatting; spaces, tabs and line breaks as characters                                                          |
| Text formatting      | `style:font-name`, `fo:font-size`, `fo:font-weight`, `fo:font-style`, `style:text-underline-*`, `style:text-line-through-*`, `style:text-position`, `fo:color`, `fo:background-color`, `fo:font-variant`, `fo:text-transform`                                  | `w:rFonts`, `w:sz`, `w:b`, `w:i`, `w:u`, `w:strike`, `w:vertAlign`, `w:color`, `w:highlight` / `w:shd`, `w:smallCaps`, `w:caps`                      | Font, size, bold, italic, underline, strikethrough, superscript, subscript, colour, highlight, small caps, capitalisation |
| Paragraph formatting | `fo:text-align`, `fo:margin-*`, `fo:text-indent`, `fo:line-height`, `style:line-height-at-least`, `fo:keep-with-next`, `fo:keep-together`, `fo:widows`, `fo:orphans`, `fo:border*`, `fo:padding*`, `fo:background-color`, `style:tab-stops`, `fo:break-before` | `w:jc`, `w:ind`, `w:spacing`, `w:keepNext`, `w:keepLines`, `w:widowControl`, `w:pBdr`, `w:shd`, `w:tabs`, `w:pageBreakBefore`                        | Alignment, indents, spacing, keep rules, borders, shading, tab stops, breaks                                              |
| Paragraph styles     | `style:style` family `paragraph`, `style:parent-style-name`, `style:next-style-name`, `style:default-style`                                                                                                                                                    | `w:style` `w:type="paragraph"` in `styles.xml`, `w:basedOn`, `w:next`, `w:docDefaults`                                                               | Normal text, Title, Subtitle, Heading 1 to 6; other named styles kept and applied                                         |
| Lists                | `text:list`, `text:list-item`, `text:list-style` and its level styles, `text:continue-numbering`, `text:continue-list`, `text:start-value`                                                                                                                     | `w:numPr` (`w:numId`, `w:ilvl`) into `numbering.xml` (`w:abstractNum`, `w:num`, `w:lvlOverride`)                                                     | Bulleted, numbered and checklist lists, nine levels, restart and continue                                                 |
| Checklists           | No element: a `☐` / `☑` bullet, checked state in `livedoc:checked`                                                                                                                                                                                             | `w14:checkbox` content control (Word 2010+) around the item's box                                                                                    | A checklist item, checked or not                                                                                          |
| Sections, page setup | `style:master-page`, `style:page-layout`, `text:section` with `style:columns`                                                                                                                                                                                  | `w:sectPr` (`w:pgSz`, `w:pgMar`, `w:cols`, `w:type`, `w:titlePg`), `w:background`                                                                    | Page setup per section; columns; page colour                                                                              |
| Headers and footers  | `style:header`, `style:footer`, `-first`, `-left`                                                                                                                                                                                                              | `w:headerReference` / `w:footerReference` (`default`, `first`, `even`), `w:evenAndOddHeaders`                                                        | Header and footer, different first page, different odd and even                                                           |
| Fields               | `text:page-number`, `text:page-count`, `text:date`, `text:title`, `text:bookmark-ref`                                                                                                                                                                          | `w:fldSimple`, `w:fldChar` with `PAGE`, `NUMPAGES`, `DATE`, `TITLE`, `REF`                                                                           | Page number, page count, date, title, heading links                                                                       |
| Footnotes            | `text:note` `text:note-class="footnote"` / `"endnote"`                                                                                                                                                                                                         | `w:footnoteReference`, `w:endnoteReference` into `footnotes.xml`, `endnotes.xml`                                                                     | Footnotes; endnotes kept and shown at the end                                                                             |
| Tables               | `table:table`, columns, rows, cells, spans, `table:covered-table-cell`, `table:table-header-rows`, `style:may-break-between-rows`                                                                                                                              | `w:tbl`, `w:tblGrid`, `w:tr`, `w:tc`, `w:gridSpan`, `w:vMerge`, `w:tblHeader`, `w:cantSplit`                                                         | Tables with merged cells, header rows, borders, shading, padding, alignment                                               |
| Pictures             | `draw:frame` with `draw:image`, size, `text:anchor-type`, `style:wrap`, `fo:clip`, `draw:transform`, `svg:title`, `svg:desc`                                                                                                                                   | `w:drawing` with `wp:inline` / `wp:anchor`, `pic:pic`, `a:blip` (relationship), `a:srcRect`, `a:xfrm` `rot`, `wp:docPr` `descr`                      | Pictures in line: size, crop, alt text ([Objects](objects.md#in-the-formats)); the rest kept                              |
| Drawings             | `draw:image` (SVG, PNG fallback) and `livedoc:drawing`                                                                                                                                                                                                         | `a:blip` (PNG, `asvg:svgBlip` SVG) and `livedoc:drawing` in an `mc:AlternateContent` choice                                                          | A LiveDoc canvas drawing ([Objects](objects.md#drawings))                                                                 |
| Equations            | `draw:frame` in line, its `draw:object` holding MathML                                                                                                                                                                                                         | `m:oMath`, `m:oMathPara` (OMML)                                                                                                                      | Equations ([Objects](objects.md#equations-in-the-formats))                                                                |
| Links, bookmarks     | `text:a`, `text:bookmark`, `-start`, `-end`                                                                                                                                                                                                                    | `w:hyperlink` (relationship or `w:anchor`), `w:bookmarkStart`, `w:bookmarkEnd`                                                                       | Links, bookmarks, heading links                                                                                           |
| Table of contents    | `text:table-of-content`                                                                                                                                                                                                                                        | A `TOC` field in a `w:sdt` with `w:docPartGallery` "Table of Contents"                                                                               | A table of contents with links or page numbers                                                                            |
| Horizontal line      | A paragraph with a bottom border and no text                                                                                                                                                                                                                   | A paragraph with a `w:pBdr` bottom border and no text                                                                                                | Horizontal line                                                                                                           |
| Comments             | `office:annotation`, `office:annotation-end`, `office:name`; replies and resolved `loext:parent-name`, `loext:resolved`                                                                                                                                        | `w:commentRangeStart`, `-End`, `w:commentReference` into `comments.xml`; threads and done in `commentsExtended.xml` (`w15:paraIdParent`, `w15:done`) | Comment threads with replies and resolved state ([Review](review.md))                                                     |
| Suggestions          | `text:tracked-changes`, `text:changed-region` with `text:insertion`, `text:deletion`, `text:format-change`, `office:change-info`; `text:change-start`, `-end`, `text:change`; a row's or cell's style `loext:text-changes-only`                                | `w:ins`, `w:del`, `w:rPrChange`, `w:pPrChange` with `w:author`, `w:date`; a row's `w:trPr` `w:ins`, `w:del`; a cell's `w:cellIns`, `w:cellDel`       | Suggestions, attributed and dated ([Review](review.md))                                                                   |
| Metadata             | `office:meta`: `dc:title`, `dc:description` (the summary), `dc:creator`, dates, `meta:document-statistic`, `dc:language`                                                                                                                                       | `docProps/core.xml` (`dc:title`, `dc:description`, `dc:creator`, dates), `docProps/app.xml` (statistics), `w:lang`                                   | Name, dates, author, language, statistics written on save                                                                 |

- **A theme's font**: a Word run, style or default that names its font by the theme (`w:asciiTheme` or `w:hAnsiTheme`,
  `major…` or `minor…`) and no font of its own reads as the theme's heading or body Latin typeface (`a:majorFont`,
  `a:minorFont`, `a:latin`), so a Word document's Calibri body is Calibri here; without a theme part it names none.

## The model

The model is plain values in `@livedoc/text-documents`, each a namespace of pure functions over immutable data.

- **`TextDocument`**: its format, metadata, styles, lists, the first section's setup, the body, its document tabs
  ([Document tabs](#document-tabs)), its watermark
  ([Watermark](page-layout.md#watermark)), its pictures' media ([Objects](objects.md#the-model)) and its kept parts.
- **Body**: blocks in order, each a **paragraph**, a **table**, a **section break**, a **table of contents** or a
  **kept block**.
- **`Table`**: column widths, rows of cells with their spans, header rows, alignment and indent; each cell holds blocks
  as the body does ([Tables](tables.md#the-model)).
- **`Paragraph`**: a paragraph style by id, direct paragraph formatting, a list place (list, level 0 to 8, checked),
  and inlines: **runs** (characters with direct text formatting and an optional link), **fields** (a page number or
  the page count, with the formatting of a run and the text last drawn), **notes** (a footnote's mark with its
  formatting, holding the note's blocks), **pictures** in line ([Objects](objects.md#the-model)), **equations**
  ([Objects](objects.md#the-equation-model)), **bookmarks** (a named point: ODF `text:bookmark`, OOXML a
  `w:bookmarkStart` its `w:bookmarkEnd` follows at once, hidden ones too, a heading's id among them;
  [Bookmarks](links-and-navigation.md#bookmarks)) and
  **kept inlines**.
- **`Style`**: a named paragraph or text style, its parent and next style, its formatting; the built-in styles are
  known by role (Normal text, Title, Subtitle, Heading 1 to 6) in either format's names.
  A run's text style is its own (ODF `text:span`, OOXML `w:rStyle`), else its link's (ODF `text:a`'s
  `text:style-name`, LibreOffice's Internet link); a link kept with its runs all of one text style is written carrying
  it, a dropped link's style goes with it.
- **`ListDefinition`**: nine levels, each bullet (with its character), numbered (with its format, its label pattern
  and its start) or checklist; paragraphs of one list number on across anything between them.
- **List levels**: each level's indent (where its text starts) and hanging (its label's room). ODF in label-alignment
  mode: `fo:margin-left` and minus `fo:text-indent`. In the older mode, ODF's default (no properties, or no mode named):
  the indent is `text:space-before` plus `text:min-label-width`, the hanging `text:min-label-width`, each 0 when absent,
  so a level with neither is flush, as LibreOffice draws it. Written in label-alignment mode; a level with no hanging
  writes `text:label-followed-by` `nothing`, its text right after its label, as LiveDoc draws it.
- **`SectionBreak`**: starts a section, on a new page or continuous, with its page setup (paper, orientation,
  margins, page colour) and columns (count, spacing, a line between). In ODF a section on a new page is a paragraph
  naming a master page, and a continuous one a `text:section` region to the next break (LiveDoc names the ones it
  makes `LiveDocSection<n>`); a region's end that only leads to another break, or to the end, is read as no section.
- **Headers and footers**: a section's `headers`, each kind (header, footer) holding up to three, **default**, **first**
  and **even**, each blocks as the body's; a kind's slot absent is linked to the previous section's; `differentFirst`
  and `differentOddEven` switch the first and even ones on. The header and footer margins are the page setup's
  `margins.header` and `margins.footer` ([Headers and footers](page-layout.md#headers-and-footers)).
- **Paragraph borders**: up to five lines (top, bottom, left, right, between), each a width, a dash (solid, dotted,
  dashed) and a colour, with its padding (the space to the text); and a background colour. ODF: `fo:border-<side>`
  (`0.06pt solid #000000`), `fo:padding-<side>` and `fo:background-color` on the paragraph properties, every side
  written once any is set (`none` where absent); OOXML: `w:pBdr` (`w:sz` in eighths of a point, `w:space` in
  points, `w:val` `single`, `dotted` or `dashed`, `nil` where absent) and `w:shd` (`w:fill`). Other line
  styles read as the nearest dash (double as solid).
- **Tab stops**: a paragraph's or a style's list, replacing the style's whole, each a position from the text area's
  start, an alignment (start, centre, end, decimal with its character) and a leader (dot, hyphen, underscore, middle
  dot); and the document's default interval. ODF: `style:tab-stops` in the paragraph properties (`style:position`,
  `style:type` with `char` for decimal, `style:char`, `style:leader-text`), `style:tab-stop-distance` on the default
  style. ODF positions count from the paragraph's indent unless `settings.xml` sets `TabsRelativeToIndent` false
  (LibreOffice's default is relative): read, the paragraph's indent (its own, its list level's, else its style's) is
  added; written, taken off, and a paragraph whose indent differs from its style's writes the stops it draws with as its
  own, so LibreOffice draws them where LiveDoc does. A text document made in LiveDoc writes `TabsRelativeToIndent`
  false. OOXML: `w:tabs` (`w:val` `start`/`left`, `center`, `end`/`right`, `decimal`, `clear`; `w:pos` in twentieths
  of a point from the margin; `w:leader`), merged down the style chain as Word does, so a paragraph's or style's list is
  its style's with its `clear`s taken away and its own added; written back as that difference. The interval is
  `w:defaultTabStop` in `settings.xml`.
- **Suggestions**: every inline but a comment's edge, and every paragraph, carries the suggestions it is part of
  (`suggested`): an inline its insertion, deletion and (a run's) format change with its formatting before; a paragraph
  its break, join and paragraph format with its style, formatting and list before ([Review](review.md#how-a-suggestion-is-kept)).
  A table, a section break and a table of contents carry an insertion or a deletion whole, and so do a table's rows
  and cells (a column is its cells); what is inside them carries only its own suggestions, never theirs
  ([Suggested blocks](#suggested-blocks)).
- Lengths are points, read from either format's units and rounded to three decimals; colours are `#rrggbb`.
- Text holds tabs as `\t` and line breaks as `\n`.

### Tables of contents

- **`TableOfContents`**: its look (`plain`, `dotted`, `links`), its levels (1 up to 1 to 6) and its entries,
  paragraphs as the body's, each an entry's text, a tab and its page number (none with blue links), linked to its
  heading; what a file's table of contents holds that the model does not read stays kept with it.
- ODF: `text:table-of-content` named `Table of Contents<n>`, protected; its `text:table-of-content-source` with
  `text:outline-level` the levels, no index marks, and per level a `text:table-of-content-entry-template` of its
  `Contents_20_N` style: `text:index-entry-link-start`, `-text`, then for page numbers `-tab-stop` (`style:type`
  right, `style:leader-char` `.` when dotted) and `-page-number`, and `-link-end`; its `text:index-body` the
  entries, each its runs in one `text:a` to `#<id>`. Read: no page number in the first template's entry, or none
  in the entries, is With blue links; a dot leader is Dotted.
- OOXML: a `w:sdt` whose `w:sdtPr` names `w:docPartGallery` `Table of Contents` (`w:docPartUnique`), its content the
  entries: the first opens a complex field `TOC \o "1-N" \h \z \u` (`\n` too with blue links), the last closes it,
  each entry a `w:hyperlink w:anchor` around its text, tab and page number, styled `TOCN`. Read: a `TOC` field in
  such a `w:sdt`, or standing alone, is one; `\n` without a range, or no page numbers, is With blue links; an entry
  style's or paragraph's dot leader is Dotted; a `PAGEREF` field's shown text is the page number.
- The entry styles are LiveDoc's own when a file has none: ODF `Contents_20_N` named `Contents N`, OOXML `TOCN`
  named `toc N` as Word's own; based on Normal text, indented 0.5 cm a level below the first `(default)`. Each
  entry with a page number holds its own right tab stop at the text width, dotted in Dotted `(default)`.

### Suggested blocks

A table, a table's row or column, a section break or a table of contents inserted or deleted while suggesting is
written as each suite writes it, asked of LibreOffice 24.2 by converting Word's tracked forms to ODF and back:

- **A row**: OOXML, its `w:trPr` holds a `w:ins` (or `w:del`) and each of its cells' runs sit in a `w:ins` (`w:del`,
  its text as `w:delText`), as Word writes them; the cells' paragraph marks Word tracks too are part of it. ODF, as
  LibreOffice writes one: its row style says `loext:text-changes-only="false"` and every paragraph of its cells is
  whole in a changed region of its own of that kind, a `text:change-start` first and a `text:change-end` last, each
  carrying the row's suggestion (LibreOffice honours one start and end per region), an empty paragraph holding a U+200D
  zero width joiner between them. Read as LibreOffice reads one: a row whose style says so is that kind's suggestion,
  the kind and mark its writing's first change's; a row whose writing is in changes but whose style does not say so is
  text suggested into it.
- **A column**: each of its cells suggested. OOXML, the cell's `w:tcPr` holds a `w:cellIns` (or `w:cellDel`), its runs
  in a `w:ins` (`w:del`); ODF, the cell's style says `loext:text-changes-only="false"` and its paragraphs are whole in
  regions as a row's are. Read, either way, a cell so marked is that kind's suggestion.
- **A merge or split of cells** (a cell's `cellMerge` or `cellSplit`, [Review](review.md#merging-and-splitting-cells)):
  written as accepted, the cell plain and a split's new cells unmarked; neither ODF nor OOXML has a form for it
  `(default)`.
- **A table**: every row suggested, of one kind, written as each row is; read, a table whose every row is suggested,
  of one kind, is that kind's suggestion, its mark the first row's.
- **What is inside**: in a suggested table, row or cell, a mark of the same kind whose id is the block's or one of its
  rows' or cells', or a file's of the same author, is part of it and dropped, as are the joiners; any other suggestion
  inside it stays its own.
- **A table of contents**: OOXML, its field's runs and its entries' runs in a `w:ins` (`w:del`) and each entry's
  paragraph mark too; read, one whose field begins inside a `w:ins` (`w:del`) is suggested. ODF, every paragraph of
  its `text:index-body` whole in a changed region of its own (an empty table of contents one paragraph holding a U+200D), as
  LibreOffice writes one, the region `livedoc:block="contents"`; read, one whose every entry is so is suggested (in a
  file LiveDoc wrote, only when the region says so). The marks inside it are dropped, as a
  table's.
- **A section break**: OOXML, its `w:sectPr` in the paragraph before it, whose mark holds a `w:ins` (`w:del`), as
  Word writes a tracked section break; in an empty paragraph of its own where there is none or that paragraph's mark
  holds the next paragraph's break. Read, a paragraph holding a `w:sectPr` whose mark is tracked makes the section
  break that kind's suggestion, never the next paragraph's break; the paragraph stays, as for any section break.
  ODF has no tracked section break, and LibreOffice 24.2 keeps none (Word's reads into it as a plain break, inserted
  or deleted alike): the region is listed in `text:tracked-changes` as any, and the element that starts the section
  (its first paragraph or table, or its `text:section`) names it in `livedoc:section-change`; another suite shows a
  plain break (Webber, 2026-11-26).
- **A dangling suggestion**: a `livedoc:section-change` naming no region, or a region no mark or
  `livedoc:section-change` names, reads as nothing (a plain break, plain writing) and is reported
  `suggestion-dangling`, never thrown.

## Document tabs

[Document tabs](text-document.md#tabs-inside-one-text-document) in the model: `TextDocument.body` is the first
document tab's body, and `tabs`, when present, names the first (`first`: id, name, emoji) and holds the others in the
outline's order (`more`: id, name, emoji, depth and body each). Absent, the text document has one tab, `t.0`, Tab 1.

- **Written plainly** when the text document has one document tab, `t.0`, named Tab 1, with no emoji: no extension.
- **ODF**: each document tab is a `text:section` at the body's top level holding its body, with `livedoc:tab-id`,
  `livedoc:tab-name`, `livedoc:tab-depth` (0 to 2) and `livedoc:tab-emoji` when it has one; its `text:name` is its
  name, made unique by a following space and number `(default)`. A tab following one that ends in another page setup
  starts with a paragraph naming the first section's master page.
- **OOXML**: each document tab but the last ends at a section break whose `w:sectPr` carries the same attributes for
  the tab it ends, continuous while the page setup stays the first section's, else on a new page; the body's own
  `w:sectPr` carries the last tab's. The next tab starts in the first section's page setup.
- **Read**: a top-level `text:section` with `livedoc:tab-id`, or a `w:sectPr` with it, makes a document tab; writing
  outside any (another suite's) joins the tab before it, or the first. A section break that opens a tab and only
  returns to the first section's setup is no section break of its own. An id that is not `t.` and 1 to 24 lower-case
  letters and digits, or repeats one before it, is made `t.<n>`, n the tab's place; a missing name is Tab N; a depth
  is held to the outline's rule.
- **Fallback**: another suite shows the tabs' writing one after another; in ODF each tab is a named section of its
  navigator. Converting keeps the tabs.

## Extensions

What Google Docs does and neither standard has an element for is written in LiveDoc's extension namespace,
`urn:livedoc:xmlns:text:1.0` (`livedoc:`), which ODF's extended conformance and OOXML's markup compatibility
(`mc:Ignorable`) let other readers ignore, each with a plain fallback any suite shows:

| Construct                                  | Written as                                                                                                                                                                                                                             | Fallback another suite shows                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Reactions, mentions, assignee on a comment | `livedoc:reactions`, `livedoc:mentions`, `livedoc:assignee` on the comment                                                                                                                                                             | The comment's text                                                            |
| Document tabs                              | `livedoc:tab-*` on a top-level ODF `text:section`, or a section break with `livedoc:tab-*` in OOXML ([Document tabs](#document-tabs))                                                                                                  | The tabs' writing one after another                                           |
| Pageless                                   | ODF: config item `livedoc:pageless` (boolean) in a `livedoc:settings` set in `settings.xml`; OOXML: `<livedoc:pageless/>` in `w:settings`                                                                                              | Pages                                                                         |
| Drawings                                   | `livedoc:drawing` beside the drawing's picture                                                                                                                                                                                         | The picture                                                                   |
| A suggestion's id and formatting before    | ODF: `livedoc:suggestion`, `livedoc:before` (JSON), `livedoc:paragraph` and `livedoc:block` (a table of contents') on `text:changed-region`; OOXML: `livedoc:id` on each tracked change ([Review](review.md#how-a-suggestion-is-kept)) | The tracked changes, one per range; a format change with no formatting before |
| A suggested section break (ODF)            | `livedoc:section-change` naming its `text:changed-region`, on the element starting the section ([Suggested blocks](#suggested-blocks))                                                                                                 | A plain section break                                                         |
| Checklist without strikethrough            | `livedoc:strike-checked="false"` on its list levels (ODF level styles, OOXML `w:lvl`)                                                                                                                                                  | A checklist struck through or not as that suite draws it                      |

Smart chips are left out (fork C3, ruled): a chip in an arriving file is read as its shown text, and its other data is
kept ([Kept content](#kept-content)).

## Kept content

A file can hold what the model does not: other suites' extensions, form controls and content controls, database and
mail-merge fields, indexes other than the table of contents, smart chips, embedded objects other than equations, custom
shapes and text boxes, and constructs of newer versions of either standard.

- **Four grains of keeping.** A **kept block** is a body-level element the model does not map (another index, a
  text box); a **kept inline** is one inside a paragraph (a spanning bookmark, another field, an endnote), with the
  formatting of the run it sat in; **kept properties** are the file's own formatting element of a paragraph,
  run, style, list or section, written back as it was while the model's values read from it are unchanged, and
  rebuilt from the model, its unmapped children kept, once they change; **kept parts** are the package's other
  entries (pictures, themes, settings, endnotes), written back with their relationships and media types, up to
  `KEPT_PARTS_MAX_BYTES` together: the smallest are kept first, a larger one is emptied where it stands (a font, a
  chart's workbook) or, when it is XML, left out with what names it, each told in the import report.
- **Namespaces travel.** Kept XML carries the namespace bindings it needs; the document's root keeps the arriving
  root's declarations and OOXML's ignorable list, so kept content reads as it did.
- **Relationship ids stay.** An OOXML relationship keeps its id; a new one (a link) is numbered after the highest kept
  one, in order of first use, and a link to a target a kept relationship already names reuses its id.
  A link relationship to a scheme the import drops ([Import security](files-and-print.md#import-security)) is not
  kept, so the link leaves nothing behind in a file written again.
- **Kept, untouched, in its own format.** Each such construct is stored where it stood, as its XML (and any package
  entry it needs, with its relationship), with the paragraph or table it sat in, and written back byte-equal while that
  paragraph is not edited. In the editor it shows as a grey placeholder with its name ("Form control, kept from the
  file"), which can be selected, copied, moved and deleted, never edited.
- **Shown as it reads** (default): a kept construct with nothing to see (declarations, bookmark and comment markers,
  proofing marks, soft page breaks) takes no room on the page, and a kept line break breaks the line; a content
  control inside a paragraph (Word's `w:sdt`, LibreOffice's `loext:content-control`: a date picker, a dropdown, a
  chip) shows its text, read only, as smart chips are left out (C3); the rest show as the placeholder. The lists are
  `keptPresenceOf` and `keptShownText` in `@livedoc/text-documents`.
- **Edited around.** Typing in a paragraph that holds a kept construct keeps it in its place among the characters.
- **Styles and settings** the model does not read are kept whole, on the style or the document they belong to.
- <a id="gone-when-its-anchor-is"></a>**Gone when its anchor is.** Deleting the paragraph that holds a kept construct
  deletes it, as any content, with every part of the file it named (`withStandingSource`):
  - A file is written with the parts that are still reached: from the kept XML in the body, the headers, the footers and
    the notes, along the relationships (Word) or links (OpenDocument) it names. A part reached is written whole, with
    all it names itself: a chart with its workbook, colours and style, an OpenDocument object with its folder and the
    picture that stands in for it.
  - A part that holds an entry for each thing that names one keeps the entries still named: an endnote, a footnote that
    a kept construct names, a building block that a control shows as its placeholder, a person who wrote a comment or a
    change. The rest of the part stays as the file has it.
  - Custom XML goes when no control is bound to it any more.
  - **The file's own stays**: whatever nothing in the file named when it was opened (theme, settings, fonts, a
    template's custom XML and building blocks, the versions LibreOffice saves), since nothing deleted can have been its
    anchor. Reading a file records it (`own` in its source). A document opened before that was recorded loses what is
    left of its objects, and keeps custom XML and building blocks, whose anchor nobody can tell (default).
  - A file nothing was deleted from keeps every part, byte for byte.
  - Undo and a restored version bring the construct back with its parts: they stay in the document's live state.
  - Moved between the body, a header and a note, it keeps its parts. Pasted into another document, it is left out, and
    the paste says so ([Clipboard](text-and-paragraphs.md#clipboard)).
- **Never carried across formats.** Converting a text document drops its kept content, listed before the conversion
  runs ([Conversion](#conversion)).

## Conformance

- **ODF**: LiveDoc writes ODF 1.4 extended conformance, `office:version="1.4"`, valid against the strict 1.4 schema
  once the `livedoc:` and `loext:` namespaces and kept foreign content are removed.
- **OOXML**: LiveDoc writes ISO/IEC 29500 Transitional, as Word does, with `livedoc:` declared in `mc:Ignorable`; valid
  against the Transitional schemas once ignorable namespaces and kept content are removed.
- Every file LiveDoc writes is validated in CI against its own format's schema
  ([Office packages](../020-import-export/office-packages.md#validation)).
- Read: ODF 1.0 to 1.4, conforming or extended; OOXML Transitional and Strict, and Word's `.docm` with its macros
  dropped ([Import security](files-and-print.md#import-security)).

## The flat file

- An ODF text document may leave as the package (`.odt`, the default) or the **flat file** (`.fodt`): one XML document
  holding everything, pictures as base64. Repository sync writes the flat file, so `git diff` and `rg` read it as text
  ([Agents and sync](agents-and-sync.md#repository-sync)).
- OOXML has no standard flat form: an OOXML text document syncs as its `.docx` bytes.
- Writing is **deterministic** in both formats: the same model writes the same bytes. Attributes in a fixed order,
  automatic styles named by a hash of their properties, block elements on their own lines with two-space indentation
  and nothing added inside a paragraph (so whitespace in text never changes), `\n` line endings, ODF's base64 in
  76-character lines, fixed zip entry order and timestamps.

## Conversion

- **Only by a person's choice**: File > Convert to Word format, or Convert to OpenDocument, for an Editor in any
  editing mode (it changes no writing a suggestion could hold).
- **Losses first.** The dialog, **Convert to Word?** (or **Convert to OpenDocument?**), lists what the other format
  cannot hold before anything changes: kept content (by name and count) and each construct of
  [Documented losses](#documented-losses) present in this document, one line a kind; with none, "Everything in this
  document fits the Word format." **Convert** runs it; **Cancel** leaves it.
- **One undo step.** Undo puts the format and everything the conversion changed back, kept content included, and
  leaves what others wrote since; Redo converts again.
- **Where it runs**: in the browser holding the document, so a document in This Browser converts offline. The
  writing is made to read as the converted document by the least change (comment anchors on unchanged text hold),
  then the tab's format changes. A style id of the other format's built-in styles reads as that style, so a paragraph
  someone wrote between the two reads as its heading (default).
- **Downloading in the other format** writes a converted copy after the same list
  ([Downloading](files-and-print.md#downloading)); the text document keeps its format.
- Shown in [Version history](review.md#version-history) as its author's change, as any edit is; no
  [Timeline](../013-workspace/timeline.md) event, as a spreadsheet's conversion makes none (director, 2026-11-27).
  `Document · Changed · TextDocumentConverted`.

## Documented losses

Each loss by direction; each is listed in the import, conversion or download report, never silent.

| From                     | Loss                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Either format, edited    | A kept construct inside an edited paragraph keeps its XML but loses any automatic style the edit reshaped               |
| Either format            | Heading levels past 6 show as Heading 6 (the level is kept and written back)                                            |
| ODF to OOXML             | Kept content (by name and count); lowercase and capitalised text transforms (only uppercase has a Word property)        |
| ODF to OOXML             | Continuous sections' own names and their protection                                                                     |
| ODF to OOXML             | A border's padding past 31 pt is written as 31 pt, Word's most                                                          |
| OOXML to ODF             | The line between paragraphs (`w:pBdr/w:between`): an OpenDocument file has none                                         |
| Word files               | Bar and list tab stops (`w:val` `bar`, `num`) read as no stop; a heavy leader reads as an underline                     |
| Either format            | Tab stops past 64 in a paragraph or past 22 in either way                                                               |
| ODF files, relative tabs | LibreOffice counts default tab stops from the indent; LiveDoc from the margin, as Word and Google do                    |
| Either format            | Border styles the model has no dash for (double, wave, 3-D) read as solid; padding on a side with no border             |
| OOXML to ODF             | Kept content (by name and count; an equation the model does not hold is kept), content controls other than checkboxes   |
| Either format, converted | Unmapped formatting inside kept properties (theme colours and fonts, revision ids): the model's values stay             |
| Word files               | Proofing marks (`w:proofErr`) and last-rendered page breaks: Word recomputes them on open                               |
| ODF files                | Soft page breaks (`text:soft-page-break`): layout hints every suite recomputes                                          |
| ODF files                | Nested sections are written back one after another, each with its own columns                                           |
| Either format            | Columns of unequal widths read as equal, as Google has them; reported as `column-width`                                 |
| OOXML to ODF             | A continuous section's own headers and footers (no master page of its own), each a `header-footer` loss                 |
| OOXML to ODF             | A continuous section's start at (no page of its own to number), a `page-number-start` loss                              |
| Either format to ODF     | Restart on each page is the whole document's: a section differing from the first numbered, a `line-number-restart` loss |
| Word files               | A header or footer reference to a part that is missing or not a header: no header, reported `header-footer`             |
| Either format, converted | A table's kept table style (`table:template-name`, `w:tblStyle`, `w:tblLook`), each a `table-style` loss                |
| Either format            | A malformed table repaired on read (short and long rows, spans past an edge), reported `table-repaired`                 |
| Either format            | A picture's name and ids (`draw:name`, `wp:docPr` `name`, `id`) are written anew, and Word's `wp:effectExtent` as none  |
| Google Docs files        | A heading gains a bookmark (its link id) and is numbered as an outline list item, level 0                               |
| Google Docs files        | Empty paragraphs beside a section break move or go, as Google lays sections out                                         |
| Google Docs `.odt`       | Its fonts embedded (Liberation, `Fonts/`), a layout cache and `manifest.rdf`, kept as entries                           |
| Google Docs `.docx`      | A field's marks in one run and no result text; no core or app properties, no footnote separators                        |
| Word files               | A move (`w:moveFrom`, `w:moveTo`) reads as a deletion and an insertion; written back as such                            |
| Either format            | A tracked change named by nothing, or naming nothing, reads as nothing, reported `suggestion-dangling`                  |
| ODF to another suite     | A suggested section break shows as a plain break; LibreOffice keeps no tracked section break                            |
| Word files               | A tracked section break is the break's suggestion: rejecting it leaves its paragraph split, where Word joins it         |
| Either format            | A suggestion's replies are written as a comment on its stretch, read back as a comment thread (no tie to it)            |
| LiveDoc to another suite | Reactions, assignees, document tabs and pageless show as their fallbacks                                                |

## Limits

| Constant                     | Value     | Why                                                                                                                       |
| ---------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------- |
| `TEXT_DOCUMENT_MAX_CHARS`    | 1,020,000 | Google's limit ([Text document](text-document.md#limits))                                                                 |
| `PACKAGE_MAX_BYTES`          | 100 MB    | (default) An import's file; past it, `package_too_large` before inflating                                                 |
| `PACKAGE_MAX_INFLATED_BYTES` | 200 MB    | (default) The byte budget across every entry of one import, the zip-bomb guard                                            |
| `PACKAGE_MAX_ENTRIES`        | 5,000     | (default) Entries in one package                                                                                          |
| `SERVER_PACKAGE_BUDGETS`     | 48 MB     | (default) What a package unpacks to on a server, from a file of 32 MB and with 100,000 elements at most                   |
| `KEPT_CONTENT_MAX_BYTES`     | 1 MB      | (default) Kept XML per text document (blocks and inlines, not package entries); past it, the rest is dropped and reported |
| `KEPT_PARTS_MAX_BYTES`       | 6 MB      | (default) The parts of a file LiveDoc does not draw, together; past it, the largest are left out and reported             |
| `PICTURE_MAX_PIXELS`         | 100 M     | (default) A picture's width times height, read from its header; past it, `picture_too_large`                              |
