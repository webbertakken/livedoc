// What a PDF file is made of, as far as a reader sees or uses it (ISO 32000-2, and LiveDoc's own entries): each kind of
// dictionary, the entries it may hold, and what each entry leads to. The walk over a file
// (file-walk.ts) reads by it, so that what stands here is known, what a row of Remove hidden information takes names
// its row, and all else is data LiveDoc does not know (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// each row reads and removes"). An entry is added here where a reader needs it, never to keep a file's oddity quiet.
import type { HiddenKind } from '../hidden-information';
import { AREA_HIGHLIGHT_KEY, OVERLAY_FONT_KEY, PINNED_FILE_KEY } from './annotation-entries';
import { PICTURE_CUT_KEY } from './cut-pictures';
import { HEADER_SET_KEY } from './header-artifacts';
import { LAYER_OFF_KEY } from './hidden-layers-file';
import { APPLIED_REDACTION_KEY } from './redaction-applied';
import { LIVEDOC_ENTRY } from './write-threads';

/** What an entry of a dictionary, or an item of a list, may be. Names, numbers and lists of them are known in each. */
export type Shape =
  /** Names, numbers, truth values, and lists of them. */
  | { readonly is: 'plain' }
  /** Those, and strings: words a reader shows, speaks or works by. */
  | { readonly is: 'text' }
  /** LiveDoc's own, or another row's to read: all it leads to. */
  | { readonly is: 'all' }
  /** A way back to what stands elsewhere in the file, and is known there; never a way to it. */
  | { readonly is: 'back' }
  /** What a row takes away. */
  | { readonly is: 'row'; readonly row: HiddenKind }
  | { readonly is: 'dict'; readonly of: string }
  /** A list of these, or one alone. */
  | { readonly is: 'list'; readonly of: Shape }
  /** Names, each to one of these. */
  | { readonly is: 'map'; readonly of: Shape }
  /** A name tree or a number tree of these. */
  | { readonly is: 'tree'; readonly of: Shape }
  /** One of these: the first that takes what is found. */
  | { readonly is: 'either'; readonly of: readonly Shape[] };

/** One kind of dictionary, or of stream. */
export type Dictionary = {
  readonly entries: Readonly<Record<string, Shape>>;
  /** What an entry not named may be; it is not known where this is absent. */
  readonly others?: Shape;
  /** Whether it is a stream, which says how it is packed; it is none where this is absent. */
  readonly stream?: 'always' | 'maybe';
};

const plain: Shape = { is: 'plain' };
const text: Shape = { is: 'text' };
const all: Shape = { is: 'all' };
const back: Shape = { is: 'back' };
const row = (kind: HiddenKind): Shape => ({ is: 'row', row: kind });
const dict = (of: string): Shape => ({ is: 'dict', of });
const list = (of: Shape): Shape => ({ is: 'list', of });
const map = (of: Shape): Shape => ({ is: 'map', of });
const tree = (of: Shape): Shape => ({ is: 'tree', of });
const either = (...of: Shape[]): Shape => ({ is: 'either', of });

/** Entries that are all of one shape. */
const each = (keys: string, shape: Shape = plain): Record<string, Shape> =>
  Object.fromEntries(keys.split(' ').map((key) => [key, shape]));

const metadata = row('metadata');
const files = row('embeddedFiles');
const unseen = row('privateData');

/** What any part of a file may say of itself, or carry: none of it is seen. */
const ASIDES: Record<string, Shape> = {
  Metadata: metadata,
  LastModified: metadata,
  AF: files,
  PieceInfo: dict('Pieces'),
};

/** Text given as a string, or as a stream of it. */
const longText = either(text, dict('Stream'));

/** A place in the file: by its name, or a page and what to show of it. */
const destination: Shape = either(text, dict('Destination'), list(either(back, text)));

/** ISO 32000-2, 8.6: a space by its name, or a list that starts with its family's. */
const COLOUR_ITEMS: Shape[] = [];
const colour: Shape = { is: 'list', of: { is: 'either', of: COLOUR_ITEMS } };
COLOUR_ITEMS.push(text, dict('Function'), dict('ColourStream'), dict('ColourEntries'), colour);

/** ISO 32000-2, 8.11.4.3: layers in the order a panel shows them, nested, with labels. */
const LAYER_ITEMS: Shape[] = [];
const layerOrder: Shape = { is: 'list', of: { is: 'either', of: LAYER_ITEMS } };
LAYER_ITEMS.push(text, dict('Layer'), layerOrder);

/** A field's value or default: text, a choice of several, or a signature. */
const fieldValue: Shape = either(text, dict('Stream'), dict('Signature'));

const functions = list(either(plain, dict('Function')));

/** ISO 32000-2, 12.7.4: what a field says, its own or merged with its widget's. */
const FIELD: Record<string, Shape> = {
  ...each('FT Ff Q TI I MaxLen'),
  ...each('T TU DA DS Opt', text),
  Kids: list(dict('Annotation')),
  TM: unseen,
  V: fieldValue,
  DV: fieldValue,
  RV: longText,
  AA: dict('Actions'),
  Lock: dict('FieldLock'),
  SV: dict('SeedValue'),
};

/** What content is drawn with, by the names it says. */
const RESOURCES: Record<string, Shape> = {
  ...each('Type ProcSet'),
  ExtGState: map(dict('GraphicsState')),
  ColorSpace: map(colour),
  Pattern: map(dict('Pattern')),
  Shading: map(dict('Shading')),
  XObject: map(dict('Drawing')),
  Font: map(dict('Font')),
  Properties: map(dict('Properties')),
};

/** Every kind of dictionary, by the name shapes know it by. */
export const DICTIONARIES: Readonly<Record<string, Dictionary>> = {
  Catalogue: {
    entries: {
      ...each('Type Version PageLayout PageMode NeedsRendering'),
      MarkInfo: dict('TagSettings'),
      ViewerPreferences: dict('ViewerSettings'),
      ...ASIDES,
      Lang: text,
      Extensions: map(list(dict('Extension'))),
      Pages: dict('Pages'),
      PageLabels: tree(dict('PageLabel')),
      Names: dict('Names'),
      Dests: map(destination),
      Outlines: dict('Bookmark'),
      Threads: metadata,
      OpenAction: either(dict('Action'), destination),
      AA: dict('Actions'),
      URI: dict('BaseAddress'),
      AcroForm: dict('Form'),
      StructTreeRoot: dict('Structure'),
      SpiderInfo: unseen,
      OutputIntents: list(dict('OutputIntent')),
      OCProperties: dict('Layers'),
      Perms: map(dict('Signature')),
      DSS: dict('SecurityStore'),
      Requirements: list(dict('Requirement')),
      Collection: files,
    },
  },
  TagSettings: { entries: each('Type Marked UserProperties Suspects') },
  ViewerSettings: {
    entries: {
      ...each('Type HideToolbar HideMenubar HideWindowUI FitWindow CenterWindow DisplayDocTitle'),
      ...each('NonFullScreenPageMode Direction ViewArea ViewClip PrintArea PrintClip PrintScaling'),
      ...each('Duplex PickTrayByPDFSize PrintPageRange NumCopies Enforce'),
    },
  },
  Extension: {
    entries: { ...each('Type BaseVersion ExtensionLevel'), ...each('URL ExtensionRevision', text) },
  },
  Requirement: { entries: { ...each('Type S V Penalty'), RH: all } },
  BaseAddress: { entries: { Base: text } },
  Names: {
    entries: {
      Dests: tree(destination),
      AP: tree(dict('Drawing')),
      JavaScript: tree(dict('Action')),
      EmbeddedFiles: files,
      IDS: unseen,
      URLS: unseen,
    },
  },
  Pages: {
    entries: {
      ...each('Type Count MediaBox CropBox Rotate'),
      Parent: back,
      Kids: list(dict('PageNode')),
      Resources: dict('Resources'),
    },
  },
  Page: {
    entries: {
      ...each('Type MediaBox CropBox BleedBox TrimBox ArtBox Rotate Dur PZ Tabs UserUnit'),
      ...each('StructParents TemplateInstantiated'),
      BoxColorInfo: map(dict('BoxLook')),
      Trans: dict('Transition'),
      ...ASIDES,
      Parent: back,
      Resources: dict('Resources'),
      Contents: list(dict('Content')),
      Group: dict('Group'),
      Thumb: unseen,
      B: metadata,
      ID: unseen,
      Annots: list(dict('Annotation')),
      AA: dict('Actions'),
      SeparationInfo: dict('Separation'),
      VP: list(dict('Viewport')),
      OutputIntents: list(dict('OutputIntent')),
    },
  },
  BoxLook: { entries: each('C W S D') },
  Transition: { entries: each('Type S D Dm M Di SS B') },
  Separation: { entries: { DeviceColorant: text, Pages: list(back), ColorSpace: colour } },
  Viewport: {
    entries: { ...each('Type BBox'), Name: text, Measure: dict('Measure') },
  },
  Measure: {
    entries: {
      ...each('Type Subtype O CYX Bounds DPTS GPTS LPTS PDU PCSM'),
      R: text,
      ...each('X Y D A T S', list(dict('NumberFormat'))),
      ...each('GCS DCS', dict('Coordinates')),
    },
  },
  Coordinates: { entries: { ...each('Type EPSG'), WKT: text } },
  NumberFormat: { entries: { ...each('Type C F D FD O'), ...each('U RT RD PS SS', text) } },
  PageLabel: { entries: { ...each('Type S St'), P: text } },
  OutputIntent: {
    entries: {
      ...each('Type S'),
      ...each('OutputCondition OutputConditionIdentifier RegistryName Info', text),
      DestOutputProfile: dict('ColourStream'),
      MixingHints: dict('ColourEntries'),
    },
  },

  // What pages draw.
  Resources: { entries: RESOURCES },
  /** What fields' looks are drawn with; some programs name their fonts' encodings here too. */
  FieldResources: { entries: { ...RESOURCES, Encoding: map(dict('Encoding')) } },
  Content: { stream: 'always', entries: {} },
  Stream: { stream: 'always', entries: {} },
  Group: { entries: { ...each('Type S I K'), CS: colour } },
  GraphicsState: {
    entries: {
      ...each(
        'Type Name LW LC LJ ML D RI OP op OPM FL SM SA BM CA ca AIS TK UseBlackPtComp HTP HTO',
      ),
      // Whether edges are smoothed, as macOS writes it.
      'AAPL:AA': plain,
      Font: list(either(plain, dict('Font'))),
      ...each('BG BG2 UCR UCR2 TR TR2', functions),
      HT: dict('Halftone'),
      SMask: dict('SoftMask'),
    },
  },
  SoftMask: { entries: { ...each('Type S BC'), G: dict('Drawing'), TR: functions } },
  Halftone: {
    stream: 'maybe',
    entries: {
      ...each('Type HalftoneType Frequency Angle AccurateScreens'),
      ...each('Width Height Width2 Height2 Xsquare Ysquare'),
      HalftoneName: text,
      SpotFunction: functions,
      TransferFunction: functions,
    },
    others: dict('Halftone'),
  },
  Function: {
    stream: 'maybe',
    entries: {
      ...each('FunctionType Domain Range Size BitsPerSample Order Encode Decode C0 C1 N Bounds'),
      Functions: list(dict('Function')),
    },
  },
  ColourStream: {
    stream: 'always',
    entries: { ...each('N Range'), Alternate: colour, Metadata: metadata },
  },
  ColourEntries: {
    entries: {
      ...each('Type Subtype WhitePoint BlackPoint Gamma Matrix Range Solidities PrintingOrder'),
      Colorants: map(colour),
      Process: dict('ColourProcess'),
      MixingHints: dict('ColourEntries'),
      DotGain: map(dict('Function')),
    },
  },
  ColourProcess: { entries: { ColorSpace: colour, Components: plain } },
  Pattern: {
    stream: 'maybe',
    entries: {
      ...each('Type PatternType PaintType TilingType BBox XStep YStep Matrix'),
      Resources: dict('Resources'),
      Shading: dict('Shading'),
      ExtGState: dict('GraphicsState'),
      Metadata: metadata,
    },
  },
  Shading: {
    stream: 'maybe',
    entries: {
      ...each('Type ShadingType Background BBox AntiAlias Domain Matrix Coords Extend'),
      ...each('BitsPerCoordinate BitsPerComponent BitsPerFlag Decode VerticesPerRow'),
      ColorSpace: colour,
      Function: functions,
    },
  },
  Drawing: {
    stream: 'always',
    entries: {
      ...each('Type Subtype Name StructParent OC'),
      ...ASIDES,
      OC: dict('Properties'),
      Measure: dict('Measure'),
      OPI: unseen,
      // A picture's.
      ...each(
        'Width Height BitsPerComponent Intent ImageMask Decode Interpolate SMaskInData Matte',
      ),
      ColorSpace: colour,
      Mask: either(plain, dict('Drawing')),
      SMask: dict('Drawing'),
      Alternates: unseen,
      ID: unseen,
      [PICTURE_CUT_KEY]: all,
      // A form's.
      ...each('FormType BBox Matrix StructParents'),
      // How a JPEG's colours are packed, as some programs say of the picture.
      ColorTransform: plain,
      Resources: dict('Resources'),
      Group: dict('Group'),
      Ref: unseen,
      ...each('PTEX.FileName PTEX.PageNumber PTEX.InfoDict PTEX.PageBox', metadata),
    },
  },
  Font: {
    entries: {
      ...each('Type Subtype Name BaseFont FirstChar LastChar DW DW2 W2 FontBBox FontMatrix'),
      Widths: plain,
      W: plain,
      FontDescriptor: dict('FontDescriptor'),
      Encoding: either(plain, dict('CharacterMap'), dict('Encoding')),
      ToUnicode: either(plain, dict('CharacterMap')),
      DescendantFonts: list(dict('Font')),
      CIDSystemInfo: dict('Characters'),
      CIDToGIDMap: either(plain, dict('Stream')),
      CharProcs: map(dict('Content')),
      Resources: dict('Resources'),
      Metadata: metadata,
      AF: files,
    },
  },
  Packing: {
    entries: {
      ...each('Type Name Predictor Colors BitsPerComponent Columns EarlyChange K EndOfLine'),
      ...each(
        'EncodedByteAlign Rows EndOfBlock BlackIs1 DamagedRowsBeforeError ColorTransform Blend',
      ),
      JBIG2Globals: dict('Stream'),
    },
  },
  Characters: { entries: { ...each('Registry Ordering', text), Supplement: plain } },
  Encoding: { entries: each('Type BaseEncoding Differences') },
  CharacterMap: {
    stream: 'always',
    entries: {
      ...each('Type CMapName WMode'),
      CIDSystemInfo: dict('Characters'),
      UseCMap: either(plain, dict('CharacterMap')),
    },
  },
  FontDescriptor: {
    entries: {
      ...each('Type FontName FontStretch FontWeight Flags FontBBox ItalicAngle Ascent Descent'),
      ...each('Leading CapHeight XHeight StemV StemH AvgWidth MaxWidth MissingWidth Lang'),
      ...each('FontFamily CharSet', text),
      CIDSet: dict('Stream'),
      ...each('FontFile FontFile2 FontFile3', dict('FontFile')),
      Style: dict('FontStyle'),
      FD: map(dict('FontDescriptor')),
    },
  },
  FontStyle: { entries: { Panose: text } },
  FontFile: {
    stream: 'always',
    entries: { ...each('Type Subtype Length1 Length2 Length3'), Metadata: metadata },
  },

  // Layers, and what content is marked as.
  Layers: {
    entries: {
      OCGs: list(dict('Layer')),
      D: dict('LayerView'),
      Configs: list(dict('LayerView')),
    },
  },
  LayerView: {
    entries: {
      ...each('BaseState Intent ListMode'),
      Name: text,
      Creator: metadata,
      ...each('ON OFF Locked RBGroups', layerOrder),
      Order: layerOrder,
      AS: list(dict('LayerUse')),
    },
  },
  LayerUse: { entries: { ...each('Event Category'), OCGs: layerOrder } },
  Layer: {
    entries: {
      ...each('Type Intent'),
      Name: text,
      Usage: dict('LayerUsage'),
      [LAYER_OFF_KEY]: plain,
      [HEADER_SET_KEY]: all,
    },
  },
  LayerUsage: {
    entries: {
      CreatorInfo: metadata,
      Language: dict('LayerLanguage'),
      ...each('Export Zoom Print View PageElement', dict('LayerState')),
      User: metadata,
    },
  },
  LayerState: { entries: each('Subtype ExportState PrintState ViewState min max') },
  LayerLanguage: { entries: { Lang: text, Preferred: plain } },
  LayerMembership: {
    entries: {
      ...each('Type P'),
      OCGs: layerOrder,
      VE: layerOrder,
      [LAYER_OFF_KEY]: plain,
    },
  },
  MarkedContent: {
    entries: {
      ...each('Type Subtype MCID BBox Attached O'),
      ...each('Lang ActualText Alt E Contents', text),
      Metadata: metadata,
      AF: files,
      [HEADER_SET_KEY]: all,
      [APPLIED_REDACTION_KEY]: all,
    },
  },

  // Marks, links and fields.
  Annotation: {
    entries: {
      ...FIELD,
      ...each(
        'Type Subtype Rect Rotate F AS Border C StructParent ca CA BM Open QuadPoints H IT RT',
      ),
      ...each('RD LE CL L IC LL LLE Cap LLO CP CO Sy Vertices InkList Repeat MN'),
      ...each('BS BE', dict('BorderLook')),
      FixedPrint: dict('PrintPlace'),
      ...each('Contents NM M Lang RC CreationDate Subj Name State StateModel OverlayText', text),
      ...ASIDES,
      ...FIELD,
      P: back,
      AP: dict('Appearances'),
      OC: dict('Properties'),
      // The words of a field that are its widget's, or of a mark that are its author's.
      RC: longText,
      Popup: dict('Annotation'),
      IRT: dict('Annotation'),
      // A field its widget names is a field, in the form's list or not.
      Parent: dict('Annotation'),
      Measure: dict('Measure'),
      Path: plain,
      A: dict('Action'),
      PA: dict('Action'),
      Dest: destination,
      MK: dict('WidgetLook'),
      RO: dict('Drawing'),
      // A pinned file is the embedded files' row, mark and all.
      FS: all,
      Sound: all,
      Movie: all,
      RichMediaContent: all,
      RichMediaSettings: all,
      ...each('3DD 3DV 3DA 3DI 3DB 3DU', all),
      ExData: all,
      [LIVEDOC_ENTRY]: all,
      ...each(`${PINNED_FILE_KEY} ${AREA_HIGHLIGHT_KEY} ${OVERLAY_FONT_KEY}`, all),
    },
  },
  BorderLook: { entries: each('Type W S D I') },
  PrintPlace: { entries: each('Type Matrix H V') },
  Appearances: { entries: each('N R D', either(dict('Drawing'), map(dict('Drawing')))) },
  IconFit: { entries: each('SW S A FB') },
  WidgetLook: {
    entries: {
      ...each('R BC BG TP'),
      IF: dict('IconFit'),
      ...each('CA RC AC', text),
      ...each('I RI IX', dict('Drawing')),
    },
  },
  Form: {
    entries: {
      ...each('NeedAppearances SigFlags Q'),
      Fields: list(dict('Annotation')),
      CO: list(back),
      DR: dict('FieldResources'),
      DA: text,
      XFA: all,
    },
  },
  FieldLock: { entries: { ...each('Type Action P'), Fields: text } },
  SeedValue: {
    entries: {
      ...each('Type Ff Filter SubFilter V DigestMethod LockDocument AddRevInfo'),
      MDP: dict('SeedLevel'),
      ...each('Reasons LegalAttestation AppearanceFilter', text),
      Cert: all,
      TimeStamp: all,
    },
  },
  SeedLevel: { entries: each('P') },
  Signature: {
    entries: {
      ...each('Type Filter SubFilter ByteRange Changes R V Prop_AuthTime Prop_AuthType'),
      ...each('Contents Cert Name M Location Reason ContactInfo', text),
      Reference: list(dict('SignatureReference')),
      Prop_Build: all,
    },
  },
  SignatureReference: {
    entries: {
      ...each('Type TransformMethod DigestMethod DigestLocation'),
      DigestValue: text,
      TransformParams: dict('SignatureTransform'),
      Data: back,
    },
  },
  SignatureTransform: {
    entries: {
      ...each('Type P V Action Document Annots Form Signature EF FormEx'),
      Fields: text,
      Msg: text,
    },
  },
  SecurityStore: {
    entries: {
      Type: plain,
      VRI: map(dict('SecurityProof')),
      ...each('Certs CRLs OCSPs', list(dict('Stream'))),
    },
  },
  SecurityProof: {
    entries: {
      Type: plain,
      TU: text,
      TS: dict('Stream'),
      ...each('Cert CRL OCSP', list(dict('Stream'))),
    },
  },

  // Where a press leads, and what it does; actions LiveDoc never performs are another row's.
  Actions: { entries: {}, others: dict('Action') },
  Action: {
    entries: {
      ...each('Type S N NewWindow IsMap Flags PreserveRB SD H Volume Synchronous Repeat Mix OP'),
      ...each('Operation B TA V'),
      Trans: dict('Transition'),
      ...each('URI CharSet', text),
      Next: list(dict('Action')),
      D: destination,
      F: either(text, dict('FileName')),
      T: either(text, dict('Target'), list(either(text, back))),
      Fields: list(either(text, back)),
      JS: longText,
      State: layerOrder,
      ...each('Sound R', all),
      ...each('Win Mac Unix', all),
      ...each('AN Annotation', back),
    },
  },
  Target: { entries: { R: plain, ...each('N P A', text), T: dict('Target') } },
  Destination: { entries: { D: destination, SD: list(either(back, text)) } },
  FileName: {
    entries: {
      ...each('Type FS V AFRelationship'),
      ...each('F UF DOS Mac Unix Desc ID', text),
      EF: files,
      RF: files,
      EP: files,
      CI: files,
      Thumb: unseen,
    },
  },
  Bookmark: {
    entries: {
      ...each('Type Count C F'),
      Title: text,
      ...each('Parent Prev Last SE', back),
      ...each('First Next', dict('Bookmark')),
      Dest: destination,
      A: dict('Action'),
    },
  },

  // The structure tree, which readers aloud go by.
  Structure: {
    entries: {
      ...each('Type ParentTreeNextKey'),
      RoleMap: map(plain),
      K: list(dict('StructureElement')),
      IDTree: tree(back),
      ParentTree: tree(list(back)),
      ClassMap: map(list(dict('StructureAttributes'))),
      Namespaces: list(dict('Namespace')),
      PronunciationLexicon: files,
      AF: files,
    },
  },
  StructureElement: {
    entries: {
      ...each('Type S C R PhoneticAlphabet'),
      ...each('ID T Lang Alt E ActualText Phoneme', text),
      ...each('P Pg NS', back),
      Ref: list(back),
      K: list(either(plain, dict('StructureKid'))),
      A: list(either(plain, dict('StructureNotes'), dict('StructureAttributes'))),
      AF: files,
    },
  },
  StructureContent: { entries: { ...each('Type MCID'), ...each('Pg Stm StmOwn', back) } },
  StructureObject: { entries: { Type: plain, ...each('Pg Obj', back) } },
  StructureAttributes: { entries: { NS: back }, others: text },
  StructureNotes: { entries: { O: plain, P: unseen } },
  Namespace: {
    entries: { Type: plain, NS: text, RoleMapNS: map(list(either(plain, back))), Schema: files },
  },

  /** Page pieces: a program's own data for itself. */
  Pieces: { entries: { LiveDoc: all }, others: unseen },
};

/** A stream's own entries: how long it is, and how it is packed. */
export const STREAM_ENTRIES: Readonly<Record<string, Shape>> = {
  ...each('Length Filter DL'),
  DecodeParms: list(either(plain, dict('Packing'))),
};

/** Kinds an entry names together, told apart by what the dictionary says it is. */
export const CHOSEN: Readonly<
  Record<string, (type: string | undefined, holds: (key: string) => boolean) => string>
> = {
  Properties: (type) =>
    type === 'OCG' ? 'Layer' : type === 'OCMD' ? 'LayerMembership' : 'MarkedContent',
  PageNode: (type, holds) => (type === 'Pages' || holds('Kids') ? 'Pages' : 'Page'),
  StructureKid: (type) =>
    type === 'MCR' ? 'StructureContent' : type === 'OBJR' ? 'StructureObject' : 'StructureElement',
};
