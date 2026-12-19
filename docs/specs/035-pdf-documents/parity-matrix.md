# Parity matrix

**Status: specified; the reading rows are built.** Every row reads `specified` until it is built; a built row names
the test that proves it.

What "all functionality" is measured against (F5, ruled by Webber on 2026-11-21): **every topic of Adobe's own help for Acrobat on
desktop**, 403 topics in its contents as read on 2026-11-21
([The Acrobat inventory](../../research/pdf-documents/acrobat-inventory.md)). One row a topic, under Adobe's own
sections and topic titles. Each row states its rule in one line, the [editing mode](editing-modes.md) it lands in
(or Files, for what Download, sync and sharing own), its status, and the spec that holds the detail. Acrobat's
functions are laid out in LiveDoc's own office shell; its name, logos and artwork never appear in the product.

A row is done when it reads **built** (with its test) or **left out** (with Webber's ruling).

| Status                                             | Means                                                                            | Rows |
| -------------------------------------------------- | -------------------------------------------------------------------------------- | ---- |
| `specified`                                        | In, by the spec named                                                            | 49   |
| `specified, in part`                               | In, but for the part its rule names as left out                                  | 29   |
| `left out (<ruling>)`                              | Not built, by the ruling or fork named                                           | 160  |
| `not a function`                                   | Not a function of a PDF: installing, updating and troubleshooting Acrobat itself | 54   |
| `built (<test>)`                                   | Built, with the test that proves it                                              | 80   |
| `built, in part (<test>)`                          | Built, but for the part its rule names as left out                               | 19   |
| `built so far: <what> (<test>); the rest: Phase N` | The part named is built and proven; the rest lands in the phase named            | 12   |

- Left out, by ruling: 7 `left out (C4)`, 1 `left out (F10)`, 1 `left out (F12)`, 50 `left out (F14)`, 101 `left out (F5)`.
- **C4, F5 and F14 are ruled** (Webber, 2026-11-21): the reference is this inventory, and Acrobat's far tools are left
  out, their data in a file kept untouched. A row reading `left out (F5)` is this matrix's reading of the reference,
  topic by topic: Webber may bring any one back in, and the row changes here first.
- A `specified` row carrying "(Phase N)" is built by the phase named; a `built so far` row is done once its rest is.
- A `specified, in part` row carrying "(waits on the shared … slice, after Phase N)" is built by that slice, one built
  for every kind at once, once the phase named is done.
- **F10 (scans) and F12 (starting from nothing) are open**: their two rows stand as defaults until ruled.
- `not a function` rows are left out under F5's ruling with the rest; they are told apart so the count of functions
  is honest.
- What is left out and why, by group: [Left out](#left-out). What LiveDoc has that the inventory lacks:
  [Beyond the inventory](#beyond-the-inventory).

## What's new

| Topic                                  | Rule                        | Mode | Status         | Spec |
| -------------------------------------- | --------------------------- | ---- | -------------- | ---- |
| What's new in Adobe Acrobat on desktop | Acrobat's own release notes |      | not a function |      |
| Adobe Acrobat on desktop release notes | Acrobat's own release notes |      | not a function |      |

## Get started: learn the basics

| Topic                                                | Rule                                                                                                                                                                                                                                | Mode    | Status                                                                                                                                                                                                                                  | Spec                                                         |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Acrobat on desktop overview                          | What a PDF document's surface offers, laid out in LiveDoc's office shell                                                                                                                                                            | Viewing | built (`PdfDocumentSurface.test.tsx`, `pdf-chrome.test.ts`, `pdf-document-shell.spec.ts`)                                                                                                                                               | [Reading surface](reading-surface.md)                        |
| Workspace basics                                     | The Explorer is the home view and the tool finder lists every tool; a PDF's surface is title row, menus, toolbar, left panel, pages, side panel and page bar; the Read panel (the assistant's summaries, reading aloud) is left out | Viewing | built so far: the title row, menus, toolbar, tool finder, left panel, pages and page bar (`pdf-chrome.test.ts`, `pdf-document-shell.spec.ts`, `pdf-document-panels.spec.ts`, `pdf-document-keyboard.spec.ts`); the rest: Phases 8 and 9 | [Reading surface](reading-surface.md#layout-top-to-bottom)   |
| Technical requirements                               | Acrobat's system requirements; LiveDoc's are a current browser                                                                                                                                                                      |         | not a function                                                                                                                                                                                                                          |                                                              |
| Supported file formats                               | A PDF opens as a PDF document and downloads as PDF, pictures or text; every other file is another kind's; playing video and sound placed in a PDF is left out                                                                       | Files   | built so far: opened as a PDF document, downloaded as PDF (`sniff.test.ts`, `pdf-tab-from-file.test.ts`, `pdf-document-tracer.spec.ts`, `pdf-document-download.spec.ts`); the rest: Phase 17                                            | [Files, print and sync](files-print-and-sync.md#downloading) |
| Navigate through pages                               | Next, previous, first, last, go to page, previous and next view, bookmarks; automatic scrolling and article threads are left out                                                                                                    | Viewing | built, in part (`pdf-view-actions.test.ts`, `usePdfViewHistory.test.tsx`, `PdfOutlinePanel.test.tsx`, `pdf-document-view.spec.ts`, `pdf-document-text.spec.ts`)                                                                         | [Reading surface](reading-surface.md#the-pages)              |
| Identify Acrobat track and version                   | Telling which Acrobat is installed                                                                                                                                                                                                  |         | not a function                                                                                                                                                                                                                          |                                                              |
| Asian, European, and Middle Eastern language support | Text in any script draws, is found and is copied; new text in a complex script is shaped by the browser; a field's and a Text mark's direction follows what is typed, with no direction or digit setting                            | Editing | built so far: read, found and copied in any script (`corpus.validate.ts`, `text-find.test.ts`); the rest: Phases 8, 10 and 12                                                                                                           | [Editing text](editing-text.md#typing)                       |
| Work smarter with the prompt bar                     | Adobe's assistant prompt bar; LiveDoc's agents work through their own tools                                                                                                                                                         |         | left out (F5)                                                                                                                                                                                                                           | [Agents](agents.md)                                          |

## Get started: access the app

| Topic                                          | Rule                                                                         | Mode | Status         | Spec |
| ---------------------------------------------- | ---------------------------------------------------------------------------- | ---- | -------------- | ---- |
| Download Acrobat Pro or Standard               | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Install Acrobat                                | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Install Acrobat trial                          | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Install Acrobat Reader                         | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Install Acrobat Enterprise term or VIP license | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Install Acrobat 2020                           | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Download font and spelling packs               | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Update Acrobat automatically                   | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Update Adobe Acrobat manually                  | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Install an older version of Acrobat Reader     | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Uninstall Adobe Acrobat                        | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Uninstall Acrobat Reader                       | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |
| Acrobat Express for enterprise and teams       | Installing, updating and licensing Acrobat itself; LiveDoc runs in a browser |      | not a function |      |

## Get started: preferences and settings

| Topic                                  | Rule                                                                                          | Mode    | Status                                                                                                                                                                                    | Spec                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Set Acrobat as the default PDF program | The operating system's default PDF program                                                    |         | not a function                                                                                                                                                                            |                                                      |
| Change display themes                  | The chrome follows the colour scheme; Dark pages is one person's view of the pages            | Viewing | built (`pdf-document-look.test.ts`, `usePdfDarkPages.test.tsx`, `dark-step.test.ts`, `pdf-document-dark-pages.spec.ts`)                                                                   | [Dark pages](dark-pages.md)                          |
| Change Acrobat language                | The app's language is LiveDoc's own setting                                                   |         | not a function                                                                                                                                                                            |                                                      |
| Customize side panels                  | One left panel at a time, remembered per person; choosing which panels are listed is left out | Viewing | built, in part (`useOfficePanels.test.tsx`, `pdf-document-panels.spec.ts`)                                                                                                                | [Reading surface](reading-surface.md#the-left-panel) |
| Customize Quick action toolbar         | The toolbar is the editing mode's; a tool's look is remembered, its place is not customised   | Viewing | left out (F5)                                                                                                                                                                             | [Reading surface](reading-surface.md#the-toolbar)    |
| Keyboard shortcuts                     | Acrobat's keys where the browser and the shell leave them free                                | Viewing | built so far: the reading and panel keys (`pdf-chrome.test.ts`, `pdf-document-keyboard.spec.ts`, `pdf-document-view.spec.ts`, `pdf-document-read-mode.spec.ts`); the rest: Phases 7 to 15 | [Keyboard shortcuts](keyboard-shortcuts.md)          |
| Turn the new Acrobat on or off         | Switching between Acrobat's two interfaces                                                    |         | not a function                                                                                                                                                                            |                                                      |
| Set Acrobat update preferences         | Acrobat's updater                                                                             |         | not a function                                                                                                                                                                            |                                                      |

## Acrobat AI

| Topic                                       | Rule                                                                              | Mode | Status        | Spec                |
| ------------------------------------------- | --------------------------------------------------------------------------------- | ---- | ------------- | ------------------- |
| Generative AI overview                      | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Generative AI technical requirements        | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Explore generative AI in Acrobat            | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Generative summary in Acrobat               | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Access generative AI tools in Acrobat       | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Request AI Assistant access as Teams admins | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Request AI Assistant access as Teams users  | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Turn off generative AI features             | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Administer Acrobat Studio for enterprise    | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Generative AI usage policy and limitations  | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Adobe generative AI user disclosures        | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| About podcasts in Adobe Acrobat             | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Create podcasts in Adobe Acrobat            | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Generative AI use cases in Acrobat          | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Overview of prompt writing for AI Assistant | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Use AI Assistant to get answers in your PDF | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Generate AI summaries                       | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| React to AI responses in Acrobat            | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Summarize meeting transcripts in Acrobat    | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| AI Assistant chat history                   | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Adobe Acrobat AI Assistant Plus             | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Edit PDFs via chat overview                 | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Edit PDFs via chat                          | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Edit PDFs via chat not working in Acrobat   | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Acrobat AI prompt library for editing PDFs  | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Edit text with chat                         | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Format text with chat                       | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Highlight text with chat                    | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |
| Redact text with chat in Acrobat            | Adobe's assistant; LiveDoc's agents read and change a PDF through their own tools |      | left out (F5) | [Agents](agents.md) |

## Create PDFs

| Topic                                              | Rule                                                                                                                                                                                           | Mode    | Status             | Spec                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------ | -------------------------------------------------------------------------- |
| Convert files to PDFs                              | Other LiveDoc kinds download as PDF and may be kept as a PDF document; converting files from a disk is left out                                                                                | Files   | specified, in part | [Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf) |
| Supported file formats for PDF conversion          | What converts to PDF is what LiveDoc's other kinds write                                                                                                                                       | Files   | specified, in part | [Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf) |
| Convert web pages to PDFs                          | Converting a web page by its address                                                                                                                                                           |         | left out (F5)      |                                                                            |
| Web page conversion settings                       | Converting a web page by its address                                                                                                                                                           |         | left out (F5)      |                                                                            |
| Create PDFs by printing to file                    | Printing to a PDF is the browser's and the operating system's own                                                                                                                              |         | left out (F5)      |                                                                            |
| Create a PDF from clipboard content                | A copied picture or copied text becomes pages of an open PDF; a copied PDF file pasted on the Explorer becomes a PDF document; a new PDF from a copied picture or text alone is left out (F12) | Editing | specified, in part | [Organising pages](organising-pages.md#inserting)                          |
| Create a PDF from scratch                          | A PDF document is never started from nothing                                                                                                                                                   | Files   | left out (F12)     | [Starting and finding](starting-and-finding.md#starting-one)               |
| Enable XPS to PDF conversion in Acrobat on Windows | A Windows conversion setting                                                                                                                                                                   |         | left out (F5)      |                                                                            |

## Advanced conversion settings

| Topic                                   | Rule                                | Mode | Status        | Spec |
| --------------------------------------- | ----------------------------------- | ---- | ------------- | ---- |
| Acrobat Distiller overview              | Distiller and PostScript conversion |      | left out (F5) |      |
| Create PDFs using Acrobat Distiller     | Distiller and PostScript conversion |      | left out (F5) |      |
| Create Watched Folders in Acrobat Pro   | Distiller and PostScript conversion |      | left out (F5) |      |
| Adobe PDF presets overview              | Distiller and PostScript conversion |      | left out (F5) |      |
| PostScript to PDF conversion guidelines | Distiller and PostScript conversion |      | left out (F5) |      |
| Adobe PDF settings overview             | Distiller and PostScript conversion |      | left out (F5) |      |
| Share custom PDF settings               | Distiller and PostScript conversion |      | left out (F5) |      |
| Acrobat Distiller fonts overview        | Distiller and PostScript conversion |      | left out (F5) |      |
| Embedding fonts in PDFs overview        | Distiller and PostScript conversion |      | left out (F5) |      |
| Embed fonts using Acrobat Distiller     | Distiller and PostScript conversion |      | left out (F5) |      |
| Find font names in PDFs                 | Distiller and PostScript conversion |      | left out (F5) |      |

## Scan documents to PDFs

| Topic                               | Rule                                                                                                      | Mode      | Status             | Spec                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- | --------- | ------------------ | ------------------------------------------- |
| Scan documents                      | Driving a scanner; a scan arrives as a PDF                                                                |           | left out (F5)      | [Scans](scans.md#editing-a-scans-words)     |
| Recognize text in scanned documents | Text recognition in the browser, on demand, by language and page range; several files at once is left out | Reviewing | specified, in part | [Scans](scans.md#recognising)               |
| Fix text issues in scanned PDFs     | Low-confidence words are stepped through and corrected                                                    | Reviewing | specified          | [Scans](scans.md#reviewing-recognised-text) |
| Edit scanned documents              | A scan's words are not edited as the author's; text is added over the picture                             | Editing   | left out (F10)     | [Scans](scans.md#editing-a-scans-words)     |
| Enhance images                      | Enhancing a camera picture                                                                                |           | left out (F5)      | [Scans](scans.md#editing-a-scans-words)     |
| Enhance scanned documents           | Straightening, cleaning and recompressing a scan                                                          |           | left out (F5)      | [Scans](scans.md#editing-a-scans-words)     |
| Scanned PDF settings                | Language and pages; output style and compression choices are left out                                     | Reviewing | specified, in part | [Scans](scans.md#recognising)               |

## Optimise PDFs

| Topic                                                 | Rule                                                                                                                                                                              | Mode    | Status             | Spec                                                   |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------ | ------------------------------------------------------ |
| Reduce PDF file size                                  | Three presets, each saying what it costs, the result shown before it is kept; choosing a PDF version to stay compatible with and several files at once are left out               | Editing | specified, in part | [Document tools](document-tools.md#reducing-file-size) |
| Reduce PDF file size with advanced options            | Advanced: picture resolution and quality, fonts, what to discard; flattening transparency is left out, and comments and fields are discarded by their own tools                   | Editing | specified, in part | [Document tools](document-tools.md#reducing-file-size) |
| Reduce PDF file size by unembedding fonts             | Unembedding only fonts every reader has                                                                                                                                           | Editing | specified          | [Document tools](document-tools.md#reducing-file-size) |
| View storage space used by different elements in PDFs | Properties > Size: what takes the file's bytes                                                                                                                                    | Viewing | specified          | [Document tools](document-tools.md#properties)         |
| PDF optimizer settings                                | Picture resolution and quality by kind, fonts and what to discard, in one Advanced dialog; flattening transparency, merging picture fragments and simplifying curves are left out | Editing | specified, in part | [Document tools](document-tools.md#reducing-file-size) |

## Edit text

| Topic                                     | Rule                                                                   | Mode    | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Spec                                             |
| ----------------------------------------- | ---------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Add new text                              | A new text box, in the default font                                    | Editing | built (`added-text-box.test.ts`, `text-edits.test.ts`, `text-rewrite.test.ts`, `usePdfTextEditsAdded.test.ts`, `PdfPageTextObjects.test.tsx`, `pdf-document-text-box-objects.spec.ts`)                                                                                                                                                                                                                                                                                                 | [Editing text](editing-text.md#boxes-as-objects) |
| Change, replace, or delete text           | Type, delete and replace in a text box, reflowed inside it             | Editing | built so far: typed and reflowed, shared live, held for its typist, undone, written into every bake, found and replaced (`usePdfTextEdits.test.ts`, `text-rewrite.test.ts`, `pdf-document-text-typing.spec.ts`, `usePdfTextBoxHold.test.tsx`, `PdfPageTextEditing.held.test.tsx`, `concurrent-changes.test.ts`, `pdf-document-text-together.spec.ts`, `box-replace.test.ts`, `pdf-replace.test.ts`, `usePdfReplace.test.tsx`, `pdf-document-text-replace.spec.ts`); the rest: Phase 12 | [Editing text](editing-text.md#typing)           |
| Format text                               | Font, size, weight, colour, alignment, spacing, scale                  | Editing | built (`text-format.test.ts`, `box-faces.test.ts`, `page-fonts.test.ts`, `text-edits.test.ts`, `text-rewrite.test.ts`, `usePdfTextFormat.test.ts`, `usePdfTextSpacing.test.ts`, `PdfTextSpacingPanel.test.tsx`, `pdf-document-text-format.spec.ts`, `pdf-document-text-font.spec.ts`)                                                                                                                                                                                                  | [Editing text](editing-text.md#formatting)       |
| Adjust text boxes                         | Move, resize, rotate, split and join text boxes                        | Editing | built (`box-place.test.ts`, `text-rewrite.test.ts`, `PdfPageTextObjects.test.tsx`, `pdf-document-text-box-objects.spec.ts`, `text-box-grouping.test.ts`, `usePdfTextGrouping.test.ts`, `PdfPageTextEditing.join.test.tsx`, `pdf-document-text-split-join.spec.ts`)                                                                                                                                                                                                                     | [Editing text](editing-text.md#boxes-as-objects) |
| Set default fonts                         | The default font for new text and for characters a file's font lacks   | Editing | built (`pdf-default-font.test.ts`, `usePdfTextEdits.test.ts`, `box-faces.test.ts`, `pdf-text-box-add.test.ts`)                                                                                                                                                                                                                                                                                                                                                                         | [Editing text](editing-text.md#formatting)       |
| Edit numbered or bulleted lists           | Bulleted and numbered items continue, renumber and indent              | Editing | built (`box-lists.test.ts`, `box-layout.test.ts`, `text-edits.test.ts`, `text-rewrite.test.ts`, `pdf-text-list.test.ts`, `PdfPageTextEditing.lists.test.tsx`, `pdf-document-text-lists.spec.ts`)                                                                                                                                                                                                                                                                                       | [Editing text](editing-text.md#typing)           |
| Check spellings and manage accepted words | The browser's spelling while typing; a document-wide check is left out | Editing | built, in part (`text-box-language.test.ts`, `read-text-boxes.test.ts`, `PdfPageTextEditing.lists.test.tsx`, `pdf-document-text-lists.spec.ts`)                                                                                                                                                                                                                                                                                                                                        | [Editing text](editing-text.md#typing)           |

## Edit images or objects

| Topic                                  | Rule                                                                                                 | Mode    | Status                                                                                                                                                                                                                                                           | Spec                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Add images                             | Add a picture, kept in its own encoding, with alternative text                                       | Editing | built (`added-picture.test.ts`, `object-pictures.test.ts`, `pdf-page-picture.test.ts`, `usePdfPictures.test.ts`, `pdf-document-objects.spec.ts`)                                                                                                                 | [Objects](objects.md#pictures)                        |
| Modify images                          | Replace, move, resize, rotate, flip, crop                                                            | Editing | built (`object-place.test.ts`, `object-edits.test.ts`, `object-pictures.test.ts`, `PdfPageObjects.test.tsx`, `pdf-object-gesture.test.ts`, `usePdfObjectActions.test.ts`, `usePdfObjectEdits.test.ts`, `usePdfPictures.test.ts`, `pdf-document-objects.spec.ts`) | [Objects](objects.md#pictures)                        |
| Edit images with external applications | Editing a picture in another program; Replace takes the result                                       |         | left out (F5)                                                                                                                                                                                                                                                    | [Objects](objects.md#pictures)                        |
| Add objects                            | A button is a field, for resetting fields or going to a page; adding video, sound and 3D is left out | Editing | specified, in part (Phase 15)                                                                                                                                                                                                                                    | [Building fields](building-fields.md#the-field-tools) |
| Delete images                          | Delete a picture from the page                                                                       | Editing | built (`object-edits.test.ts`, `usePdfObjectEdits.test.ts`, `PdfPageObjects.test.tsx`, `pdf-document-objects.spec.ts`)                                                                                                                                           | [Objects](objects.md#pictures)                        |

## Adobe Express

| Topic                                                      | Rule                  | Mode | Status        | Spec |
| ---------------------------------------------------------- | --------------------- | ---- | ------------- | ---- |
| Adobe Express in Acrobat overview                          | Another Adobe product |      | left out (F5) |      |
| Generate AI images from text                               | Another Adobe product |      | left out (F5) |      |
| Stylize PDFs using Adobe Express design tools              | Another Adobe product |      | left out (F5) |      |
| Design PDFs using Adobe Express                            | Another Adobe product |      | left out (F5) |      |
| Edit images with Adobe Express in Acrobat                  | Another Adobe product |      | left out (F5) |      |
| Create marketing documents using Adobe Express             | Another Adobe product |      | left out (F5) |      |
| About cover pages in Acrobat                               | Another Adobe product |      | left out (F5) |      |
| Generate a cover page                                      | Another Adobe product |      | left out (F5) |      |
| Create designs with Adobe Express in Acrobat               | Another Adobe product |      | left out (F5) |      |
| About creating designs with Adobe Express in Adobe Acrobat | Another Adobe product |      | left out (F5) |      |
| Stylize PDFs with Adobe Express templates                  | Another Adobe product |      | left out (F5) |      |
| Translate text using Adobe Express in Acrobat              | Another Adobe product |      | left out (F5) |      |

## Links and attachments

| Topic                           | Rule                                                                                                                      | Mode    | Status                                                                                                                                                                                                | Spec                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Add links to PDFs               | A link to a page view, a named place, a web address or a LiveDoc document; a link that opens a file on a disk is left out | Editing | built (`added-link.test.ts`, `write-links.test.ts`, `usePdfLinkTool.test.tsx`, `usePdfLinkTool.text.test.tsx`, `page-addresses.test.ts`, `usePdfAddressLinks.test.tsx`, `pdf-document-links.spec.ts`) | [Objects](objects.md#links)                        |
| Add attachments to PDFs         | Embed a file in the PDF                                                                                                   | Editing | specified (Phase 15)                                                                                                                                                                                  | [Document tools](document-tools.md#embedded-files) |
| Change link formatting in PDFs  | Invisible or a visible rectangle, with its line; locked or not                                                            | Editing | built (`link-look.test.ts`, `write-links.test.ts`, `usePdfLinkProperties.test.tsx`, `PdfPageLinkLooks.test.tsx`, `pdf-document-links.spec.ts`)                                                        | [Objects](objects.md#links)                        |
| Move or resize a link rectangle | Move and resize a link's rectangle                                                                                        | Editing | built (`pdf-link-place.test.ts`, `PdfPageLinkTool.test.tsx`, `pdf-document-links.spec.ts`)                                                                                                            | [Objects](objects.md#links)                        |
| Open attachments in PDFs        | Listed and saved by a person; an embedded PDF opens as a new PDF document; searching inside embedded files is left out    | Viewing | built, in part (`PdfEmbeddedFilesPanel.test.tsx`, `open-embedded-pdf.test.ts`, `pdf-document-panels.spec.ts`)                                                                                         | [Security](security.md#embedded-files)             |
| Link to destinations            | A link to a named place                                                                                                   | Editing | built (`named-place.test.ts`, `write-places.test.ts`, `pdf-link-editing.test.ts`, `usePdfLinkTool.test.tsx`, `pdf-document-places.spec.ts`)                                                           | [Objects](objects.md#named-places)                 |
| Manage link destinations        | Named places listed, added, renamed, deleted                                                                              | Editing | built (`named-place.test.ts`, `read-places.test.ts`, `usePdfPlaceEditing.test.tsx`, `PdfPlacesList.test.tsx`, `pdf-document-places.spec.ts`)                                                          | [Objects](objects.md#named-places)                 |

## PDF properties

| Topic                                     | Rule                                                                                                            | Mode    | Status             | Spec                                           |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------- | ------------------ | ---------------------------------------------- |
| Document properties and metadata overview | Description, Security, Fonts and Size                                                                           | Viewing | specified          | [Document tools](document-tools.md#properties) |
| Create document properties                | Custom properties by name and value                                                                             | Editing | specified          | [Document tools](document-tools.md#properties) |
| Edit document metadata                    | Title, author, subject, keywords, written to both metadata homes; importing and exporting XMP files is left out | Editing | specified, in part | [Document tools](document-tools.md#properties) |
| View document metadata                    | Properties, and the file's XMP as a read-only tree, for everyone who reads the document                         | Viewing | specified          | [Document tools](document-tools.md#properties) |

## Organise pages

| Topic                               | Rule                                                                                       | Mode      | Status                                                                                                                                                                                                                                                                                                                                                                  | Spec                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Delete pages in PDFs                | Delete pages; their marks return on undo                                                   | Editing   | built (`page-order.test.ts`, `remove-pages.test.ts`, `pdf-page-delete.test.ts`, `usePdfPageDeletes.test.tsx`, `PdfOrganiseView.test.tsx`, `pdf-document-page-delete.spec.ts`, `pdf-document-organise-view.spec.ts`)                                                                                                                                                     | [Organising pages](organising-pages.md#deleting-extracting-and-replacing) |
| Move or copy pages within PDFs      | Drag, cut and paste, duplicate, reverse                                                    | Editing   | built (`page-order.test.ts`, `pdf-page-move.test.ts`, `insert-pages.test.ts`, `pdf-page-insert.test.ts`, `pdf-page-reverse.test.ts`, `usePdfPageClipboard.test.tsx`, `usePdfPageMoves.test.tsx`, `usePdfPageInserts.test.tsx`, `PdfOrganiseView.test.tsx`, `pdf-document-page-order.spec.ts`, `pdf-document-page-insert.spec.ts`, `pdf-document-organise-view.spec.ts`) | [Organising pages](organising-pages.md#moving-and-duplicating)            |
| Move or copy pages between two PDFs | Copy and move pages between two PDF documents                                              | Editing   | specified                                                                                                                                                                                                                                                                                                                                                               | [Organising pages](organising-pages.md#moving-and-duplicating)            |
| Rotate pages in PDFs                | Rotate pages in the file; View rotates one person's view                                   | Editing   | built (`page-order.test.ts`, `pdf-page-turn.test.ts`, `usePdfPageTurns.test.tsx`, `pdf-document-page-rotate.spec.ts`, `pdf-document-organise-view.spec.ts`)                                                                                                                                                                                                             | [Organising pages](organising-pages.md#rotating-cropping-and-resizing)    |
| Replace pages in PDFs               | Replace page content from a PDF or a picture, keeping what sits on top                     | Editing   | specified                                                                                                                                                                                                                                                                                                                                                               | [Organising pages](organising-pages.md#deleting-extracting-and-replacing) |
| Renumber pages in PDFs              | Page labels by range, style, prefix and start                                              | Editing   | built (`page-labels.test.ts`, `page-labels-file.test.ts`, `pdf-page-labels.test.ts`, `usePdfPageLabels.test.tsx`, `pdf-document-page-labels.spec.ts`)                                                                                                                                                                                                                   | [Organising pages](organising-pages.md#page-labels)                       |
| Split PDFs                          | Split by pages, bookmarks, size or chosen places (the pages selected in the organise view) | Reviewing | built (`keep-pages.test.ts`, `pdf-page-split.test.ts`, `usePdfPageSplits.test.tsx`, `PdfPageSplitDialogs.test.tsx`, `pdf-pages-documents.test.ts`, `pdf-document-page-split.spec.ts`)                                                                                                                                                                                   | [Organising pages](organising-pages.md#splitting)                         |
| Extract pages from PDFs             | Extract pages as new PDF documents, one or one a page, beside the source                   | Reviewing | built (`keep-pages.test.ts`, `pdf-page-extract.test.ts`, `usePdfPageExtracts.test.tsx`, `PdfPageExtractDialogs.test.tsx`, `open-pdf-file.test.ts`, `pdf-document-page-extract.spec.ts`)                                                                                                                                                                                 | [Organising pages](organising-pages.md#deleting-extracting-and-replacing) |
| Crop pages in PDFs                  | Crop by box or margins; what is cropped is hidden, not removed                             | Editing   | built (`page-boxes.test.ts`, `page-crop.test.ts`, `pdf-page-crop.test.ts`, `usePdfPageCrops.test.tsx`, `PdfPageCropDialogs.test.tsx`, `PdfPageCropTool.test.tsx`, `pdf-document-page-crop.spec.ts`)                                                                                                                                                                     | [Organising pages](organising-pages.md#rotating-cropping-and-resizing)    |

## Backgrounds and watermarks

| Topic                       | Rule                                                                                                | Mode    | Status             | Spec                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ------- | ------------------ | ----------------------------------------------- |
| Add watermarks to PDFs      | Text or picture, rotation, opacity, behind or in front, by pages; several files at once is left out | Editing | specified, in part | [Document tools](document-tools.md#watermarks)  |
| Remove watermarks           | Remove a watermark; several files at once is left out                                               | Editing | specified, in part | [Document tools](document-tools.md#watermarks)  |
| Update watermarks           | Update a watermark, another program's included                                                      | Editing | specified          | [Document tools](document-tools.md#watermarks)  |
| Add backgrounds to PDFs     | A colour or picture behind everything; several files at once is left out                            | Editing | specified, in part | [Document tools](document-tools.md#backgrounds) |
| Remove background from PDFs | Remove the background                                                                               | Editing | specified          | [Document tools](document-tools.md#backgrounds) |
| Update backgrounds in PDFs  | Update the background                                                                               | Editing | specified          | [Document tools](document-tools.md#backgrounds) |

## Headers and footers

| Topic                              | Rule                                                                                    | Mode    | Status             | Spec                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ------- | ------------------ | ------------------------------------------------------- |
| Add headers and footers to PDFs    | Six boxes of text and tokens, by pages, with presets; several files at once is left out | Editing | specified, in part | [Document tools](document-tools.md#headers-and-footers) |
| Remove headers and footers         | Remove headers and footers; several files at once is left out                           | Editing | specified, in part | [Document tools](document-tools.md#headers-and-footers) |
| Add page numbers to PDFs           | Page numbers in a style and pattern                                                     | Editing | specified          | [Document tools](document-tools.md#headers-and-footers) |
| Modify headers and footers in PDFs | Update headers and footers                                                              | Editing | specified          | [Document tools](document-tools.md#headers-and-footers) |

## Bates numbering

| Topic                                                     | Rule                                                           | Mode    | Status         | Spec                                                |
| --------------------------------------------------------- | -------------------------------------------------------------- | ------- | -------------- | --------------------------------------------------- |
| Add Bates numbering in Acrobat Pro                        | Bates numbering; such numbers in a file are page content, kept | Editing | left out (F14) | [Organising pages](organising-pages.md#page-labels) |
| Add Bates numbering to existing file names in Acrobat Pro | Bates numbering; such numbers in a file are page content, kept | Editing | left out (F14) | [Organising pages](organising-pages.md#page-labels) |
| Remove Bates numbering in Acrobat Pro                     | Bates numbering; such numbers in a file are page content, kept | Editing | left out (F14) | [Organising pages](organising-pages.md#page-labels) |
| Search for Bates-numbered PDFs in Acrobat Pro             | Bates numbering; such numbers in a file are page content, kept | Editing | left out (F14) | [Organising pages](organising-pages.md#page-labels) |

## Combine files

| Topic                                   | Rule                                                                                              | Mode    | Status                                                                                                                                                                                                                                                                                                                                                                                | Spec                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Combine files into one PDF              | Several PDFs and LiveDoc documents into a new PDF document; other files join once open in LiveDoc | Editing | built so far: this PDF, PDF files from the computer, and PDF documents, canvas tabs and spreadsheets added as LiveDoc documents (`combine-pdfs.test.ts`, `pdf-combine-files.test.ts`, `pdf-combine-documents.test.ts`, `pdf-combine-spreadsheet.test.ts`, `usePdfCombineFiles.test.tsx`, `PdfCombineFilesDialogs.test.tsx`, `pdf-document-combine-files.spec.ts`); the rest: Phase 14 | [Organising pages](organising-pages.md#inserting) |
| Rearrange or resize combined files      | Order and page ranges set before combining                                                        | Editing | built (`pdf-combine-files.test.ts`, `PdfCombineFilesDialogs.test.tsx`, `pdf-document-combine-files.spec.ts`)                                                                                                                                                                                                                                                                          | [Organising pages](organising-pages.md#inserting) |
| Insert one PDF into another             | Insert a PDF's pages                                                                              | Editing | specified                                                                                                                                                                                                                                                                                                                                                                             | [Organising pages](organising-pages.md#inserting) |
| Insert a blank page into a PDF          | Insert a blank page                                                                               | Editing | built (`insert-pages.test.ts`, `pdf-page-insert.test.ts`, `usePdfPageInserts.test.tsx`, `pdf-document-page-insert.spec.ts`)                                                                                                                                                                                                                                                           | [Organising pages](organising-pages.md#inserting) |
| Insert web pages into a PDF             | Inserting a web page by its address                                                               |         | left out (F5)                                                                                                                                                                                                                                                                                                                                                                         | [Organising pages](organising-pages.md#inserting) |
| Insert a clipboard selection into a PDF | A copied picture or copied text becomes pages                                                     | Editing | specified                                                                                                                                                                                                                                                                                                                                                                             | [Organising pages](organising-pages.md#inserting) |
| Embed PDFs in OLE container documents   | OLE containers are a desktop technology                                                           |         | left out (F5)                                                                                                                                                                                                                                                                                                                                                                         |                                                   |

## PDF layers

| Topic                    | Rule                                                                                   | Mode    | Status                                                                                                | Spec                                                 |
| ------------------------ | -------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| PDF layers overview      | A file's PDF layers are listed                                                         | Viewing | built (`PdfLayersPanel.test.tsx`, `pdf-document-panels.spec.ts`)                                      | [Reading surface](reading-surface.md#the-left-panel) |
| Import files as layers   | Authoring PDF layers                                                                   |         | left out (F14)                                                                                        | [Reading surface](reading-surface.md#the-left-panel) |
| Manage PDF layers        | Show and hide a PDF layer, for one person; renaming, locking and deleting are left out | Viewing | built, in part (`usePdfLayerView.test.tsx`, `PdfLayersPanel.test.tsx`, `pdf-document-panels.spec.ts`) | [Reading surface](reading-surface.md#the-left-panel) |
| Reorder PDF layers       | Authoring PDF layers                                                                   |         | left out (F14)                                                                                        | [Reading surface](reading-surface.md#the-left-panel) |
| Edit layer properties    | Authoring PDF layers                                                                   |         | left out (F14)                                                                                        | [Reading surface](reading-surface.md#the-left-panel) |
| Add layer navigation     | An action that sets a PDF layer's state is never performed                             |         | left out (F14)                                                                                        | [Security](security.md#links-and-actions)            |
| Merge and flatten layers | A flattened download merges PDF layers as shown                                        | Editing | specified, in part (Phase 15)                                                                         | [Document tools](document-tools.md#flattening)       |

## Geospatial PDFs

| Topic                                            | Rule                                    | Mode | Status         | Spec |
| ------------------------------------------------ | --------------------------------------- | ---- | -------------- | ---- |
| Geospatial PDFs overview                         | Measuring on maps; the pages still draw |      | left out (F14) |      |
| Create geospatial PDFs                           | Measuring on maps; the pages still draw |      | left out (F14) |      |
| Import shapefiles to geospatial PDFs             | Measuring on maps; the pages still draw |      | left out (F14) |      |
| Find map locations on geospatial PDFs            | Measuring on maps; the pages still draw |      | left out (F14) |      |
| Calculate distances and areas on geospatial PDFs | Measuring on maps; the pages still draw |      | left out (F14) |      |
| Customize geospatial measurements                | Measuring on maps; the pages still draw |      | left out (F14) |      |
| Export geospatial markups                        | Measuring on maps; the pages still draw |      | left out (F14) |      |

## PDF actions

| Topic                          | Rule                                                                                     | Mode    | Status                                                                                                                                                                   | Spec                                      |
| ------------------------------ | ---------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| PDF actions overview           | Go to a place and open a web address are followed; every other action is never performed | Viewing | built, in part (`link-target.test.ts`, `pdf-link.test.ts`, `PdfLinkDialog.test.tsx`, `pdf-document-text.spec.ts`)                                                        | [Security](security.md#links-and-actions) |
| Add actions to PDF elements    | A link or bookmark goes to a place or an address; no other action is made                | Editing | built so far: a link to a place or an address (`added-link.test.ts`, `write-links.test.ts`, `usePdfLinkTool.test.tsx`, `pdf-document-links.spec.ts`); the rest: Phase 15 | [Objects](objects.md#links)               |
| Add actions to page thumbnails | Page actions are never performed, and none is made                                       |         | left out (F14)                                                                                                                                                           | [Security](security.md#links-and-actions) |

## About signatures

| Topic                                      | Rule                                                                    | Mode      | Status                                                                                               | Spec                                            |
| ------------------------------------------ | ----------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Digital signatures overview                | A certificate signature over the file's bytes                           | Reviewing | built (`certificate-signing.test.ts`, `pdf-document-certificate-signing.spec.ts`)                    | [Signing](signing.md#certificate-signatures)    |
| E-signatures overview                      | A drawn signature: draw, type or upload                                 | Reviewing | built (`pdf-document-drawn-signature.spec.ts`)                                                       | [Signing](signing.md#drawn-signatures)          |
| Prepare for certified digital signing      | Certify with what may change afterwards                                 | Reviewing | built (`certificate-certify.test.ts`, `certified-changes.test.ts`, `pdf-document-certified.spec.ts`) | [Signing](signing.md#certified-files)           |
| Permissions and limitations of signed PDFs | Reviewing keeps signatures valid; Editing breaks them and says so first | Reviewing | built (`writing.test.ts`, `pdf-document-certified.spec.ts`, `pdf-document-edit-anyway.spec.ts`)      | [Signing](signing.md#changes-after-a-signature) |

## Request e-signatures

| Topic                          | Rule                                 | Mode | Status        | Spec                  |
| ------------------------------ | ------------------------------------ | ---- | ------------- | --------------------- |
| Send documents for e-signature | Sending a document out for signature |      | left out (C4) | [Signing](signing.md) |
| Request e-signatures in bulk   | Sending a document out for signature |      | left out (C4) | [Signing](signing.md) |
| Manage agreements              | Sending a document out for signature |      | left out (C4) | [Signing](signing.md) |
| Manage agreements sent in bulk | Sending a document out for signature |      | left out (C4) | [Signing](signing.md) |

## Manage digital signatures

| Topic                                             | Rule                                                                                    | Mode      | Status                                                                                        | Spec                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Certify PDFs                                      | Certify a PDF                                                                           | Reviewing | built (`certificate-certify.test.ts`, `CertificateSignatureDialog.test.tsx`)                  | [Signing](signing.md#certified-files)              |
| Compare signed document versions                  | View a signed version and compare it with now                                           | Viewing   | built so far: View signed version (`pdf-document-signed-version.spec.ts`); the rest: Phase 15 | [Signing](signing.md#the-signatures-panel)         |
| Validate digital signatures                       | Intact or not, what it covers, whom the certificate names, what LiveDoc has not checked | Viewing   | built (`pdf-document-signatures.spec.ts`)                                                     | [Signing](signing.md#the-signatures-panel)         |
| View signed and certified PDF portfolios          | Portfolios are kept untouched; their files are listed                                   |           | left out (F14)                                                                                | [Document tools](document-tools.md#embedded-files) |
| Set certificate trust level                       | A browser holds no list of trusted issuers; LiveDoc says it has not checked             |           | left out (F5)                                                                                 | [Signing](signing.md#the-signatures-panel)         |
| Set preferences for validating digital signatures | The check is one fixed check, with no preferences                                       |           | left out (F5)                                                                                 | [Signing](signing.md#the-signatures-panel)         |

## Fill and sign documents

| Topic                                    | Rule                                                                                  | Mode      | Status                                                                                                       | Spec                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| E-sign agreements                        | Place a drawn signature or initials                                                   | Reviewing | built (`pdf-document-drawn-signature.spec.ts`)                                                               | [Signing](signing.md#drawn-signatures)       |
| Add digital signatures                   | Sign with a certificate file read in the browser                                      | Reviewing | built (`certificate-signing.test.ts`, `pdf-document-certificate-signing.spec.ts`)                            | [Signing](signing.md#certificate-signatures) |
| Personalize digital signatures           | The visible appearance: name, date, reason, place, a graphic                          | Reviewing | built (`certificate-signing-visible.test.ts`, `pdf-document-certificate-signing.spec.ts`)                    | [Signing](signing.md#certificate-signatures) |
| Modify e-signatures                      | Move, resize, delete and manage kept signatures                                       | Reviewing | built (`pdf-document-drawn-signature.spec.ts`)                                                               | [Signing](signing.md#drawn-signatures)       |
| Add time stamps                          | A trusted time stamp on a signature, or alone, where the host configured an authority | Reviewing | built, in part (`certificate-signing-time-stamp.test.ts`, `pdf-document-certificate-time-stamp.spec.ts`)     | [Signing](signing.md#certificate-signatures) |
| Add verification information             | Verification information at signing or after, where the host configured an authority  | Reviewing | built, in part (`certificate-signing-verification.test.ts`, `pdf-document-verification-information.spec.ts`) | [Signing](signing.md#certificate-signatures) |
| Set up roaming ID accounts               | Certificates held by a service                                                        |           | left out (C4)                                                                                                | [Signing](signing.md)                        |
| Manage certificates on directory servers | Certificate directory servers                                                         |           | left out (F5)                                                                                                | [Signing](signing.md)                        |

## PDF Spaces

| Topic                                               | Rule                       | Mode | Status        | Spec |
| --------------------------------------------------- | -------------------------- | ---- | ------------- | ---- |
| Unlock AI-powered productivity with PDF Spaces      | An Adobe workspace product |      | left out (F5) |      |
| Create PDF Spaces                                   | An Adobe workspace product |      | left out (F5) |      |
| Get smarter insights with personalized AI Assistant | An Adobe workspace product |      | left out (F5) |      |
| View citations in responses                         | An Adobe workspace product |      | left out (F5) |      |
| Collaborating on PDF Spaces                         | An Adobe workspace product |      | left out (F5) |      |
| Share PDF Spaces                                    | An Adobe workspace product |      | left out (F5) |      |
| Review PDF Spaces                                   | An Adobe workspace product |      | left out (F5) |      |
| Supported file formats and limitations              | An Adobe workspace product |      | left out (F5) |      |
| PDF Spaces FAQ                                      | An Adobe workspace product |      | left out (F5) |      |
| Send PDF Spaces as links in emails                  | An Adobe workspace product |      | left out (F5) |      |
| Customize PDF Spaces Overview                       | An Adobe workspace product |      | left out (F5) |      |

## Forms: basics

| Topic                 | Rule                                                                                   | Mode      | Status                                                                                                                                                         | Spec                        |
| --------------------- | -------------------------------------------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| PDF forms overview    | A PDF's fields, filled together                                                        | Reviewing | built (`PdfPageFields.test.tsx`, `usePdfFieldFilling.test.tsx`, `pdf-document-fields.spec.ts`)                                                                 | [Fields](fields.md)         |
| PDF forms preferences | Highlight fields and remembered entries; Acrobat's other form preferences are left out | Reviewing | built, in part (`usePdfFieldHighlight.test.tsx`, `usePdfRememberedEntries.test.tsx`, `pdf-document-fields.spec.ts`, `pdf-document-remembered-entries.spec.ts`) | [Fields](fields.md#filling) |

## Forms: create

| Topic                                                                  | Rule                                                                                   | Mode    | Status             | Spec                                                           |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------- | ------------------ | -------------------------------------------------------------- |
| Convert documents to PDF forms                                         | Detect fields proposes a field for each blank, made only when ticked                   | Editing | specified          | [Building fields](building-fields.md#detecting-fields)         |
| Create PDF forms from scratch                                          | Every field type, drawn or placed, on any PDF; starting from a blank page waits on F12 | Editing | specified, in part | [Building fields](building-fields.md#the-field-tools)          |
| Align form fields                                                      | Align, centre, distribute, match size                                                  | Editing | specified          | [Building fields](building-fields.md#arranging-fields)         |
| Copy form fields                                                       | Duplicate, multiple copies, across pages                                               | Editing | specified          | [Building fields](building-fields.md#arranging-fields)         |
| Move form fields                                                       | Move a field                                                                           | Editing | specified          | [Building fields](building-fields.md#arranging-fields)         |
| Resize form fields                                                     | Resize a field                                                                         | Editing | specified          | [Building fields](building-fields.md#arranging-fields)         |
| Select multiple form fields                                            | Select several fields                                                                  | Editing | specified          | [Building fields](building-fields.md#arranging-fields)         |
| Enable filling and saving rights in PDF forms for Acrobat Reader users | Needs Adobe's own signing key                                                          |         | left out (F5)      | [Building fields](building-fields.md#together-and-in-the-file) |

## Forms: fill and sign

| Topic                                | Rule                                                               | Mode      | Status                                                                                                                                                                             | Spec                                           |
| ------------------------------------ | ------------------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Check if a PDF form is fillable      | A notice says whether a PDF has fields; fields are highlighted     | Reviewing | built (`usePdfNoFieldsNotice.test.tsx`, `usePdfFieldHighlight.test.tsx`, `pdf-document-fill-marks.spec.ts`, `pdf-document-fields.spec.ts`)                                         | [Fields](fields.md#filling)                    |
| Fill and sign forms                  | Fill every field type, checked as each is left                     | Reviewing | built (`PdfPageFields.test.tsx`, `pdf-field-fill.test.ts`, `pdf-document-fields.spec.ts`, `pdf-document-scripts.spec.ts`)                                                          | [Fields](fields.md#filling)                    |
| Fill and sign flat forms             | Text, tick, cross, dot, circle and line on a PDF with no fields    | Reviewing | built (`fill-mark.test.ts`, `typed-layout.test.ts`, `pdf-document-fill-marks.spec.ts`)                                                                                             | [Fields](fields.md#a-pdf-with-no-fields)       |
| Fill forms automatically             | Remembered entries, off until turned on, kept in this browser only | Reviewing | built (`pdf-remembered-entries.test.ts`, `usePdfRememberedEntries.test.tsx`, `SettingsForgetPdfEntriesRow.test.tsx`, `pdf-document-remembered-entries.spec.ts`)                    | [Fields](fields.md#filling)                    |
| Check security settings in PDF forms | Properties > Security says what the file allows                    | Viewing   | built so far: what a file forbids is said as it opens, drawn for Viewing until its permissions password (`pdf-limits.test.ts`, `pdf-document-opening.spec.ts`); the rest: Phase 15 | [Document tools](document-tools.md#properties) |

## Forms: customise fields

| Topic                                  | Rule                                                                                                                       | Mode    | Status             | Spec                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------ | --------------------------------------------------------------------- |
| Change form field settings             | A field's properties in the side panel                                                                                     | Editing | specified          | [Building fields](building-fields.md#properties)                      |
| Form fields general settings           | General: name, type, locked, tooltip, visibility, read-only, required; the Actions tab is left out but for reset and go to | Editing | specified, in part | [Building fields](building-fields.md#properties)                      |
| Field specific properties              | Options by field type                                                                                                      | Editing | specified          | [Building fields](building-fields.md#properties)                      |
| Field formatting options               | Number, percentage, date, time and special formats                                                                         | Editing | specified          | [Building fields](building-fields.md#properties)                      |
| Configure form fields for calculations | Sum, product, average, minimum, maximum and simple formulas; custom scripts are never written                              | Editing | specified, in part | [Building fields](building-fields.md#properties)                      |
| Set form field navigation              | Tab order by rows, columns, structure or by hand                                                                           | Editing | specified          | [Building fields](building-fields.md#tab-order-and-calculation-order) |

## Forms: barcodes

| Topic                            | Rule                                                      | Mode    | Status         | Spec                                        |
| -------------------------------- | --------------------------------------------------------- | ------- | -------------- | ------------------------------------------- |
| Barcodes overview                | Barcode fields; one in a file is shown and kept untouched | Editing | left out (F14) | [Fields](fields.md#what-a-files-fields-are) |
| Add and test barcode fields      | Barcode fields; one in a file is shown and kept untouched | Editing | left out (F14) | [Fields](fields.md#what-a-files-fields-are) |
| Manage custom barcode parameters | Barcode fields; one in a file is shown and kept untouched | Editing | left out (F14) | [Fields](fields.md#what-a-files-fields-are) |
| Customize barcode fields         | Barcode fields; one in a file is shown and kept untouched | Editing | left out (F14) | [Fields](fields.md#what-a-files-fields-are) |

## Forms: share

| Topic                               | Rule                                                  | Mode      | Status                                                                               | Spec                                                      |
| ----------------------------------- | ----------------------------------------------------- | --------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Share PDF forms                     | Share the document; a Participant fills and signs     | Files     | built (`pdf-document-fields.spec.ts`, `pdf-document-certificate-signing.spec.ts`)    | [PDF document](pdf-document.md#share-roles)               |
| Track shared PDF forms              | Collecting many people's answers is a Form tab's work |           | left out (F5)                                                                        | [Fields](fields.md#field-data)                            |
| Send PDF forms for e-signature      | Sending a document out for signature                  |           | left out (C4)                                                                        | [Signing](signing.md)                                     |
| Share certified copies of PDF forms | Certify, then share the document                      | Reviewing | built, in part (`pdf-document-certified.spec.ts`)                                    | [Signing](signing.md#certified-files)                     |
| Print PDF forms                     | Print with field values or blank                      | Viewing   | built (`pdf-print.test.ts`, `PdfPrintDialog.test.tsx`, `pdf-document-print.spec.ts`) | [Files, print and sync](files-print-and-sync.md#printing) |

## Share documents

| Topic                                             | Rule                                                                                                                                   | Mode  | Status                                                                                           | Spec                                                   |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Share links to PDFs                               | LiveDoc's share dialog: a link for each role, with a lifetime and a share password; links limited to invited people are left out       | Files | built, in part (`ShareDialog.test.tsx`, `SharePasswordSection.test.tsx`, `share-button.spec.ts`) | [PDF document](pdf-document.md#share-roles)            |
| Manage access to the shared file                  | Requests for access, accepted or declined; a share link's role is the access, changed or revoked by the owner                          |       | left out (F5)                                                                                    | [PDF document](pdf-document.md#share-roles)            |
| Share PDFs via email                              | Email this file as an attachment, where the host has email configured; a link is copied from the share dialog into a person's own mail | Files | specified, in part (waits on the shared Email this file slice, after Phase 9)                    | [Files, print and sync](files-print-and-sync.md#email) |
| About reviewing on internal servers               | Review servers; a LiveDoc document is reviewed live                                                                                    |       | left out (F5)                                                                                    | [Comments](comments.md#in-the-file)                    |
| Send PDFs for review via internal servers         | Review servers; a LiveDoc document is reviewed live                                                                                    |       | left out (F5)                                                                                    | [Comments](comments.md#in-the-file)                    |
| Enable commenting for Reader users in Acrobat Pro | Needs Adobe's own key; anyone with a Participant link reviews                                                                          |       | left out (F5)                                                                                    | [PDF document](pdf-document.md#share-roles)            |

## Comment preferences

| Topic                             | Rule                                                                                     | Mode      | Status                                                                                                                                                                                                      | Spec                              |
| --------------------------------- | ---------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Change author name on comments    | A comment's author is the person's display name; a comment is never given another author | Reviewing | built, in part (`level-asked.test.ts`, `usePdfThreads.test.tsx`, `pdf-document-comments.spec.ts`)                                                                                                           | [Comments](comments.md#authors)   |
| Set comment properties            | A mark's subject, look, a note's glyph, its history, and making its look the default     | Reviewing | built (`pdf-mark-properties.test.ts`, `usePdfMarkProperties.test.tsx`, `PdfMarkPropertiesPanel.test.tsx`, `thread-states.test.ts`, `pdf-document-mark-properties.spec.ts`, `pdf-document-comments.spec.ts`) | [Marks](marks.md#changing-a-mark) |
| Set or change text box properties | A Text mark's font, size, colour and alignment                                           | Reviewing | built (`pdf-mark-restyle.test.ts`, `usePdfMarkRestyle.test.tsx`, `pdf-document-mark-select.spec.ts`)                                                                                                        | [Marks](marks.md#changing-a-mark) |

## Review documents

| Topic                                           | Rule                                                                                     | Mode      | Status                                                                                                                                                                                                                          | Spec                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Insert text                                     | An Insert text mark                                                                      | Reviewing | built (`insert-place.test.ts`, `mark.test.ts`, `read-as-mark.test.ts`, `pdf-insert-text.test.ts`, `usePdfThreads.test.tsx`, `pdf-document-comments.spec.ts`)                                                                    | [Marks](marks.md#kinds)                     |
| Replace text                                    | A Replace text mark                                                                      | Reviewing | built (`insert-place.test.ts`, `read-as-mark.test.ts`, `pdf-insert-text.test.ts`, `usePdfThreads.test.tsx`, `pdf-document-comments.spec.ts`)                                                                                    | [Marks](marks.md#kinds)                     |
| Add attachments as comments                     | A Pinned file mark                                                                       | Reviewing | built (`mark.test.ts`, `read-as-mark.test.ts`, `pdf-pinned-file.test.ts`, `usePdfPinnedFileTool.test.tsx`, `PdfMarkPropertiesPanel.test.tsx`, `pdf-document-comments.spec.ts`)                                                  | [Marks](marks.md#kinds)                     |
| Add comments in callouts                        | A Callout mark                                                                           | Reviewing | built (`typed-layout.test.ts`, `PdfPageTyping.test.tsx`, `pdf-document-typing.spec.ts`)                                                                                                                                         | [Marks](marks.md#kinds)                     |
| Add comments to selected text or images         | Comment on selected text or an area                                                      | Reviewing | built (`usePdfThreads.test.tsx`, `pdf-comment-rows.test.ts`, `write-threads.test.ts`, `pdf-document-comments.spec.ts`)                                                                                                          | [Comments](comments.md#anchors)             |
| Add markups                                     | Highlight, underline, strikethrough, squiggly underline                                  | Reviewing | built (`mark-drawing.test.ts`, `usePdfMarkTools.test.tsx`, `pdf-document-text-marks.spec.ts`)                                                                                                                                   | [Marks](marks.md#kinds)                     |
| Change markup colors                            | Colours from the one colour picker                                                       | Reviewing | built (`pdf-mark-looks.test.tsx`, `pdf-mark-restyle.test.ts`, `usePdfMarkRestyle.test.tsx`, `pdf-document-text-marks.spec.ts`, `pdf-document-mark-select.spec.ts`)                                                              | [Marks](marks.md#changing-a-mark)           |
| Add comments using sticky notes or chat bubbles | A Note mark                                                                              | Reviewing | built (`note-glyphs.test.ts`, `pdf-note.test.ts`, `usePdfThreads.test.tsx`, `pdf-document-comments.spec.ts`)                                                                                                                    | [Marks](marks.md#kinds)                     |
| Add comments in text boxes                      | A Text mark                                                                              | Reviewing | built (`pdf-typed.test.ts`, `PdfPageTyping.test.tsx`, `pdf-document-typing.spec.ts`)                                                                                                                                            | [Marks](marks.md#kinds)                     |
| Add comments to videos in Acrobat Pro           | Media a file embeds is not played                                                        |           | left out (F5)                                                                                                                                                                                                                   | [Marks](marks.md#kinds)                     |
| Add shapes, lines, and freeform drawings        | Drawing with an eraser, line, arrow, rectangle, ellipse, polygon, cloud, connected lines | Reviewing | built (`pdf-drawing.test.ts`, `pdf-shape.test.ts`, `pdf-poly.test.ts`, `usePdfPolyTool.test.tsx`, `mark-erase.test.ts`, `pdf-erase.test.ts`, `PdfPage.test.tsx`, `pdf-document-drawing.spec.ts`, `pdf-document-shapes.spec.ts`) | [Marks](marks.md#kinds)                     |
| Delete comments                                 | Delete a mark; its thread is kept as on deleted content                                  | Reviewing | built (`usePdfMarkSelection.test.tsx`, `pdf-comment-rows.test.ts`, `usePdfThreads.test.tsx`, `pdf-document-mark-select.spec.ts`)                                                                                                | [Marks](marks.md#changing-a-mark)           |
| Edit comments                                   | Edit one's own comment                                                                   | Reviewing | built (`usePdfThreads.test.tsx`, `level-asked.test.ts`, `unconfirmed-threads.test.ts`, `write-threads.test.ts`)                                                                                                                 | [Comments](comments.md#threads)             |
| Group and ungroup comments                      | Group and ungroup marks                                                                  | Reviewing | built (`mark-groups.test.ts`, `engine.test.ts`, `usePdfMarkSelection.test.tsx`, `usePdfThreads.test.tsx`, `pdf-comment-rows.test.ts`, `pdf-document-mark-select.spec.ts`)                                                       | [Marks](marks.md#changing-a-mark)           |
| Join PDF reviews                                | Opening a shared document is joining its review                                          | Reviewing | built (`pdf-document-together.spec.ts`, `level-asked.test.ts`, `pdf-document-comments.spec.ts`)                                                                                                                                 | [PDF document](pdf-document.md#share-roles) |

## Stamps

| Topic                               | Rule                                                                    | Mode      | Status                                                                                                                                                                                         | Spec                                            |
| ----------------------------------- | ----------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Add or modify stamps                | Standard stamps, placed, resized, rotated                               | Reviewing | built (`stamps.test.ts`, `usePdfStampTool.test.tsx`, `mark-turn.test.ts`, `pdf-mark-turns.test.ts`, `pdf-rotate-handle.test.ts`, `pdf-document-stamps.spec.ts`, `pdf-document-rotate.spec.ts`) | [Marks](marks.md#stamps)                        |
| Create custom stamps                | Custom stamps from a picture or a PDF page                              | Reviewing | built (`custom-stamp-picture.test.ts`, `make-custom-stamp.test.ts`, `usePdfStampTool.test.tsx`, `pdf-document-custom-stamps.spec.ts`)                                                          | [Custom stamps](custom-stamps.md)               |
| Create custom dynamic stamps        | Dynamic stamps with the stamper's name and the time                     | Reviewing | built (`pdf-stamp.test.ts`, `stamp-layout.test.ts`, `custom-stamp.test.ts`, `writing.test.ts`, `pdf-document-stamps.spec.ts`, `pdf-document-custom-stamps.spec.ts`)                            | [Marks](marks.md#stamps)                        |
| Delete custom stamps and categories | Manage stamps: rename, delete, categories                               | Reviewing | built (`manage-custom-stamps.test.ts`, `ManageStampsDialog.test.tsx`, `pdf-document-custom-stamps.spec.ts`)                                                                                    | [Custom stamps](custom-stamps.md#managing-them) |
| Update digital stamp identities     | Stamp identity: display name, title and organisation for dynamic stamps | Reviewing | built (`stamp-identity.test.ts`, `usePdfStampIdentity.test.tsx`, `StampIdentityFields.test.tsx`, `pdf-stamp.test.ts`, `pdf-document-stamps.spec.ts`)                                           | [Marks](marks.md#stamps)                        |

## Manage reviews

| Topic                                 | Rule                                                                                                   | Mode      | Status                                                                                                                                                                                                | Spec                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| View comments                         | The comments panel: filter, sort, search, expand, summary, export; exporting to Word is left out       | Viewing   | built, in part (`PdfCommentsPanel.test.tsx`, `usePdfCommentFilters.test.tsx`, `pdf-comments-summary.test.ts`, `comments-summary.test.ts`, `comments-export.test.ts`, `pdf-document-comments.spec.ts`) | [Comments](comments.md#the-comments-panel)                 |
| Add reactions to comments             | Emoji reactions on a comment                                                                           | Reviewing | built (`threads.test.ts`, `usePdfThreads.test.tsx`, `level-asked.test.ts`, `unconfirmed-threads.test.ts`)                                                                                             | [Comments](comments.md#threads)                            |
| Reply to comments                     | Replies, written into the file as replies                                                              | Reviewing | built (`usePdfThreads.test.tsx`, `write-threads.test.ts`, `read-threads.test.ts`, `pdf-document-comments.spec.ts`)                                                                                    | [Comments](comments.md#threads)                            |
| Mark comments as unread or resolved   | Unread, resolve and reopen, and a person's own tick                                                    | Reviewing | built (`pdf-reading.test.ts`, `usePdfReading.test.tsx`, `usePdfThreads.test.tsx`, `thread-states.test.ts`, `pdf-document-comments.spec.ts`)                                                           | [Comments](comments.md#threads)                            |
| Find comments                         | Search and filter comments                                                                             | Viewing   | built (`usePdfCommentFilters.test.tsx`, `PdfCommentsPanel.test.tsx`, `pdf-document-comments.spec.ts`)                                                                                                 | [Comments](comments.md#the-comments-panel)                 |
| Check for new comments                | New comments arrive live; there is nothing to check for                                                | Viewing   | built, in part (`usePdfThreads.test.tsx`, `pdf-document-comments.spec.ts`)                                                                                                                            | [Comments](comments.md#threads)                            |
| Unlock comments                       | Lock and unlock a mark                                                                                 | Reviewing | built (`pdf-change.test.ts`, `read-as-mark.test.ts`, `pdf-mark-change.test.ts`, `usePdfMarkSelection.test.tsx`, `pdf-mark-properties.test.ts`, `pdf-document-mark-select.spec.ts`)                    | [Marks](marks.md#changing-a-mark)                          |
| Spell-check comments                  | The browser's spelling in the composer                                                                 | Reviewing | built, in part (`CommentComposer.spelling.test.tsx`)                                                                                                                                                  | [Comments](comments.md#threads)                            |
| Publish comments from other reviewers | Publishing to a review server; comments are live                                                       |           | left out (F5)                                                                                                                                                                                         | [Comments](comments.md#in-the-file)                        |
| Manage shared files                   | Shared documents are found in the Explorer                                                             | Files     | built so far: a shared PDF listed with every shared document (`shared.test.ts`); the rest: the Explorer's Kind chip, Phase 19                                                                         | [Starting and finding](starting-and-finding.md#finding-it) |
| Track shared PDF reviews              | Shared documents are found in the Explorer and threads in the Inbox; per-reviewer tracking is left out | Files     | built, in part (`collab-rows.test.ts`, `pdf-document-inbox.spec.ts`, `shared.test.ts`)                                                                                                                | [Starting and finding](starting-and-finding.md#finding-it) |

## Protect with passwords

| Topic                                        | Rule                                                                            | Mode    | Status             | Spec                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------- | ------- | ------------------ | ------------------------------------------------------------------ |
| Password security overview                   | An open password and a permissions password                                     | Editing | specified          | [Redaction and protection](redaction-and-protection.md#protection) |
| Add passwords to PDFs                        | Set an open password                                                            | Editing | specified          | [Redaction and protection](redaction-and-protection.md#protection) |
| Remove passwords from PDFs                   | Remove protection, given its password                                           | Editing | specified          | [Redaction and protection](redaction-and-protection.md#protection) |
| Encrypt PDFs with passwords                  | AES-256 always; what is encrypted is chosen                                     | Editing | specified          | [Redaction and protection](redaction-and-protection.md#protection) |
| Restrict PDF editing                         | Permissions for changes                                                         | Editing | specified          | [Redaction and protection](redaction-and-protection.md#protection) |
| Restrict printing, editing, and copying PDFs | Permissions for printing, changes and copying                                   | Editing | specified          | [Redaction and protection](redaction-and-protection.md#protection) |
| Regain access to locked PDFs                 | A permissions password lifts the limits; LiveDoc cannot recover a lost password | Viewing | specified, in part | [Opening](opening.md#passwords)                                    |
| PDF security options                         | One cipher, AES-256; older ciphers are read and never written                   | Editing | specified, in part | [Redaction and protection](redaction-and-protection.md#protection) |

## Encrypt with certificates

| Topic                                                  | Rule                                                       | Mode | Status         | Spec                           |
| ------------------------------------------------------ | ---------------------------------------------------------- | ---- | -------------- | ------------------------------ |
| Encrypt PDFs with certificates                         | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Change encryption settings                             | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Import certificates overview                           | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Import certificates from digital signatures in PDFs    | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Import certificates from emails                        | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Import certificates from the Windows Certificate Store | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Verify certificate information                         | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |
| Delete trusted certificates                            | Encrypting to certificates; such a file is refused by name |      | left out (F14) | [Opening](opening.md#refusals) |

## Digital IDs

| Topic                          | Rule                                                                                                                       | Mode      | Status                                                                                     | Spec                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Digital ID overview            | A person's own certificate file; stores and tokens are left out                                                            | Reviewing | built, in part (`certificate-signing.test.ts`, `pdf-document-certificate-signing.spec.ts`) | [Signing](signing.md#certificate-signatures) |
| Digital ID protection          | The certificate file never leaves the browser and its key is dropped                                                       | Reviewing | built (`certificate-signing.test.ts`)                                                      | [Signing](signing.md#certificate-signatures) |
| Create self-signed digital IDs | LiveDoc issues no certificates; a person brings their own                                                                  |           | left out (C4)                                                                              | [Signing](signing.md)                        |
| Set a default digital ID       | No certificate is kept, so none is a default                                                                               |           | left out (F5)                                                                              | [Signing](signing.md#certificate-signatures) |
| Register digital IDs           | A certificate file is chosen each time a person signs; keeping one registered, roaming IDs, stores and tokens are left out | Reviewing | built, in part (`pdf-document-certificate-signing.spec.ts`)                                | [Signing](signing.md#certificate-signatures) |
| Delete digital IDs             | No certificate is kept, so none is deleted                                                                                 |           | left out (F5)                                                                              | [Signing](signing.md#certificate-signatures) |
| Manage digital ID passwords    | A certificate file's password is its own program's to change                                                               |           | left out (F5)                                                                              | [Signing](signing.md#certificate-signatures) |

## Redact PDFs

| Topic                                               | Rule                                                                                       | Mode    | Status    | Spec                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------- | --------- | ----------------------------------------------------------------------------------- |
| About redacting and sanitizing PDFs in Acrobat Pro  | Redaction and removing hidden information, each replacing the stored file with its history | Editing | specified | [Redaction and protection](redaction-and-protection.md)                             |
| Types of redactable data                            | Text, pictures, shapes, marks, field values and the words they left elsewhere in the file  | Editing | specified | [Redaction and protection](redaction-and-protection.md#applying)                    |
| Redact sensitive content in Acrobat Pro             | Mark, review, then apply: to a redacted copy, or to this PDF with its history purged       | Editing | specified | [Redaction and protection](redaction-and-protection.md#applying)                    |
| Search and redact text in Acrobat Pro               | Find text to redact: words, lists and patterns                                             | Editing | specified | [Redaction and protection](redaction-and-protection.md#marking)                     |
| Text redaction properties in Acrobat Pro            | Fill colour and overlay text                                                               | Editing | specified | [Redaction and protection](redaction-and-protection.md#marking)                     |
| Redact images in PDFs                               | A picture's pixels under a mark are replaced in the picture itself                         | Editing | specified | [Redaction and protection](redaction-and-protection.md#applying)                    |
| Change redaction appearance in Acrobat Pro          | How a redaction mark looks before and after applying                                       | Editing | specified | [Redaction and protection](redaction-and-protection.md#marking)                     |
| Sanitize PDFs in Acrobat Pro                        | Remove hidden information, listed with counts                                              | Editing | specified | [Redaction and protection](redaction-and-protection.md#removing-hidden-information) |
| Apply multiple codes to a redaction in Acrobat Pro  | One or several redaction codes on a mark                                                   | Editing | specified | [Redaction and protection](redaction-and-protection.md#marking)                     |
| Create redaction codes and code sets in Acrobat Pro | Sets of redaction codes; the two U.S. sets ship                                            | Editing | specified | [Redaction and protection](redaction-and-protection.md#marking)                     |
| Edit redaction codes and code sets in Acrobat Pro   | Edit and delete codes and sets                                                             | Editing | specified | [Redaction and protection](redaction-and-protection.md#marking)                     |

## Protected view

| Topic                                      | Rule                                                                            | Mode    | Status                                                                             | Spec                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------- | ------------------------------------ |
| Protected View and Protected Mode overview | Every PDF is parsed inside WebAssembly in a worker, always; there is no setting | Viewing | built (`pdf-engine-boundary.test.ts`, `pdf-engine.test.ts`, `abuse-cases.test.ts`) | [Security](security.md#the-boundary) |
| Enable or disable protected view           | Every PDF is parsed inside WebAssembly in a worker, always; there is no setting | Viewing | built (`pdf-engine-boundary.test.ts`, `pdf-engine.test.ts`, `abuse-cases.test.ts`) | [Security](security.md#the-boundary) |
| Bypass protected view restrictions         | Every PDF is parsed inside WebAssembly in a worker, always; there is no setting | Viewing | built (`pdf-engine-boundary.test.ts`, `pdf-engine.test.ts`, `abuse-cases.test.ts`) | [Security](security.md#the-boundary) |

## Security risks

| Topic                                     | Rule                                                                              | Mode    | Status                                                                                                                                        | Spec                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Acrobat and PDF content security overview | The trust boundary and the rule for each abuse case                               | Viewing | built so far: the engine's boundary and abuse cases (`abuse-cases.test.ts`, `pdf-engine-boundary.test.ts`); the rest: Phases 9, 11, 15 and 20 | [Security](security.md)                   |
| Security warnings in PDFs                 | What a file wanted and was not allowed is listed, not asked                       | Viewing | specified (Phase 15)                                                                                                                          | [Security](security.md#links-and-actions) |
| Security warning triggers                 | Each case and its rule                                                            | Viewing | built so far: the engine's cases (`abuse-cases.test.ts`); the rest: Phases 9, 11, 15 and 20                                                   | [Security](security.md#abuse-cases)       |
| Respond to security warnings              | An address is shown before it is opened; nothing else asks                        | Viewing | built (`PdfLinkDialog.test.tsx`, `usePdfLinks.test.tsx`, `pdf-document-text.spec.ts`)                                                         | [Security](security.md#links-and-actions) |
| Allow or block links to other websites    | Only http, https and mailto, asked each time, with no setting                     | Viewing | built (`link-target.test.ts`, `pdf-link.test.ts`, `pdf-document-text.spec.ts`)                                                                | [Security](security.md#links-and-actions) |
| Restrict access to JavaScript APIs        | No script from a file ever runs                                                   | Viewing | built (`abuse-cases.test.ts`)                                                                                                                 | [Security](security.md#scripts)           |
| Allow attachments to start applications   | An embedded file is never opened or run by LiveDoc                                | Viewing | built (`embedded-file.test.ts`, `PdfEmbeddedFilesPanel.test.tsx`, `abuse-cases.test.ts`)                                                      | [Security](security.md#embedded-files)    |
| Block or allow file attachments           | A type that runs carries a warning before it is saved; there are no lists to keep | Viewing | built (`embedded-file.test.ts`, `PdfEmbeddedFilesPanel.test.tsx`)                                                                             | [Security](security.md#embedded-files)    |
| Reset attachment permissions              | There are no attachment permissions to reset                                      |         | not a function                                                                                                                                | [Security](security.md#embedded-files)    |

## Security policies

| Topic                                                            | Rule                                     | Mode | Status         | Spec |
| ---------------------------------------------------------------- | ---------------------------------------- | ---- | -------------- | ---- |
| Security policies overview                                       | Organisation policies and rights servers |      | left out (F14) |      |
| Server-based security policies overview                          | Organisation policies and rights servers |      | left out (F14) |      |
| Protect PDFs with password security policies                     | Organisation policies and rights servers |      | left out (F14) |      |
| Create certificate security policies                             | Organisation policies and rights servers |      | left out (F14) |      |
| Create file attachment security policies                         | Organisation policies and rights servers |      | left out (F14) |      |
| Apply security policies to Outlook attachments                   | Organisation policies and rights servers |      | left out (F14) |      |
| Copy, edit, or delete security policies                          | Organisation policies and rights servers |      | left out (F14) |      |
| Revoke policy-protected PDFs                                     | Organisation policies and rights servers |      | left out (F14) |      |
| Export security settings                                         | Organisation policies and rights servers |      | left out (F14) |      |
| Microsoft Purview Information Protection content markings in PDF | Organisation policies and rights servers |      | left out (F14) |      |
| Microsoft Purview Information Protection support in Acrobat      | Organisation policies and rights servers |      | left out (F14) |      |

## Enhanced security

| Topic                                                | Rule                                      | Mode    | Status                                                      | Spec                                 |
| ---------------------------------------------------- | ----------------------------------------- | ------- | ----------------------------------------------------------- | ------------------------------------ |
| Enable enhanced security                             | Always on; no setting weakens it          | Viewing | built (`pdf-engine-boundary.test.ts`, `pdf-engine.test.ts`) | [Security](security.md#the-boundary) |
| Turn on sandbox protection                           | The sandbox is WebAssembly in a worker    | Viewing | built (`pdf-engine-boundary.test.ts`, `pdf-engine.test.ts`) | [Security](security.md#the-boundary) |
| Specify privileged locations for trusted content     | No location is privileged                 |         | left out (F5)                                               | [Security](security.md#the-boundary) |
| Ways to allow trusted content with enhanced security | No content is trusted more than any other | Viewing | built (`pdf-engine-boundary.test.ts`, `pdf-engine.test.ts`) | [Security](security.md#the-boundary) |

## Set up and print

| Topic                                                      | Rule                                                                                                                            | Mode    | Status             | Spec                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------ | ------------------------------------------------------------ |
| Adobe PDF printer settings on Windows                      | Adobe's PDF printer driver                                                                                                      |         | not a function     |                                                              |
| Set Adobe PDF printer properties on Windows                | Adobe's PDF printer driver                                                                                                      |         | not a function     |                                                              |
| Save documents as PDFs                                     | Download the PDF; other kinds download as PDF                                                                                   | Files   | specified          | [Files, print and sync](files-print-and-sync.md#downloading) |
| Save documents as PostScript files                         | PostScript output                                                                                                               |         | left out (F5)      |                                                              |
| Print PDFs with mixed page sizes                           | The browser prints the PDF itself, each page at its size; choosing a paper tray by page size is left out                        | Viewing | specified, in part | [Files, print and sync](files-print-and-sync.md#printing)    |
| Print large documents                                      | Tiling a large page over several sheets                                                                                         |         | left out (F14)     | [Files, print and sync](files-print-and-sync.md#printing)    |
| Print multiple pages per sheet                             | Several pages a sheet, in the browser's dialog                                                                                  | Viewing | specified          | [Files, print and sync](files-print-and-sync.md#printing)    |
| Print bookmarked pages                                     | Printing a bookmark's pages; a page range does it                                                                               |         | left out (F5)      | [Files, print and sync](files-print-and-sync.md#printing)    |
| Adjust page size for printing                              | Scale and fit, in the browser's dialog                                                                                          | Viewing | specified          | [Files, print and sync](files-print-and-sync.md#printing)    |
| Create and use custom page sizes                           | Custom paper sizes are the printer driver's                                                                                     |         | left out (F5)      | [Files, print and sync](files-print-and-sync.md#printing)    |
| Print settings                                             | Pages, marks and fields asked by LiveDoc, the rest by the browser; stamps alone, fields alone and pages in reverse are left out | Viewing | specified, in part | [Files, print and sync](files-print-and-sync.md#printing)    |
| Make PDFs print-ready with Acrobat Pro                     | Print production                                                                                                                |         | left out (F14)     |                                                              |
| Turn off the Save As dialog box when printing to Adobe PDF | Adobe's PDF printer driver                                                                                                      |         | not a function     |                                                              |

## Special print modes

| Topic                                  | Rule                                                                                                   | Mode    | Status                                                                                                    | Spec                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Print comments                         | Print with marks, without them, or with a comments summary; stamps alone and fields alone are left out | Viewing | built, in part (`pdf-comments-summary.test.ts`, `comments-summary.test.ts`, `pdf-document-print.spec.ts`) | [Files, print and sync](files-print-and-sync.md#printing) |
| Print layers                           | PDF layers print as the file sets them; overriding what a PDF layer prints is left out                 | Viewing | specified, in part                                                                                        | [Files, print and sync](files-print-and-sync.md#printing) |
| Print PDFs with unembedded Asian fonts | A printer driver's font handling                                                                       |         | left out (F5)                                                                                             |                                                           |
| Enable protected print mode on Windows | A Windows print mode                                                                                   |         | not a function                                                                                            |                                                           |

## Duplex and multi-page printing

| Topic                                                    | Rule                                 | Mode    | Status        | Spec                                                      |
| -------------------------------------------------------- | ------------------------------------ | ------- | ------------- | --------------------------------------------------------- |
| Create print presets                                     | Print presets stored in the file     |         | left out (F5) | [Files, print and sync](files-print-and-sync.md#printing) |
| Enable double-sided printing                             | Two sides, in the browser's dialog   | Viewing | specified     | [Files, print and sync](files-print-and-sync.md#printing) |
| Print on both sides of the paper                         | Two sides, in the browser's dialog   | Viewing | specified     | [Files, print and sync](files-print-and-sync.md#printing) |
| Manually print double-sided in face-down output printers | Manual duplex by odd and even passes |         | left out (F5) | [Files, print and sync](files-print-and-sync.md#printing) |
| Manually print double-sided in face-up output printers   | Manual duplex by odd and even passes |         | left out (F5) | [Files, print and sync](files-print-and-sync.md#printing) |

## Booklets, posters and banners

| Topic                               | Rule       | Mode | Status         | Spec                                                      |
| ----------------------------------- | ---------- | ---- | -------------- | --------------------------------------------------------- |
| Booklet printing with Adobe Acrobat | Imposition |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |
| Print booklets                      | Imposition |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |
| Print large-sized documents         | Imposition |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |

## Colour and print quality

| Topic                                   | Rule             | Mode | Status         | Spec                                                      |
| --------------------------------------- | ---------------- | ---- | -------------- | --------------------------------------------------------- |
| Color management in Acrobat Pro         | Print production |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |
| Print color composites in Acrobat Pro   | Print production |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |
| Print color separations in Acrobat Pro  | Print production |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |
| Specify trapping details in Acrobat Pro | Print production |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |
| Preview overprint in Acrobat Pro        | Print production |      | left out (F14) | [Files, print and sync](files-print-and-sync.md#printing) |

## Convert to other formats

| Topic                                   | Rule                                                           | Mode  | Status             | Spec                                                                       |
| --------------------------------------- | -------------------------------------------------------------- | ----- | ------------------ | -------------------------------------------------------------------------- |
| Convert PDFs to image formats           | Pages as PNG or JPEG pictures; TIFF and JPEG 2000 are left out | Files | specified, in part | [Files, print and sync](files-print-and-sync.md#downloading)               |
| Convert PDFs to Word formats            | Open as a text document, a copy, then download as Word         | Files | specified, in part | [Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf) |
| Convert PDFs to Microsoft Excel formats | Not written from a PDF document                                |       | left out (F5)      | [Files, print and sync](files-print-and-sync.md#downloading)               |
| Convert PDFs to PowerPoint format       | Not written from a PDF document                                |       | left out (F5)      | [Files, print and sync](files-print-and-sync.md#downloading)               |
| Convert PDFs to PostScript files        | PostScript output                                              |       | left out (F5)      | [Files, print and sync](files-print-and-sync.md#downloading)               |
| Convert PDF to HTML web pages           | Not written from a PDF document                                |       | left out (F5)      | [Files, print and sync](files-print-and-sync.md#downloading)               |
| Convert PDFs to text formats            | The text by page, as plain text; XML output is left out        | Files | specified, in part | [Files, print and sync](files-print-and-sync.md#downloading)               |
| Convert PDFs to RTFs                    | Open as a text document, a copy, then download as Rich Text    | Files | specified, in part | [Files, print and sync](files-print-and-sync.md#other-kinds-meeting-a-pdf) |

## Troubleshoot

| Topic                                                               | Rule                           | Mode | Status         | Spec |
| ------------------------------------------------------------------- | ------------------------------ | ---- | -------------- | ---- |
| Error while updating Acrobat on Windows                             | Troubleshooting Acrobat itself |      | not a function |      |
| Unable to download and install Adobe Acrobat Reader                 | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat Reader updates not applied on Windows                       | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat installation errors                                         | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat shows sign-in errors                                        | Troubleshooting Acrobat itself |      | not a function |      |
| Adobe Acrobat crashes                                               | Troubleshooting Acrobat itself |      | not a function |      |
| AcroCEF and RdrCEF process error                                    | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat is not responding and shows a running instance error        | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat failed to load core DLL                                     | Troubleshooting Acrobat itself |      | not a function |      |
| Applications crash on ARM64-based Windows devices                   | Troubleshooting Acrobat itself |      | not a function |      |
| AI Assistant or Generative summary show errors                      | Troubleshooting Acrobat itself |      | not a function |      |
| AI Assistant doesn't appear in Acrobat                              | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat crashes on macOS                                            | Troubleshooting Acrobat itself |      | not a function |      |
| Missing or blank tools pane in Acrobat                              | Troubleshooting Acrobat itself |      | not a function |      |
| Unable to fill forms in Acrobat                                     | Troubleshooting Acrobat itself |      | not a function |      |
| Unable to edit XFA forms                                            | Troubleshooting Acrobat itself |      | not a function |      |
| Can't enable forms for Acrobat Reader users                         | Troubleshooting Acrobat itself |      | not a function |      |
| Markup and tracked changes not exported from Word to PDF            | Troubleshooting Acrobat itself |      | not a function |      |
| Error when deleting pages in PDFs                                   | Troubleshooting Acrobat itself |      | not a function |      |
| Adobe PDF Printer is missing from the printer list                  | Troubleshooting Acrobat itself |      | not a function |      |
| Error while printing PDFs in Acrobat                                | Troubleshooting Acrobat itself |      | not a function |      |
| Unable to connect to the scanner                                    | Troubleshooting Acrobat itself |      | not a function |      |
| Negative image while scanning with Acrobat                          | Troubleshooting Acrobat itself |      | not a function |      |
| Error while scanning files in Acrobat                               | Troubleshooting Acrobat itself |      | not a function |      |
| Unable to print selected area using the snapshot tool               | Troubleshooting Acrobat itself |      | not a function |      |
| Unable to print a PDF with mixed pages in Acrobat on Windows        | Troubleshooting Acrobat itself |      | not a function |      |
| Known and fixed issues in Adobe Acrobat                             | Troubleshooting Acrobat itself |      | not a function |      |
| Acrobat compatibility warning for Rosetta on Mac with Apple Silicon | Troubleshooting Acrobat itself |      | not a function |      |

## Left out

What a PDF document does not do, by group, each with what happens to a file that carries it. Nothing here is a "Pro"
feature held back: what is left out is left out for everyone.

| Group                                                                                        | Why                                                             | A file that carries it                               | By  |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------- | --- |
| Sending a document out for signature; certificates from a service                            | A workflow of its own                                           | Signed files are read and checked                    | C4  |
| LiveDoc-issued or self-signed certificates                                                   | A person brings their own certificate file                      | n/a                                                  | C4  |
| Bates numbering                                                                              | A legal numbering tool, far from reading, reviewing and editing | The numbers are page content, kept                   | F14 |
| Barcode fields                                                                               | Need a script engine to compute                                 | Shown as drawn, kept untouched                       | F14 |
| Encrypting to certificates                                                                   | Needs a person's certificate store                              | Refused by name, the bytes kept and downloadable     | F14 |
| Security policies and rights servers                                                         | Organisation services outside LiveDoc                           | Refused by name                                      | F14 |
| Geospatial measuring                                                                         | A mapping tool                                                  | Pages draw; the data is kept untouched               | F14 |
| Authoring PDF layers                                                                         | A production tool                                               | Layers are shown, hidden per person and kept         | F14 |
| Page and thumbnail actions; the Action Wizard                                                | Macros; agents cover batch work                                 | Actions are listed, kept and never run               | F14 |
| Imposition and print production: booklets, posters, tiling, separations, trapping, overprint | Print shop tools                                                | Output intents and print marks are kept              | F14 |
| Portfolios' layout and navigator                                                             | Deprecated presentation of a collection                         | The cover page shows; its files are listed and saved | F14 |
| Adobe's assistant, PDF Spaces, Adobe Express                                                 | Other Adobe products; LiveDoc's agents have their own tools     | n/a                                                  | F5  |
| Distiller, PostScript, XPS, web page and disk file conversion                                | Conversion on a desktop; other LiveDoc kinds download as PDF    | n/a                                                  | F5  |
| Driving a scanner; enhancing a scan's picture                                                | A device and an image editor                                    | A scan arrives as a PDF and is recognised            | F5  |
| Editing a scan's words as the author's                                                       | Recognition is wrong one word in twenty at best                 | Text is added over the picture                       | F10 |
| Writing Excel, PowerPoint, HTML or PostScript from a PDF                                     | Conversions with heavy losses                                   | Open as a text document is the way to an office file | F5  |
| Review servers, review trackers, publishing comments                                         | A LiveDoc document is reviewed live, by sharing it              | Comments in a file are read as threads               | F5  |
| Reader-enabling a file (filling and commenting rights)                                       | Needs Adobe's own signing key                                   | Such rights are kept untouched                       | F5  |
| A list of trusted certificate issuers; trust settings                                        | No browser exposes one to a page                                | LiveDoc says what it has not checked                 | F5  |
| Certificate stores, tokens and directory servers                                             | Desktop key stores                                              | n/a                                                  | F5  |
| Customising the toolbar and panels                                                           | The toolbar is the editing mode's                               | n/a                                                  | F5  |
| Starting a PDF from nothing                                                                  | A PDF arrives, or is made from another document                 | n/a                                                  | F12 |
| Running a file's scripts; XFA layout                                                         | No script from a file ever runs; XFA shows its static pages     | Scripts kept; XFA data until filling contradicts it  | F11 |
| Playing media a file embeds: sound, video, 3D, rich media                                    | Decoders and players outside the boundary                       | Shown as the file's own poster, kept untouched       | F5  |
| Authoring accessibility: tags, reading order, structure                                      | A tool of its own; alternative text for pictures is in          | Tags are read, used and kept                         | F5  |
| Read out loud, reflow view, automatic scrolling, article threads                             | The screen reader and the browser read; threads are rare        | Article threads are kept untouched                   | F5  |
| Measuring tools (distance, perimeter, area)                                                  | A drawing-office tool                                           | Measurement marks draw as the file has them          | F5  |
| Editing a path's points; editing a picture in another program                                | A drawing program's work                                        | Shapes are changed as wholes                         | F5  |

F11 is asked with the count on real forms before fields are built; until then its default stands
([Fields](fields.md#formats-and-calculations)).

## Beyond the inventory

What a PDF document does that the reference does not, each with its spec:

| Function                                                     | Spec                                                                             |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Several people and agents changing one PDF at once, live     | [Live editing and storage](live-editing-and-storage.md)                          |
| Presence: who is on which page, what they hold               | [Live editing and storage](live-editing-and-storage.md#presence)                 |
| No Save button; a file handed out always holds every change  | [Saving](saving.md)                                                              |
| An unchanged PDF leaving byte for byte                       | [Saving](saving.md#an-unchanged-file)                                            |
| Dark pages, per person, never in the file                    | [Dark pages](dark-pages.md)                                                      |
| Mentions, assigned actions and the Inbox on a PDF's comments | [Comments](comments.md)                                                          |
| Version history of every change, and document branches       | [Live editing and storage](live-editing-and-storage.md#branches)                 |
| Agents: text views, changesets, previews                     | [Agents](agents.md)                                                              |
| Repository sync as a native file, and the Drive mirror       | [Files, print and sync](files-print-and-sync.md#repository-sync)                 |
| Offline, in This Browser                                     | [Live editing and storage](live-editing-and-storage.md#offline-and-this-browser) |

## Tests

- The matrix's rows number the inventory's 403 topics, each with a status the table names and counts truly, and
  every test a built row names exists (`apps/help/lib/pdf-parity-matrix.test.ts`).
- Every `specified` row's spec link resolves to a heading.
- No row reads `specified` once the kind is done: each is `built` or `left out`.
