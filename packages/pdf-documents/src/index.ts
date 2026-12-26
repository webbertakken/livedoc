// A PDF document's pure parts (docs/specs/035-pdf-documents/pdf-document.md): its limits, its live changes, its
// marks. None of the engine comes with this entry; the engine is `@livedoc/pdf-documents/engine`.
export * from './limits';
export * from './reduce-settings';
export * from './compare-texts';
export { compareWholeTexts } from './compare-whole';
export * from './compare-objects';
export { comparedText } from './compare-margins';
export * from './custom-stamp';
export { isPdfBytes } from './sniff';
export { markOfRef, markRefs } from './mark-refs';
export { newPdfTab, pdfNameFromFile, UNTITLED_PDF } from './pdf-tab';
export {
  COMMENTS_FILE_FORMATS,
  COMMENTS_FILE_TYPES,
  type CommentsExported,
  type CommentsFileFormat,
  type CommentsImported,
  type CommentsImportRefusal,
} from './comments-file';
export { ImportedComments, type ImportedCommentsApplied } from './imported-comments';
export { PageName } from './page-name';
export { PageOrder, type InsertedPage, type PagePlace, type RankedPage } from './page-order';
export {
  PAGE_LABEL_STYLES,
  PageLabels,
  type PageLabelEntry,
  type PageLabelPlace,
  type PageLabelRange,
  type PageLabelStarts,
  type PageLabelStyle,
} from './page-labels';
export { labelEntriesFor, labelsPassedOn } from './page-label-passing';
export { PageSource } from './page-source';
export { PageContent } from './page-content';
export {
  PAGE_BOX_KINDS,
  PAGE_BOXES_HELD,
  PageBoxes,
  type PageBoxHeld,
  type PageBoxKind,
  type PageBoxSet,
  type PageMargins,
} from './page-boxes';
export type { PageFrame } from './page-frame';
export { PageScale, type PageScaled, type PageShrink } from './page-scale';
export { PageCopy } from './page-copy';
export { pageCopyChanges, type PageCopyInputs } from './page-copy-changes';
export { pageReplaceChanges } from './page-replace-changes';
export { PdfDate } from './pdf-date';
export {
  LINE_ENDS,
  LINE_MARK_KINDS,
  LINE_STYLES,
  MARK_KIND_LABELS,
  MARK_KINDS,
  Mark,
  NOTE_GLYPHS,
  POLY_MARK_KINDS,
  SHAPE_MARK_KINDS,
  TEXT_ALIGNS,
  TEXT_MARK_KINDS,
  TYPED_MARK_KINDS,
  type Box,
  type CalloutInput,
  type CalloutLine,
  type CalloutMark,
  type DrawingInput,
  type DrawingMark,
  type HighlightInput,
  type InsertInput,
  type InsertMark,
  type PinnedFile,
  type PinnedFileInput,
  type PinnedFileMark,
  type LineInput,
  type LineMark,
  type LineEnd,
  type LineMarkKind,
  type LineStyle,
  type MarkKind,
  type NoteGlyph,
  type NoteInput,
  type NoteMark,
  type PolyInput,
  type PolyMark,
  type PolyMarkKind,
  type Quad,
  type RedactionInput,
  type RedactionMark,
  type Segment,
  type ShapeInput,
  type ShapeMark,
  type ShapeMarkKind,
  type StampInput,
  type StampMark,
  type BoxTurningMark,
  type Stroke,
  type TextAlign,
  type TextBoxInput,
  type TextBoxMark,
  type TextMark,
  type TextMarkKind,
  type TypedMark,
  type TypedMarkKind,
} from './mark';
export {
  MarkDrawing,
  type BoxShape,
  type LineShape,
  type MarkShape,
  type MarkStroke,
  type PolyShape,
  type RedactionShape,
  type StampShape,
  type TypedShape,
} from './mark-drawing';
export { MarkErase } from './mark-erase';
export {
  OVERLAY_ALIGNS,
  REDACTION_FILL,
  REDACTION_OVERLAY_COLOUR,
  RedactionLook,
  type OverlayAlign,
  type RedactionOverlay,
} from './redaction-look';
export { RedactionOverlayLayout, type OverlayLine } from './redaction-overlay';
export { MarkHit } from './mark-hit';
export { MarkPlace } from './mark-place';
export { MarkGroups } from './mark-groups';
export {
  BOX_HANDLES,
  MarkReshape,
  type BoxHandle,
  type CornerHandle,
  type MarkHandle,
  type PointHandle,
} from './mark-reshape';
export { MarkWords, type WordLine } from './mark-words';
export { STAMPS, Stamps, type Stamp, type StampTone } from './stamps';
export { StampLayout, type StampLine } from './stamp-layout';
export { NOTE_FILE_NAMES, NOTE_INK, noteDrawing, type NoteShape } from './note-glyphs';
export {
  STAMP_IDENTITY_FIELDS,
  StampIdentity,
  type StampIdentityField,
  type StampIdentityRead,
  type StampIdentityRefusal,
} from './stamp-identity';
export { MarkTurn, type MarkTurned, type TurnWay } from './mark-turn';
export { HelveticaBold } from './helvetica-bold';
export { TYPED_LINE_HEIGHT, TypedLayout, type PlacedLine, type TypedLine } from './typed-layout';
export { Helvetica, HELVETICA_STAND_IN } from './helvetica';
export { MarkFaces, type FacedLine, type MarkFaceSet, type MarkRun } from './mark-faces';
export { MARK_FACE_DATA, type MarkFaceData } from './mark-face-data';
export { BoxFaces, type FaceHeld, type FaceStyle, type HeldFamily } from './box-faces';
export { MARK_FONT_DATA } from './mark-font-data';
export { MARK_FONT_FAMILIES, MARK_FONTS, MarkFonts } from './mark-fonts';
export { MARK_FACE_URLS } from './mark-face-urls';
export {
  MARK_FACE_REGIONS,
  MARK_FACE_REGIONS_BEFORE,
  type MarkFaceRegion,
  type MarkFaceSlice,
} from './mark-face-families';
export { MarkFaceSlices } from './mark-face-slices';
export {
  PDF_ROOTS,
  PdfLiveChanges,
  type PdfLimitRefusal,
  type PdfRoot,
  type ObjectEdited,
  type AddedPictureEdited,
  type AddedShapeEdited,
  type AddedLinkEdited,
  type PdfStored,
} from './live-changes';
export { PdfStoredReplacement } from './stored-replacement';
export { PdfVersions } from './versions';
export { PdfVersionChanges, type PdfVersionChange, type PdfVersionWriter } from './version-changes';
export {
  replaceHearingRefusal,
  replaceStoredFile,
  untilSaved,
  type PdfActReplaced,
  type PdfReplaced,
  type PdfReplacement,
  type PdfStoredAsking,
  type PdfStoredRoom,
} from './replace-stored-file';
export { WHOLE_REVIEW } from '@livedoc/live-updates';
export { PDF_THREAD_MAX_COMMENTS, PdfThreads, type PdfThread, type PdfThreadBody } from './threads';
export {
  PDF_REVIEW_STATES,
  PDF_THREAD_MAX_STATES,
  PdfThreadStates,
  type PdfReviewState,
  type PdfStateGiver,
  type PdfThreadState,
} from './thread-states';
export { PdfFileThreads, type FileThread, type FileThreadComment } from './file-threads';
export {
  CommentsSummary,
  type SummaryComment,
  type SummarySection,
  type SummaryThread,
} from './comments-summary';
export { SigningCover } from './signing-cover';
export { PDF_REVIEWING_ROOTS, pdfLevelAsked, type PdfLevelAsked } from './level-asked';
export { pdfThreadsAlone } from './threads-alone';
export { pdfDigest, type PdfDigest } from './digest';
export {
  PDF_SEARCH_PAGE_BREAK,
  pdfSearchText,
  type StoredText,
  type StoredTextRefusal,
} from './search-text';
export { pdfCollabRows, pdfThreadLabel } from './collab-rows';
export type {
  BakeGuard,
  BakeRefusal,
  BakeOptions,
  BakeResult,
  CombineSource,
  PdfFileFacts,
  PdfsCombined,
  EmbeddedFileRead,
  FileMark,
  Flattened,
  ScaledPages,
  FlattenOptions,
  FlattenTarget,
  Reduced,
  Outline,
  OutlineItem,
  PageBitmap,
  PageInfo,
  PageLink,
  PagesPointedAt,
  PagesStanding,
  PagesToWrite,
  PageBoxesRead,
  PageMatrix,
  PagePoint,
  PageTurns,
  PageLook,
  TileRect,
  PdfEngine,
  PdfEngineLog,
  ArtifactsFound,
  PdfDocumentInfo,
  PdfPropertiesRead,
  PdfLayer,
  PdfOpened,
  PdfProperties,
  PdfRefusal,
  TextSelection,
  TextBoxEdit,
  TextBoxLaidOut,
  FontSubstitute,
  PageFontListed,
} from './engine-contract';
export {
  EmbeddedFile,
  type EmbeddedFileId,
  type EmbeddedFileInput,
  type EmbeddedFiles,
  type ListedEmbeddedFile,
} from './embedded-file';
export {
  BUILT_FIELD_TYPES,
  BUILT_TICK_BOX_OPTION,
  BUILT_RADIO_OPTION,
  BUILT_FIELD_OPTIONS,
  BUILT_FIELD_SIZES_PT,
  BUILT_FIELD_WORDS,
  BUILT_FIELD_VISIBILITIES,
  BUILT_FIELD_SHARED,
  BuiltFields,
  type BuiltButtonAction,
  type BuiltField,
  type BuiltFieldGeneral,
  type BuiltFieldVisibility,
  type BuiltFieldId,
  type BuiltFieldType,
  type BuiltFieldProperties,
  type BuiltFieldChoice,
} from './built-field';
export {
  FileFieldChanges,
  type FileFieldChange,
  type FileFieldPlaceId,
  type FileFieldScriptsHeld,
} from './file-field-change';
export {
  FILE_FIELD_SCRIPT_TABS,
  FileFieldBehaviours,
  NO_FILE_FIELD_SCRIPTS,
  type FileFieldScriptTab,
  type FileFieldScriptsRead,
} from './file-field-behaviour';
export {
  FileFieldLooks,
  type FileFieldLook,
  type FileFieldLookKeys,
  type FileFieldTheFiles,
} from './file-field-look';
export {
  FileFieldOptions,
  type FileFieldOptionKeys,
  type FileFieldOptionsRead,
  type FileFieldProperties,
} from './file-field-options';
export {
  BUILT_FIELD_ALIGNMENTS,
  BUILT_FIELD_GLYPHS,
  optionDefaultsOf,
  type BuiltFieldGlyph,
  BUILT_FIELD_OPTION_DEFAULTS,
  optionKeysOf,
  type BuiltFieldAlignment,
  type BuiltFieldOptionProperties,
} from './built-field-option-properties';
export {
  BUILT_FIELD_BORDER_STYLES,
  BUILT_FIELD_FONTS,
  BUILT_FIELD_FONT_SIZES,
  BUILT_FIELD_LINE_WIDTHS,
  BUILT_FIELD_LOOK,
  BUILT_FIELD_NO_COLOUR,
  BUILT_FIELD_ROTATIONS,
  type BuiltFieldBorderStyle,
  type BuiltFieldFont,
  type BuiltFieldFontSize,
  type BuiltFieldLineWidth,
  type BuiltFieldLook,
  type BuiltFieldRotation,
} from './built-field-look';
export {
  EmbeddedFileEntries,
  type AddedEmbeddedFile,
  type EmbeddedFileEdit,
  type EmbeddedFileEntry,
  type ShownEmbeddedFile,
} from './embedded-file-entry';
export type { FieldOption, PageField, PdfFieldType } from './file-field';
export {
  DOCUMENT_TIME_STAMP,
  FileSignature,
  fileCertification,
  type Certification,
  type SignatureCheck,
  type SignatureTimeStamp,
  type SignatureSaid,
  type SignerCertificate,
} from './file-signature';
export {
  certificationForbids,
  PdfCertifiedChanges,
  type CertifiedReach,
} from './certified-changes';
export { LaterChanges, type FileReading, type PageReadingForChanges } from './later-changes';
export { FieldValue, type FieldPicture } from './field-value';
export {
  FieldData,
  type FieldDataEntry,
  type FieldDataFormat,
  type FieldDataRead,
  type FieldDataRefusal,
} from './field-data';
export {
  FieldTabOrder,
  PageTabOrders,
  PDF_TAB_ORDERS_SET,
  type PdfTabOrder,
  type PageTabs,
  type PageTabsByHand,
  type PdfTabOrderSet,
} from './field-tab-order';
export {
  CALCULATION_ORDER_ENTRY,
  FieldCalculationOrder,
  type CalculatedField,
  type CalculationMove,
  type CalculationOrderAsked,
} from './field-calculation-order';
export { FieldDetection, type DetectedBlank } from './field-detection';
export * from './field-scripts';
export {
  PdfChange,
  PdfChangeset,
  type AddedPlaceEntry,
  type MarkChange,
  type MarkLook,
  type PdfChangeRefusal,
  type PdfChangeRoot,
  type PdfChangesetResult,
  type PdfEntry,
  type RemovedKind,
} from './pdf-change';
export {
  NamedPlace,
  PlaceId,
  type FilePlace,
  type PlaceEntry,
  type PlaceNameRefusal,
  type PlacesRead,
} from './named-place';
export {
  PdfUnconfirmed,
  type PdfAnchors,
  type PdfCarried,
  type UnconfirmedChange,
} from './unconfirmed';
export { PageView } from './page-view';
export { PageReading, type PageTurn } from './page-reading';
export {
  COMMENT_LOOK,
  MadeMarks,
  NOTE_LOOK,
  TEXT_MARK_LOOKS,
  type MarkBy,
  type MarkWhere,
  type NoteMade,
  type TextMarkLook,
  type TextMarkMade,
} from './made-marks';
export { PdfPermissions } from './permissions';
export * from './protection';
export * from './comments-taken';
export * from './hidden-information';
export * from './redactions-applied';
export { LinkTarget, type PdfActionKind } from './link-target';
export {
  INLINE_TAG_TYPES,
  PageTags,
  type TagElement,
  type TagKid,
  type TagNode,
  type TagReading,
  type TagsUnused,
} from './page-tags';
export { PageText, UNREADABLE_TEXT, type CharacterBox } from './page-text';
export { PageScan } from './page-scan';
export { RecognisedPage, type RecognisedWord } from './recognised-page';
export type { PagePicture, PagePictureBytes, PagePictures } from './page-pictures';
export type {
  AddedObjectEdit,
  AddedPictureEdit,
  AddedShapeEdit,
  ObjectEdit,
  PageObject,
  PageObjectKind,
  PageObjects,
} from './page-objects';
export {
  AddedPicture,
  ObjectAlt,
  PDF_PICTURE_POINTS_PER_PIXEL,
  type AddedPictureEntry,
  type AddedPictureRead,
} from './added-picture';
export {
  AddedShape,
  ADDED_SHAPE_KINDS,
  type AddedShapeEntry,
  type AddedShapeKind,
  type AddedShapeRead,
} from './added-shape';
export {
  AddedLink,
  type AddedLinkEntry,
  type AddedLinkExtras,
  type AddedLinkRead,
  type AddedLinkTo,
} from './added-link';
export {
  LINK_LINE_STYLES,
  LINK_LINE_WIDTHS,
  LinkLook,
  type LinkBorderRead,
  type LinkLineStyle,
  type LinkLineWidth,
} from './link-look';
export { ObjectEntry, type ObjectEntryRead } from './object-entry';
export { BuiltFieldArrange } from './built-field-arrange';
export {
  ObjectAlign,
  ALIGN_WAYS,
  CENTRE_WAYS,
  DISTRIBUTE_WAYS,
  MATCH_WAYS,
  type AlignWay,
  type CentreWay,
  type DistributeWay,
  type MatchWay,
  type PlacedObject,
} from './object-align';
export {
  ObjectOrder,
  OBJECT_ORDER_STEPS,
  type ObjectOrderStep,
  type OrderedObject,
} from './object-order';
export {
  base64Of,
  bytesOfBase64,
  ObjectClipboard,
  PDF_CLIPBOARD_KIND,
  PDF_CLIPBOARD_VERSION,
  type ClipboardObject,
  type ClipboardRead,
  type ClipboardText,
  type ObjectClip,
} from './object-clipboard';
export { MarkOrder, type MarkArranged } from './mark-order';
export { MarkClipboard, type MarkPaster } from './mark-clipboard';
export { TextBoxClipboard, type ClipboardTextBox } from './text-box-clipboard';
export { ShapeLook, SHAPE_RESTYLE_KEYS, type ShapeColour, type ShapeRestyle } from './shape-look';
export { PageRules } from './page-rules';
export { TextLook, type TextFace } from './text-look';
export { TextBoxCopy, type CopiedTextBox } from './text-box-copy';
export { intoFrame, outOfFrame, TextFragment, type TextFragmentRead } from './text-fragment';
export { turnedPoint } from './turn-geometry';
export {
  PDF_TEXT_BOX_EDGE_PX,
  PDF_TEXT_BOX_GAP_PT,
  TextBoxes,
  type PageTextBoxes,
  type TextBox,
  type TextBoxContext,
} from './text-boxes';
export { TextBoxGrouping, type BoxLines, type PageClaims } from './text-box-grouping';
export { TextBoxLanguage } from './text-box-language';
export { BoxText, type BoxRun } from './box-text';
export {
  BoxList,
  PDF_TEXT_LIST_LEVELS,
  PDF_TEXT_TAB_EM,
  type ListChange,
  type ListEdit,
  type ListItem,
  type ListKind,
  type ListMarker,
  type NumberForm,
} from './box-lists';
export { BoxReplace } from './box-replace';
export * from './text-format';
export { PDF_TEXT_SINGLE_LEADING, TextBoxShape, type BoxAlign } from './text-box-shape';
export { BoxPlace, type BoxSide } from './box-place';
export {
  OBJECT_HANDLES,
  OBJECT_PLACE_KEYS,
  ObjectPlace,
  type ObjectBounds,
  type ObjectHandle,
} from './object-place';
export {
  ObjectKey,
  ObjectName,
  PageTextEntry,
  TextBoxEntry,
  TextBoxGroupEntry,
  type TextBoxEntryRun,
} from './text-box-entry';
export {
  ADDED_LOOK,
  AddedName,
  AddedTextBox,
  PDF_TEXT_BOX_NEW_SIZE_PT,
  PDF_TEXT_BOX_NEW_WIDTH_PT,
  type AddedTextBoxEntry,
  type AddedTextBoxLook,
  type AddedTextBoxRun,
} from './added-text-box';
export {
  BoxLayout,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_DESCENT_EM,
  type BoxBounds,
  type Caret,
  type LaidLine,
} from './box-layout';
export {
  FILL_MARKS,
  FILL_MARK_LABELS,
  FillMark,
  type CombCell,
  type FillMarkBy,
  type FillMarkKind,
  type FillTextOpening,
} from './fill-mark';
export { TextRange, type TextSpan } from './text-range';
export { TextMarks, TracedText, type MarkedRun, type TextMarking } from './traced-text';
export { TextCaret, type CaretWay } from './text-caret';
export { PageAddresses, type FoundAddress } from './page-addresses';
export { InsertPlace, type InsertPlacing } from './insert-place';
export { TextFind, type TextFindOptions } from './text-find';
export { DARK_INK, DARK_PAPER, DarkPages, type PixelBox } from './dark-pages';
export {
  DocumentProperties,
  INFO_KEY_OF,
  PDF_CUSTOM_PROPERTY_NAME_MAX_CHARS,
  PDF_STANDARD_PROPERTIES,
  type CustomNameRefusal,
  type CustomProperty,
  type PdfStandardProperty,
  type PropertiesRead,
  type PropertiesSet,
  type PropertiesShown,
  type StandardValues,
} from './document-properties';
export {
  Bookmarks,
  PDF_BOOKMARK_ZOOM_RANGE,
  PLAIN_BOOKMARK,
  type BookmarkEntry,
  type BookmarkLook,
  type BookmarkId,
  type BookmarkDestination,
  type BookmarkTo,
  type FileBookmark,
  type ShownBookmark,
} from './bookmarks';
export {
  WATERMARK_OTHERS,
  Watermark,
  type PlacedWatermark,
  type ShownWatermark,
  type WatermarkEntry,
  type WatermarkId,
  type WatermarkPage,
  type WatermarkPicture,
  type WatermarkPlacing,
  type WatermarkScale,
  type WatermarkSet,
  type WatermarkSource,
  type WatermarkText,
  type WatermarkTextSet,
  type WatermarkIntent,
  type WatermarksRead,
} from './watermark';
export {
  BACKGROUND_OTHERS,
  Background,
  type BackgroundColour,
  type BackgroundEntry,
  type BackgroundId,
  type BackgroundPlacing,
  type BackgroundSet,
  type BackgroundSource,
  type BackgroundsRead,
  type ShownBackground,
} from './background';
export {
  HEADER_DATE_FORMATS,
  HEADER_FOOTER_BOXES,
  HEADER_FOOTER_TOKENS,
  HEADER_FOOTER_OTHERS,
  HEADER_NUMBER_STYLES,
  HeaderFooter,
  type HeaderDateFormat,
  type HeaderFooterBox,
  type HeaderFooterBoxes,
  type HeaderFooterEntry,
  type HeaderFooterId,
  type HeaderFooterMargins,
  type HeaderFooterNumbers,
  type HeaderNumberStyle,
  type HeaderFooterPage,
  type HeaderFooterPages,
  type HeaderFooterSet,
  type HeaderFootersRead,
  type HeaderFooterToken,
  type PlacedHeaderFooter,
  type ShownHeaderFooter,
} from './header-footer';
export {
  BookmarkMoves,
  type BookmarkDropSide,
  type BookmarkMove,
  type BookmarkMoved,
  type BookmarkPlace,
} from './bookmark-moves';
export {
  BookmarkHeadings,
  type HeadingBookmark,
  type HeadingFound,
  type HeadingLevel,
  type HeadingsRead,
  type HeadingsSource,
  type SizedBlock,
} from './bookmark-headings';
export {
  ACTIONS_WANTED,
  FileSecurity,
  type ActionWanted,
  type FileEncryption,
  type PdfSecurityRead,
} from './file-security';
export {
  FileFonts,
  type FileFont,
  type FontDescribed,
  type FontEmbedding,
  type FontKind,
  type PdfFontsRead,
} from './file-fonts';
export { FileSize, SIZE_PARTS_CLAIMED, type PdfSizeRead, type SizePart } from './file-size';
export {
  INITIAL_DISPLAYS,
  INITIAL_VIEW_ENTRY,
  InitialView,
  type InitialDisplay,
  type InitialViewSet,
  type InitialZoom,
} from './initial-view';
export {
  XmpTree,
  type PdfXmpRead,
  type XmpNode,
  type XmpSchema,
  type XmpTreeRead,
} from './xmp-tree';
export {
  BUILT_FIELD_CURRENCIES,
  BUILT_FIELD_DATE_PATTERNS,
  BUILT_FIELD_FORMAT_STARTS,
  BUILT_FIELD_MAX_DECIMALS,
  BUILT_FIELD_NEGATIVES,
  BUILT_FIELD_SEPARATORS,
  BUILT_FIELD_SPECIALS,
  BUILT_FIELD_TIME_PATTERNS,
  BuiltFieldFormats,
  type BuiltFieldDatePattern,
  type BuiltFieldFormat,
  type BuiltFieldFormatKind,
  type BuiltFieldNegatives,
  type BuiltFieldSeparator,
  type BuiltFieldSpecial,
} from './built-field-format';
export {
  BUILT_FIELD_SIMPLE_FUNCTIONS,
  BuiltFieldCalculations,
  FORMULA_SELF_COPY,
  FORMULA_UNREAD_COPY,
  formulaAbsentCopy,
  type BuiltFieldCalculation,
  type BuiltFieldRange,
  type FormulaCheck,
} from './built-field-calculation';
export {
  joinedSpans,
  passesElevenTest,
  passesLuhn,
  REDACTION_PATTERNS,
  RedactionPatterns,
  type RedactionPattern,
} from './redaction-patterns';
export { RedactionFind, type RedactionSearch } from './redaction-find';
export {
  RedactionCodes,
  SHIPPED_REDACTION_CODE_SETS,
  type RedactionCode,
  type RedactionCodeSetInput,
  type RedactionCodeSetPatch,
  type RedactionCodeSetRecord,
  type RedactionCodesRead,
  type RedactionCodesRefusal,
  type ShippedRedactionCodeSet,
} from './redaction-codes';
export { SHIPPED_REDACTION_CODES, type ShippedRedactionCodes } from './shipped-redaction-codes';
export {
  HeaderFooterPresets,
  type HeaderFooterPresetInput,
  type HeaderFooterPresetRecord,
  type HeaderFooterPresetSettings,
  type HeaderFooterPresetsRead,
} from './header-footer-presets';
export {
  markWords,
  readPdfForAgents,
  type AgentBookmark,
  type AgentComment,
  type AgentField,
  type AgentMark,
  type AgentPage,
  type AgentSignature,
  type AgentThread,
  type PdfAgentRead,
  type PdfAgentReading,
} from './agent-reading';
export {
  AGENT_PDF_ORIGIN,
  applyPdfChangeset,
  revertPdfChangeset,
  type PdfChangesetApplied,
  type PdfChangesetInput,
  type PdfChangesetPage,
  type PdfChangesetRefused,
} from './agent-changesets/apply';
export type { PdfInsertFile } from './agent-changesets/editing';
export { parsePdfOps, PDF_OP_USAGE } from './agent-changesets/parse';
export {
  EDITING_OPS,
  PDF_CHANGESET_MAX_CHARS,
  PDF_CHANGESET_MAX_OPERATIONS,
  PDF_PROPERTY_KEYS,
  type PdfOp,
  type PdfPageList,
  type PdfPropertyKey,
  type PdfOpError,
  type PdfOpLine,
  type PdfOpName,
  type PdfOpRejection,
} from './agent-changesets/pdf-ops';
